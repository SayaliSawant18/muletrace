// Hand-written mirrors of backend/models.py — keep in sync with every Pydantic change.

export type AccountType = "savings" | "current" | "merchant";
export type Tier = "NORMAL" | "MONITOR" | "HOLD" | "ESCALATE";
export type Channel = "UPI" | "IMPS" | "NEFT";
export type TxnSource = "benign" | "sim_pass_through" | "sim_circular" | "sim_hub_spoke" | "sim_cashout";
export type AlertStatus = "OPEN" | "MONITORING" | "HELD" | "ESCALATED" | "FROZEN" | "CLEARED";
export type Pattern = "pass_through" | "circular" | "hub_spoke";

export interface HealthResponse {
  status: string;
  service: string;
  time: string;
}

export interface AccountPublic {
  account_id: string;
  holder_name: string;
  upi_id: string;
  account_type: AccountType;
  created_at: string;
  last_active_at: string;
  kyc_level: "full" | "minimal";
  device_id: string;
  is_dormant: boolean;
  is_new: boolean;
  status: "active" | "held" | "frozen";
  risk_score: number;
  tier: Tier;
}

export interface Transaction {
  txn_id: string;
  from_account: string;
  to_account: string;
  amount: number;
  channel: Channel;
  timestamp: string;
  device_id: string;
  is_new_beneficiary: boolean;
  source: TxnSource;
  ring_id: string | null;
  blocked: boolean;
  seed: boolean;
}

export interface TransactionView extends Transaction {
  from_name: string | null;
  to_name: string | null;
}

export interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Reason {
  text: string;
  points: number;
  signal: string;
}

export interface Signal {
  key: string;
  label: string;
  points: number;
}

export interface Features {
  inflow_15m: number;
  outflow_15m: number;
  pass_through_ratio: number;
  dwell_minutes: number | null;
  new_beneficiary_count_15m: number;
  micro_split_count_15m: number;
  fan_in_15m: number;
  fan_out_15m: number;
  in_cycle: boolean;
  cycle_path: string[];
  cycle_span_minutes: number | null;
  shared_device_count: number;
  is_dormant: boolean;
  dormant_days: number;
  is_new: boolean;
  account_age_days: number;
  kyc_level: "full" | "minimal";
  account_type: AccountType;
  pass_through_span_minutes: number | null;
  fan_in_span_minutes: number;
  inbound_count_15m: number;
  outbound_count_15m: number;
}

export interface GraphNode {
  id: string;
  name: string;
  account_type: AccountType | null;
  tier: Tier;
  score: number;
  status: "active" | "held" | "frozen";
  is_focus: boolean;
  device_id: string | null;
}

export interface GraphEdge {
  source: string;
  target: string;
  amount: number;
  timestamp: string;
  txn_id: string;
  source_type: TxnSource;
}

export interface Alert {
  alert_id: string;
  account_id: string;
  score: number;
  tier: Tier;
  patterns: string[];
  reasons: Reason[];
  summary: string;
  features: Features;
  subgraph: Subgraph;
  status: AlertStatus;
  hold_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface Action {
  alert_id: string | null;
  account_id: string;
  action: string;
  actor: "auto" | "investigator";
  note: string;
  at: string;
}

export interface StreamStatus {
  running: boolean;
  events_emitted: number;
  started_at: string | null;
  last_heartbeat_at: string | null;
  stopped_reason: string | null;
}

export interface HeartbeatResponse {
  ok: boolean;
  time: string;
  stream_running: boolean;
}

export interface SimulateResult {
  pattern: Pattern;
  ring_id: string;
  accounts_involved: string[];
  transactions_created: number;
}

export interface ResetResult {
  alerts_deleted: number;
  actions_deleted: number;
  transactions_deleted: number;
  accounts_reset: number;
  stream_stopped: boolean;
  graph_edges: number;
}

export interface AlertView extends Alert {
  holder_name: string | null;
  upi_id: string | null;
  account_type: AccountType | null;
  actions: Action[];
}

export interface FeatureReport {
  account_id: string;
  features: Features;
  score: number;
  tier: Tier;
  patterns: string[];
  signals: Signal[];
  reasons: Reason[];
  summary: string;
}

export interface ComparisonEntry {
  rings_detected: number;
  mule_accounts_flagged: number;
  false_positives: number;
}

export interface LatencyPoint {
  index: number;
  latency_ms: number;
}

export type TriageAction = "monitor" | "hold" | "escalate" | "freeze_ring" | "clear";

export interface ActionResult {
  alert: AlertView;
  frozen_accounts: string[];
}

export interface FreezePreview {
  alert_id: string;
  account_id: string;
  targets: string[];
}

export interface CashoutResult {
  txn_id: string;
  from_account: string;
  to_account: string;
  amount: number;
  blocked: boolean;
  money_protected: number;
}

export interface EvidencePacket {
  generated_at: string;
  case_id: string;
  account: AccountPublic;
  risk_score: number;
  tier: Tier;
  status: AlertStatus;
  patterns: string[];
  summary: string;
  reasons: Reason[];
  features: Features;
  subgraph: Subgraph;
  audit_trail: Action[];
}

export interface Metrics {
  events_processed: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  latency_history: LatencyPoint[];
  queue_depth: number;
  graph_edges: number;
  alerts_by_tier: Record<"MONITOR" | "HOLD" | "ESCALATE", number>;
  open_alerts: number;
  rings_simulated: number;
  money_protected: number;
  comparison: { muletrace: ComparisonEntry; static_rule: ComparisonEntry };
}

export interface AccountDetail {
  account: AccountPublic;
  transactions: TransactionView[];
}

export interface BasicStats {
  accounts: number;
  transactions: number;
  benign_transactions: number;
  simulated_transactions: number;
  simulated_rings: number;
  rings_by_pattern: Record<string, number>;
}
