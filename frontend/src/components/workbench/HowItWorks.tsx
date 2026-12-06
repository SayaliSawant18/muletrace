import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const STEPS = [
  ["01", "Stream or trigger", "Every UPI, IMPS and NEFT event enters one async ingest queue."],
  ["02", "Velocity and context", "15-minute inflow, outflow, dwell, new payees, dormancy and KYC."],
  ["03", "Graph match", "A live account graph finds loops, fan-in/out and shared devices."],
  ["04", "Score and reason", "Additive 0–100 score with plain-English, ₹-specific reasons."],
  ["05", "Graduated gate", "Monitor → 15-minute outbound hold → escalate. Inbound stays open."],
  ["06", "Visual triage", "The investigator freezes the ring, clears it, or exports an STR packet."],
];
const TYPES = [
  ["Rapid Pass-Through", "#F59E0B", "≥80% of a credit leaves within ~10 minutes, micro-split into < ₹10,000 hops to new payees."],
  ["Circular Flow", "#F43F5E", "Funds loop back to the origin in ≤5 time-ordered hops, skimmed 1–3% per hop."],
  ["Hub-and-Spoke", "#38BDF8", "Many accounts pay one hub, which fans out to new accounts, often from the same phone."],
];

export default function HowItWorks({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 border-0 p-6 sm:max-w-3xl" data-testid="how-it-works-dialog">
        <DialogHeader>
          <DialogTitle className="text-[18px] font-semibold tracking-display text-ink">How MuleTrace works</DialogTitle>
          <DialogDescription className="max-w-xl leading-relaxed text-mute">
            We follow the money, not just the transaction, so mule networks are caught in minutes instead of after the money is gone.
          </DialogDescription>
        </DialogHeader>
        <ol className="grid grid-cols-3 overflow-hidden rounded-lg bg-line shadow-[0_0_0_1px_var(--border-hairline)] [gap:1px]">
          {STEPS.map(([n, t, d]) => (
            <li key={n} className="bg-[#0F1729] p-4" data-testid={`how-step-${n}`}>
              <div className="font-mono text-[11px] text-[#38BDF8] tabular-nums">{n}</div>
              <div className="mt-1 text-[13.5px] font-semibold text-ink">{t}</div>
              <div className="mt-1 text-[12px] leading-relaxed text-mute">{d}</div>
            </li>
          ))}
        </ol>
        <div>
          <div className="mb-2 text-xs font-medium text-mute">Mule typologies</div>
          <div className="grid grid-cols-3 gap-3">
            {TYPES.map(([t, c, d]) => (
              <div key={t} className="relative rounded-lg bg-elev p-4 pl-5 shadow-[inset_0_0_0_1px_var(--border-hairline)]">
                <span className="absolute top-4 bottom-4 left-0 w-[3px] rounded-r-full" style={{ background: c }} />
                <div className="text-[13.5px] font-semibold" style={{ color: c }}>{t}</div>
                <div className="mt-1 text-[12px] leading-relaxed text-mute">{d}</div>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
