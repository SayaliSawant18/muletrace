import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import type { ForceGraphMethods, LinkObject, NodeObject } from "react-force-graph-2d";
import { Maximize2, Network } from "lucide-react";
import { STATUS_COLOR } from "@/lib/format";
import type { GraphEdge, GraphNode, Subgraph } from "@/lib/types";
import { TIER_COLOR, clock, inr } from "@/lib/format";
import { cn } from "@/lib/utils";

type GNode = NodeObject<GraphNode>;
type GLink = LinkObject<GraphNode, GraphEdge & { src: string; dst: string }>;

const nodeColor = (n: GraphNode) => (n.status === "frozen" ? STATUS_COLOR.FROZEN : TIER_COLOR[n.tier] ?? "#64748B");
const radius = (n: GraphNode) => 4 + (Math.min(100, n.score) / 100) * 7 + (n.is_focus ? 2 : 0);

/** Signature of what actually matters visually: ids, scores, tiers, statuses, edge ids. */
function signature(g?: Subgraph) {
  if (!g) return "";
  return (
    g.nodes.map((n) => `${n.id}:${n.score}:${n.tier}:${n.status}:${n.is_focus ? 1 : 0}`).join("|") +
    "#" +
    g.edges.map((e) => e.txn_id).join("|")
  );
}

type Hover = { kind: "node"; n: GraphNode } | { kind: "link"; l: GLink } | null;

