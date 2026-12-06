"""Additive 0-100 risk score, tiers and pattern labels."""

from typing import Any

TIER_RANK = {"NORMAL": 0, "MONITOR": 1, "HOLD": 2, "ESCALATE": 3}
BEHAVIORAL = {
    "rapid_pass_through", "fast_dwell", "new_beneficiary_burst", "fan_in_burst", "circular_flow", "micro_splitting",
}


def tier_for(score: int) -> str:
    if score >= 80:
        return "ESCALATE"
    if score >= 60:
        return "HOLD"
    if score >= 40:
        return "MONITOR"
    return "NORMAL"


def score(f: dict[str, Any]) -> dict[str, Any]:
    signals: list[dict[str, Any]] = []

    def add(key: str, label: str, pts: int) -> None:
        signals.append({"key": key, "label": label, "points": pts})

    if f["pass_through_ratio"] >= 0.80 and f["inflow_15m"] >= 10_000:
        add("rapid_pass_through", "Rapid pass-through", 25)
    if f["dwell_minutes"] is not None and f["dwell_minutes"] < 10 and f["outflow_15m"] >= 5_000:
        add("fast_dwell", "Fast dwell time", 10)
    if f["new_beneficiary_count_15m"] >= 4:
        add("new_beneficiary_burst", "New-beneficiary burst", 15)
    if f["fan_in_15m"] >= 5:
        add("fan_in_burst", "Fan-in burst", 10)
    if f["in_cycle"]:
        add("circular_flow", "Circular flow", 20)
    if f["shared_device_count"] >= 2:
        add("shared_device", "Shared device cluster", 10)
    if f["micro_split_count_15m"] >= 3:
        add("micro_splitting", "Micro-splitting", 5)
    if (f["is_dormant"] or f["is_new"]) and any(s["key"] in BEHAVIORAL for s in signals):
        add("dormant_or_new", "Dormant / newly opened account", 10)

    total = min(100, sum(s["points"] for s in signals))
    keys = {s["key"] for s in signals}
    fi, fo, sd = f["fan_in_15m"], f["fan_out_15m"], f["shared_device_count"]
    patterns = []
    if "rapid_pass_through" in keys:
        patterns.append("Rapid Pass-Through")
    if "circular_flow" in keys:
        patterns.append("Circular Flow")
    if (fi >= 5 and fo >= 3) or (fi >= 5 and sd >= 2) or (fo >= 4 and sd >= 2):
        patterns.append("Hub-and-Spoke")
    if total >= 40 and not patterns:
        patterns.append("Anomalous Velocity")

    signals.sort(key=lambda s: -s["points"])
    return {"score": total, "tier": tier_for(total), "patterns": patterns, "signals": signals}
