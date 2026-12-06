"""Synthetic traffic generator: benign UPI/IMPS/NEFT traffic plus injected mule rings.

Every transaction is inserted through engine.pipeline.ingest_transactions.
"""

import random
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException

from db import ACCOUNTS, db
from engine.pipeline import ingest_transactions
from models import Transaction
from simulator.indian_data import EMPLOYERS, UTILITY_MERCHANTS

Acct = dict[str, Any]
Txn = dict[str, Any]

_cache: dict[str, list[Acct]] = {}


async def load_cache() -> None:
    accts = await db[ACCOUNTS].find({}, {"_id": 0}).to_list(None)
    benign = [a for a in accts if not a.get("is_mule_truth")]
    savings = [a for a in benign if a["account_type"] == "savings"]
    _cache.clear()
    _cache.update(
        savings=savings,
        current=[a for a in benign if a["account_type"] == "current" and a["holder_name"] not in EMPLOYERS],
        employers=[a for a in benign if a["holder_name"] in EMPLOYERS],
        shops=[a for a in benign if a["account_type"] == "merchant" and a["holder_name"] not in UTILITY_MERCHANTS],
        utilities=[a for a in benign if a["holder_name"] in UTILITY_MERCHANTS],
        mules=[a for a in accts if a.get("is_mule_truth")],
        landlords=savings[:15],
    )


def make_txn(
    src: Acct,
    dst: Acct,
    amount: float,
    channel: str,
    ts: datetime,
    source: str = "benign",
    ring_id: Optional[str] = None,
    device_id: Optional[str] = None,
    new_benef: bool = False,
) -> Txn:
    return Transaction(
        from_account=src["account_id"],
        to_account=dst["account_id"],
        amount=round(float(amount), 2),
        channel=channel,  # type: ignore[arg-type]
        timestamp=ts,
        device_id=device_id or src["device_id"],
        is_new_beneficiary=new_benef,
        source=source,  # type: ignore[arg-type]
        ring_id=ring_id,
    ).model_dump()


# ---------------- benign ----------------
def gen_benign(ts: datetime) -> list[Txn]:
    """One benign 'event' (a bill split yields 3-4 transactions)."""
    c = _cache
    r = random.random()
    if r < 0.40:  # P2P
        a, b = random.sample(c["savings"] + c["current"], 2)
        amt = round(random.uniform(100, 5000) / 10) * 10
        ch = "UPI" if random.random() < 0.85 else "IMPS"
        return [make_txn(a, b, amt, ch, ts, new_benef=random.random() < 0.08)]
    if r < 0.75:  # merchant payment (high fan-in, merchants do not forward)
        a, m = random.choice(c["savings"]), random.choice(c["shops"])
        return [make_txn(a, m, random.uniform(50, 2000), "UPI", ts)]
    if r < 0.85:  # bill split: 1 payer -> 3-4 friends (spaced a few seconds apart, never in the future)
        payer, *friends = random.sample(c["savings"], random.randint(4, 5))
        out, t = [], ts
        for f in friends:
            out.append(make_txn(payer, f, round(random.uniform(150, 1500)), "UPI", t))
            t -= timedelta(seconds=random.randint(5, 40))
        return out
    if r < 0.90:  # rent
        landlord = random.choice(c["landlords"])
        tenant = random.choice([s for s in c["savings"] if s is not landlord])
        amt = round(random.uniform(8000, 25000) / 100) * 100
        return [make_txn(tenant, landlord, amt, random.choice(["IMPS", "NEFT"]), ts)]
    if r < 0.95:  # salary credit
        emp, s = random.choice(c["employers"]), random.choice(c["savings"])
        return [make_txn(emp, s, round(random.uniform(25000, 80000) / 500) * 500, "NEFT", ts)]
    a, u = random.choice(c["savings"]), random.choice(c["utilities"])  # utility / recharge
    return [make_txn(a, u, round(random.uniform(199, 3000)), "UPI", ts)]


async def backfill_benign(n: int = 1500) -> int:
    now = datetime.now(timezone.utc)
    txns: list[Txn] = []
    while len(txns) < n:
        txns += gen_benign(now - timedelta(seconds=random.uniform(60, 86400)))
    return await ingest_transactions([{**t, "seed": True} for t in txns[:n]])


# ---------------- mule rings ----------------
# event = (offset_minutes, src, dst, amount, channel, device_override, is_new_beneficiary)
Event = tuple[float, Acct, Acct, float, str, Optional[str], bool]


def _split(total: float, n: int, cap: Optional[float] = None) -> list[float]:
    while True:
        w = [random.uniform(0.75, 1.25) for _ in range(n)]
        s = sum(w)
        parts = [round(total * x / s, 2) for x in w]
        if cap is None or max(parts) < cap:
            return parts
        n += 1


def _finalize(events: list[Event], source: str, ring_id: str) -> list[Txn]:
    """Backdate so the last transaction lands at 'now'."""
    max_off = max(e[0] for e in events)
    base = datetime.now(timezone.utc) - timedelta(minutes=max_off)
    return [
        make_txn(src, dst, amt, ch, base + timedelta(minutes=off), source, ring_id, dev, nb)
        for off, src, dst, amt, ch, dev, nb in sorted(events, key=lambda e: e[0])
    ]


