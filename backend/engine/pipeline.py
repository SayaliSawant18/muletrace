"""Event processing pipeline.

ingest_transactions() is the ONE entry point for every transaction (seed, stream, simulated rings):
insert into Mongo -> enqueue (timestamp-sorted) -> single consumer task updates the live graph,
static-rule baseline, features + score for both parties, and upserts alerts / audit actions.
"""

import asyncio
import logging
import time
from collections import defaultdict, deque
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from statistics import mean
from typing import Any, Optional

from db import ACCOUNTS, ACTIONS, ALERTS, TRANSACTIONS, db
from engine.explain import explain
from engine.features import extract
from engine.graph import TxnGraph
from engine.scorer import TIER_RANK, score
from models import Action, Alert, Transaction

logger = logging.getLogger(__name__)

STATIC_THRESHOLD = 50_000
HOLD_MINUTES = 15
TIER_STATUS = {"MONITOR": "MONITORING", "HOLD": "HELD", "ESCALATE": "ESCALATED"}
MANUAL_FINAL = {"FROZEN", "CLEARED"}
PRUNE_EVERY_S = 30


class Engine:
    def __init__(self) -> None:
        self.graph = TxnGraph()
        self.queue: asyncio.Queue = asyncio.Queue()
        self.lock = asyncio.Lock()
        self.task: Optional[asyncio.Task] = None
        self._reset_counters()

    def _reset_counters(self) -> None:
        self.events_processed = 0
        self.latencies: deque[float] = deque(maxlen=500)
        self.ring_accounts: dict[str, set[str]] = defaultdict(set)
        self.mt_rings_detected: set[str] = set()
        self.static_rings: set[str] = set()
        self.static_flagged: set[str] = set()
        self._last_prune = time.monotonic()

    # ---------- lifecycle ----------
    async def load(self) -> None:
        """Rebuild graph + account cache from Mongo (last 24h of transactions)."""
        g = TxnGraph()
        g.set_accounts(await db[ACCOUNTS].find({}, {"_id": 0}).to_list(None))
        since = datetime.now(timezone.utc) - timedelta(hours=24)
        async for t in db[TRANSACTIONS].find({"timestamp": {"$gte": since}}, {"_id": 0}).sort("timestamp", 1):
            g.add_txn(t)
            if t.get("ring_id"):
                self.ring_accounts[t["ring_id"]].update((t["from_account"], t["to_account"]))
        self.graph = g
        self._drain()  # DB is the source of truth; anything queued before load is already in the graph

    def _drain(self) -> None:
        while not self.queue.empty():
            self.queue.get_nowait()
            self.queue.task_done()

    async def start(self) -> None:
        await self.load()
        if self.task is None or self.task.done():
            self.task = asyncio.create_task(self._consume())

    async def stop(self) -> None:
        if self.task:
            self.task.cancel()
            with suppress(asyncio.CancelledError):
                await self.task
            self.task = None

    async def reset(self) -> None:
        async with self.lock:
            self._drain()
            self._reset_counters()
            await self.load()

    def enqueue(self, txns: list[dict[str, Any]]) -> None:
        for t in sorted(txns, key=lambda t: t["timestamp"]):
            self.queue.put_nowait(t)

    async def flush(self, timeout: float = 2.0) -> None:
        with suppress(asyncio.TimeoutError):
            await asyncio.wait_for(self.queue.join(), timeout)

    # ---------- processing ----------
    async def _consume(self) -> None:
        while True:
            t = await self.queue.get()
            try:
                async with self.lock:
                    await self._process(t)
            except Exception:
                logger.exception("pipeline failed on %s", t.get("txn_id"))
            finally:
                self.queue.task_done()

    def _track_baseline(self, t: dict[str, Any]) -> None:
        """Static rule (> ₹50,000 single txn) evaluated on the same live events MuleTrace scores."""
        if t.get("ring_id"):
            self.ring_accounts[t["ring_id"]].update((t["from_account"], t["to_account"]))
        if t["amount"] > STATIC_THRESHOLD:
            self.static_flagged.update((t["from_account"], t["to_account"]))
            if t.get("ring_id"):
                self.static_rings.add(t["ring_id"])

    async def _process(self, t: dict[str, Any]) -> None:
        start = time.perf_counter()
        if not self.graph.add_txn(t):
            return
        self._track_baseline(t)
        cycle_members: set[str] = set()
        hold_now = False
        for acc in (t["from_account"], t["to_account"]):
            f, tier = await self._score_account(acc)
            hold_now |= TIER_RANK[tier] >= TIER_RANK["HOLD"]
            if f and f["in_cycle"]:
                cycle_members.update(f["cycle_path"])
        # a closed loop implicates every member, not just the two parties of the closing hop
        for acc in cycle_members - {t["from_account"], t["to_account"]}:
            _, tier = await self._score_account(acc)
            hold_now |= TIER_RANK[tier] >= TIER_RANK["HOLD"]
        # a ring counts as detected only if THIS ring's activity pushed a member to HOLD+ (not a stale peak)
        if hold_now and t.get("ring_id"):
            self.mt_rings_detected.add(t["ring_id"])
        self.latencies.append((time.perf_counter() - start) * 1000)
        self.events_processed += 1
        if time.monotonic() - self._last_prune > PRUNE_EVERY_S:
            self.graph.prune()
            self._last_prune = time.monotonic()

    async def _score_account(self, acc: str) -> tuple[Optional[dict[str, Any]], str]:
        """Returns (features, CURRENT tier) for the account."""
        meta = self.graph.accounts.get(acc)
        if meta is None:
            return None, "NORMAL"
        f = extract(self.graph, acc)
        s = score(f)
        prev_score, prev_tier = meta.get("risk_score", 0), meta.get("tier", "NORMAL")

        if s["score"] < 40:
            if prev_tier == "NORMAL" and s["score"] != prev_score:
                meta["risk_score"] = s["score"]
                await db[ACCOUNTS].update_one({"account_id": acc}, {"$set": {"risk_score": s["score"]}})
            return f, s["tier"]
        if prev_tier != "NORMAL" and s["score"] < prev_score:
            return f, s["tier"]  # alerts keep the peak score of the incident
        await self._upsert_alert(acc, meta, f, s)
        return f, s["tier"]

    async def _upsert_alert(self, acc: str, meta: dict[str, Any], f: dict[str, Any], s: dict[str, Any]) -> None:
        now = datetime.now(timezone.utc)
        tier = s["tier"]
        holds = tier in ("HOLD", "ESCALATE")
        meta["risk_score"], meta["tier"] = s["score"], tier
        expl = explain(f, s)
        existing = await db[ALERTS].find_one({"account_id": acc}, {"_id": 0})
        actions: list[Action] = []

        if existing is None:
            status = TIER_STATUS[tier]
            hold_until = now + timedelta(minutes=HOLD_MINUTES) if holds else None
            alert = Alert(
                account_id=acc, score=s["score"], tier=tier, patterns=s["patterns"], reasons=expl["reasons"],
                summary=expl["summary"], features=f, status=status, hold_until=hold_until,
                created_at=now, updated_at=now,
            )
            alert_id = alert.alert_id
            actions.append(Action(alert_id=alert_id, account_id=acc, action="AUTO_ALERT_CREATED", actor="auto",
                                  note=expl["summary"], at=now))
        else:
            alert_id = existing["alert_id"]
            escalated = TIER_RANK[tier] > TIER_RANK[existing["tier"]]
            status = existing["status"]
            hold_until = existing.get("hold_until")
            if escalated and status not in MANUAL_FINAL:
                status = TIER_STATUS[tier]
                if holds and hold_until is None:
                    hold_until = now + timedelta(minutes=HOLD_MINUTES)
            if escalated:
                actions.append(Action(alert_id=alert_id, account_id=acc, action="AUTO_TIER_ESCALATED", actor="auto",
                                      note=f"{existing['tier']} → {tier} ({existing['score']} → {s['score']})", at=now))

        auto_hold = holds and meta.get("status") == "active" and status not in MANUAL_FINAL
        if auto_hold:
            meta["status"] = "held"
            meta["hold_until"] = hold_until
            actions.append(Action(alert_id=alert_id, account_id=acc, action="AUTO_HOLD", actor="auto",
                                  note=f"Outbound debits held for {HOLD_MINUTES} minutes; inbound credits unaffected.",
                                  at=now))

        subgraph = self.graph.build_subgraph(acc)  # after meta update so the focus node shows the new tier
        if existing is None:
            doc = alert.model_dump()
            doc["subgraph"] = subgraph
            await db[ALERTS].insert_one(doc)
        else:
            await db[ALERTS].update_one(
                {"account_id": acc},
                {"$set": {
                    "score": s["score"], "tier": tier, "patterns": s["patterns"], "reasons": expl["reasons"],
                    "summary": expl["summary"], "features": f, "subgraph": subgraph, "status": status,
                    "hold_until": hold_until, "updated_at": now,
                }},
            )
        acct_set: dict[str, Any] = {"risk_score": s["score"], "tier": tier}
        if auto_hold:
            acct_set["status"] = "held"
        await db[ACCOUNTS].update_one({"account_id": acc}, {"$set": acct_set})
        if actions:
            await db[ACTIONS].insert_many([a.model_dump() for a in actions])

    # ---------- metrics ----------
    def latency_stats(self) -> tuple[float, float]:
        lat = sorted(self.latencies)
        if not lat:
            return 0.0, 0.0
        return round(mean(lat), 3), round(lat[int(0.95 * (len(lat) - 1))], 3)

    def comparison(self) -> dict[str, dict[str, int]]:
        accts = self.graph.accounts
        mules = {a for a, m in accts.items() if m.get("is_mule_truth")}
        mt_flagged = {a for a, m in accts.items() if m.get("tier", "NORMAL") != "NORMAL"}
        mt_rings = len(self.mt_rings_detected & set(self.ring_accounts))
        return {
            "muletrace": {
                "rings_detected": mt_rings,
                "mule_accounts_flagged": len(mt_flagged & mules),
                "false_positives": len(mt_flagged - mules),
            },
            "static_rule": {
                "rings_detected": len(self.static_rings),
                "mule_accounts_flagged": len(self.static_flagged & mules),
                "false_positives": len(self.static_flagged - mules),
            },
        }


engine = Engine()


def _sender_blocked(acc: str, now: datetime) -> bool:
    """Outbound debits from held (until hold_until) or frozen accounts are blocked; inbound is unaffected."""
    m = engine.graph.accounts.get(acc)
    if not m:
        return False
    if m.get("status") == "frozen":
        return True
    if m.get("status") == "held":
        until = m.get("hold_until")
        return until is None or until > now
    return False


async def ingest_transactions(txns: list[dict[str, Any]]) -> int:
    if not txns:
        return 0
    now = datetime.now(timezone.utc)
    docs = [Transaction(**t).model_dump() for t in txns]
    for d in docs:
        if _sender_blocked(d["from_account"], now):
            d["blocked"] = True
    await db[TRANSACTIONS].insert_many([dict(d) for d in docs])  # insert_many adds _id to its own copies
    engine.enqueue([d for d in docs if not d["blocked"]])  # blocked money never moved: keep it out of the graph
    return len(docs)


async def ingest_transaction(txn: dict[str, Any]) -> int:
    return await ingest_transactions([txn])


async def flush_queue(timeout: float = 2.0) -> None:
    await engine.flush(timeout)
