import type { EvidencePacket } from "@/lib/types";
import { inr } from "@/lib/format";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dt = (iso: string) => new Date(iso).toLocaleString("en-IN", { hour12: false });

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadEvidenceJson = (p: EvidencePacket) =>
  download(`${p.case_id}.json`, JSON.stringify(p, null, 2), "application/json");

/** Self-contained printable STR / FIU-IND style dossier. */
export function downloadEvidenceHtml(p: EvidencePacket) {
  const a = p.account;
  const f = p.features;
  const names = Object.fromEntries(p.subgraph.nodes.map((n) => [n.id, n.name]));
  const row = (k: string, v: unknown) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(p.case_id)} · Suspicious Transaction Evidence</title>
<style>
body{font:13px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111;max-width:900px;margin:32px auto;padding:0 24px}
h1{font-size:20px;margin:0}h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;border-bottom:2px solid #111;padding-bottom:4px;margin-top:28px}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px double #111;padding-bottom:12px}
.mono{font-family:Consolas,Menlo,monospace}.badge{display:inline-block;padding:2px 8px;border:1px solid #111;font-weight:700;font-size:11px}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border:1px solid #bbb;padding:5px 8px;text-align:left;vertical-align:top}th{background:#f3f3f3;width:30%}
.score{font-size:34px;font-weight:800}.muted{color:#555;font-size:11px}ol li{margin-bottom:4px}
@media print{body{margin:0}button{display:none}}
</style></head><body>
<div class="top"><div><div class="muted">CONFIDENTIAL · For FIU-IND STR filing / internal fraud operations</div>
<h1>Suspicious Transaction Report — Evidence Packet</h1>
<div class="mono">Case ID: ${esc(p.case_id)} · Generated: ${esc(dt(p.generated_at))}</div></div>
<div style="text-align:right"><div class="score">${p.risk_score}/100</div><span class="badge">${esc(p.tier)}</span> <span class="badge">${esc(p.status)}</span></div></div>
<p><strong>Summary:</strong> ${esc(p.summary)}</p>
<h2>1. Subject account</h2><table>
${row("Account ID", a.account_id)}${row("Holder name", a.holder_name)}${row("UPI ID", a.upi_id)}${row("Account type", a.account_type)}
${row("KYC level", a.kyc_level)}${row("Opened", dt(a.created_at))}${row("Last active before burst", dt(a.last_active_at))}
${row("Device ID", a.device_id)}${row("Current status", a.status)}${row("Typologies", p.patterns.join(", ") || "—")}</table>
<h2>2. Grounds for suspicion</h2><ol>${p.reasons.map((r) => `<li>${esc(r.text)} <span class="muted">(+${r.points} pts · ${esc(r.signal)})</span></li>`).join("")}</ol>
<h2>3. Velocity indicators (15-minute window)</h2><table>
${row("Inflow", inr(f.inflow_15m))}${row("Outflow", inr(f.outflow_15m))}${row("Pass-through ratio", `${Math.round(f.pass_through_ratio * 100)}%`)}
${row("Median dwell", f.dwell_minutes == null ? "—" : `${f.dwell_minutes} min`)}${row("Fan-in / fan-out", `${f.fan_in_15m} / ${f.fan_out_15m}`)}
${row("New beneficiaries", f.new_beneficiary_count_15m)}${row("Micro-split transfers (< ₹10,000)", f.micro_split_count_15m)}
${row("Circular path", f.cycle_path.length ? f.cycle_path.join(" → ") : "—")}${row("Accounts sharing device", f.shared_device_count)}
${row("Dormancy", f.is_dormant ? `${f.dormant_days} days` : f.is_new ? `New account (${f.account_age_days} days)` : "Active")}</table>
<h2>4. Linked money trail (${p.subgraph.edges.length} transfers, ${p.subgraph.nodes.length} accounts)</h2>
<table><tr><th style="width:auto">Time</th><th style="width:auto">From</th><th style="width:auto">To</th><th style="width:auto">Amount</th><th style="width:auto">Type</th></tr>
${[...p.subgraph.edges].sort((x, y) => x.timestamp.localeCompare(y.timestamp)).map((e) => `<tr><td class="mono">${esc(dt(e.timestamp))}</td><td>${esc(names[e.source] ?? "")} <span class="mono">${esc(e.source)}</span></td><td>${esc(names[e.target] ?? "")} <span class="mono">${esc(e.target)}</span></td><td class="mono">${esc(inr(e.amount))}</td><td>${esc(e.source_type === "benign" ? "regular" : "suspicious")}</td></tr>`).join("")}</table>
<h2>5. Audit trail</h2><table><tr><th style="width:auto">Time</th><th style="width:auto">Actor</th><th style="width:auto">Action</th><th style="width:auto">Note</th></tr>
${p.audit_trail.map((x) => `<tr><td class="mono">${esc(dt(x.at))}</td><td>${x.actor === "auto" ? "MuleTrace engine" : "Investigator"}</td><td class="mono">${esc(x.action)}</td><td>${esc(x.note)}</td></tr>`).join("")}</table>
<p class="muted" style="margin-top:28px">Generated by MuleTrace real-time mule detection. Scores are rule-based and explainable; this packet supports, and does not replace, investigator judgement.</p>
<button onclick="window.print()">Print / Save as PDF</button>
</body></html>`;
  download(`${p.case_id}.html`, html, "text/html");
}
