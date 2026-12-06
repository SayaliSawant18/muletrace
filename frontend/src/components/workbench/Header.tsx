import { Activity, Gauge, Radar, ShieldAlert } from "lucide-react";
import type { Metrics, StreamStatus } from "@/lib/types";
import { MuleTraceMark } from "./primitives";

function Kpi({ icon, label, value, testId, dot }: { icon: React.ReactNode; label: string; value: string; testId: string; dot?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-line bg-panel px-3 py-1.5">
      <span className="text-mute">{icon}</span>
      <span className="text-[10px] tracking-[0.12em] text-mute uppercase">{label}</span>
      {dot && <span className="size-1.5 rounded-full" style={{ background: dot }} />}
      <span data-testid={testId} className="font-mono text-[13px] font-semibold text-ink tabular-nums">
        {value}
      </span>
    </div>
  );
}

export default function Header({ metrics, stream }: { metrics?: Metrics; stream?: StreamStatus }) {
  const lat = metrics?.avg_latency_ms ?? 0;
  const live = !!stream?.running;
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-[#0B1120] px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <MuleTraceMark className="size-8 shrink-0" />
        <div className="min-w-0 leading-tight">
          <div data-testid="app-title" className="text-[15px] font-semibold tracking-tight text-ink">
            MuleTrace
          </div>
          <div className="truncate text-[11px] text-mute">Follow the money, not just the transaction</div>
        </div>
      </div>

      <div className="hidden items-center gap-2 lg:flex">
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
      </div>

      <div
        data-testid="stream-status-pill"
        className="flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold tracking-wider"
        style={live ? { borderColor: "#22C55E66", color: "#22C55E", background: "#22C55E12" } : { borderColor: "#1F2D4A", color: "#8A99B5" }}
      >
        <span className={`size-2 rounded-full ${live ? "mt-live-dot bg-[#22C55E]" : "bg-[#64748B]"}`} />
        {live ? "STREAM LIVE" : "STREAM PAUSED"}
      </div>
    </header>
  );
}
