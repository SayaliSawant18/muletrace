import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type {
  AlertView,
  FeatureReport,
  HeartbeatResponse,
  Metrics,
  StreamStatus,
  Subgraph,
  TransactionView,
} from "@/lib/types";

export type Selection = { accountId: string; alertId: string | null } | null;

const FAST = { refetchInterval: 1500, refetchIntervalInBackground: true, retry: false } as const;
const SLOW = { refetchInterval: 3000, refetchIntervalInBackground: true, retry: false } as const;

/** Single polling surface for the workbench (HTTP polling only — no WebSockets). */
export function useWorkbenchPolling(sel: Selection, hops: 1 | 2) {
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: () => apiGet<AlertView[]>("/alerts?limit=200"), ...FAST });
  const metrics = useQuery({ queryKey: ["metrics"], queryFn: () => apiGet<Metrics>("/metrics"), ...FAST });
  const feed = useQuery({
    queryKey: ["feed"],
    queryFn: () => apiGet<TransactionView[]>("/transactions/recent?limit=15"),
    ...FAST,
  });
  const stream = useQuery({ queryKey: ["stream"], queryFn: () => apiGet<StreamStatus>("/stream/status"), ...FAST });
  // keeps the live stream alive while this tab is open
  const heartbeat = useQuery({
    queryKey: ["heartbeat"],
    queryFn: () => apiGet<HeartbeatResponse>("/dashboard/heartbeat"),
    ...FAST,
  });

  const accountId = sel?.accountId ?? null;
  const alertId = sel?.alertId ?? null;
  const alertDetail = useQuery({
    queryKey: ["alert", alertId],
    queryFn: () => apiGet<AlertView>(`/alerts/${alertId}`),
    enabled: !!alertId,
    ...SLOW,
  });
  const features = useQuery({
    queryKey: ["features", accountId],
    queryFn: () => apiGet<FeatureReport>(`/accounts/${accountId}/features`),
    enabled: !!accountId && !alertId,
    ...SLOW,
  });
  const graph = useQuery({
    queryKey: ["graph", accountId, hops],
    queryFn: () => apiGet<Subgraph>(`/accounts/${accountId}/graph?hops=${hops}`),
    enabled: !!accountId,
    ...SLOW,
  });

  const offline = [alerts, metrics, feed, stream, heartbeat].some((q) => q.isError);
  return { alerts, metrics, feed, stream, alertDetail, features, graph, offline };
}
