import { ChevronDown, ChevronUp, Radio, ShieldOff } from "lucide-react";
import type { TransactionView } from "@/lib/types";
import { SOURCE_TAG, clock, inr } from "@/lib/format";
import { Chip } from "./primitives";

const CH_COLOR = { UPI: "#22C55E", IMPS: "#3B82F6", NEFT: "#8A99B5" } as const;

export default function TxnFeed({
  txns,
  open,
  onToggle,
}: {
  txns: TransactionView[];
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <section className="flex min-h-0 flex-col border-t border-line bg-panel" data-testid="txn-feed-panel">
      <button
        data-testid="txn-feed-toggle"
        onClick={onToggle}
        className="flex h-8 shrink-0 items-center justify-between px-3 text-[11px] font-semibold tracking-[0.14em] text-mute uppercase transition-colors duration-150 hover:text-ink"
      >
        <span className="flex items-center gap-2">
          <Radio className="size-3.5" /> Live Transaction Feed
          <span className="font-mono text-[10px] tracking-normal normal-case">latest {txns.length}</span>
        </span>
        {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
      </button>
      {open && (
        <div className="mt-scroll min-h-0 flex-1 overflow-y-auto">
          <table className="w-full table-fixed text-[11px]" data-testid="txn-feed-table">
            <colgroup>
              <col className="w-[84px]" />
              <col />
              <col />
              <col className="w-[120px]" />
              <col className="w-[80px]" />
              <col className="w-[120px]" />
            </colgroup>
            <thead className="sticky top-0 bg-panel text-left text-[9px] tracking-[0.12em] text-mute uppercase">
              <tr className="border-b border-line">
                <th className="px-3 py-1 font-medium">Time</th>
                <th className="px-2 py-1 font-medium">From</th>
                <th className="px-2 py-1 font-medium">To</th>
                <th className="px-2 py-1 text-right font-medium">Amount</th>
                <th className="px-2 py-1 font-medium">Channel</th>
                <th className="px-3 py-1 font-medium">Tag</th>
              </tr>
            </thead>
            <tbody>
              {txns.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-3 text-center text-mute" data-testid="txn-feed-empty">
                    Waiting for transactions…
                  </td>
                </tr>
              )}
              {txns.map((t) => {
                const tag = SOURCE_TAG[t.source];
                return (
                  <tr key={t.txn_id} data-testid={`txn-row-${t.txn_id}`} className={`border-b border-line/50 transition-colors duration-150 hover:bg-elev ${t.blocked ? "bg-[#EF444414]" : ""}`}>
                    <td className="px-3 py-1 font-mono text-mute">{clock(t.timestamp)}</td>
                    <td className="truncate px-2 py-1">
                      <span className="text-ink">{t.from_name}</span> <span className="font-mono text-mute">{t.from_account}</span>
                    </td>
                    <td className="truncate px-2 py-1">
                      <span className="text-ink">{t.to_name}</span> <span className="font-mono text-mute">{t.to_account}</span>
                    </td>
                    <td className={`px-2 py-1 text-right font-mono font-semibold tabular-nums ${t.blocked ? "text-[#F87171] line-through decoration-[#EF4444]" : "text-ink"}`}>
                      {inr(t.amount)}
                    </td>
                    <td className="px-2 py-1">
                      <Chip color={CH_COLOR[t.channel]}>{t.channel}</Chip>
                    </td>
                    <td className="px-3 py-1">
                      {t.blocked ? (
                        <Chip color="#EF4444" solid testId={`txn-blocked-${t.txn_id}`}><ShieldOff className="size-3" /> BLOCKED</Chip>
                      ) : (
                        <Chip color={tag.color} solid={t.source !== "benign"}>{tag.label}</Chip>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
