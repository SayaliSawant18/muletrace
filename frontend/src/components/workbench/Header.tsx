import { motion } from "motion/react";
import { BarChart3, CircleHelp, LayoutDashboard } from "lucide-react";
import type { Metrics, StreamStatus } from "@/lib/types";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MuleTraceMark } from "./primitives";

export type View = "workbench" | "impact";

function Kpi({ label, value, testId, tone }: { label: string; value: string; testId: string; tone?: string }) {
  return (
    <div className="flex shrink-0 items-baseline gap-2 px-3.5 whitespace-nowrap first:pl-0 last:pr-0 xl:px-4">
      <span className="text-[11.5px] font-medium text-faint">{label}</span>
      <span data-testid={testId} className="font-mono text-[12.5px] font-medium text-ink tabular-nums" style={tone ? { color: tone } : undefined}>
        {value}
      </span>
    </div>
  );
}

export default function Header({
  metrics,
  stream,
  onHowItWorks,
  view,
  onView,
}: {
  metrics?: Metrics;
  stream?: StreamStatus;
  onHowItWorks: () => void;
  view: View;
  onView: (v: View) => void;
}) {
  const lat = metrics?.avg_latency_ms ?? 0;
  const live = !!stream?.running;
  const protectedAmt = metrics?.money_protected ?? 0;
  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line bg-canvas px-4">
      <div className="flex shrink-0 items-center gap-2.5">
        <MuleTraceMark className="size-[26px]" />
        <span data-testid="app-title" className="text-[15px] font-semibold tracking-display text-ink">
          MuleTrace
        </span>
      </div>

      <div className="h-5 w-px shrink-0 bg-line-subtle" />

      <nav className="relative flex shrink-0 items-center rounded-lg bg-panel p-0.5 shadow-[inset_0_0_0_1px_var(--border-hairline)]" data-testid="view-switcher" aria-label="View">
        {(["workbench", "impact"] as const).map((v) => {
          const active = view === v;
          return (
            <button
              key={v}
              data-testid={`view-${v}-button`}
              aria-pressed={active}
              onClick={() => onView(v)}
              className={cn(
                "relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 ease-out active:scale-[0.98]",
                active ? "text-ink" : "text-faint hover:text-mute",
              )}
            >
              {active && (
                <motion.span
                  layoutId="view-pill"
                  className="absolute inset-0 rounded-md bg-elev shadow-[0_0_0_1px_var(--border-subtle),var(--specular)]"
                  transition={{ type: "spring", stiffness: 520, damping: 40 }}
                />
              )}
              <span className="relative flex items-center gap-1.5">
                {v === "workbench" ? <LayoutDashboard className="size-3.5" /> : <BarChart3 className="size-3.5" />}
                {v === "workbench" ? "Workbench" : "Impact & Analytics"}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mx-auto hidden min-w-0 items-center divide-x divide-white/[0.08] lg:flex" aria-label="Live metrics">
        <Kpi label="Events" value={(metrics?.events_processed ?? 0).toLocaleString("en-IN")} testId="kpi-events" />
        <Kpi label="Latency" value={`${lat.toFixed(2)} ms`} testId="kpi-latency" tone={metrics && lat >= 50 ? "#F43F5E" : undefined} />
        <Kpi label="Open" value={String(metrics?.open_alerts ?? 0)} testId="kpi-open-alerts" />
        <Kpi label="Rings" value={`${metrics?.comparison.muletrace.rings_detected ?? 0} / ${metrics?.rings_simulated ?? 0}`} testId="kpi-rings" />
        <Kpi label="Protected" value={inr(protectedAmt)} testId="kpi-protected" tone={protectedAmt ? "#10B981" : undefined} />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1 lg:ml-0">
        <button
          data-testid="how-it-works-button"
          onClick={onHowItWorks}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-mute transition-colors duration-150 ease-out hover:bg-elev hover:text-ink active:scale-[0.98]"
        >
          <CircleHelp className="size-3.5" /> How it works
        </button>
        <div
          data-testid="stream-status-pill"
          role="status"
          aria-live="polite"
          className={cn("flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap", live ? "text-[#34D399]" : "text-faint")}
        >
          <span className={cn("size-1.5 rounded-full", live ? "mt-live-dot bg-[#10B981]" : "bg-[#475569]")} />
          {live ? "Live" : "Paused"}
        </div>
      </div>
    </header>
  );
}
