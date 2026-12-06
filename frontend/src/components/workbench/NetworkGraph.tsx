import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import type { ForceGraphMethods, LinkObject, NodeObject } from "react-force-graph-2d";
import { Maximize2, Network } from "lucide-react";
import type { GraphEdge, GraphNode, Subgraph } from "@/lib/types";
import { TIER_COLOR, clock, inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PanelTitle } from "./primitives";

type GNode = NodeObject<GraphNode>;
type GLink = LinkObject<GraphNode, GraphEdge & { src: string; dst: string }>;

const nodeColor = (n: GraphNode) => (n.status === "frozen" ? "#A855F7" : TIER_COLOR[n.tier] ?? "#64748B");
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
    <section className="flex min-h-0 flex-col bg-canvas" data-testid="network-panel">
      <PanelTitle
        icon={<Network className="size-3.5" />}
        title="Suspicious Account Network"
        right={
          <div className="flex items-center gap-2">
            {focusId && (
              <span className="hidden max-w-[220px] truncate text-[12px] text-ink md:inline" data-testid="graph-focus-label">
                <span className="font-mono font-semibold">{focusId}</span>
                {focusName && <span className="hidden text-mute 2xl:inline"> · {focusName}</span>}
              </span>
            )}
            <div className="flex rounded-md border border-line bg-panel p-0.5">
              {([1, 2] as const).map((h) => (
                <button
                  key={h}
                  data-testid={`graph-hops-${h}`}
                  onClick={() => onHops(h)}
                  className={cn(
                    "rounded px-2 py-0.5 font-mono text-[10px] transition-colors duration-150",
                    hops === h ? "bg-elev text-ink" : "text-mute hover:text-ink",
                  )}
                >
                  {h}-hop
                </button>
              ))}
            </div>
            <button
              data-testid="graph-fit-button"
              onClick={fit}
              className="flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-mute transition-colors duration-150 hover:text-ink"
            >
              <Maximize2 className="size-3" /> Fit Graph
            </button>
          </div>
        }
      />

      <div
        ref={wrap}
        className="mt-grid-bg relative min-h-0 flex-1 overflow-hidden"
        data-testid="network-graph-canvas"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMouse({ x: e.clientX - r.left, y: e.clientY - r.top });
        }}
      >
        {!focusId ? (
          <div data-testid="graph-empty-state" className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-10 text-center">
            <svg viewBox="0 0 120 80" className="h-20 w-32 opacity-80" aria-hidden>
              <g stroke="#1F2D4A" strokeWidth="1.5">
                <line x1="20" y1="60" x2="60" y2="20" /><line x1="60" y1="20" x2="100" y2="58" />
                <line x1="20" y1="60" x2="100" y2="58" /><line x1="60" y1="20" x2="60" y2="70" />
              </g>
              <circle cx="60" cy="20" r="7" fill="#EF4444" /><circle cx="20" cy="60" r="5" fill="#F59E0B" />
              <circle cx="100" cy="58" r="5" fill="#3B82F6" /><circle cx="60" cy="70" r="4" fill="#64748B" />
            </svg>
            <p className="max-w-xs text-[12px] leading-relaxed text-mute">
              Select an alert or click ⚡ Simulate Mule Ring to inspect a live mule network.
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
              linkColor={(l: GLink) => (suspicious(l) ? "rgba(239,68,68,0.75)" : "rgba(138,153,181,0.22)")}
              linkWidth={(l: GLink) => 0.6 + (l.amount / maxAmt) * 2.6}
              linkDirectionalArrowLength={5}
              linkDirectionalArrowRelPos={0.92}
              linkDirectionalArrowColor={(l: GLink) => (suspicious(l) ? "#F87171" : "rgba(138,153,181,0.45)")}
              linkDirectionalParticles={2}
              linkDirectionalParticleWidth={(l: GLink) => (suspicious(l) ? 2.6 : 1.4)}
              linkDirectionalParticleColor={(l: GLink) => (suspicious(l) ? "#FCA5A5" : "#8A99B5")}
              linkDirectionalParticleSpeed={0.006}
              onNodeHover={(n: GNode | null) => setHover(n ? { kind: "node", n: n as GraphNode } : null)}
              onLinkHover={(l: GLink | null) => setHover(l ? { kind: "link", l } : null)}
              onNodeClick={(n: GNode) => onNodeClick(String(n.id))}
              nodeCanvasObject={(raw: GNode, ctx: CanvasRenderingContext2D, scale: number) => {
                const n = raw as GraphNode & { x: number; y: number };
                const r = radius(n);
                const c = nodeColor(n);
                if (n.is_focus) {
                  const p = (Math.sin(pulse.current) + 1) / 2;
                  ctx.beginPath();
                  ctx.arc(n.x, n.y, r + 4 + p * 4, 0, Math.PI * 2);
                  ctx.strokeStyle = `rgba(232,237,245,${0.25 + 0.35 * (1 - p)})`;
                  ctx.lineWidth = 1.2 / scale + 0.6;
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.arc(n.x, n.y, r + 2.2, 0, Math.PI * 2);
                  ctx.strokeStyle = "#E8EDF5";
                  ctx.lineWidth = 1.4;
                  ctx.stroke();
                }
                ctx.beginPath();
                ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
                ctx.fillStyle = c;
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = "#090E1A";
                ctx.stroke();
                if (n.score >= 40) {
                  const fs = Math.max(3.2, r * 0.85);
                  ctx.font = `700 ${fs}px 'JetBrains Mono Variable', monospace`;
                  ctx.textAlign = "center";
                  ctx.textBaseline = "middle";
                  ctx.fillStyle = "#090E1A";
                  ctx.fillText(String(n.score), n.x, n.y + 0.3);
                }
                const fs = Math.max(10 / scale, 2.5);
                ctx.font = `${n.is_focus ? 600 : 500} ${fs}px 'JetBrains Mono Variable', monospace`;
                ctx.textAlign = "center";
                ctx.textBaseline = "top";
                ctx.fillStyle = n.is_focus ? "#E8EDF5" : n.score >= 40 ? "#C9D3E3" : "#8A99B5";
                ctx.fillText(n.id, n.x, n.y + r + 2.5);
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
          <div className="absolute inset-x-0 top-3 z-10 mx-auto w-fit rounded-md border border-[#EF444455] bg-[#1a1220] px-3 py-2 text-[12px] text-ink" data-testid="graph-error">
            Couldn't load the network for {focusId}.
            <button data-testid="graph-retry-button" onClick={onRetry} className="ml-2 rounded border border-line bg-elev px-2 py-0.5 text-[11px] hover:bg-panel">Retry</button>
          </div>
        )}

        {focusId && (
          <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-3 rounded-md border border-line bg-panel/85 px-2.5 py-1.5 backdrop-blur" data-testid="graph-legend">
            {[
              ["Escalate", "#EF4444"],
              ["Hold", "#F59E0B"],
              ["Monitor", "#3B82F6"],
              ["Normal", "#64748B"],
              ["Frozen", "#A855F7"],
            ].map(([l, c]) => (
              <span key={l} className="flex items-center gap-1 text-[10px] text-mute">
                <span className="size-2 rounded-full" style={{ background: c }} />
                {l}
              </span>
            ))}
            <span className="flex items-center gap-1 text-[10px] text-mute">
              <span className="size-2.5 rounded-full border border-ink" /> Focus
            </span>
          </div>
        )}

        {hover && (
          <div
            data-testid="graph-tooltip"
            className="pointer-events-none absolute z-10 min-w-44 rounded-md border border-line bg-elev/95 px-3 py-2 text-[11px] shadow-xl backdrop-blur"
            style={{ left: Math.min(mouse.x + 14, size.w - 200), top: Math.min(mouse.y + 14, size.h - 110) }}
          >
            {hover.kind === "node" ? (
              <>
                <div className="font-mono font-semibold text-ink">{hover.n.id}</div>
                <div className="text-ink">{hover.n.name}</div>
                <div className="mt-1 grid grid-cols-2 gap-x-3 text-mute">
                  <span>Type</span><span className="text-ink capitalize">{hover.n.account_type}</span>
                  <span>Score</span><span className="font-mono text-ink">{hover.n.score}</span>
                  <span>Tier</span><span style={{ color: nodeColor(hover.n) }}>{hover.n.tier}</span>
                  <span>Status</span><span className="text-ink capitalize">{hover.n.status}</span>
                </div>
              </>
            ) : (
              <>
                <div className="font-mono text-ink">
                  {hover.l.src} → {hover.l.dst}
                </div>
                <div className="font-mono text-[13px] font-semibold text-ink">{inr(hover.l.amount)}</div>
                <div className="text-mute">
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
