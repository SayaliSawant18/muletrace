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
from typing import Any, Awaitable, Callable, Optional

from db import ACCOUNTS, ACTIONS, ALERTS, TRANSACTIONS, db
from engine.explain import explain
from engine.features import extract
from engine.graph import TxnGraph, aware
from engine.scorer import TIER_RANK, score
from models import Action, Alert, Transaction

logger = logging.getLogger(__name__)

STATIC_THRESHOLD = 50_000
HOLD_MINUTES = 15
TIER_STATUS = {"MONITOR": "MONITORING", "HOLD": "HELD", "ESCALATE": "ESCALATED"}
MANUAL_FINAL = {"FROZEN", "CLEARED"}
OPEN_STATUSES = {"OPEN", "MONITORING", "HELD", "ESCALATED"}
PRUNE_EVERY_S = 30
EXPIRY_EVERY_S = 15


class Engine:
    def __init__(self) -> None:
        self.graph = TxnGraph()
        self.queue: asyncio.Queue = asyncio.Queue()
        self.lock = asyncio.Lock()
        self.task: Optional[asyncio.Task] = None
        self.expiry_task: Optional[asyncio.Task] = None
        self.gen = 0  # bumped on reset: queued events from an older generation are discarded
        self.alerts_cache: dict[str, dict[str, Any]] = {}  # account_id -> {alert_id, tier, score, status, hold_until}
        self._reset_counters()

    def _reset_counters(self) -> None:
        self.events_processed = 0
        self.latencies: deque[float] = deque(maxlen=500)
        self.ring_accounts: dict[str, set[str]] = defaultdict(set)
        self.mt_rings_detected: set[str] = set()
        self.static_rings: set[str] = set()
        self.static_flagged: set[str] = set()
        self.money_protected = 0.0
        self.event_seq = 0
        self._last_prune = time.monotonic()

    # ---------- lifecycle ----------
    async def load(self) -> None:
        """Rebuild graph + account cache from Mongo (last 24h of transactions)."""
        g = TxnGraph()
        g.set_accounts(await db[ACCOUNTS].find({}, {"_id": 0}).to_list(None))
        since = datetime.now(timezone.utc) - timedelta(hours=24)
        self.graph = g  # _track_baseline reads the new graph
        async for t in db[TRANSACTIONS].find({"timestamp": {"$gte": since}}, {"_id": 0}).sort("timestamp", 1):
            if t.get("ring_id"):  # ring membership includes blocked attempts
                self.ring_accounts[t["ring_id"]].update((t["from_account"], t["to_account"]))
            if t.get("blocked"):
                continue  # blocked money never moved
            g.add_txn(t)
            if not t.get("seed"):
                self._track_baseline(t)  # static ₹50k rule replays on the same live events it saw before
        # alert cache (no per-event alert lookups) + live hold expiry times into the account cache
        self.alerts_cache = {}
        async for a in db[ALERTS].find({}, {"_id": 0, "account_id": 1, "alert_id": 1, "tier": 1, "score": 1,
                                            "status": 1, "hold_until": 1}):
            a["hold_until"] = aware(a["hold_until"]) if a.get("hold_until") else None
            self.alerts_cache[a["account_id"]] = a
            if a["hold_until"] and a["account_id"] in g.accounts:
                g.accounts[a["account_id"]]["hold_until"] = a["hold_until"]
        agg = await db[TRANSACTIONS].aggregate(
            [{"$match": {"blocked": True}}, {"$group": {"_id": None, "s": {"$sum": "$amount"}}}]
        ).to_list(1)
        self.money_protected = round(agg[0]["s"], 2) if agg else 0.0
        self.events_processed = self.event_seq = await db[TRANSACTIONS].count_documents(
            {"seed": {"$ne": True}, "blocked": {"$ne": True}})
        # only rings whose own activity pushed a member to HOLD+ (marked on the txn at detection time)
        self.mt_rings_detected = set(await db[TRANSACTIONS].distinct("ring_id", {"ring_detected": True}))
        self._drain()  # DB is the source of truth; anything queued before load is already in the graph

    def _drain(self) -> None:
        while not self.queue.empty():
            self.queue.get_nowait()
            self.queue.task_done()

    async def start(self) -> None:
        await self.load()
        if self.task is None or self.task.done():
            self.task = asyncio.create_task(self._consume())
        if self.expiry_task is None or self.expiry_task.done():
            self.expiry_task = asyncio.create_task(self._expiry_loop())

    async def stop(self) -> None:
        for name in ("task", "expiry_task"):
            t = getattr(self, name)
            if t:
                t.cancel()
                with suppress(asyncio.CancelledError):
                    await t
                setattr(self, name, None)

    async def _expiry_loop(self) -> None:
        while True:
            await asyncio.sleep(EXPIRY_EVERY_S)
            try:
                await self.expire_holds()
            except Exception:
                logger.exception("hold expiry failed")

    async def expire_holds(self) -> int:
        """Release outbound holds whose 15 minutes are up (HELD -> MONITORING; ESCALATED keeps status)."""
        now = datetime.now(timezone.utc)
        expired = await db[ALERTS].find(
            {"status": {"$in": ["HELD", "ESCALATED"]}, "hold_until": {"$ne": None, "$lte": now}}, {"_id": 0}
        ).to_list(None)
        for a in expired:
            acc = a["account_id"]
            new_status = "MONITORING" if a["status"] == "HELD" else a["status"]
            if acc in self.alerts_cache:
                self.alerts_cache[acc].update(status=new_status, hold_until=None)
            await db[ALERTS].update_one(
                {"alert_id": a["alert_id"]}, {"$set": {"status": new_status, "hold_until": None, "updated_at": now}}
            )
            meta = self.graph.accounts.get(acc)
            if meta is not None and meta.get("status") == "held":
                meta["status"], meta["hold_until"] = "active", None
            await db[ACCOUNTS].update_one({"account_id": acc, "status": "held"}, {"$set": {"status": "active"}})
            await db[ACTIONS].insert_one(Action(alert_id=a["alert_id"], account_id=acc, action="AUTO_HOLD_EXPIRED",
                                                actor="auto", note="15-minute outbound hold expired", at=now).model_dump())
        return len(expired)

    async def apply_action(self, alert_id: str, action: str, note: Optional[str]) -> Optional[list[str]]:
        """Investigator triage. Returns frozen account ids (freeze_ring) or [] ; None if alert missing."""
        async with self.lock:
            alert = await db[ALERTS].find_one({"alert_id": alert_id}, {"_id": 0})
            if not alert:
                return None
            now = datetime.now(timezone.utc)
            acc = alert["account_id"]
            meta = self.graph.accounts.get(acc, {})
            hold = now + timedelta(minutes=HOLD_MINUTES)
            note = note or ""
            frozen: list[str] = []

            async def set_state(aid: str, alert_status: Optional[str], acct_status: str, hold_until, act: str, n: str):
                m = self.graph.accounts.get(aid)
                if m is not None:  # in-memory first so blocking takes effect immediately
                    m["status"], m["hold_until"] = acct_status, hold_until
                a_doc = self.alerts_cache.get(aid)
                if alert_status and a_doc:
                    a_doc.update(status=alert_status, hold_until=hold_until)
                    await db[ALERTS].update_one({"account_id": aid}, {"$set": {
                        "status": alert_status, "hold_until": hold_until, "updated_at": now}})
                await db[ACCOUNTS].update_one({"account_id": aid}, {"$set": {"status": acct_status}})
                await db[ACTIONS].insert_one(Action(alert_id=a_doc["alert_id"] if a_doc else alert_id, account_id=aid,
                                                    action=act, actor="investigator", note=n, at=now).model_dump())

            if action == "monitor":
                await set_state(acc, "MONITORING", "active", None, "MONITOR", note)
            elif action == "hold":
                await set_state(acc, "HELD", "held", hold, "HOLD_15M", note or "Outbound debits held for 15 minutes")
            elif action == "escalate":
                keep = meta.get("hold_until") if meta.get("status") in ("held", "frozen") else None
                st = "frozen" if meta.get("status") == "frozen" else "held"
                await set_state(acc, "ESCALATED", st, None if st == "frozen" else (keep or hold), "ESCALATE",
                                note or "Escalated to fraud operations")
            elif action == "clear":
                await set_state(acc, "CLEARED", "active", None, "CLEAR_FALSE_POSITIVE", note or "Cleared as false positive")
            elif action == "freeze_ring":
                targets = await self.freeze_targets(acc)
                for aid in targets:
                    await set_state(aid, "FROZEN", "frozen", None, "FREEZE_RING",
                                    note or (f"Frozen as part of ring around {acc}" if aid == acc else f"Linked account {aid} frozen with ring around {acc}"))
                    frozen.append(aid)
            return frozen

    async def freeze_targets(self, acc: str) -> list[str]:
        """Exact Freeze Ring set (shared by preview + action): focus + accounts within 2 hops over
        simulated/suspicious transfers (any time in the live graph) that are flagged (MONITOR+ tier or an
        open alert) or share the focus device. Benign-only links, CLEARED and already-frozen accounts excluded."""
        G, accts = self.graph.G, self.graph.accounts
        if acc not in G:
            return [acc]
        seen, frontier = {acc}, [acc]
        for _ in range(2):
            nxt = []
            for n in frontier:
                links = [(v, d) for _, v, d in G.out_edges(n, data=True)] + [(u, d) for u, _, d in G.in_edges(n, data=True)]
                for m, d in links:
                    if m not in seen and d.get("source", "benign") != "benign":
                        seen.add(m)
                        nxt.append(m)
            frontier = nxt
        cand = seen - {acc}
        status = {a["account_id"]: a["status"] async for a in db[ALERTS].find(
            {"account_id": {"$in": list(cand)}}, {"account_id": 1, "status": 1})}
        dev = accts.get(acc, {}).get("device_id")
        out = [acc]
        for n in sorted(cand):
            m = accts.get(n, {})
            if status.get(n) == "CLEARED" or m.get("status") == "frozen":
                continue
            if m.get("tier", "NORMAL") != "NORMAL" or status.get(n) in OPEN_STATUSES or (dev and m.get("device_id") == dev):
                out.append(n)
        return out

    async def reset(self, purge: Optional[Callable[[], Awaitable[Any]]] = None) -> Any:
        """Under the pipeline lock: drain the queue, run `purge` (DB deletes), then rebuild state.
        Bumping `gen` drops an event a worker already dequeued but has not processed yet."""
        async with self.lock:
            self.gen += 1
            self._drain()
            result = await purge() if purge else None
            self._reset_counters()
            self.alerts_cache = {}
            await self.load()
            return result

    def enqueue(self, txns: list[dict[str, Any]], gen: Optional[int] = None) -> None:
        gen = self.gen if gen is None else gen
        for t in sorted(txns, key=lambda t: t["timestamp"]):
            self.queue.put_nowait((gen, t))

    async def flush(self, timeout: float = 8.0) -> None:
        with suppress(asyncio.TimeoutError):
            await asyncio.wait_for(self.queue.join(), timeout)

    # ---------- processing ----------
    async def _consume(self) -> None:
        while True:
            gen, t = await self.queue.get()
            try:
                async with self.lock:
                    if gen == self.gen:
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
        writes: list[Awaitable[Any]] = []  # Mongo persistence, awaited after the latency sample
        cycle_members: set[str] = set()
        hold_now = False
        for acc in (t["from_account"], t["to_account"]):
            f, tier = self._score_account(acc, writes)
            hold_now |= TIER_RANK[tier] >= TIER_RANK["HOLD"]
            if f and f["in_cycle"]:
                cycle_members.update(f["cycle_path"])
        # a closed loop implicates every member, not just the two parties of the closing hop
        for acc in cycle_members - {t["from_account"], t["to_account"]}:
            _, tier = self._score_account(acc, writes)
            hold_now |= TIER_RANK[tier] >= TIER_RANK["HOLD"]
        # a ring counts as detected only if THIS ring's activity pushed a member to HOLD+ (not a stale peak)
        if hold_now and t.get("ring_id") and t["ring_id"] not in self.mt_rings_detected:
            self.mt_rings_detected.add(t["ring_id"])
            writes.append(db[TRANSACTIONS].update_one({"txn_id": t["txn_id"]}, {"$set": {"ring_detected": True}}))
        self.latencies.append((time.perf_counter() - start) * 1000)  # engine speed, excludes DB round-trips
        if writes:
            # return_exceptions: every sibling write finishes before the lock is released
            results = await asyncio.gather(*writes, return_exceptions=True)
            if any(isinstance(r, BaseException) for r in results):
                logger.error("persistence failed on %s: %s", t.get("txn_id"),
                             [r for r in results if isinstance(r, BaseException)])
                await self._resync_alerts({t["from_account"], t["to_account"], *cycle_members})
        self.events_processed += 1
        self.event_seq += 1
        if time.monotonic() - self._last_prune > PRUNE_EVERY_S:
            self.graph.prune()
            self._last_prune = time.monotonic()

    async def _resync_alerts(self, accs: set[str]) -> None:
        """After a failed write, re-read these accounts' alerts so the cache never points at a missing row."""
        for acc in accs:
            self.alerts_cache.pop(acc, None)
        with suppress(Exception):
            async for a in db[ALERTS].find({"account_id": {"$in": list(accs)}}, {
                    "_id": 0, "account_id": 1, "alert_id": 1, "tier": 1, "score": 1, "status": 1, "hold_until": 1}):
                a["hold_until"] = aware(a["hold_until"]) if a.get("hold_until") else None
                self.alerts_cache[a["account_id"]] = a

    def _score_account(self, acc: str, writes: list[Awaitable[Any]]) -> tuple[Optional[dict[str, Any]], str]:
        """Returns (features, CURRENT tier) for the account; queues its Mongo writes onto `writes`."""
        meta = self.graph.accounts.get(acc)
        if meta is None:
            return None, "NORMAL"
        f = extract(self.graph, acc)
        s = score(f)
        prev_score, prev_tier = meta.get("risk_score", 0), meta.get("tier", "NORMAL")

        if s["score"] < 40:
            if prev_tier == "NORMAL" and s["score"] != prev_score:
                meta["risk_score"] = s["score"]
                writes.append(db[ACCOUNTS].update_one({"account_id": acc}, {"$set": {"risk_score": s["score"]}}))
            return f, s["tier"]
        if prev_tier != "NORMAL" and s["score"] < prev_score:
            return f, s["tier"]  # alerts keep the peak score of the incident
        self._upsert_alert(acc, meta, f, s, writes)
        return f, s["tier"]

    def _upsert_alert(self, acc: str, meta: dict[str, Any], f: dict[str, Any], s: dict[str, Any],
                      writes: list[Awaitable[Any]]) -> None:
        now = datetime.now(timezone.utc)
        tier = s["tier"]
        holds = tier in ("HOLD", "ESCALATE")
        meta["risk_score"], meta["tier"] = s["score"], tier
        expl = explain(f, s)
        existing = self.alerts_cache.get(acc)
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

        auto_hold = holds and meta.get("status") == "active" and status not in MANUAL_FINAL and (
            existing is None or TIER_RANK[tier] > TIER_RANK[existing["tier"]]
        )  # only on creation / escalation, so an investigator's Monitor decision isn't overridden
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
            writes.append(db[ALERTS].insert_one(doc))
        else:
            writes.append(db[ALERTS].update_one(
                {"account_id": acc},
                {"$set": {
                    "score": s["score"], "tier": tier, "patterns": s["patterns"], "reasons": expl["reasons"],
                    "summary": expl["summary"], "features": f, "subgraph": subgraph, "status": status,
                    "hold_until": hold_until, "updated_at": now,
                }},
            ))
        self.alerts_cache[acc] = {"account_id": acc, "alert_id": alert_id, "tier": tier, "score": s["score"],
                                  "status": status, "hold_until": hold_until}
        acct_set: dict[str, Any] = {"risk_score": s["score"], "tier": tier}
        if auto_hold:
            acct_set["status"] = "held"
        writes.append(db[ACCOUNTS].update_one({"account_id": acc}, {"$set": acct_set}))
        if actions:
            writes.append(db[ACTIONS].insert_many([a.model_dump() for a in actions]))

    # ---------- metrics ----------
    def latency_history(self) -> list[dict[str, Any]]:
        last = list(self.latencies)[-30:]
        start = self.event_seq - len(last) + 1
        return [{"index": start + i, "latency_ms": round(v, 3)} for i, v in enumerate(last)]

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
    gen = engine.gen  # captured before the insert: a reset during the await makes this batch stale
    now = datetime.now(timezone.utc)
    docs = [Transaction(**t).model_dump() for t in txns]
    for d in docs:
        if _sender_blocked(d["from_account"], now):
            d["blocked"] = True
            engine.money_protected = round(engine.money_protected + d["amount"], 2)
    await db[TRANSACTIONS].insert_many([dict(d) for d in docs])  # insert_many adds _id to its own copies
    if engine.gen != gen:  # Reset Demo ran while inserting: drop this pre-reset batch
        await db[TRANSACTIONS].delete_many({"txn_id": {"$in": [d["txn_id"] for d in docs]}})
        return 0
    engine.enqueue([d for d in docs if not d["blocked"]], gen)  # blocked money never moved: keep it out of the graph
    return len(docs)


async def ingest_transaction(txn: dict[str, Any]) -> int:
    return await ingest_transactions([txn])


async def flush_queue(timeout: float = 8.0) -> None:
    await engine.flush(timeout)
