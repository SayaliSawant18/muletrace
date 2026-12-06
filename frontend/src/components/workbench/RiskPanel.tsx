import { useMemo } from "react";
import { toast } from "sonner";
import { Ban, Eye, Hourglass, Lock, ScanSearch, ShieldCheck, TriangleAlert } from "lucide-react";
import type { AlertView, FeatureReport, Features, Reason, Tier } from "@/lib/types";
import { STATUS_COLOR, TIER_COLOR, countdown, inr } from "@/lib/format";
import { Chip, PanelTitle } from "./primitives";

function Gauge({ score, tier }: { score: number; tier: Tier }) {
  const c = TIER_COLOR[tier];
  const R = 34;
  const L = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 84 84" className="size-[84px] shrink-0" data-testid="risk-gauge">
      <circle cx="42" cy="42" r={R} fill="none" stroke="#1F2D4A" strokeWidth="7" />
      <circle
        cx="42" cy="42" r={R} fill="none" stroke={c} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={`${(score / 100) * L} ${L}`} transform="rotate(-90 42 42)"
        style={{ transition: "stroke-dasharray 500ms ease-out, stroke 300ms" }}
      />
      <text x="42" y="44" textAnchor="middle" dominantBaseline="middle" fill="#E8EDF5" fontSize="22" fontWeight="700" fontFamily="'JetBrains Mono Variable', monospace" data-testid="risk-gauge-score">
        {score}
      </text>
      <text x="42" y="60" textAnchor="middle" fill="#8A99B5" fontSize="7" fontFamily="'JetBrains Mono Variable', monospace">/ 100</text>
    </svg>
  );
}

function Metric({ label, value, sub, hot, testId }: { label: string; value: string; sub?: string; hot?: boolean; testId: string }) {
  return (
    <div className="rounded-md border border-line bg-panel px-2.5 py-2" data-testid={testId}>
      <div className="text-[9px] tracking-[0.12em] text-mute uppercase">{label}</div>
      <div className={`font-mono text-[14px] font-semibold ${hot ? "text-[#F59E0B]" : "text-ink"}`}>{value}</div>
      {sub && <div className="truncate text-[10px] text-mute">{sub}</div>}
    </div>
  );
}

const ACTIONS = [
  { key: "monitor", label: "Monitor", icon: Eye, color: "#3B82F6", tip: "Keep watching; no customer impact" },
  { key: "hold", label: "Hold 15m", icon: Hourglass, color: "#F59E0B", tip: "Hold outbound debits for 15 minutes" },
  { key: "escalate", label: "Escalate", icon: TriangleAlert, color: "#EF4444", tip: "Send to fraud-ops / cyber cell" },
  { key: "freeze", label: "Freeze Ring", icon: Lock, color: "#A855F7", tip: "Freeze every account in this ring" },
  { key: "clear", label: "Clear False Positive", icon: ShieldCheck, color: "#22C55E", tip: "Close as benign" },
];

