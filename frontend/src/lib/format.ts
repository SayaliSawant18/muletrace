import type { AlertStatus, Tier, TxnSource } from "@/lib/types";

const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const inr = (n: number) => inrFmt.format(n);

export const TIER_COLOR: Record<Tier, string> = {
  ESCALATE: "#F43F5E",
  HOLD: "#F59E0B",
  MONITOR: "#38BDF8",
  NORMAL: "#64748B",
};

export const STATUS_COLOR: Record<AlertStatus, string> = {
  OPEN: "#94A3B8",
  MONITORING: "#38BDF8",
  HELD: "#F59E0B",
  ESCALATED: "#F43F5E",
  FROZEN: "#A78BFA",
  CLEARED: "#10B981",
};

export const SOURCE_TAG: Record<TxnSource, { label: string; color: string }> = {
  benign: { label: "Benign", color: "#64748B" },
  sim_pass_through: { label: "Pass-through", color: "#F59E0B" },
  sim_circular: { label: "Circular", color: "#F43F5E" },
  sim_hub_spoke: { label: "Hub-and-spoke", color: "#F43F5E" },
  sim_cashout: { label: "Cash-out", color: "#A78BFA" },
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

/** "ESCALATED" -> "Escalated" for calm sentence-case status labels. */
export const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");
