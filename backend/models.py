"""Pydantic v2 models for MuleTrace. Mirrored by frontend/src/lib/types.ts — keep in sync."""

import uuid
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

AccountType = Literal["savings", "current", "merchant"]
KycLevel = Literal["full", "minimal"]
AccountStatus = Literal["active", "held", "frozen"]
Tier = Literal["NORMAL", "MONITOR", "HOLD", "ESCALATE"]
Channel = Literal["UPI", "IMPS", "NEFT"]
TxnSource = Literal["benign", "sim_pass_through", "sim_circular", "sim_hub_spoke", "sim_cashout"]
AlertStatus = Literal["OPEN", "MONITORING", "HELD", "ESCALATED", "FROZEN", "CLEARED"]
Pattern = Literal["pass_through", "circular", "hub_spoke"]


class HealthResponse(BaseModel):
    status: str
    service: str
    time: str


# ---------- accounts ----------
class AccountPublic(BaseModel):
    account_id: str
    holder_name: str
    upi_id: str
    account_type: AccountType
    created_at: datetime
    last_active_at: datetime
    kyc_level: KycLevel
    device_id: str
    is_dormant: bool
    is_new: bool
    status: AccountStatus = "active"
    risk_score: int = 0
    tier: Tier = "NORMAL"


class Account(AccountPublic):
    """Stored shape. is_mule_truth is hidden ground truth — never returned by the API."""

    is_mule_truth: bool = False


# ---------- transactions ----------
class Transaction(BaseModel):
    txn_id: str = Field(default_factory=lambda: "TXN-" + uuid.uuid4().hex[:12].upper())
    from_account: str
    to_account: str
    amount: float
    channel: Channel
    timestamp: datetime
    device_id: str
    is_new_beneficiary: bool = False
    source: TxnSource = "benign"
    ring_id: Optional[str] = None
    blocked: bool = False
    seed: bool = False  # historical backfill; not counted as a live event


class TransactionView(Transaction):
    from_name: Optional[str] = None
    to_name: Optional[str] = None


# ---------- alerts / actions ----------
class Subgraph(BaseModel):
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


class Reason(BaseModel):
    text: str
    points: int
    signal: str


class Signal(BaseModel):
    key: str
    label: str
    points: int


class Alert(BaseModel):
    alert_id: str = Field(default_factory=lambda: "ALT-" + uuid.uuid4().hex[:10].upper())
    account_id: str
    score: int
    tier: Tier
    patterns: list[str] = Field(default_factory=list)
    reasons: list[Reason] = Field(default_factory=list)
    summary: str = ""
    features: dict[str, Any] = Field(default_factory=dict)
    subgraph: Subgraph = Field(default_factory=Subgraph)
    status: AlertStatus = "OPEN"
    hold_until: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class Action(BaseModel):
    alert_id: Optional[str] = None
    account_id: str
    action: str
    actor: Literal["auto", "investigator"]
    note: str = ""
    at: datetime


# ---------- API responses ----------
class StreamStatus(BaseModel):
    running: bool
    events_emitted: int
    started_at: Optional[datetime] = None
    last_heartbeat_at: Optional[datetime] = None
    stopped_reason: Optional[str] = None


class HeartbeatResponse(BaseModel):
    ok: bool
    time: datetime
    stream_running: bool


class SimulateResult(BaseModel):
    pattern: Pattern
    ring_id: str
    accounts_involved: list[str]
    transactions_created: int


class ResetResult(BaseModel):
    alerts_deleted: int
    actions_deleted: int
    transactions_deleted: int
    accounts_reset: int
    stream_stopped: bool
    graph_edges: int


class AlertView(Alert):
    holder_name: Optional[str] = None
    upi_id: Optional[str] = None
    account_type: Optional[AccountType] = None
    actions: list[Action] = Field(default_factory=list)


class FeatureReport(BaseModel):
    account_id: str
    features: dict[str, Any]
    score: int
    tier: Tier
    patterns: list[str]
    signals: list[Signal]
    reasons: list[Reason]
    summary: str


class ComparisonEntry(BaseModel):
    rings_detected: int
    mule_accounts_flagged: int
    false_positives: int


class Comparison(BaseModel):
    muletrace: ComparisonEntry
    static_rule: ComparisonEntry


class LatencyPoint(BaseModel):
    index: int
    latency_ms: float


class ActionRequest(BaseModel):
    action: Literal["monitor", "hold", "escalate", "freeze_ring", "clear"]
    note: Optional[str] = None


class ActionResult(BaseModel):
    alert: AlertView
    frozen_accounts: list[str] = Field(default_factory=list)


class FreezePreview(BaseModel):
    alert_id: str
    account_id: str
    targets: list[str]  # exact accounts Freeze Ring would freeze (focus first)


class CashoutResult(BaseModel):
    txn_id: str
    from_account: str
    to_account: str
    amount: float
    blocked: bool
    money_protected: float


class EvidencePacket(BaseModel):
    generated_at: datetime
    case_id: str
    account: AccountPublic
    risk_score: int
    tier: Tier
    status: AlertStatus
    patterns: list[str]
    summary: str
    reasons: list[Reason]
    features: dict[str, Any]
    subgraph: Subgraph
    audit_trail: list[Action]


class Metrics(BaseModel):
    events_processed: int
    avg_latency_ms: float
    p95_latency_ms: float
    latency_history: list[LatencyPoint]
    queue_depth: int
    graph_edges: int
    alerts_by_tier: dict[str, int]
    open_alerts: int
    rings_simulated: int
    money_protected: float
    comparison: Comparison


class AccountDetail(BaseModel):
    account: AccountPublic
    transactions: list[TransactionView]


class BasicStats(BaseModel):
    accounts: int
    transactions: int
    benign_transactions: int
    simulated_transactions: int
    simulated_rings: int
    rings_by_pattern: dict[str, int]
