import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const STEPS = [
  ["01", "Stream / Trigger", "Every UPI/IMPS/NEFT event enters one async ingest queue."],
  ["02", "Velocity + Context", "15-min inflow, outflow, dwell, new payees, dormancy, KYC."],
  ["03", "Graph Match", "Live account graph: loops, fan-in/out, shared devices."],
  ["04", "Score & Reason", "Additive 0–100 score with plain-English, ₹-specific reasons."],
  ["05", "Graduated Gate", "MONITOR → 15-min outbound HOLD → ESCALATE. Inbound stays open."],
  ["06", "Visual Triage", "Investigator freezes the ring, clears, or exports an STR packet."],
];
const TYPES = [
  ["Rapid Pass-Through", "#F59E0B", "≥80% of a credit leaves within ~10 minutes, micro-split into < ₹10,000 hops to new payees."],
  ["Circular Flow", "#EF4444", "Funds loop back to the origin in ≤5 time-ordered hops, skimmed 1–3% per hop."],
  ["Hub-and-Spoke", "#3B82F6", "Many accounts pay one hub, which fans out to new accounts, often from the same phone."],
];

export default function HowItWorks({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-line bg-panel sm:max-w-3xl" data-testid="how-it-works-dialog">
        <DialogHeader>
          <DialogTitle className="text-ink">How MuleTrace works</DialogTitle>
          <DialogDescription className="text-mute">We follow the money, not just the transaction, so mule networks are caught in minutes instead of after the money is gone.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2">
          {STEPS.map(([n, t, d]) => (
            <div key={n} className="rounded-md border border-line bg-elev p-3" data-testid={`how-step-${n}`}>
              <div className="font-mono text-[11px] text-[#3B82F6]">{n}</div>
              <div className="text-[13px] font-semibold text-ink">{t}</div>
              <div className="mt-1 text-[11px] leading-snug text-mute">{d}</div>
            </div>
          ))}
        </div>
        <div className="mt-1 text-[10px] font-semibold tracking-[0.14em] text-mute uppercase">Mule typologies</div>
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map(([t, c, d]) => (
            <div key={t} className="rounded-md border p-3" style={{ borderColor: `${c}55`, background: `${c}0f` }}>
              <div className="text-[13px] font-semibold" style={{ color: c }}>{t}</div>
              <div className="mt-1 text-[11px] leading-snug text-ink/85">{d}</div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
