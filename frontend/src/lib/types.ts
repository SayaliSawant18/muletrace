// Hand-written mirrors of backend/models.py — keep in sync with every Pydantic change.

export type AccountType = "savings" | "current" | "merchant";
export type Tier = "NORMAL" | "MONITOR" | "HOLD" | "ESCALATE";
export type Channel = "UPI" | "IMPS" | "NEFT";
export type TxnSource = "benign" | "sim_pass_through" | "sim_circular" | "sim_hub_spoke";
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
}

export interface TransactionView extends Transaction {
  from_name: string | null;
  to_name: string | null;
}

export interface Subgraph {
  nodes: Record<string, unknown>[];
  edges: Record<string, unknown>[];
}

export interface Alert {
  alert_id: string;
  account_id: string;
  score: number;
  tier: Tier;
  patterns: string[];
  reasons: string[];
  summary: string;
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
