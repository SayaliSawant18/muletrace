"""Alerts + live account graph/features endpoints."""

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from db import ACCOUNTS, ACTIONS, ALERTS, db
from engine.explain import explain
from engine.features import extract
from engine.pipeline import engine
from engine.scorer import score
from models import Action, AlertStatus, AlertView, FeatureReport, Subgraph, Tier

router = APIRouter()


async def _views(docs: list[dict], recent: Optional[int]) -> list[AlertView]:
    ids = [d["account_id"] for d in docs]
    accts = {
        a["account_id"]: a
        async for a in db[ACCOUNTS].find(
            {"account_id": {"$in": ids}}, {"_id": 0, "account_id": 1, "holder_name": 1, "upi_id": 1, "account_type": 1}
        )
    }
    acts: dict[str, list[Action]] = {}
    async for a in db[ACTIONS].find({"alert_id": {"$in": [d["alert_id"] for d in docs]}}, {"_id": 0}).sort("at", -1):
        lst = acts.setdefault(a["alert_id"], [])
        if recent is None or len(lst) < recent:
            lst.append(Action(**a))
    out = []
    for d in docs:
        a = accts.get(d["account_id"], {})
        out.append(AlertView(**d, holder_name=a.get("holder_name"), upi_id=a.get("upi_id"),
                             account_type=a.get("account_type"), actions=acts.get(d["alert_id"], [])))
    return out


@router.get("/alerts", response_model=list[AlertView])
async def list_alerts(
    status: Optional[AlertStatus] = None, tier: Optional[Tier] = None, limit: int = Query(50, ge=1, le=500)
):
    q: dict = {}
    if status:
        q["status"] = status
    if tier:
        q["tier"] = tier
    docs = await db[ALERTS].find(q, {"_id": 0, "subgraph": 0}).sort([("score", -1), ("updated_at", -1)]).to_list(limit)
    return await _views(docs, recent=5)


@router.get("/alerts/{alert_id}", response_model=AlertView)
async def get_alert(alert_id: str):
    doc = await db[ALERTS].find_one({"alert_id": alert_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="alert not found")
    return (await _views([doc], recent=None))[0]


@router.get("/accounts/{account_id}/graph", response_model=Subgraph)
async def account_graph(account_id: str, hops: int = Query(2, ge=1, le=3)):
    if account_id not in engine.graph.accounts:
        raise HTTPException(status_code=404, detail="account not found")
    return engine.graph.build_subgraph(account_id, hops=hops)


@router.get("/accounts/{account_id}/features", response_model=FeatureReport)
async def account_features(account_id: str):
    if account_id not in engine.graph.accounts:
        raise HTTPException(status_code=404, detail="account not found")
    f = extract(engine.graph, account_id)
    s = score(f)
    e = explain(f, s)
    return FeatureReport(account_id=account_id, features=f, score=s["score"], tier=s["tier"],
                         patterns=s["patterns"], signals=s["signals"], reasons=e["reasons"], summary=e["summary"])
