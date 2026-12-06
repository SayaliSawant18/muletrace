import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { WifiOff } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import type {
  ActionResult,
  AlertView,
  CashoutResult,
  EvidencePacket,
  FreezePreview,
  ResetResult,
  SimulateResult,
  StreamStatus,
  TriageAction,
} from "@/lib/types";
import { inr } from "@/lib/format";
import { downloadEvidenceHtml, downloadEvidenceJson } from "@/lib/evidence";
import { Toaster } from "@/components/ui/sonner";
import { useWorkbenchPolling, type Selection } from "@/hooks/useWorkbenchPolling";
import Header from "@/components/workbench/Header";
import ControlStrip, { type SimPattern } from "@/components/workbench/ControlStrip";
import AlertList from "@/components/workbench/AlertList";
import NetworkGraph from "@/components/workbench/NetworkGraph";
import RiskPanel from "@/components/workbench/RiskPanel";
import TxnFeed from "@/components/workbench/TxnFeed";
import ImpactView from "@/components/workbench/ImpactView";
import HowItWorks from "@/components/workbench/HowItWorks";

const PATTERN_LABEL: Record<string, string> = {
  pass_through: "Rapid Pass-Through",
  circular: "Circular Flow",
  hub_spoke: "Hub-and-Spoke",
};
const ACTION_TOAST: Record<Exclude<TriageAction, "freeze_ring">, string> = {
  monitor: "Moved to monitoring; outbound debits released",
  hold: "Outbound debits held for 15 minutes",
  escalate: "Escalated to fraud operations",
  clear: "Cleared as false positive",
};
let demoStarted = false; // ?demo=1 auto-play runs once per page load

