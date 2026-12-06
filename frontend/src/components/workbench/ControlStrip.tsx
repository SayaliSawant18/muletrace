import { useState } from "react";
import { ChevronDown, Loader2, Play, RotateCcw, Square, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type SimPattern = "random" | "pass_through" | "circular" | "hub_spoke";

const OPTIONS: { key: SimPattern; label: string; hint: string }[] = [
  { key: "random", label: "Random mule ring", hint: "Any of the three typologies" },
  { key: "pass_through", label: "Rapid Pass-Through", hint: "₹40–60k in, micro-split out under ₹10k" },
  { key: "circular", label: "Circular Flow", hint: "Funds loop back in 3–5 hops" },
  { key: "hub_spoke", label: "Hub-and-Spoke", hint: "Fan-in burst, fan-out, shared device" },
];

const ghost =
  "h-8 rounded-md border-0 bg-transparent px-3 text-[12px] font-medium text-mute shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-[color,background-color,box-shadow,transform] duration-150 ease-out hover:bg-elev hover:text-ink hover:shadow-[inset_0_0_0_1px_var(--border-strong)] active:scale-[0.98]";

export default function ControlStrip({
  streaming,
  busy,
  onToggleStream,
  onSimulate,
  onReset,
}: {
  streaming: boolean;
  busy: { stream: boolean; sim: boolean; reset: boolean };
  onToggleStream: () => void;
  onSimulate: (p: SimPattern) => void;
  onReset: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-canvas px-4">
      <div className="flex items-center rounded-md shadow-[0_1px_2px_rgba(0,0,0,0.4),0_8px_20px_-10px_rgba(225,29,72,0.65)]">
        <Button
          data-testid="simulate-ring-button"
          size="sm"
          disabled={busy.sim}
          onClick={() => onSimulate("random")}
          className="h-8 rounded-l-md rounded-r-none border-0 bg-[#E11D48] px-3 text-[12px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),inset_0_0_0_1px_rgba(255,255,255,0.06)] hover:bg-[#F43F5E]"
        >
          {busy.sim ? <Loader2 className="size-3.5 animate-spin" /> : <Zap className="size-3.5 fill-current" />}
          Simulate Mule Ring
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-testid="simulate-pattern-dropdown"
            disabled={busy.sim}
            className="inline-flex h-8 items-center rounded-r-md border-l border-black/25 bg-[#E11D48] px-2 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition-[background-color,transform] duration-150 ease-out hover:bg-[#F43F5E] active:scale-[0.98] disabled:opacity-50"
            aria-label="Choose attack typology"
          >
            <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72 border-0 p-1">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 py-1.5 text-xs font-medium text-faint">Inject an attack</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="bg-line" />
            {OPTIONS.map((o) => (
              <DropdownMenuItem key={o.key} data-testid={`simulate-option-${o.key}`} onClick={() => onSimulate(o.key)} className="rounded-md px-2 py-1.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[13px] font-medium text-ink">{o.label}</span>
                  <span className="text-[11.5px] text-faint">{o.hint}</span>
                </div>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Button data-testid="stream-toggle-button" variant="outline" size="sm" disabled={busy.stream} onClick={onToggleStream} className={ghost}>
        {streaming ? <Square className="size-3 fill-current" /> : <Play className="size-3 fill-current" />}
        {streaming ? "Stop Stream" : "Start Live Stream"}
      </Button>

      <span className="ml-2 hidden text-[12px] text-faint xl:inline">
        {streaming ? "Scoring live UPI · IMPS · NEFT traffic" : "Stream paused. Inject a ring or start live traffic."}
      </span>

      <Button data-testid="reset-demo-button" variant="ghost" size="sm" disabled={busy.reset} onClick={() => setConfirm(true)} className={`ml-auto ${ghost}`}>
        <RotateCcw className="size-3.5" />
        Reset Demo
      </Button>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="border-0" data-testid="reset-confirm-dialog">
          <DialogHeader>
            <DialogTitle className="tracking-display">Reset the demo?</DialogTitle>
            <DialogDescription className="leading-relaxed text-mute">
              This deletes all alerts, audit actions and simulated rings, resets account risk, and stops the live stream. Benign seed data is kept.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="border-line bg-transparent">
            <DialogClose render={<Button variant="outline" className={ghost} data-testid="reset-cancel-button" />}>Cancel</DialogClose>
            <Button
              data-testid="reset-confirm-button"
              className="h-8 bg-[#E11D48] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] hover:bg-[#F43F5E]"
              onClick={() => {
                setConfirm(false);
                onReset();
              }}
            >
              Reset demo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
