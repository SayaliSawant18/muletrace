import { useState } from "react";
import { BarChart3, ChevronDown, LayoutDashboard, Loader2, Play, RotateCcw, Square, Zap } from "lucide-react";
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
  { key: "random", label: "Random Mule Ring", hint: "Any of the three patterns" },
  { key: "pass_through", label: "Rapid Pass-Through (Micro-Split)", hint: "₹40–60k in, split out < ₹10k" },
  { key: "circular", label: "Circular Flow (Loop)", hint: "Funds loop back in 3–5 hops" },
  { key: "hub_spoke", label: "Hub-and-Spoke (Shared Device)", hint: "Fan-in burst then fan-out" },
];

export default function ControlStrip({
  streaming,
  busy,
  onToggleStream,
  onSimulate,
  onReset,
  view,
  onView,
}: {
  streaming: boolean;
  busy: { stream: boolean; sim: boolean; reset: boolean };
  onToggleStream: () => void;
  onSimulate: (p: SimPattern) => void;
  onReset: () => void;
  view: "workbench" | "impact";
  onView: (v: "workbench" | "impact") => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-canvas px-4">
      <Button
        data-testid="stream-toggle-button"
        variant="outline"
        size="sm"
        disabled={busy.stream}
        onClick={onToggleStream}
        className="border-line bg-panel font-medium text-ink transition-colors duration-150 hover:bg-elev"
      >
        {streaming ? <Square className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
        {streaming ? "Stop Stream" : "Start Live Stream"}
      </Button>

      <div className="flex items-center">
        <Button
          data-testid="simulate-ring-button"
          size="sm"
          disabled={busy.sim}
          onClick={() => onSimulate("random")}
          className="rounded-r-none bg-[#EF4444] font-semibold text-white shadow-[0_0_0_1px_#EF4444,0_6px_20px_-6px_#EF4444aa] transition-[background-color,transform] duration-150 hover:bg-[#dc3434] active:translate-y-px"
        >
          {busy.sim ? <Loader2 className="size-3.5 animate-spin" /> : <Zap className="size-3.5 fill-current" />}
          Simulate Mule Ring
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-testid="simulate-pattern-dropdown"
            disabled={busy.sim}
            className="inline-flex h-7 items-center rounded-r-md border-l border-[#b92f2f] bg-[#EF4444] px-1.5 text-white transition-colors duration-150 hover:bg-[#dc3434] disabled:opacity-50"
            aria-label="Choose attack pattern"
          >
            <ChevronDown className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72 border-line bg-elev">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[10px] tracking-[0.14em] text-mute uppercase">Inject attack</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {OPTIONS.map((o) => (
              <DropdownMenuItem key={o.key} data-testid={`simulate-option-${o.key}`} onClick={() => onSimulate(o.key)}>
                <div className="flex flex-col">
                  <span className="text-[13px] text-ink">{o.label}</span>
                  <span className="text-[11px] text-mute">{o.hint}</span>
                </div>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="ml-3 flex rounded-md border border-line bg-panel p-0.5" data-testid="view-switcher">
        {(["workbench", "impact"] as const).map((v) => (
          <button
            key={v}
            data-testid={`view-${v}-button`}
            onClick={() => onView(v)}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 ${view === v ? "bg-elev text-ink" : "text-mute hover:text-ink"}`}
          >
            {v === "workbench" ? <LayoutDashboard className="size-3.5" /> : <BarChart3 className="size-3.5" />}
            {v === "workbench" ? "Workbench" : "Impact & Analytics"}
          </button>
        ))}
      </div>

      <Button
        data-testid="reset-demo-button"
        variant="ghost"
        size="sm"
        disabled={busy.reset}
        onClick={() => setConfirm(true)}
        className="ml-auto text-mute transition-colors duration-150 hover:bg-panel hover:text-ink"
      >
        <RotateCcw className="size-3.5" />
        Reset Demo
      </Button>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="border-line bg-panel" data-testid="reset-confirm-dialog">
          <DialogHeader>
            <DialogTitle>Reset the demo?</DialogTitle>
            <DialogDescription className="text-mute">
              This deletes all alerts, audit actions and simulated rings, resets account risk, and stops the live
              stream. Benign seed data is kept.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="border-line bg-panel">
            <DialogClose render={<Button variant="outline" data-testid="reset-cancel-button" />}>Cancel</DialogClose>
            <Button
              data-testid="reset-confirm-button"
              className="bg-[#EF4444] text-white hover:bg-[#dc3434]"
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
