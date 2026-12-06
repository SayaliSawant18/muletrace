import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Download, Eye, FileJson, Hourglass, Lock, ShieldCheck, TriangleAlert } from "lucide-react";
import type { AlertView, FeatureReport, Features, Reason, Tier, TriageAction } from "@/lib/types";
import { STATUS_COLOR, TIER_COLOR, clock, countdown, inr, sentence } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { PanelTitle, SectionLabel, StatusDot } from "./primitives";

/** Thin-stroke 240° arc gauge; only the active arc glows. */
function Gauge({ score, tier }: { score: number; tier: Tier }) {
  const c = TIER_COLOR[tier];
  const R = 36;
  const SWEEP = 240;
  const L = 2 * Math.PI * R * (SWEEP / 360);
  const C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 92 92" className="size-[92px] shrink-0" data-testid="risk-gauge" role="img" aria-label={`Risk score ${score} of 100`}>
      <defs>
        <filter id="gauge-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <g transform="rotate(150 46 46)">
        <circle cx="46" cy="46" r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${L} ${C}`} />
        <circle
          cx="46" cy="46" r={R} fill="none" stroke={c} strokeWidth="4" strokeLinecap="round" filter="url(#gauge-glow)"
          strokeDasharray={`${(Math.min(100, score) / 100) * L} ${C}`}
          style={{ transition: "stroke-dasharray 500ms cubic-bezier(0.16,1,0.3,1), stroke 300ms ease-out" }}
        />
      </g>
      <text x="46" y="45" textAnchor="middle" dominantBaseline="middle" fill="#F1F5F9" fontSize="25" fontWeight="600" letterSpacing="-0.5" fontFamily="'JetBrains Mono Variable', monospace" data-testid="risk-gauge-score" style={{ fontVariantNumeric: "tabular-nums" }}>
        {score}
      </text>
      <text x="46" y="64" textAnchor="middle" fill="#64748B" fontSize="8" fontFamily="'JetBrains Mono Variable', monospace">/ 100</text>
    </svg>
  );
}

function Metric({ label, value, sub, hot, testId }: { label: string; value: string; sub?: string; hot?: boolean; testId: string }) {
  return (
    <div className="bg-panel px-3 py-2.5" data-testid={testId}>
      <div className="text-[11px] text-faint">{label}</div>
      <div className={cn("mt-0.5 font-mono text-[15px] font-semibold tracking-display tabular-nums", hot ? "text-[#FBBF24]" : "text-ink")}>{value}</div>
      {sub && <div className="truncate text-[11px] text-faint">{sub}</div>}
    </div>
  );
}

const ACTIONS: { key: TriageAction; label: string; icon: typeof Eye; color: string; tip: string }[] = [
  { key: "monitor", label: "Monitor", icon: Eye, color: "#38BDF8", tip: "Release any hold and keep watching" },
  { key: "hold", label: "Hold 15m", icon: Hourglass, color: "#F59E0B", tip: "Hold outbound debits for 15 minutes (inbound unaffected)" },
  { key: "escalate", label: "Escalate", icon: TriangleAlert, color: "#F43F5E", tip: "Escalate to fraud-ops and keep outbound held" },
  { key: "clear", label: "Clear", icon: ShieldCheck, color: "#10B981", tip: "Close as a false positive and release the account" },
];
const FREEZE = { key: "freeze_ring" as TriageAction, label: "Freeze Ring", tip: "Freeze this account and its linked high-risk accounts" };

const quiet =
  "flex h-8 items-center justify-center gap-1.5 rounded-md bg-transparent px-2 text-[12px] font-medium text-mute shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:bg-elev hover:text-ink active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

export default function RiskPanel({
  alert,
  report,
  accountId,
  name,
  now,
  accountStatus,
  freezeTargets,
  freezeLoading,
  onFreezeOpen,
  busy,
  error,
  onRetry,
  onAction,
  onCashout,
  onEvidence,
}: {
  alert?: AlertView;
  report?: FeatureReport;
  accountId: string | null;
  name?: string | null;
  now: number;
  accountStatus?: string;
  freezeTargets: string[];
  freezeLoading: boolean;
  onFreezeOpen: () => void;
  busy: boolean;
  error: boolean;
  onRetry: () => void;
  onAction?: (a: TriageAction) => void;
  onCashout?: () => void;
  onEvidence?: (kind: "html" | "json") => void;
}) {
  const [confirmFreeze, setConfirmFreeze] = useState(false);
  const freezeCount = Math.max(1, freezeTargets.length);
  const linked = freezeTargets.filter((t) => t !== accountId);
  const [auditOpen, setAuditOpen] = useState(true);
  const src = alert ?? report;
  const f: Features | undefined = alert?.features ?? report?.features;
  const reasons: Reason[] = src?.reasons ?? [];
  const holdMs = alert?.hold_until ? new Date(alert.hold_until).getTime() - now : 0;
  const holdActive = holdMs > 0 && (alert?.status === "HELD" || alert?.status === "ESCALATED");

  const metrics = useMemo(() => {
    if (!f) return [];
    return [
      { k: "pt", label: "Pass-through", value: `${Math.round(f.pass_through_ratio * 100)}%`, sub: `${inr(f.outflow_15m)} of ${inr(f.inflow_15m)}`, hot: f.pass_through_ratio >= 0.8 && f.inflow_15m >= 10000 },
      { k: "dwell", label: "Dwell time", value: f.dwell_minutes == null ? "—" : `${f.dwell_minutes.toFixed(1)}m`, sub: "median in → out", hot: f.dwell_minutes != null && f.dwell_minutes < 10 },
      { k: "fan", label: "Fan-in / out", value: `${f.fan_in_15m} / ${f.fan_out_15m}`, sub: "distinct, 15 min", hot: f.fan_in_15m >= 5 || f.fan_out_15m >= 4 },
      { k: "payees", label: "New payees", value: String(f.new_beneficiary_count_15m), sub: `${f.micro_split_count_15m} micro-splits`, hot: f.new_beneficiary_count_15m >= 4 },
      { k: "device", label: "Shared devices", value: String(f.shared_device_count), sub: "other accounts", hot: f.shared_device_count >= 2 },
      {
        k: "dormancy",
        label: "Dormancy / KYC",
        value: f.is_dormant ? `${f.dormant_days}d` : f.is_new ? `New ${f.account_age_days}d` : "Active",
        sub: `${f.kyc_level} KYC`,
        hot: f.is_dormant || f.is_new,
      },
    ];
  }, [f]);

  const tierColor = src ? TIER_COLOR[src.tier] : "#64748B";
  return (
    <section className="flex min-h-0 flex-col border-l border-line bg-panel" data-testid="risk-panel">
      <PanelTitle
        title="Risk & Triage"
        right={
          alert && (
            <div className="flex items-center gap-1">
              <button data-testid="evidence-html-button" onClick={() => onEvidence?.("html")} title="Download printable STR evidence packet" className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium text-mute shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-[color,background-color,transform] duration-150 ease-out hover:bg-elev hover:text-ink active:scale-[0.98]">
                <Download className="size-3.5" /> Evidence
              </button>
              <button data-testid="evidence-json-button" onClick={() => onEvidence?.("json")} title="Download raw JSON" aria-label="Download evidence as JSON" className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium text-faint transition-[color,background-color,transform] duration-150 ease-out hover:bg-elev hover:text-ink active:scale-[0.98]">
                <FileJson className="size-3.5" /> JSON
              </button>
            </div>
          )
        }
      />
      {accountId && error && src && (
        <div role="alert" className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-md bg-[#F59E0B]/[0.08] px-3 py-2 text-[12px] text-[#FBBF24] shadow-[inset_0_0_0_1px_rgba(245,158,11,0.25)]" data-testid="risk-panel-stale-warning">
          <span>Refresh failed. Showing last loaded details.</span>
          <button data-testid="risk-panel-stale-retry-button" onClick={onRetry} className="rounded-md bg-elev px-2.5 py-1 text-[11.5px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-colors duration-150 hover:bg-elev-hover active:scale-[0.98]">Retry</button>
        </div>
      )}
      {accountId && error && !src ? (
        <div role="alert" className="m-4 flex items-center justify-between gap-3 rounded-lg bg-[#F43F5E]/[0.07] p-3 text-[12.5px] text-ink shadow-[inset_0_0_0_1px_rgba(244,63,94,0.25)]" data-testid="risk-panel-error">
          Couldn't load this account's risk details.
          <button data-testid="risk-panel-retry-button" onClick={onRetry} className="rounded-md bg-elev px-2.5 py-1 text-[11.5px] font-medium shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-colors duration-150 hover:bg-elev-hover active:scale-[0.98]">Retry</button>
        </div>
      ) : !accountId || !src ? (
        <div className="flex flex-1 items-center justify-center px-10 text-center text-[13px] leading-relaxed text-faint" data-testid="risk-panel-empty">
          {accountId ? (
            <div className="w-full space-y-3" data-testid="risk-panel-skeleton">
              <div className="h-24 animate-pulse rounded-lg bg-elev" />
              <div className="h-10 animate-pulse rounded-md bg-elev" />
              <div className="h-10 animate-pulse rounded-md bg-elev" />
            </div>
          ) : "Risk evidence and triage actions appear here once an alert is selected."}
        </div>
      ) : (
        <div className="mt-scroll min-h-0 flex-1 overflow-y-auto" key={accountId}>
          <div className="mt-fade-up flex items-center gap-4 px-4 pt-4 pb-3">
            <Gauge score={src.score} tier={src.tier} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[16px] font-semibold tracking-display text-ink" data-testid="risk-holder-name">{alert?.holder_name ?? name ?? ""}</div>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[12px]">
                <span className="text-mute" data-testid="risk-account-id">{accountId}</span>
                {alert?.upi_id && <span className="truncate text-faint">{alert.upi_id}</span>}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusDot testId="risk-tier-badge" color={tierColor} label={sentence(src.tier)} className="font-semibold" />
                {alert ? <StatusDot testId="risk-status-badge" color={STATUS_COLOR[alert.status]} label={sentence(alert.status)} /> : <StatusDot color="#64748B" label="No alert" />}
              </div>
            </div>
          </div>
          <p className="px-4 pb-4 text-[12.5px] leading-relaxed text-mute" data-testid="risk-summary">{src.summary}</p>

          {holdActive && (
            <div data-testid="hold-countdown" className="mx-4 mb-4 flex items-center gap-2 rounded-md bg-[#F59E0B]/[0.08] px-3 py-2 text-[12px] text-[#FBBF24] shadow-[inset_0_0_0_1px_rgba(245,158,11,0.22)]">
              <Hourglass className="size-3.5 shrink-0" />
              <span>
                Outbound hold <span className="font-mono font-semibold tabular-nums">{countdown(holdMs)}</span> remaining · inbound unaffected
              </span>
            </div>
          )}

          <div className="border-t border-line px-4 py-4">
            <SectionLabel right={reasons.length > 0 && <span className="font-mono text-[11px] text-faint tabular-nums">{reasons.reduce((a, r) => a + r.points, 0)} pts</span>}>Why flagged</SectionLabel>
            {reasons.length === 0 ? (
              <div className="rounded-md px-3 py-3 text-[12.5px] text-faint shadow-[inset_0_0_0_1px_var(--border-hairline)]">No risk signals fired for this account.</div>
            ) : (
              <ul className="space-y-1" data-testid="reason-list">
                {reasons.map((r, i) => (
                  <li key={r.signal} data-testid={`reason-${r.signal}`} className="mt-fade-up relative flex items-start gap-3 rounded-md py-1.5 pr-1 pl-3.5" style={{ animationDelay: `${i * 35}ms` }}>
                    <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[2px] rounded-full" style={{ background: r.points >= 20 ? "#F43F5E" : r.points >= 10 ? "#F59E0B" : "#475569" }} />
                    <span className="flex-1 text-[12.5px] leading-relaxed text-ink/90">{r.text}</span>
                    <span className="mt-0.5 shrink-0 rounded-[5px] bg-white/[0.04] px-1.5 py-px font-mono text-[11px] font-medium text-mute tabular-nums shadow-[inset_0_0_0_1px_var(--border-hairline)]">+{r.points}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {f && (
            <div className="border-t border-line px-4 py-4">
              <SectionLabel>Key signals</SectionLabel>
              <div className="grid grid-cols-3 overflow-hidden rounded-lg bg-line shadow-[0_0_0_1px_var(--border-hairline)] [gap:1px]">
                {metrics.map((m) => (
                  <Metric key={m.k} testId={`signal-metric-${m.k}`} label={m.label} value={m.value} sub={m.sub} hot={m.hot} />
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-line px-4 py-4">
            <SectionLabel>Graduated triage</SectionLabel>
            {!alert ? (
              <div className="rounded-md px-3 py-2.5 text-[12px] text-faint shadow-[inset_0_0_0_1px_var(--border-hairline)]">Triage actions apply to alerted accounts.</div>
            ) : (
              <div className="space-y-1.5">
                <div className="grid grid-cols-4 gap-1.5">
                  {ACTIONS.map((a) => (
                    <button key={a.key} data-testid={`triage-${a.key}-button`} title={a.tip} disabled={busy} onClick={() => onAction?.(a.key)} className={quiet}>
                      <a.icon className="size-3.5 shrink-0" style={{ color: a.color }} />
                      <span className="truncate">{a.label}</span>
                    </button>
                  ))}
                </div>
                <button
                  data-testid={`triage-${FREEZE.key}-button`}
                  title={FREEZE.tip}
                  disabled={busy}
                  onClick={() => (onFreezeOpen(), setConfirmFreeze(true))}
                  className="flex h-9 w-full items-center justify-center gap-2 rounded-md bg-gradient-to-b from-[#7C3AED] to-[#6D28D9] text-[12.5px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_0_1px_rgba(167,139,250,0.35),0_8px_20px_-10px_rgba(124,58,237,0.8)] transition-[filter,transform,opacity] duration-150 ease-out hover:brightness-110 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
                >
                  <Lock className="size-3.5" /> {FREEZE.label}
                </button>
              </div>
            )}
            {(accountStatus === "held" || accountStatus === "frozen") && (
              <button
                data-testid="test-cashout-button"
                disabled={busy}
                onClick={onCashout}
                className="mt-2 flex h-9 w-full items-center justify-between gap-2 rounded-md bg-[#10B981]/[0.08] px-3 text-[12.5px] font-semibold text-[#34D399] shadow-[inset_0_0_0_1px_rgba(16,185,129,0.3)] transition-[background-color,transform] duration-150 ease-out hover:bg-[#10B981]/[0.14] active:scale-[0.98] disabled:opacity-50"
              >
                <span className="flex items-center gap-2"><ShieldCheck className="size-4" /> Test Outbound Cash-Out</span>
                <span className="text-[11px] font-medium text-[#10B981]/80">{accountStatus === "frozen" ? "Frozen" : "Held"} · debits blocked</span>
              </button>
            )}
          </div>

          {alert && (
            <div className="border-t border-line" data-testid="audit-trail">
              <button
                data-testid="audit-trail-toggle"
                aria-expanded={auditOpen}
                onClick={() => setAuditOpen((o) => !o)}
                className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-mute transition-colors duration-150 ease-out hover:text-ink"
              >
                <span>Audit trail <span className="ml-1 font-mono text-faint tabular-nums">{alert.actions.length}</span></span>
                {auditOpen ? <ChevronUp className="size-3.5 text-faint" /> : <ChevronDown className="size-3.5 text-faint" />}
              </button>
              {auditOpen && (
                <ol className="relative mx-4 mb-4 border-l border-line-subtle">
                  {alert.actions.map((x, i) => {
                    const dot = x.actor === "auto" ? "#38BDF8" : "#A78BFA";
                    return (
                      <li key={`${x.at}-${i}`} className="relative pb-3 pl-4 last:pb-0" data-testid="audit-entry">
                        <span aria-hidden className="absolute top-[5px] -left-[4.5px] size-2 rounded-full ring-[3px] ring-panel" style={{ background: dot }} />
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[12px] font-medium text-ink">{sentence(x.action)}</span>
                          <span className="shrink-0 font-mono text-[11px] text-faint tabular-nums">{clock(x.at)}</span>
                        </div>
                        <div className="text-[11px] text-faint">{x.actor === "auto" ? "Engine" : "Investigator"}</div>
                        {x.note && <div className="mt-0.5 text-[12px] leading-relaxed text-mute">{x.note}</div>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          )}
        </div>
      )}

      <Dialog open={confirmFreeze} onOpenChange={setConfirmFreeze}>
        <DialogContent className="border-0" data-testid="freeze-confirm-dialog">
          <DialogHeader>
            <DialogTitle className="tracking-display">Freeze this mule ring?</DialogTitle>
            <DialogDescription className="leading-relaxed text-mute">
              <span className="font-mono text-ink">{accountId}</span> and {linked.length} linked ring account{linked.length === 1 ? "" : "s"} (connected within 2 hops by simulated transfers and flagged, under an open alert or on the same device) will be frozen. All outbound debits are blocked until an investigator releases them.
            </DialogDescription>
            {linked.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1" data-testid="freeze-target-list">
                {linked.map((t) => (
                  <span key={t} className="rounded-[5px] bg-[#A78BFA]/10 px-1.5 py-0.5 font-mono text-[11px] text-[#C4B5FD] shadow-[inset_0_0_0_1px_rgba(167,139,250,0.3)]">{t}</span>
                ))}
              </div>
            )}
          </DialogHeader>
          <DialogFooter className="border-line bg-transparent">
            <DialogClose render={<Button variant="outline" className="h-8 border-0 bg-transparent shadow-[inset_0_0_0_1px_var(--border-subtle)]" data-testid="freeze-cancel-button" />}>Cancel</DialogClose>
            <Button data-testid="freeze-confirm-button" disabled={freezeLoading || freezeTargets.length === 0} className="h-8 bg-[#7C3AED] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-[#8B5CF6]" onClick={() => { setConfirmFreeze(false); onAction?.("freeze_ring"); }}>
              <Lock className="size-3.5" /> Freeze <span className="tabular-nums">{freezeCount}</span> account{freezeCount === 1 ? "" : "s"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
