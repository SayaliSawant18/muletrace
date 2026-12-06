import type { AlertStatus, Tier, TxnSource } from "@/lib/types";

const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const inr = (n: number) => inrFmt.format(n);

export const TIER_COLOR: Record<Tier, string> = {
  ESCALATE: "#EF4444",
  HOLD: "#F59E0B",
  MONITOR: "#3B82F6",
  NORMAL: "#64748B",
};

export const STATUS_COLOR: Record<AlertStatus, string> = {
  OPEN: "#8A99B5",
  MONITORING: "#3B82F6",
  HELD: "#F59E0B",
  ESCALATED: "#EF4444",
  FROZEN: "#A855F7",
  CLEARED: "#22C55E",
};

export const SOURCE_TAG: Record<TxnSource, { label: string; color: string }> = {
  benign: { label: "BENIGN", color: "#64748B" },
  sim_pass_through: { label: "PASS-THROUGH", color: "#F59E0B" },
  sim_circular: { label: "CIRCULAR", color: "#EF4444" },
  sim_hub_spoke: { label: "HUB-SPOKE", color: "#EF4444" },
  sim_cashout: { label: "CASH-OUT", color: "#A855F7" },
};

export function relTime(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
