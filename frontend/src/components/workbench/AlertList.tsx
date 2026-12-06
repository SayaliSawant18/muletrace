import { useEffect, useRef, useState } from "react";
import { Inbox } from "lucide-react";
import type { AlertView } from "@/lib/types";
import { STATUS_COLOR, TIER_COLOR, relTime, sentence } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PanelTitle, StatusDot } from "./primitives";

type Filter = "all" | "ESCALATE" | "HOLD" | "MONITOR" | "resolved";
const RESOLVED = new Set(["FROZEN", "CLEARED"]);

const match = (a: AlertView, f: Filter) =>
  f === "all" ? true : f === "resolved" ? RESOLVED.has(a.status) : a.tier === f && !RESOLVED.has(a.status);

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ESCALATE", label: "Escalate" },
  { key: "HOLD", label: "Hold" },
  { key: "MONITOR", label: "Monitor" },
  { key: "resolved", label: "Resolved" },
];

/** Rail color follows the case outcome first (frozen / cleared), then the risk tier. */
const railColor = (a: AlertView) => (RESOLVED.has(a.status) ? STATUS_COLOR[a.status] : TIER_COLOR[a.tier]);

export default function AlertList({
  alerts,
  loading,
  selectedAlertId,
  onSelect,
  now,
}: {
  alerts: AlertView[];
  loading: boolean;
  selectedAlertId: string | null;
  onSelect: (a: AlertView) => void;
  now: number;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  // briefly highlight alerts that arrive after the first load
  useEffect(() => {
    const ids = alerts.map((a) => a.alert_id);
    if (seen.current === null) {
      if (!loading) seen.current = new Set(ids);
      return;
    }
    const added = ids.filter((id) => !seen.current!.has(id));
    if (!added.length) {
      if (!ids.length) seen.current = new Set();
      return;
    }
    added.forEach((id) => seen.current!.add(id));
    setFresh(new Set(added));
    const t = setTimeout(() => setFresh(new Set()), 2000);
    return () => clearTimeout(t);
  }, [alerts, loading]);

  const shown = alerts.filter((a) => match(a, filter));

  return (
    <section className="flex min-h-0 flex-col border-r border-line bg-panel" data-testid="alert-list-panel">
      <PanelTitle
        title="Active Alerts"
        right={<span className="font-mono text-[11px] text-faint tabular-nums">{alerts.length}</span>}
      />
      <div className="flex shrink-0 gap-0.5 border-b border-line px-3 py-2" role="tablist" aria-label="Filter alerts">
        {FILTERS.map((f) => {
          const n = alerts.filter((a) => match(a, f.key)).length;
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={active}
              data-testid={`alert-filter-${f.key}`}
              onClick={() => setFilter(f.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium transition-colors duration-150 ease-out active:scale-[0.98]",
                active ? "bg-elev text-ink shadow-[inset_0_0_0_1px_var(--border-hairline)]" : "text-faint hover:text-mute",
              )}
            >
              {f.label}
              <span className="font-mono text-[10.5px] text-faint tabular-nums">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-scroll min-h-0 flex-1 overflow-y-auto" data-testid="alert-list">
        {shown.length === 0 ? (
          <div data-testid="alert-list-empty" className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
            <div className="flex size-10 items-center justify-center rounded-full bg-elev shadow-[inset_0_0_0_1px_var(--border-hairline)]">
              <Inbox className="size-4 text-faint" />
            </div>
            <p className="max-w-[220px] text-[12.5px] leading-relaxed text-faint">
              {alerts.length === 0 ? "No active alerts. Simulate a mule ring or start the live stream." : "No alerts in this view."}
            </p>
          </div>
        ) : (
          shown.map((a) => {
            const sel = a.alert_id === selectedAlertId;
            const rail = railColor(a);
            const tc = TIER_COLOR[a.tier];
            return (
              <button
                key={a.alert_id}
                data-testid={`alert-card-${a.account_id}`}
                aria-current={sel || undefined}
                onClick={() => onSelect(a)}
                className={cn(
                  "group relative block w-full border-b border-line py-3 pr-4 pl-5 text-left transition-colors duration-150 ease-out",
                  sel ? "bg-[var(--bg-selected)]" : "hover:bg-white/[0.025]",
                  fresh.has(a.alert_id) && "mt-arrive",
                )}
              >
                <span
                  aria-hidden
                  className={cn("absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full transition-opacity duration-150", sel ? "opacity-100" : "opacity-60 group-hover:opacity-90")}
                  style={{ background: rail, boxShadow: sel ? `0 0 12px ${rail}66` : undefined }}
                />
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="shrink-0 font-mono text-[12.5px] font-medium text-ink">{a.account_id}</span>
                    <span className="truncate text-[12.5px] text-faint">{a.holder_name ?? "Unknown"}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <StatusDot color={STATUS_COLOR[a.status]} label={sentence(a.status)} />
                    <span data-testid={`alert-score-${a.account_id}`} className="w-7 text-right font-mono text-[15px] font-semibold tracking-display tabular-nums" style={{ color: tc }}>
                      {a.score}
                    </span>
                  </div>
                </div>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <span className="truncate text-[11.5px] text-mute">{a.patterns.length ? a.patterns.join(" · ") : sentence(a.tier)}</span>
                  <span className="shrink-0 font-mono text-[10.5px] text-faint tabular-nums">{relTime(a.updated_at, now)}</span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
