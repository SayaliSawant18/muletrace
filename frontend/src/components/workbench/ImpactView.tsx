import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Sparkles } from "lucide-react";
import type { Metrics } from "@/lib/types";
import { inr } from "@/lib/format";

const GRID = { stroke: "rgba(255,255,255,0.06)", strokeDasharray: "3 4", vertical: false } as const;
const axis = { stroke: "#64748B", fontSize: 11, tickLine: false, axisLine: false, tick: { fill: "#64748B" } } as const;
const MT = "#38BDF8";
const STATIC = "#475569";

/** Frosted dark-glass tooltip shared by every chart. */
type TipEntry = { name?: string | number; value?: number | string; color?: string; payload?: { color?: string } };
type TipProps = { active?: boolean; payload?: readonly TipEntry[]; label?: string | number; unit?: string; labelFmt?: (l: string) => string };

function GlassTip({ active, payload, label, unit, labelFmt }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg px-3 py-2 text-[12px]" style={{ background: "rgba(12,18,32,0.94)", border: "1px solid rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", boxShadow: "0 12px 32px -12px rgba(0,0,0,0.7)" }}>
      {label !== undefined && <div className="mb-1 text-[11px] text-faint">{labelFmt ? labelFmt(String(label)) : label}</div>}
      {payload.map((p) => (
        <div key={String(p.name)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-mute">
            <span className="size-1.5 rounded-full" style={{ background: p.payload?.color ?? p.color }} />
            {p.name}
          </span>
          <span className="font-mono font-medium text-ink tabular-nums">
            {typeof p.value === "number" ? (unit ? `${p.value.toFixed(2)} ${unit}` : p.value) : p.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function Card({ title, right, children, className = "", testId }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string; testId?: string }) {
  return (
    <div data-testid={testId} className={`flex min-h-0 flex-col rounded-xl bg-panel p-5 shadow-[0_0_0_1px_var(--border-hairline),var(--specular)] ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        {right}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

function Big({ label, value, sub, color, testId }: { label: string; value: React.ReactNode; sub: string; color?: string; testId: string }) {
  return (
    <div className="rounded-xl bg-panel px-5 py-4 shadow-[0_0_0_1px_var(--border-hairline),var(--specular)]" data-testid={testId}>
      <div className="text-xs font-medium text-mute">{label}</div>
      <div className="mt-2 font-mono text-[28px] leading-none font-semibold tracking-display tabular-nums" style={{ color: color ?? "#F1F5F9" }}>{value}</div>
      <div className="mt-2 truncate text-[12px] text-faint">{sub}</div>
    </div>
  );
}

/** "3 vs 0": tabular figures with a quiet sans "vs" so the comparison reads at a glance. */
function Versus({ a, b }: { a: number; b: number }) {
  return (
    <>
      {a}
      <span className="mx-2 align-middle font-sans text-[15px] font-medium tracking-normal text-faint">vs</span>
      <span className="text-faint">{b}</span>
    </>
  );
}

function LegendDots({ items }: { items: [string, string][] }) {
  return (
    <div className="flex items-center gap-4">
      {items.map(([l, c]) => (
        <span key={l} className="flex items-center gap-1.5 text-[11.5px] text-mute">
          <span className="size-2 rounded-[3px]" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

export default function ImpactView({ m }: { m?: Metrics }) {
  if (!m) {
    return (
      <div className="grid flex-1 grid-cols-4 gap-4 p-5" data-testid="impact-loading">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-panel" />)}
      </div>
    );
  }
  const mt = m.comparison.muletrace;
  const st = m.comparison.static_rule;
  const bars = [
    { name: "Rings detected", MuleTrace: mt.rings_detected, "Static ₹50k rule": st.rings_detected },
    { name: "Mules flagged", MuleTrace: mt.mule_accounts_flagged, "Static ₹50k rule": st.mule_accounts_flagged },
    { name: "False positives", MuleTrace: mt.false_positives, "Static ₹50k rule": st.false_positives },
  ];
  const tiers = [
    { name: "Escalate", value: m.alerts_by_tier.ESCALATE ?? 0, color: "#F43F5E" },
    { name: "Hold", value: m.alerts_by_tier.HOLD ?? 0, color: "#F59E0B" },
    { name: "Monitor", value: m.alerts_by_tier.MONITOR ?? 0, color: "#38BDF8" },
  ];
  const tierSlices = tiers.filter((t) => t.value > 0); // zero slices + padding render as a broken arc
  const totalAlerts = tiers.reduce((s, t) => s + t.value, 0);

  return (
    <div className="mt-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-canvas p-5" data-testid="impact-view">
      <div className="grid shrink-0 grid-cols-4 gap-4">
        <Big testId="impact-money-protected" label="Money protected" value={inr(m.money_protected)} sub="Outbound cash-outs blocked before exit" color="#10B981" />
        <Big testId="impact-rings" label="Rings caught" value={<Versus a={mt.rings_detected} b={st.rings_detected} />} sub={`MuleTrace vs static rule · ${m.rings_simulated} simulated`} />
        <Big testId="impact-false-positives" label="False positives" value={<Versus a={mt.false_positives} b={st.false_positives} />} sub="Benign accounts flagged · lower is better" color="#38BDF8" />
        <Big
          testId="impact-latency"
          label="Scoring latency"
          value={`${m.avg_latency_ms.toFixed(2)} ms`}
          sub={`p95 ${m.p95_latency_ms.toFixed(2)} ms · ${m.events_processed.toLocaleString("en-IN")} events scored`}
          color={m.p95_latency_ms < 50 ? "#F1F5F9" : "#F43F5E"}
        />
      </div>

      <div className="grid min-h-[260px] flex-1 grid-cols-[1.25fr_0.9fr] gap-4">
        <Card title="MuleTrace vs static ₹50,000 rule" testId="chart-comparison" right={<LegendDots items={[["MuleTrace", MT], ["Static ₹50k rule", STATIC]]} />}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars} barGap={6} barCategoryGap="28%" margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
              <defs>
                <linearGradient id="bar-mt" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7DD3FC" />
                  <stop offset="100%" stopColor={MT} stopOpacity={0.75} />
                </linearGradient>
              </defs>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="name" {...axis} dy={6} />
              <YAxis allowDecimals={false} {...axis} />
              <Tooltip content={<GlassTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
              <Bar dataKey="MuleTrace" fill="url(#bar-mt)" radius={[6, 6, 0, 0]} maxBarSize={56} />
              <Bar dataKey="Static ₹50k rule" fill={STATIC} radius={[6, 6, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Alerts by tier" testId="chart-tiers" right={totalAlerts > 0 && <LegendDots items={tiers.map((t) => [t.name, t.color] as [string, string])} />}>
          {totalAlerts === 0 ? (
            <div className="flex h-full items-center justify-center text-[12.5px] text-faint">No alerts yet. Simulate a ring to populate.</div>
          ) : (
            <div className="relative h-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={tierSlices} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="84%" startAngle={90} endAngle={-270} paddingAngle={tierSlices.length > 1 ? 2.5 : 0} cornerRadius={tierSlices.length > 1 ? 4 : 0} stroke="none" isAnimationActive={false}>
                    {tierSlices.map((t) => <Cell key={t.name} fill={t.color} />)}
                  </Pie>
                  <Tooltip content={<GlassTip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" data-testid="tier-donut-total">
                <span className="font-mono text-[30px] leading-none font-semibold tracking-display text-ink tabular-nums">{totalAlerts}</span>
                <span className="mt-1 text-[11.5px] text-faint">alerts</span>
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="grid min-h-[220px] flex-1 grid-cols-[1.25fr_0.9fr] gap-4">
        <Card title="Real-time scoring latency" testId="chart-latency" right={<span className="text-[11.5px] text-faint">ms per event · last 30</span>}>
          {m.latency_history.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[12.5px] text-faint" data-testid="latency-empty">Start the live stream or simulate a ring to see per-event latency.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={m.latency_history} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="lat" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={MT} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={MT} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="index" {...axis} interval="preserveStartEnd" minTickGap={28} />
                <YAxis {...axis} domain={[0, (max: number) => Math.max(60, Math.ceil(max))]} />
                <Tooltip content={<GlassTip unit="ms" labelFmt={(l) => `Event #${l}`} />} cursor={{ stroke: "rgba(255,255,255,0.12)" }} />
                <ReferenceLine y={50} stroke="#10B981" strokeOpacity={0.7} strokeDasharray="4 4" label={{ value: "50 ms SLA", fill: "#34D399", fontSize: 11, position: "insideTopRight" }} />
                <Area type="monotone" dataKey="latency_ms" name="Latency" stroke={MT} strokeWidth={1.75} fill="url(#lat)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="Why merchants and salaries stay unflagged" testId="callout-false-positive">
          <div className="space-y-3 text-[12.5px] leading-relaxed text-mute">
            <p className="flex gap-2.5"><Sparkles className="mt-1 size-3.5 shrink-0 text-[#10B981]" /><span>A kirana store receiving 20 small UPI payments only scores fan-in (+10). The money <em className="text-ink not-italic">stays</em>, so there is no pass-through, dwell or payee burst.</span></p>
            <p className="flex gap-2.5"><Sparkles className="mt-1 size-3.5 shrink-0 text-[#10B981]" /><span>A <span className="font-mono text-ink">₹65,000</span> salary credit that isn't forwarded within minutes scores 0, while the static ₹50k rule flags both employer and employee.</span></p>
            <p className="flex gap-2.5"><Sparkles className="mt-1 size-3.5 shrink-0 text-[#10B981]" /><span>Dormancy and new-account points only count alongside a behavioural signal, and graduated tiers mean Monitor never touches the customer.</span></p>
          </div>
        </Card>
      </div>
    </div>
  );
}