export default function Workbench() {
  const qc = useQueryClient();
  const [sel, setSel] = useState<Selection>(null);
  const [hops, setHops] = useState<1 | 2>(2);
  const [feedOpen, setFeedOpen] = useState(true);
  const [view, setView] = useState<"workbench" | "impact">("workbench");
  const [howOpen, setHowOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const p = useWorkbenchPolling(sel, hops);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const alerts = useMemo(() => p.alerts.data ?? [], [p.alerts.data]); // keep last good data through a transient failure
  const streaming = !!p.stream.data?.running;

  // inspecting a non-alert account that later gets an alert -> switch to the alert view
  useEffect(() => {
    if (!sel || sel.alertId) return;
    const a = alerts.find((x) => x.account_id === sel.accountId);
    if (a) setSel({ accountId: a.account_id, alertId: a.alert_id });
  }, [alerts, sel]);

  const refreshAll = () => qc.invalidateQueries();

  // exact accounts Freeze Ring would freeze (same rule the backend applies)
  const freezePreview = useQuery({
    queryKey: ["freeze-preview", sel?.alertId],
    queryFn: () => apiGet<FreezePreview>(`/alerts/${sel?.alertId}/freeze-preview`),
    enabled: !!sel?.alertId,
    refetchInterval: 3000,
    retry: false,
  });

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
    mutationFn: async (pattern: SimPattern) => ({
      started: new Date(Date.now() - 2000).toISOString(),
      result: await apiPost<SimulateResult>(`/simulate/${pattern}`),
    }),
    onSuccess: async ({ started, result: r }) => {
      toast.success(`Injected ${PATTERN_LABEL[r.pattern]} (${r.ring_id})`, {
        description: `${r.accounts_involved.length} accounts, ${r.transactions_created} transactions`,
      });
      try {
        const fresh = await apiGet<AlertView[]>("/alerts?limit=200");
        qc.setQueryData(["alerts"], fresh);
        const involved = new Set(r.accounts_involved);
        const ring = fresh.filter((a) => involved.has(a.account_id));
        const touched = ring.filter((a) => a.updated_at >= started);
        const best = (touched.length ? touched : ring).sort((a, b) => b.score - a.score)[0];
        if (best) {
          setSel({ accountId: best.account_id, alertId: best.alert_id });
          setView("workbench");
        }
      } catch {
        /* alerts poll will catch up; the injection itself succeeded */
      }
      refreshAll();
    },
    onError: (e) => {
      const detail = (e as { body?: { detail?: unknown } }).body?.detail;
      toast.error(typeof detail === "string" ? detail : "Simulation failed");
    },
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

  const actionMut = useMutation({
    mutationFn: (action: TriageAction) => apiPost<ActionResult>(`/alerts/${sel?.alertId}/action`, { action }),
    onSuccess: (r, action) => {
      qc.setQueryData(["alert", r.alert.alert_id], r.alert); // optimistic panel update
      if (action === "freeze_ring") {
        const n = r.frozen_accounts.length;
        toast.success(n > 1 ? `Frozen ${n - 1} linked mule account${n - 1 === 1 ? "" : "s"} in ring` : "Account frozen", {
          description: `${r.frozen_accounts.join(", ")} · all outbound debits blocked`,
        });
      } else toast.success(ACTION_TOAST[action], { description: `${r.alert.account_id} · ${r.alert.status}` });
      refreshAll();
    },
    onError: () => toast.error("Action failed. Please retry."),
  });

  const cashoutMut = useMutation({
    mutationFn: () => apiPost<CashoutResult>(`/accounts/${sel?.accountId}/attempt-cashout`),
    onSuccess: (r) => {
      if (r.blocked) toast.success(`Blocked ${inr(r.amount)} outbound cash-out attempt before exit!`, { description: `Money protected: ${inr(r.money_protected)}` });
      else toast.warning(`${inr(r.amount)} cash-out went through; account is not held`);
      refreshAll();
    },
    onError: () => toast.error("Cash-out test failed"),
  });

  const evidence = async (kind: "html" | "json") => {
    if (!sel?.alertId) return;
    try {
      const packet = await apiGet<EvidencePacket>(`/alerts/${sel.alertId}/evidence`);
      if (kind === "html") downloadEvidenceHtml(packet);
      else downloadEvidenceJson(packet);
      toast.success(`Evidence packet ${packet.case_id} downloaded`);
    } catch {
      toast.error("Could not build the evidence packet");
    }
  };

  // ?demo=1: start the live stream, then inject a hub-and-spoke ring 2s later
  useEffect(() => {
    if (demoStarted || new URLSearchParams(window.location.search).get("demo") !== "1") return;
    demoStarted = true;
    apiPost<StreamStatus>("/stream/start")
      .then((s) => qc.setQueryData(["stream"], s))
      .catch(() => toast.error("Could not start the live stream"));
    setTimeout(() => simMut.mutate("hub_spoke"), 2000);
  }, [qc, simMut]);

  const selectAccount = (id: string) => {
    const a = alerts.find((x) => x.account_id === id);
    setSel({ accountId: id, alertId: a?.alert_id ?? null });
  };

  const nodes = p.graph.data?.nodes ?? [];
  const focusNode = nodes.find((n) => n.is_focus);
  const focusName = focusNode?.name ?? alerts.find((a) => a.account_id === sel?.accountId)?.holder_name;
  const freezeTargets = freezePreview.data?.alert_id === sel?.alertId ? (freezePreview.data?.targets ?? []) : [];
  const detailError = sel?.alertId ? p.alertDetail.isError : p.features.isError;

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-canvas text-ink" data-testid="workbench">
      <Header metrics={p.metrics.data} stream={p.stream.data} onHowItWorks={() => setHowOpen(true)} view={view} onView={setView} />
      <ControlStrip
        streaming={streaming}
        busy={{ stream: streamMut.isPending, sim: simMut.isPending, reset: resetMut.isPending }}
        onToggleStream={() => streamMut.mutate()}
        onSimulate={(pt) => simMut.mutate(pt)}
        onReset={() => resetMut.mutate()}
      />
      {p.offline && (
        <div data-testid="reconnecting-banner" role="status" aria-live="polite" className="flex h-7 shrink-0 items-center justify-center gap-2 border-b border-line bg-[#F59E0B]/[0.07] text-[12px] text-[#FBBF24]">
          <WifiOff className="size-3.5" /> Reconnecting to engine…
        </div>
      )}

      {view === "impact" ? (
        <ImpactView m={p.metrics.data} />
      ) : (
        <>
          <main className="grid min-h-0 flex-1 grid-cols-[26fr_44fr_30fr]">
            <AlertList
              alerts={alerts}
              loading={p.alerts.isLoading}
              selectedAlertId={sel?.alertId ?? null}
              onSelect={(a) => setSel({ accountId: a.account_id, alertId: a.alert_id })}
              now={now}
            />
            <NetworkGraph
              graph={p.graph.data}
              error={p.graph.isError}
              onRetry={() => p.graph.refetch()}
              focusId={sel?.accountId ?? null}
              focusName={focusName}
              hops={hops}
              onHops={setHops}
              onNodeClick={selectAccount}
            />
            <RiskPanel
              alert={sel?.alertId ? p.alertDetail.data : undefined}
              report={!sel?.alertId ? p.features.data : undefined}
              accountId={sel?.accountId ?? null}
              name={focusName}
              now={now}
              accountStatus={focusNode?.status}
              freezeTargets={freezeTargets}
              freezeLoading={freezePreview.isFetching}
              onFreezeOpen={() => freezePreview.refetch()}
              busy={actionMut.isPending || cashoutMut.isPending}
              error={!!detailError}
              onRetry={() => (sel?.alertId ? p.alertDetail.refetch() : p.features.refetch())}
              onAction={(a) => actionMut.mutate(a)}
              onCashout={() => cashoutMut.mutate()}
              onEvidence={evidence}
            />
          </main>
          <div className={feedOpen ? "h-[170px] shrink-0" : "shrink-0"}>
            <TxnFeed txns={p.feed.data ?? []} open={feedOpen} onToggle={() => setFeedOpen((o) => !o)} />
          </div>
        </>
      )}
      <footer className="flex h-6 shrink-0 items-center justify-between border-t border-line bg-canvas px-4 text-[11px] text-faint" data-testid="app-footer">
        <span>Follow the money, not just the transaction</span>
        <span>Built with Emergent AI · Builders' Sprint 2026 · Team Fantastic Four</span>
      </footer>
      <HowItWorks open={howOpen} onOpenChange={setHowOpen} />
      <Toaster position="bottom-right" theme="dark" richColors closeButton={false} toastOptions={{ style: { fontFamily: "inherit" } }} />
    </div>
  );
}