def _mules() -> list[Acct]:
    """Mule pool with currently active accounts first (held/frozen senders would just be blocked)."""
    from engine.pipeline import engine  # local import: engine owns live status

    status = {a: m.get("status", "active") for a, m in engine.graph.accounts.items()}
    mules = list(_cache["mules"])
    random.shuffle(mules)
    return sorted(mules, key=lambda m: status.get(m["account_id"], "active") != "active")


def _pass_through() -> list[Event]:
    c = _cache
    pool = _mules()
    victim, mule = random.choice(c["savings"]), pool[0]
    others = pool[1:]
    benefs = others[: random.randint(4, 5)]
    amount = round(random.uniform(40000, 60000) / 100) * 100
    ev: list[Event] = [(0.0, victim, mule, amount, random.choice(["IMPS", "UPI"]), None, True)]

    parts = _split(amount * random.uniform(0.85, 0.95), len(benefs), cap=10000)  # micro-splitting < Rs 10k
    end = random.uniform(2, 8)
    times = sorted(random.uniform(0.5, end) for _ in parts)
    times[-1] = end
    received: dict[str, float] = defaultdict(float)
    for i, (t, p) in enumerate(zip(times, parts)):
        b = benefs[i % len(benefs)]
        ev.append((t, mule, b, p, "UPI", None, True))
        received[b["account_id"]] += p

    pool = [m for m in others if m not in benefs] + random.sample(c["savings"], 3)  # cash-out accounts
    for b in random.sample(benefs, random.randint(1, 2)):  # 2nd hop
        targets = random.sample(pool, random.randint(1, 2))
        t = end + random.uniform(1, 3)
        for tg, p in zip(targets, _split(received[b["account_id"]] * random.uniform(0.9, 0.97), len(targets))):
            ev.append((t, b, tg, p, "UPI", None, True))
            t += random.uniform(0.3, 1)
    return ev


def _circular() -> list[Event]:
    ring = _mules()[: random.randint(3, 5)]
    amt, t, ev = float(round(random.uniform(20000, 50000))), 0.0, []
    for i, src in enumerate(ring):
        ev.append((t, src, ring[(i + 1) % len(ring)], round(amt, 2), random.choice(["UPI", "IMPS"]), None, True))
        amt *= 1 - random.uniform(0.01, 0.03)  # 1-3% skim per hop
        t += random.uniform(1, 3.8)
    return ev


def _hub_spoke() -> list[Event]:
    mules = _mules()
    by_dev: dict[str, list[Acct]] = defaultdict(list)
    for m in mules:
        by_dev[m["device_id"]].append(m)
    n_spokes = random.randint(6, 10)
    senders = mules[: n_spokes + 1]  # active-first: hub + spokes are the accounts that must send
    shared = [m for m in senders if len(by_dev[m["device_id"]]) > 1]
    hub = random.choice(shared or senders)
    spokes = [m for m in senders if m is not hub][:n_spokes]
    rest = [m for m in mules if m is not hub and m not in spokes]
    outs = rest[: random.randint(5, 7)]

    ev: list[Event] = []
    total_in = 0.0
    for s, t in zip(spokes, sorted(random.uniform(0, 10) for _ in spokes)):
        amt = round(random.uniform(3000, 9000))
        total_in += amt
        dev = hub["device_id"] if (s["device_id"] == hub["device_id"] or random.random() < 0.5) else None
        ev.append((t, s, hub, amt, "UPI", dev, True))
    out_times = sorted(10 + random.uniform(0.5, 5) for _ in outs)
    for o, t, p in zip(outs, out_times, _split(total_in * random.uniform(0.88, 0.95), len(outs))):
        ev.append((t, hub, o, p, random.choice(["UPI", "IMPS"]), None, True))
    return ev


async def attempt_cashout(account_id: str, lo: float = 15_000, hi: float = 35_000) -> dict[str, Any]:
    """Synthetic outbound transfer from account_id to a random external account (goes through ingest)."""
    from engine.pipeline import engine

    src = engine.graph.accounts[account_id]
    dst = random.choice([s for s in _cache["savings"] if s["account_id"] != account_id])
    t = make_txn(src, dst, round(random.uniform(lo, hi) / 100) * 100, "IMPS", datetime.now(timezone.utc),
                 source="sim_cashout", new_benef=True)
    await ingest_transactions([t])
    return t


_PATTERNS = {"pass_through": _pass_through, "circular": _circular, "hub_spoke": _hub_spoke}


_MIN_ACTIVE = {"pass_through": 8, "circular": 5, "hub_spoke": 11}  # active senders each pattern needs


async def simulate(pattern: str) -> dict[str, Any]:
    if pattern == "random":
        pattern = random.choice(list(_PATTERNS))
    from engine.pipeline import engine  # local import: engine owns live status

    active = sum(1 for m in _cache["mules"]
                 if engine.graph.accounts.get(m["account_id"], {}).get("status", "active") == "active")
    if active < _MIN_ACTIVE[pattern]:
        raise HTTPException(409, f"Only {active} active mule accounts left (frozen/held). Reset the demo to run another ring.")
    ring_id = "RING-" + uuid.uuid4().hex[:6].upper()
    txns = _finalize(_PATTERNS[pattern](), f"sim_{pattern}", ring_id)
    created = await ingest_transactions(txns)
    involved: list[str] = []
    for t in txns:
        for a in (t["from_account"], t["to_account"]):
            if a not in involved:
                involved.append(a)
    return {"pattern": pattern, "ring_id": ring_id, "accounts_involved": involved, "transactions_created": created}
