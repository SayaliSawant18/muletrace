import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Gauge, IndianRupee, Radar, ShieldCheck, Sparkles } from "lucide-react";
import type { Metrics } from "@/lib/types";
import { inr } from "@/lib/format";

const tip = { contentStyle: { background: "#152038", border: "1px solid #1F2D4A", borderRadius: 6, fontSize: 12 }, labelStyle: { color: "#8A99B5" } };
const axis = { stroke: "#8A99B5", fontSize: 11, tickLine: false, axisLine: { stroke: "#1F2D4A" } };

function Card({ title, children, className = "", testId }: { title: string; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <div data-testid={testId} className={`flex min-h-0 flex-col rounded-lg border border-line bg-panel p-4 ${className}`}>
      <div className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-mute uppercase">{title}</div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

function Big({ icon, label, value, sub, color, testId }: { icon: React.ReactNode; label: string; value: string; sub: string; color: string; testId: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-4" data-testid={testId}>
      <div className="flex items-center gap-2 text-[11px] tracking-[0.12em] text-mute uppercase">
        <span style={{ color }}>{icon}</span>
        {label}
      </div>
      <div className="mt-2 font-mono text-[26px] leading-none font-bold" style={{ color }}>{value}</div>
      <div className="mt-1.5 text-[11px] text-mute">{sub}</div>
    </div>
  );
}

export default function ImpactView({ m }: { m?: Metrics }) {
  if (!m) {
    return (
      <div className="grid flex-1 grid-cols-4 gap-3 p-4" data-testid="impact-loading">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-panel" />)}
      </div>
    );
  }
  const mt = m.comparison.muletrace;
  const st = m.comparison.static_rule;
  const bars = [
    { name: "Rings Detected", MuleTrace: mt.rings_detected, "Static ₹50k Rule": st.rings_detected },
    { name: "Mules Flagged", MuleTrace: mt.mule_accounts_flagged, "Static ₹50k Rule": st.mule_accounts_flagged },
    { name: "False Positives", MuleTrace: mt.false_positives, "Static ₹50k Rule": st.false_positives },
  ];
  const tiers = [
    { name: "ESCALATE", value: m.alerts_by_tier.ESCALATE ?? 0, color: "#EF4444" },
    { name: "HOLD", value: m.alerts_by_tier.HOLD ?? 0, color: "#F59E0B" },
    { name: "MONITOR", value: m.alerts_by_tier.MONITOR ?? 0, color: "#3B82F6" },
  ];
  const tierSlices = tiers.filter((t) => t.value > 0); // zero slices + padding render as a broken arc
  const totalAlerts = tiers.reduce((s, t) => s + t.value, 0);

  return (
    <div className="mt-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4" data-testid="impact-view">
      <div className="grid shrink-0 grid-cols-4 gap-3">
        <Big testId="impact-money-protected" icon={<IndianRupee className="size-3.5" />} label="Money Protected" value={inr(m.money_protected)} sub="Outbound cash-outs blocked before exit" color="#22C55E" />
        <Big testId="impact-rings" icon={<Radar className="size-3.5" />} label="Rings Caught" value={`${mt.rings_detected} vs ${st.rings_detected}`} sub={`MuleTrace vs static rule · ${m.rings_simulated} simulated`} color="#E8EDF5" />
        <Big testId="impact-false-positives" icon={<ShieldCheck className="size-3.5" />} label="False Positives" value={`${mt.false_positives} vs ${st.false_positives}`} sub="Benign accounts flagged (lower is better)" color="#3B82F6" />
        <Big testId="impact-latency" icon={<Gauge className="size-3.5" />} label="Avg / P95 Latency" value={`${m.avg_latency_ms.toFixed(1)} / ${m.p95_latency_ms.toFixed(1)}`} sub={`ms per event · ${m.events_processed.toLocaleString("en-IN")} events scored`} color={m.p95_latency_ms < 50 ? "#22C55E" : "#EF4444"} />
      </div>

      <div className="grid min-h-[260px] flex-1 grid-cols-[1.25fr_0.9fr] gap-3">
        <Card title="MuleTrace vs Static ₹50,000 Rule" testId="chart-comparison">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars} barGap={6} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#1F2D4A" vertical={false} />
              <XAxis dataKey="name" {...axis} />
              <YAxis allowDecimals={false} {...axis} />
              <Tooltip {...tip} cursor={{ fill: "#152038" }} />
              <Legend wrapperStyle={{ fontSize: 11, color: "#8A99B5" }} />
              <Bar dataKey="MuleTrace" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Static ₹50k Rule" fill="#64748B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Alerts by Tier" testId="chart-tiers">
          {totalAlerts === 0 ? (
            <div className="flex h-full items-center justify-center text-[12px] text-mute">No alerts yet. Simulate a ring to populate.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={tierSlices} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" startAngle={90} endAngle={-270} paddingAngle={tierSlices.length > 1 ? 3 : 0} stroke="#10182B" isAnimationActive={false}>
                  {tierSlices.map((t) => <Cell key={t.name} fill={t.color} />)}
                </Pie>
                <Tooltip {...tip} itemStyle={{ color: "#E8EDF5" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <div className="grid min-h-[220px] flex-1 grid-cols-[1.25fr_0.9fr] gap-3">
        <Card title="Real-Time Scoring Latency (ms), last 30 events" testId="chart-latency">
          {m.latency_history.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[12px] text-mute" data-testid="latency-empty">Start the live stream or simulate a ring to see per-event latency.</div>
          ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={m.latency_history} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="lat" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#3B82F6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1F2D4A" vertical={false} />
              <XAxis dataKey="index" {...axis} />
              <YAxis {...axis} domain={[0, (max: number) => Math.max(60, Math.ceil(max))]} />
              <Tooltip {...tip} formatter={(v: number) => [`${v.toFixed(2)} ms`, "latency"]} labelFormatter={(l: string) => `event #${l}`} />
              <ReferenceLine y={50} stroke="#22C55E" strokeDasharray="5 4" label={{ value: "50 ms SLA Target", fill: "#22C55E", fontSize: 10, position: "insideTopRight" }} />
              <Area type="monotone" dataKey="latency_ms" stroke="#3B82F6" strokeWidth={2} fill="url(#lat)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
          )}
        </Card>
        <Card title="Why merchants & salaries stay unflagged" testId="callout-false-positive">
          <div className="space-y-2 text-[12px] leading-relaxed text-ink">
            <p className="flex gap-2"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-[#22C55E]" /><span>A kirana store receiving 20 small UPI payments only scores fan-in (+10). The money <em>stays</em>, so there is no pass-through, dwell or payee burst.</span></p>
            <p className="flex gap-2"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-[#22C55E]" /><span>A ₹65,000 salary credit that isn't forwarded within minutes scores 0, while the static ₹50k rule flags both employer and employee.</span></p>
            <p className="flex gap-2"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-[#22C55E]" /><span>Dormancy and new-account points only count alongside a behavioural signal, and graduated tiers mean MONITOR never touches the customer.</span></p>
          </div>
        </Card>
      </div>
    </div>
  );
}
