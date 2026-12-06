import { useEffect, useRef, useState } from "react";
import { BellRing, Inbox } from "lucide-react";
import type { AlertView } from "@/lib/types";
import { STATUS_COLOR, TIER_COLOR, relTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Chip, PanelTitle } from "./primitives";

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
        icon={<BellRing className="size-3.5" />}
        title="Active Stream Alerts"
        right={<span className="font-mono text-[11px] text-mute">{alerts.length}</span>}
      />
      <div className="flex shrink-0 gap-1 border-b border-line px-2 py-1.5">
        {FILTERS.map((f) => {
          const n = alerts.filter((a) => match(a, f.key)).length;
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              data-testid={`alert-filter-${f.key}`}
              onClick={() => setFilter(f.key)}
              className={cn(
                "flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150",
                active ? "bg-elev text-ink" : "text-mute hover:text-ink",
              )}
            >
              {f.label}
              <span className="font-mono text-[10px] opacity-70">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-scroll min-h-0 flex-1 overflow-y-auto" data-testid="alert-list">
        {shown.length === 0 ? (
          <div data-testid="alert-list-empty" className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <Inbox className="size-8 text-line" />
            <p className="text-[12px] leading-relaxed text-mute">
              {alerts.length === 0
                ? "No active alerts. Click ⚡ Simulate Mule Ring or start the live stream."
                : "No alerts in this view."}
            </p>
          </div>
        ) : (
          shown.map((a) => {
            const sel = a.alert_id === selectedAlertId;
            const tc = TIER_COLOR[a.tier];
            return (
              <button
                key={a.alert_id}
                data-testid={`alert-card-${a.account_id}`}
                onClick={() => onSelect(a)}
                className={cn(
                  "relative block w-full border-b border-line/70 py-2.5 pr-3 pl-4 text-left transition-colors duration-150",
                  sel ? "bg-elev" : "hover:bg-[#131d33]",
                  fresh.has(a.alert_id) && "mt-arrive",
                )}
              >
                <span
                  className="absolute top-0 left-0 h-full transition-[width] duration-150"
                  style={{ width: sel ? 3 : 2, background: sel ? tc : `${tc}66` }}
                />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[12px] font-semibold text-ink">{a.account_id}</div>
                    <div className="truncate text-[12px] text-mute">{a.holder_name ?? "Unknown"}</div>
                  </div>
                  <div
                    data-testid={`alert-score-${a.account_id}`}
                    className="flex size-9 shrink-0 items-center justify-center rounded-md border font-mono text-[14px] font-bold"
                    style={{ color: tc, borderColor: `${tc}66`, background: `${tc}14` }}
                  >
                    {a.score}
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <Chip color={tc} solid>
                    {a.tier}
                  </Chip>
                  <Chip color={STATUS_COLOR[a.status]}>{a.status}</Chip>
                  {a.patterns.map((p) => (
                    <Chip key={p} color="#8A99B5">
                      {p}
                    </Chip>
                  ))}
                </div>
                <div className="mt-1 font-mono text-[10px] text-mute">{relTime(a.updated_at, now)}</div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
