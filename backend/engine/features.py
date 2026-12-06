"""Per-account velocity features over a 15-minute sliding window (relative to the account's latest txn)."""

from datetime import datetime, timezone
from statistics import median
from typing import Any

from engine.graph import TxnGraph, aware

WINDOW_MIN = 15


def _minutes(a: datetime, b: datetime) -> float:
    return round((b - a).total_seconds() / 60, 1)


def extract(g: TxnGraph, account_id: str) -> dict[str, Any]:
    meta = g.accounts.get(account_id, {})
    inbound, outbound = g.window_edges(account_id, WINDOW_MIN)
    inflow = round(sum(e["amount"] for e in inbound), 2)
    outflow = round(sum(e["amount"] for e in outbound), 2)
    ratio = round(min(outflow / inflow, 1.5), 3) if inflow else 0.0

    in_ts = [e["timestamp"] for e in inbound]
    dwell = []
    for o in outbound:
        prior = [t for t in in_ts if t <= o["timestamp"]]
        if prior:
            dwell.append((o["timestamp"] - max(prior)).total_seconds() / 60)

    cyc = g.find_cycles(account_id, max_hops=5, window_minutes=60)
    ref = g.last_ts.get(account_id) or datetime.now(timezone.utc)
    last_active = aware(meta["last_active_at"]) if meta.get("last_active_at") else ref
    created = aware(meta["created_at"]) if meta.get("created_at") else ref

    return {
        "inflow_15m": inflow,
        "outflow_15m": outflow,
        "pass_through_ratio": ratio,
        "dwell_minutes": round(median(dwell), 2) if dwell else None,
        "new_beneficiary_count_15m": len({o["counterparty"] for o in outbound if o["new_benef"]}),
        "micro_split_count_15m": sum(1 for o in outbound if o["amount"] < 10_000) if inflow >= 15_000 else 0,
        "fan_in_15m": len({e["counterparty"] for e in inbound}),
        "fan_out_15m": len({o["counterparty"] for o in outbound}),
        "in_cycle": cyc is not None,
        "cycle_path": cyc["path"] if cyc else [],
        "cycle_span_minutes": cyc["span_minutes"] if cyc else None,
        "shared_device_count": len(g.shared_device_accounts(account_id)),
        "is_dormant": bool(meta.get("is_dormant")),
        "dormant_days": max(0, (ref - last_active).days) if meta.get("is_dormant") else 0,
        "is_new": bool(meta.get("is_new")),
        "account_age_days": max(0, (ref - created).days),
        "kyc_level": meta.get("kyc_level", "full"),
        "account_type": meta.get("account_type", "savings"),
        # helpers for plain-English reasons
        "pass_through_span_minutes": _minutes(inbound[0]["timestamp"], outbound[-1]["timestamp"])
        if inbound and outbound and outbound[-1]["timestamp"] >= inbound[0]["timestamp"]
        else None,
        "fan_in_span_minutes": _minutes(in_ts[0], in_ts[-1]) if len(in_ts) > 1 else 0.0,
        "inbound_count_15m": len(inbound),
        "outbound_count_15m": len(outbound),
    }
