import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { WifiOff } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import type { AlertView, ResetResult, SimulateResult, StreamStatus } from "@/lib/types";
import { Toaster } from "@/components/ui/sonner";
import { useWorkbenchPolling, type Selection } from "@/hooks/useWorkbenchPolling";
import Header from "@/components/workbench/Header";
import ControlStrip, { type SimPattern } from "@/components/workbench/ControlStrip";
import AlertList from "@/components/workbench/AlertList";
import NetworkGraph from "@/components/workbench/NetworkGraph";
import RiskPanel from "@/components/workbench/RiskPanel";
import TxnFeed from "@/components/workbench/TxnFeed";

const PATTERN_LABEL: Record<string, string> = {
  pass_through: "Rapid Pass-Through",
  circular: "Circular Flow",
  hub_spoke: "Hub-and-Spoke",
};

export default function Workbench() {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Selection>(null);
  const [hops, setHops] = useState<1 | 2>(2);
  const [feedOpen, setFeedOpen] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const p = useWorkbenchPolling(sel, hops);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const alerts = p.alerts.isError ? [] : (p.alerts.data ?? []);
  const streaming = !p.stream.isError && !!p.stream.data?.running;

  const refreshAll = () => qc.invalidateQueries();

  const streamMut = useMutation({
    mutationFn: () => apiPost<StreamStatus>(streaming ? "/stream/stop" : "/stream/start"),
    onSuccess: (s) => {
      qc.setQueryData(["stream"], s);
      toast(s.running ? "Live stream started" : "Live stream stopped", {
        description: s.running ? "2–4 benign UPI/IMPS/NEFT transfers per second" : undefined,
      });
    },
    onError: () => toast.error("Could not reach the engine"),
  });

  const simMut = useMutation({
    mutationFn: (pattern: SimPattern) => apiPost<SimulateResult>(`/simulate/${pattern}`),
    onSuccess: async (r) => {
      toast.success(`Injected ${PATTERN_LABEL[r.pattern]} (${r.ring_id})`, {
        description: `${r.accounts_involved.length} accounts, ${r.transactions_created} transactions`,
      });
      const fresh = await qc.fetchQuery({ queryKey: ["alerts"], queryFn: () => apiGet<AlertView[]>("/alerts?limit=200") });
      const involved = new Set(r.accounts_involved);
      const best = fresh.filter((a) => involved.has(a.account_id)).sort((a, b) => b.score - a.score)[0];
      if (best) setSel({ accountId: best.account_id, alertId: best.alert_id });
      refreshAll();
    },
    onError: () => toast.error("Simulation failed"),
  });

  const resetMut = useMutation({
    mutationFn: () => apiPost<ResetResult>("/demo/reset"),
    onSuccess: (r) => {
      setSel(null);
      toast("Demo reset", { description: `${r.alerts_deleted} alerts and ${r.transactions_deleted} simulated transactions cleared` });
      refreshAll();
    },
    onError: () => toast.error("Reset failed"),
  });

  const selectAccount = (id: string) => {
    const a = alerts.find((x) => x.account_id === id);
    setSel({ accountId: id, alertId: a?.alert_id ?? null });
  };

  const focusName =
    p.graph.data?.nodes.find((n) => n.is_focus)?.name ?? alerts.find((a) => a.account_id === sel?.accountId)?.holder_name;

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-canvas text-ink" data-testid="workbench">
      <Header metrics={p.metrics.isError ? undefined : p.metrics.data} stream={p.stream.isError ? undefined : p.stream.data} />
      <ControlStrip
        streaming={streaming}
        busy={{ stream: streamMut.isPending, sim: simMut.isPending, reset: resetMut.isPending }}
        onToggleStream={() => streamMut.mutate()}
        onSimulate={(pt) => simMut.mutate(pt)}
        onReset={() => resetMut.mutate()}
      />
      {p.offline && (
        <div data-testid="reconnecting-banner" className="flex h-7 shrink-0 items-center justify-center gap-2 border-b border-[#F59E0B44] bg-[#F59E0B12] text-[11px] text-[#F59E0B]">
          <WifiOff className="size-3.5" /> Reconnecting to engine…
        </div>
      )}

      <main className="grid min-h-0 flex-1 grid-cols-[26fr_44fr_30fr]">
        <AlertList
          alerts={alerts}
          loading={p.alerts.isLoading}
          selectedAlertId={sel?.alertId ?? null}
          onSelect={(a) => setSel({ accountId: a.account_id, alertId: a.alert_id })}
          now={now}
        />
        <NetworkGraph
          graph={p.graph.isError ? undefined : p.graph.data}
          focusId={sel?.accountId ?? null}
          focusName={focusName}
          hops={hops}
          onHops={setHops}
          onNodeClick={selectAccount}
        />
        <RiskPanel
          alert={sel?.alertId && !p.alertDetail.isError ? p.alertDetail.data : undefined}
          report={!sel?.alertId && !p.features.isError ? p.features.data : undefined}
          accountId={sel?.accountId ?? null}
          name={focusName}
          now={now}
        />
      </main>

      <div className={feedOpen ? "h-[190px] shrink-0" : "shrink-0"}>
        <TxnFeed txns={p.feed.isError ? [] : (p.feed.data ?? [])} open={feedOpen} onToggle={() => setFeedOpen((o) => !o)} />
      </div>
      <Toaster position="bottom-right" theme="dark" richColors />
    </div>
  );
}
