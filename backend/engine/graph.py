"""Live in-memory account graph (networkx MultiDiGraph) + pattern queries.

Edges: from_account -> to_account, key = txn_id, data {txn_id, amount, timestamp, source, ring_id, new_benef}.
Pure in-memory: no DB access here (the pipeline loads data into it).
"""

import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable, Optional

import networkx as nx

MAX_EDGES = 20_000
RETENTION = timedelta(hours=24)

# Circular-flow guardrails ("follow the money"): every hop must move >= ₹10,000, keep 85-102% of the
# previous hop's value, and the loop must be time-ordered from its earliest edge.
CYCLE_MIN_AMOUNT = 10_000
CYCLE_RETAIN = (0.85, 1.02)
CYCLE_TIME_BUDGET_S = 0.010


def aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


class TxnGraph:
    def __init__(self) -> None:
        self.G = nx.MultiDiGraph()
        self.accounts: dict[str, dict[str, Any]] = {}
        self.devices: dict[str, set[str]] = defaultdict(set)
        self.last_ts: dict[str, datetime] = {}
        self.latest_ts: Optional[datetime] = None  # newest event anywhere in the graph
        self._order: deque = deque()

    # ---------- loading ----------
    def set_accounts(self, accts: Iterable[dict[str, Any]]) -> None:
        self.accounts = {a["account_id"]: dict(a) for a in accts}
        self.devices = defaultdict(set)
        for aid, a in self.accounts.items():
            self.devices[a["device_id"]].add(aid)
            self.G.add_node(aid)

    def add_txn(self, t: dict[str, Any]) -> bool:
        u, v, k = t["from_account"], t["to_account"], t["txn_id"]
        if self.G.has_edge(u, v, key=k):
            return False
        ts = aware(t["timestamp"])
        self.G.add_edge(
            u, v, key=k, txn_id=k, amount=float(t["amount"]), timestamp=ts,
            source=t.get("source", "benign"), ring_id=t.get("ring_id"), new_benef=bool(t.get("is_new_beneficiary")),
        )
        self._order.append((ts, u, v, k))
        for a in (u, v):
            if a not in self.last_ts or ts > self.last_ts[a]:
                self.last_ts[a] = ts
        if self.latest_ts is None or ts > self.latest_ts:
            self.latest_ts = ts
        if len(self._order) > MAX_EDGES:
            self.prune()
        return True

    def prune(self, now: Optional[datetime] = None) -> int:
        cutoff = (now or datetime.now(timezone.utc)) - RETENTION
        removed = 0
        while self._order and (self._order[0][0] < cutoff or len(self._order) > MAX_EDGES):
            _, u, v, k = self._order.popleft()
            if self.G.has_edge(u, v, key=k):
                self.G.remove_edge(u, v, key=k)
                removed += 1
        return removed

    @property
    def edge_count(self) -> int:
        return self.G.number_of_edges()

    # ---------- queries ----------
    def window_edges(
        self, account_id: str, window_minutes: float = 15, ref: Optional[datetime] = None
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """(inbound, outbound) edges within `window_minutes` before the account's latest event."""
        ref = ref or self.last_ts.get(account_id)
        if ref is None or account_id not in self.G:
            return [], []
        lo = ref - timedelta(minutes=window_minutes)
        inbound = [
            {"counterparty": u, **d} for u, _, d in self.G.in_edges(account_id, data=True) if lo <= d["timestamp"] <= ref
        ]
        outbound = [
            {"counterparty": v, **d} for _, v, d in self.G.out_edges(account_id, data=True) if lo <= d["timestamp"] <= ref
        ]
        inbound.sort(key=lambda e: e["timestamp"])
        outbound.sort(key=lambda e: e["timestamp"])
        return inbound, outbound

    def find_cycles(self, account_id: str, max_hops: int = 5, window_minutes: float = 60) -> Optional[dict[str, Any]]:
        """Shortest (then most recent) value-preserving, time-ordered loop through account_id.

        Returns {"path": [acc, ..., acc] (starting at account_id), "hops", "span_minutes"} or None.
        """
        own = self.last_ts.get(account_id)
        if own is None:
            return None
        # window ends at the newest graph event, so a loop closed by a hop *after* this account's
        # own last transaction is still visible to every intermediate member
        ref = max(own, self.latest_ts or own)
        lo = ref - timedelta(minutes=window_minutes)
        deadline = time.perf_counter() + CYCLE_TIME_BUDGET_S
        best: Optional[tuple[tuple[int, float], list[dict[str, Any]]]] = None

        def outs(node: str):
            for _, v, d in self.G.out_edges(node, data=True):
                if d["amount"] >= CYCLE_MIN_AMOUNT and lo <= d["timestamp"] <= ref:
                    yield v, {**d, "_target": v}

        def valid(edges: list[dict[str, Any]]) -> bool:
            i0 = min(range(len(edges)), key=lambda i: edges[i]["timestamp"])
            rot = edges[i0:] + edges[:i0]
            for a, b in zip(rot, rot[1:]):
                if b["timestamp"] <= a["timestamp"]:
                    return False
                if not (CYCLE_RETAIN[0] * a["amount"] <= b["amount"] <= CYCLE_RETAIN[1] * a["amount"]):
                    return False
            return True

        def dfs(node: str, path: list[str], edges: list[dict[str, Any]]) -> None:
            nonlocal best
            if time.perf_counter() > deadline:
                return
            for v, d in outs(node):
                if v == account_id and len(edges) >= 1:
                    cyc = edges + [d]
                    if valid(cyc):
                        key = (len(cyc), -max(e["timestamp"] for e in cyc).timestamp())
                        if best is None or key < best[0]:
                            best = (key, cyc)
                elif v not in path and len(edges) + 1 < max_hops:
                    dfs(v, path + [v], edges + [d])

        dfs(account_id, [account_id], [])
        if best is None:
            return None
        cyc = best[1]
        path = [account_id] + [e["_target"] for e in cyc]
        ts = [e["timestamp"] for e in cyc]
        return {"path": path, "hops": len(cyc), "span_minutes": round((max(ts) - min(ts)).total_seconds() / 60, 1)}

    def shared_device_accounts(self, account_id: str) -> list[str]:
        a = self.accounts.get(account_id)
        if not a:
            return []
        return sorted(x for x in self.devices.get(a["device_id"], set()) if x != account_id)

    def node_view(self, aid: str, focus: bool = False) -> dict[str, Any]:
        a = self.accounts.get(aid, {})
        return {
            "id": aid,
            "name": a.get("holder_name", aid),
            "account_type": a.get("account_type"),
            "tier": a.get("tier", "NORMAL"),
            "score": a.get("risk_score", 0),
            "status": a.get("status", "active"),
            "is_focus": focus,
            "device_id": a.get("device_id"),
        }

    def build_subgraph(
        self, account_id: str, hops: int = 2, window_minutes: float = 60, max_nodes: int = 40
    ) -> dict[str, list[dict[str, Any]]]:
        ref = self.last_ts.get(account_id)
        if ref is None or account_id not in self.G:
            return {"nodes": [self.node_view(account_id, True)] if account_id in self.accounts else [], "edges": []}
        lo = ref - timedelta(minutes=window_minutes)

        def in_win(d: dict[str, Any]) -> bool:
            return lo <= d["timestamp"] <= ref

        def neighbours(n: str) -> list[str]:
            cands = [(d, u) for u, _, d in self.G.in_edges(n, data=True) if in_win(d)]
            cands += [(d, v) for _, v, d in self.G.out_edges(n, data=True) if in_win(d)]
            # suspicious/simulated money first, then larger amounts
            cands.sort(key=lambda c: (c[0]["source"] != "benign", c[0]["amount"]), reverse=True)
            return [m for _, m in cands]

        seen = {account_id}
        order = [account_id]
        frontier = [account_id]
        for _ in range(hops):
            nxt = []
            for n in frontier:
                for m in neighbours(n):
                    if m not in seen and len(seen) < max_nodes:
                        seen.add(m)
                        order.append(m)
                        nxt.append(m)
            frontier = nxt

        edges = [
            {
                "source": u, "target": v, "amount": d["amount"], "timestamp": d["timestamp"].isoformat(),
                "txn_id": d["txn_id"], "source_type": d["source"],
            }
            for u in order
            for _, v, d in self.G.out_edges(u, data=True)
            if v in seen and in_win(d)
        ]
        return {"nodes": [self.node_view(n, n == account_id) for n in order], "edges": edges}
