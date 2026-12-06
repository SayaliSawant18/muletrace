import { ChevronDown, ChevronUp, ShieldOff } from "lucide-react";
import type { TransactionView } from "@/lib/types";
import { SOURCE_TAG, clock, inr } from "@/lib/format";
import { Chip } from "./primitives";

const CH_COLOR = { UPI: "#10B981", IMPS: "#38BDF8", NEFT: "#94A3B8" } as const;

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
        aria-expanded={open}
        className="flex h-8 shrink-0 items-center justify-between px-4 text-xs font-medium text-mute transition-colors duration-150 ease-out hover:text-ink"
      >
        <span className="flex items-center gap-2">
          Live Ledger
          <span className="font-mono text-[10.5px] text-faint tabular-nums">latest {txns.length}</span>
        </span>
        {open ? <ChevronDown className="size-3.5 text-faint" /> : <ChevronUp className="size-3.5 text-faint" />}
      </button>
      {open && (
        <div className="mt-scroll min-h-0 flex-1 overflow-y-auto">
          <table className="w-full table-fixed text-[12px]" data-testid="txn-feed-table">
            <colgroup>
              <col className="w-[92px]" />
              <col />
              <col />
              <col className="w-[120px]" />
              <col className="w-[84px]" />
              <col className="w-[132px]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-panel text-left text-[11px] text-faint">
              <tr className="shadow-[inset_0_-1px_0_var(--border-hairline),inset_0_1px_0_var(--border-hairline)]">
                <th className="px-4 py-1 font-medium">Time</th>
                <th className="px-2 py-1 font-medium">From</th>
                <th className="px-2 py-1 font-medium">To</th>
                <th className="px-2 py-1 text-right font-medium">Amount</th>
                <th className="px-3 py-1 font-medium">Channel</th>
                <th className="px-4 py-1 font-medium">Tag</th>
              </tr>
            </thead>
            <tbody>
              {txns.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-3 text-center text-faint" data-testid="txn-feed-empty">
                    Waiting for transactions…
                  </td>
                </tr>
              )}
              {txns.map((t) => {
                const tag = SOURCE_TAG[t.source];
                return (
                  <tr
                    key={t.txn_id}
                    data-testid={`txn-row-${t.txn_id}`}
                    className={`border-b border-line transition-colors duration-150 ease-out ${t.blocked ? "bg-[#F43F5E]/[0.08] hover:bg-[#F43F5E]/[0.12]" : "hover:bg-white/[0.025]"}`}
                  >
                    <td className="px-4 py-[5px] font-mono text-[11px] text-faint tabular-nums">{clock(t.timestamp)}</td>
                    <td className="truncate px-2 py-[5px]">
                      <span className="text-ink">{t.from_name}</span> <span className="font-mono text-[11px] text-faint">{t.from_account}</span>
                    </td>
                    <td className="truncate px-2 py-[5px]">
                      <span className="text-ink">{t.to_name}</span> <span className="font-mono text-[11px] text-faint">{t.to_account}</span>
                    </td>
                    <td className={`px-2 py-[5px] text-right font-mono font-medium tabular-nums ${t.blocked ? "text-[#FB7185] line-through decoration-[#F43F5E]/70" : "text-ink"}`}>
                      {inr(t.amount)}
                    </td>
                    <td className="px-3 py-[5px]">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-mute">
                        <span className="size-1.5 rounded-full" style={{ background: CH_COLOR[t.channel] }} />
                        {t.channel}
                      </span>
                    </td>
                    <td className="px-4 py-[5px]">
                      {t.blocked ? (
                        <Chip color="#F43F5E" solid testId={`txn-blocked-${t.txn_id}`}>
                          <ShieldOff className="size-3" /> Blocked
                        </Chip>
                      ) : t.source === "benign" ? (
                        <span className="text-[11.5px] text-faint">{tag.label}</span>
                      ) : (
                        <Chip color={tag.color}>{tag.label}</Chip>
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
