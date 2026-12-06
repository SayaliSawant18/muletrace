"""Rule/template-based plain-English reasons (no LLM). Amounts formatted in Indian Rupees."""

from typing import Any


def inr(x: float) -> str:
    n = int(round(x))
    s = str(abs(n))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups) + "," + tail
    return ("-₹" if n < 0 else "₹") + s


def _pl(n: int, one: str, many: str) -> str:
    return one if n == 1 else many


def _sentence(key: str, f: dict[str, Any]) -> str:
    fo, fi = f["fan_out_15m"], f["fan_in_15m"]
    new = "new " if fo and f["new_beneficiary_count_15m"] >= fo else ""
    if key == "rapid_pass_through":
        span = f["pass_through_span_minutes"]
        within = f" within {span:.1f} minutes" if span is not None else " within 15 minutes"
        ratio = f["outflow_15m"] / f["inflow_15m"]
        if ratio >= 1:
            return (f"Forwarded {inr(f['outflow_15m'])}, more than the {inr(f['inflow_15m'])} received, "
                    f"to {fo} {new}{_pl(fo, 'beneficiary', 'beneficiaries')}{within}.")
        return (f"{round(ratio * 100)}% of the {inr(f['inflow_15m'])} received was forwarded to "
                f"{fo} {new}{_pl(fo, 'beneficiary', 'beneficiaries')}{within}.")
    if key == "fast_dwell":
        return f"Money stayed in the account for a median of only {f['dwell_minutes']:.1f} minutes before moving out."
    if key == "new_beneficiary_burst":
        return f"Paid {f['new_beneficiary_count_15m']} first-time beneficiaries within 15 minutes."
    if key == "fan_in_burst":
        base = f"Received transfers from {fi} accounts in {f['fan_in_span_minutes']:.1f} minutes"
        if fo >= 3:
            return f"{base} and paid out to {fo} {new}accounts."
        return base + "."
    if key == "circular_flow":
        path = " → ".join(f["cycle_path"])
        return (f"Funds looped back to this account across {len(f['cycle_path']) - 1} hops in "
                f"{f['cycle_span_minutes']:.1f} minutes ({path}).")
    if key == "shared_device":
        n = f["shared_device_count"]
        return f"Shares device ID with {n} other {_pl(n, 'account', 'accounts')} in the network."
    if key == "dormant_or_new":
        if f["is_dormant"]:
            return f"Account was dormant for {f['dormant_days']} days before this burst ({f['kyc_level']} KYC)."
        return f"Newly opened account ({f['account_age_days']} days old, {f['kyc_level']} KYC)."
    if key == "micro_splitting":
        return f"Split outgoing funds into {f['micro_split_count_15m']} transfers under ₹10,000 each (micro-splitting)."
    return key


SEVERITY = {"ESCALATE": "CRITICAL", "HOLD": "HIGH RISK", "MONITOR": "ELEVATED", "NORMAL": "LOW"}
ROLE = {
    "Hub-and-Spoke": "Likely mule hub in a Hub-and-Spoke ring",
    "Circular Flow": "Part of a Circular Flow loop returning funds to origin",
    "Rapid Pass-Through": "Likely pass-through mule forwarding funds within minutes",
    "Anomalous Velocity": "Anomalous transaction velocity",
}
PRIORITY = ["Hub-and-Spoke", "Circular Flow", "Rapid Pass-Through", "Anomalous Velocity"]


def explain(f: dict[str, Any], scored: dict[str, Any]) -> dict[str, Any]:
    reasons = [
        {"text": _sentence(s["key"], f), "points": s["points"], "signal": s["key"]}
        for s in sorted(scored["signals"], key=lambda s: -s["points"])
    ]
    pats = sorted(scored["patterns"], key=PRIORITY.index)
    sev = f"{SEVERITY[scored['tier']]} ({scored['score']}/100)"
    if not pats:
        summary = f"{sev}: No mule pattern detected."
    else:
        summary = f"{sev}: {ROLE[pats[0]]}."
        if len(pats) > 1:
            summary = summary[:-1] + f" (also {', '.join(pats[1:])})."
    return {"reasons": reasons, "summary": summary}