export default function NetworkGraph({
  graph,
  focusName,
  focusId,
  hops,
  onHops,
  onNodeClick,
  error = false,
  onRetry,
}: {
  graph?: Subgraph;
  error?: boolean;
  onRetry?: () => void;
  focusId: string | null;
  focusName?: string | null;
  hops: 1 | 2;
  onHops: (h: 1 | 2) => void;
  onNodeClick: (id: string) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const fg = useRef<ForceGraphMethods<GNode, GLink> | undefined>(undefined);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<Hover>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const nodeCache = useRef(new Map<string, GNode>());
  const pulse = useRef(0);

  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  // Anti-jitter: rebuild graphData only when the signature changes; reuse node objects so positions persist.
  const sig = signature(graph);
  const data = useMemo(() => {
    if (!graph) return { nodes: [] as GNode[], links: [] as GLink[] };
    const cache = nodeCache.current;
    const nodes = graph.nodes.map((n) => {
      const prev = cache.get(n.id);
      const node: GNode = prev ? Object.assign(prev, n) : { ...n };
      cache.set(n.id, node);
      return node;
    });
    const links: GLink[] = graph.edges.map((e) => ({ ...e, src: e.source, dst: e.target }));
    return { nodes, links };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  // fit, but never zoom a tiny graph (1–3 nodes) into a giant blob
  const fit = () => {
    fg.current?.zoomToFit(400, 50);
    setTimeout(() => {
      const z = fg.current?.zoom();
      if (z !== undefined && z > 3) fg.current?.zoom(3, 250);
    }, 450);
  };

  // new focus -> forget positions & fit once the layout settles
  useEffect(() => {
    nodeCache.current = new Map();
    const t = setTimeout(fit, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, hops]);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      pulse.current = (pulse.current + 0.04) % (Math.PI * 2);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const maxAmt = useMemo(() => Math.max(1, ...data.links.map((l) => l.amount)), [data]);
  const suspicious = (l: GLink) => l.source_type !== "benign" || l.amount >= 10_000;

  return (
    <section className="flex min-h-0 flex-col bg-canvas" data-testid="network-panel" aria-label="Account network">
      <div
        ref={wrap}
        className="mt-graph-bg relative min-h-0 flex-1 overflow-hidden"
        data-testid="network-graph-canvas"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMouse({ x: e.clientX - r.left, y: e.clientY - r.top });
        }}
      >
        <div className="mt-glass absolute top-3 left-3 z-10 flex items-center gap-1 rounded-lg p-1 pl-3">
          <Network className="size-3.5 shrink-0 text-faint" aria-hidden />
          <span className="mr-1 pl-1 text-xs font-medium whitespace-nowrap text-mute">Account Network</span>
          {focusId && (
            <span className="mr-1 flex max-w-[260px] items-center gap-1.5 truncate border-l border-line-subtle pl-2.5 text-[12px]" data-testid="graph-focus-label">
              <span className="font-mono font-medium text-ink">{focusId}</span>
              {focusName && <span className="hidden truncate text-faint xl:inline">{focusName}</span>}
            </span>
          )}
          <div className="flex rounded-md bg-black/25 p-0.5 shadow-[inset_0_0_0_1px_var(--border-hairline)]" role="group" aria-label="Neighbourhood depth">
            {([1, 2] as const).map((h) => (
              <button
                key={h}
                data-testid={`graph-hops-${h}`}
                aria-pressed={hops === h}
                onClick={() => onHops(h)}
                className={cn(
                  "rounded-[5px] px-2 py-0.5 font-mono text-[11px] transition-colors duration-150 ease-out active:scale-[0.98]",
                  hops === h ? "bg-elev text-ink shadow-[var(--specular)]" : "text-faint hover:text-mute",
                )}
              >
                {h}-hop
              </button>
            ))}
          </div>
          <button
            data-testid="graph-fit-button"
            onClick={fit}
            aria-label="Fit graph to view"
            title="Fit graph"
            className="flex size-7 items-center justify-center rounded-md text-faint transition-colors duration-150 ease-out hover:bg-white/[0.06] hover:text-ink active:scale-[0.96]"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>

        {!focusId ? (
          <div data-testid="graph-empty-state" className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-10 text-center">
            <svg viewBox="0 0 120 80" className="h-20 w-32 opacity-80" aria-hidden>
              <g stroke="rgba(255,255,255,0.12)" strokeWidth="1.2">
                <line x1="20" y1="60" x2="60" y2="20" /><line x1="60" y1="20" x2="100" y2="58" />
                <line x1="20" y1="60" x2="100" y2="58" /><line x1="60" y1="20" x2="60" y2="70" />
              </g>
              <circle cx="60" cy="20" r="7" fill="#F43F5E" /><circle cx="20" cy="60" r="5" fill="#F59E0B" />
              <circle cx="100" cy="58" r="5" fill="#38BDF8" /><circle cx="60" cy="70" r="4" fill="#475569" />
            </svg>
            <p className="max-w-xs text-[13px] leading-relaxed text-faint">
              Select an alert or simulate a mule ring to trace a live money network.
            </p>
          </div>
        ) : (
          size.w > 0 && (
            <ForceGraph2D
              ref={fg}
              width={size.w}
              height={size.h}
              graphData={data}
              backgroundColor="rgba(0,0,0,0)"
              nodeId="id"
              linkSource="src"
              linkTarget="dst"
              cooldownTicks={120}
              nodeRelSize={1}
              nodeVal={(n: GNode) => radius(n as GraphNode) ** 2}
              linkColor={(l: GLink) => (suspicious(l) ? "rgba(244,63,94,0.62)" : "rgba(148,163,184,0.16)")}
              linkWidth={(l: GLink) => 0.5 + (l.amount / maxAmt) * 2.2}
              linkDirectionalArrowLength={4.5}
              linkDirectionalArrowRelPos={0.88}
              linkDirectionalArrowColor={(l: GLink) => (suspicious(l) ? "#FB7185" : "rgba(148,163,184,0.38)")}
              linkDirectionalParticles={2}
              linkDirectionalParticleWidth={(l: GLink) => (suspicious(l) ? 2.4 : 1.2)}
              linkDirectionalParticleColor={(l: GLink) => (suspicious(l) ? "#FECDD3" : "#94A3B8")}
              linkDirectionalParticleSpeed={0.006}
              onNodeHover={(n: GNode | null) => setHover(n ? { kind: "node", n: n as GraphNode } : null)}
              onLinkHover={(l: GLink | null) => setHover(l ? { kind: "link", l } : null)}
              onNodeClick={(n: GNode) => onNodeClick(String(n.id))}
              nodeCanvasObject={(raw: GNode, ctx: CanvasRenderingContext2D, scale: number) => {
                const n = raw as GraphNode & { x: number; y: number };
                if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return; // not laid out yet (gradients reject NaN)
                const r = radius(n);
                const c = nodeColor(n);
                const hot = n.score >= 40 || n.status === "frozen";
                // layered halo: soft colored glow for risky nodes, breathing ring + crisp ring on the focus
                if (hot) {
                  const g = ctx.createRadialGradient(n.x, n.y, r * 0.6, n.x, n.y, r * 2.6);
                  g.addColorStop(0, `${c}55`);
                  g.addColorStop(1, `${c}00`);
                  ctx.beginPath();
                  ctx.arc(n.x, n.y, r * 2.6, 0, Math.PI * 2);
                  ctx.fillStyle = g;
                  ctx.fill();
                }
                if (n.is_focus) {
                  const p = (Math.sin(pulse.current) + 1) / 2;
                  ctx.beginPath();
                  ctx.arc(n.x, n.y, r + 4.5 + p * 4.5, 0, Math.PI * 2);
                  ctx.strokeStyle = `rgba(241,245,249,${0.12 + 0.3 * (1 - p)})`;
                  ctx.lineWidth = 1 / scale + 0.5;
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.arc(n.x, n.y, r + 2.4, 0, Math.PI * 2);
                  ctx.strokeStyle = "rgba(241,245,249,0.92)";
                  ctx.lineWidth = 1.2;
                  ctx.stroke();
                }
                // matte body + bright stroke ring
                ctx.beginPath();
                ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
                const body = ctx.createRadialGradient(n.x - r * 0.35, n.y - r * 0.45, r * 0.1, n.x, n.y, r);
                body.addColorStop(0, hot ? c : "#3A4A63");
                body.addColorStop(1, hot ? `${c}CC` : "#253247");
                ctx.fillStyle = body;
                ctx.fill();
                ctx.lineWidth = Math.max(0.8, 1.1 / scale + 0.4);
                ctx.strokeStyle = hot ? "rgba(255,255,255,0.55)" : "rgba(148,163,184,0.45)";
                ctx.stroke();
                if (n.score >= 40) {
                  const fs = Math.max(3.2, r * 0.9);
                  ctx.font = `700 ${fs}px 'JetBrains Mono Variable', monospace`;
                  ctx.textAlign = "center";
                  ctx.textBaseline = "middle";
                  ctx.fillStyle = "#0B1220";
                  ctx.fillText(String(n.score), n.x, n.y + 0.4);
                }
                // pill-backed ID label so text never fights the arrows; dense graphs label only what matters
                if (!n.is_focus && !hot && data.nodes.length > 12 && scale < 4) return;
                const fs = Math.max(9.5 / scale, 2.4);
                ctx.font = `${n.is_focus ? 600 : 500} ${fs}px 'JetBrains Mono Variable', monospace`;
                const tw = ctx.measureText(n.id).width;
                const padX = fs * 0.5;
                const h = fs * 1.5;
                const ty = n.y + r + (n.is_focus ? 4.5 : 3);
                ctx.beginPath();
                ctx.roundRect(n.x - tw / 2 - padX, ty, tw + padX * 2, h, h / 2);
                ctx.fillStyle = n.is_focus ? "rgba(241,245,249,0.94)" : "rgba(7,11,20,0.82)";
                ctx.fill();
                if (!n.is_focus) {
                  ctx.lineWidth = 0.6 / scale;
                  ctx.strokeStyle = "rgba(255,255,255,0.10)";
                  ctx.stroke();
                }
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillStyle = n.is_focus ? "#070B14" : hot ? "#E2E8F0" : "#94A3B8";
                ctx.fillText(n.id, n.x, ty + h / 2 + fs * 0.04);
              }}
              nodePointerAreaPaint={(raw: GNode, color: string, ctx: CanvasRenderingContext2D) => {
                const n = raw as GraphNode & { x: number; y: number };
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(n.x, n.y, radius(n) + 3, 0, Math.PI * 2);
                ctx.fill();
              }}
            />
          )
        )}

        {focusId && error && (
          <div role="alert" className="mt-glass absolute inset-x-0 top-16 z-10 mx-auto flex w-fit items-center gap-3 rounded-lg px-3 py-2 text-[12px] text-ink" data-testid="graph-error">
            Couldn't load the network for {focusId}.
            <button data-testid="graph-retry-button" onClick={onRetry} className="rounded-md bg-elev px-2.5 py-1 text-[11.5px] font-medium shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-colors duration-150 hover:bg-elev-hover active:scale-[0.98]">Retry</button>
          </div>
        )}

        {focusId && (
          <div className="mt-glass pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3.5 rounded-full px-3.5 py-1.5" data-testid="graph-legend">
            {[
              ["Escalate", "#F43F5E"],
              ["Hold", "#F59E0B"],
              ["Monitor", "#38BDF8"],
              ["Normal", "#475569"],
              ["Frozen", "#A78BFA"],
            ].map(([l, c]) => (
              <span key={l} className="flex items-center gap-1.5 text-[11px] text-mute">
                <span className="size-1.5 rounded-full" style={{ background: c, boxShadow: `0 0 0 2.5px ${c}26` }} />
                {l}
              </span>
            ))}
            <span className="flex items-center gap-1.5 border-l border-line-subtle pl-3.5 text-[11px] text-mute">
              <span className="size-2 rounded-full ring-1 ring-ink/90" /> Focus
            </span>
          </div>
        )}

        {hover && (
          <div
            data-testid="graph-tooltip"
            className="mt-glass pointer-events-none absolute z-20 min-w-48 rounded-lg px-3 py-2.5 text-[12px]"
            style={{ left: Math.min(mouse.x + 14, size.w - 200), top: Math.min(mouse.y + 14, size.h - 110) }}
          >
            {hover.kind === "node" ? (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mono font-medium text-ink">{hover.n.id}</span>
                  <span className="font-mono text-[13px] font-semibold tabular-nums" style={{ color: nodeColor(hover.n) }}>{hover.n.score}</span>
                </div>
                <div className="text-mute">{hover.n.name}</div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-line pt-2 text-faint">
                  <span>Type</span><span className="text-ink capitalize">{hover.n.account_type}</span>
                  <span>Tier</span><span className="capitalize" style={{ color: nodeColor(hover.n) }}>{hover.n.tier.toLowerCase()}</span>
                  <span>Status</span><span className="text-ink capitalize">{hover.n.status}</span>
                </div>
              </>
            ) : (
              <>
                <div className="font-mono text-[11.5px] text-mute">
                  {hover.l.src} → {hover.l.dst}
                </div>
                <div className="mt-0.5 font-mono text-[14px] font-semibold tracking-display text-ink tabular-nums">{inr(hover.l.amount)}</div>
                <div className="mt-0.5 text-faint">
                  {clock(hover.l.timestamp)} · {hover.l.source_type === "benign" ? "benign" : "simulated ring"}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