export default function RiskPanel({
  alert,
  report,
  accountId,
  name,
  now,
}: {
  alert?: AlertView;
  report?: FeatureReport;
  accountId: string | null;
  name?: string | null;
  now: number;
}) {
  const src = alert ?? report;
  const f: Features | undefined = alert?.features ?? report?.features;
  const reasons: Reason[] = src?.reasons ?? [];
  const holdMs = alert?.hold_until ? new Date(alert.hold_until).getTime() - now : 0;
  const holdActive = holdMs > 0 && alert?.status !== "CLEARED" && alert?.status !== "FROZEN";

  const metrics = useMemo(() => {
    if (!f) return [];
    return [
      { k: "pt", label: "Pass-Through", value: `${Math.round(f.pass_through_ratio * 100)}%`, sub: `${inr(f.outflow_15m)} of ${inr(f.inflow_15m)}`, hot: f.pass_through_ratio >= 0.8 && f.inflow_15m >= 10000 },
      { k: "dwell", label: "Dwell Time", value: f.dwell_minutes == null ? "—" : `${f.dwell_minutes.toFixed(1)}m`, sub: "median in → out", hot: f.dwell_minutes != null && f.dwell_minutes < 10 },
      { k: "fan", label: "Fan-In / Out", value: `${f.fan_in_15m} / ${f.fan_out_15m}`, sub: "distinct, 15 min", hot: f.fan_in_15m >= 5 || f.fan_out_15m >= 4 },
      { k: "payees", label: "New Payees", value: String(f.new_beneficiary_count_15m), sub: `${f.micro_split_count_15m} micro-splits`, hot: f.new_beneficiary_count_15m >= 4 },
      { k: "device", label: "Shared Devices", value: String(f.shared_device_count), sub: "other accounts", hot: f.shared_device_count >= 2 },
      {
        k: "dormancy",
        label: "Dormancy / KYC",
        value: f.is_dormant ? `${f.dormant_days}d` : f.is_new ? `New ${f.account_age_days}d` : "Active",
        sub: `${f.kyc_level} KYC`,
        hot: f.is_dormant || f.is_new,
      },
    ];
  }, [f]);

  return (
    <section className="flex min-h-0 flex-col border-l border-line bg-panel" data-testid="risk-panel">
      <PanelTitle icon={<ScanSearch className="size-3.5" />} title="Explainable Risk & Action" />
      {!accountId || !src ? (
        <div className="flex flex-1 items-center justify-center px-8 text-center text-[12px] text-mute" data-testid="risk-panel-empty">
          {accountId ? "Loading account intelligence…" : "Risk evidence and triage actions appear here once an alert is selected."}
        </div>
      ) : (
        <div className="mt-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3" key={accountId}>
          <div className="mt-fade-up flex gap-3 rounded-lg border border-line bg-elev p-3">
            <Gauge score={src.score} tier={src.tier} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1">
                <Chip color={TIER_COLOR[src.tier]} solid testId="risk-tier-badge">{src.tier}</Chip>
                {alert && <Chip color={STATUS_COLOR[alert.status]} testId="risk-status-badge">{alert.status}</Chip>}
                {!alert && <Chip color="#8A99B5">No alert</Chip>}
              </div>
              <div className="mt-1 font-mono text-[13px] font-semibold text-ink" data-testid="risk-account-id">{accountId}</div>
              <div className="truncate text-[12px] text-ink" data-testid="risk-holder-name">{alert?.holder_name ?? name ?? ""}</div>
              {alert?.upi_id && <div className="truncate font-mono text-[10px] text-mute">{alert.upi_id}</div>}
            </div>
          </div>
          <p className="text-[12px] leading-snug text-ink" data-testid="risk-summary">{src.summary}</p>

          {holdActive && (
            <div data-testid="hold-countdown" className="flex items-center gap-2 rounded-md border border-[#F59E0B55] bg-[#F59E0B14] px-2.5 py-1.5 text-[11px] text-[#F59E0B]">
              <Hourglass className="size-3.5 shrink-0" />
              <span>
                Outbound Hold: <span className="font-mono font-semibold">{countdown(holdMs)}</span> remaining (inbound unaffected)
              </span>
            </div>
          )}

          <div>
            <div className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-mute uppercase">Why flagged</div>
            {reasons.length === 0 ? (
              <div className="rounded-md border border-dashed border-line px-3 py-3 text-[12px] text-mute">No risk signals fired for this account.</div>
            ) : (
              <ul className="space-y-1.5" data-testid="reason-list">
                {reasons.map((r, i) => (
                  <li key={r.signal} data-testid={`reason-${r.signal}`} className="mt-fade-up flex items-start gap-2 rounded-md border border-line bg-canvas/60 px-2.5 py-2" style={{ animationDelay: `${i * 40}ms` }}>
                    <span className="flex-1 text-[12px] leading-snug text-ink">{r.text}</span>
                    <span className="shrink-0 rounded bg-[#EF444418] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#F87171]">+{r.points} pts</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {f && (
            <div>
              <div className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-mute uppercase">Key velocity & account signals</div>
              <div className="grid grid-cols-3 gap-1.5">
                {metrics.map((m) => (
                  <Metric key={m.k} testId={`signal-metric-${m.k}`} label={m.label} value={m.value} sub={m.sub} hot={m.hot} />
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-[0.14em] text-mute uppercase">Graduated triage</span>
              <span className="text-[10px] text-mute">Coming in Phase 4</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {ACTIONS.map((a, i) => (
                <button
                  key={a.key}
                  data-testid={`triage-${a.key}-button`}
                  title={`${a.tip} (coming in Phase 4)`}
                  onClick={() => toast(`${a.label}: wiring arrives in Phase 4`, { description: a.tip })}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-[background-color,border-color] duration-150 ${i === ACTIONS.length - 1 ? "col-span-2" : ""}`}
                  style={{ color: a.color, borderColor: `${a.color}40`, background: `${a.color}0d` }}
                >
                  <a.icon className="size-3.5" />
                  {a.label}
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[10px] text-mute">
              <Ban className="size-3" /> Actions are previews only; no account changes until Phase 4.
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
