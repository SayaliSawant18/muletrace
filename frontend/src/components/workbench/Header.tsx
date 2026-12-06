import { Activity, Gauge, Info, IndianRupee, Radar, ShieldAlert } from "lucide-react";
import type { Metrics, StreamStatus } from "@/lib/types";
import { inr } from "@/lib/format";
import { MuleTraceMark } from "./primitives";

function Kpi({ icon, label, value, testId, dot }: { icon: React.ReactNode; label: string; value: string; testId: string; dot?: string }) {
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-1 whitespace-nowrap 2xl:gap-1.5 2xl:px-2.5 2xl:py-1.5">
      <span className="text-mute">{icon}</span>
      <span className="text-[9.5px] tracking-[0.06em] whitespace-nowrap text-mute uppercase 2xl:text-[10px] 2xl:tracking-[0.12em]">{label}</span>
      {dot && <span className="size-1.5 rounded-full" style={{ background: dot }} />}
      <span data-testid={testId} className="font-mono text-[12px] font-semibold whitespace-nowrap text-ink tabular-nums 2xl:text-[13px]">
        {value}
      </span>
    </div>
  );
}

export default function Header({ metrics, stream, onHowItWorks }: { metrics?: Metrics; stream?: StreamStatus; onHowItWorks: () => void }) {
  const lat = metrics?.avg_latency_ms ?? 0;
  const live = !!stream?.running;
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-[#0B1120] px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <MuleTraceMark className="size-8 shrink-0" />
        <div className="min-w-0 leading-tight">
          <div data-testid="app-title" className="text-[15px] font-semibold tracking-tight text-ink">
            MuleTrace
          </div>
          <div className="hidden truncate text-[11px] text-mute 2xl:block">Follow the money, not just the transaction</div>
        </div>
      </div>

      <div className="hidden min-w-0 items-center gap-1 whitespace-nowrap lg:flex 2xl:gap-1.5">
        <Kpi icon={<Activity className="size-3.5" />} label="Events" value={(metrics?.events_processed ?? 0).toLocaleString("en-IN")} testId="kpi-events" />
        <Kpi
          icon={<Gauge className="size-3.5" />}
          label="Avg Latency"
          value={`${lat.toFixed(2)} ms`}
          testId="kpi-latency"
          dot={metrics ? (lat < 50 ? "#22C55E" : "#EF4444") : undefined}
        />
        <Kpi icon={<ShieldAlert className="size-3.5" />} label="Open Alerts" value={String(metrics?.open_alerts ?? 0)} testId="kpi-open-alerts" />
        <Kpi
          icon={<Radar className="size-3.5" />}
          label="Rings Caught"
          value={`${metrics?.comparison.muletrace.rings_detected ?? 0} / ${metrics?.rings_simulated ?? 0}`}
          testId="kpi-rings"
        />
        <Kpi icon={<IndianRupee className="size-3.5" />} label="Protected" value={inr(metrics?.money_protected ?? 0)} testId="kpi-protected" dot={metrics?.money_protected ? "#22C55E" : undefined} />
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          data-testid="how-it-works-button"
          onClick={onHowItWorks}
          className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[11px] whitespace-nowrap text-mute transition-colors duration-150 hover:text-ink"
        >
          <Info className="size-3.5" /> How It Works
        </button>
        <div
        data-testid="stream-status-pill"
        className="flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider whitespace-nowrap"
        style={live ? { borderColor: "#22C55E66", color: "#22C55E", background: "#22C55E12" } : { borderColor: "#1F2D4A", color: "#8A99B5" }}
      >
        <span className={`size-2 rounded-full ${live ? "mt-live-dot bg-[#22C55E]" : "bg-[#64748B]"}`} />
        {live ? "STREAM LIVE" : "STREAM PAUSED"}
      </div>
      </div>
    </header>
  );
}
