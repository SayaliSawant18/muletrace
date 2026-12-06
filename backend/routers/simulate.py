"""Mule ring injection + demo reset."""

from typing import Literal

from fastapi import APIRouter

from db import ACCOUNTS, ACTIONS, ALERTS, TRANSACTIONS, db
from models import ResetResult, SimulateResult
from simulator.generator import simulate
from simulator.stream import stream

router = APIRouter()


@router.post("/simulate/{pattern}", response_model=SimulateResult)
async def simulate_pattern(pattern: Literal["pass_through", "circular", "hub_spoke", "random"]):
    return await simulate(pattern)


@router.post("/demo/reset", response_model=ResetResult)
async def demo_reset():
    stopped = await stream.stop("stopped by demo reset")
    alerts = await db[ALERTS].delete_many({})
    actions = await db[ACTIONS].delete_many({})
    txns = await db[TRANSACTIONS].delete_many({"source": {"$ne": "benign"}})
    accts = await db[ACCOUNTS].update_many({}, {"$set": {"status": "active", "risk_score": 0, "tier": "NORMAL"}})
    return ResetResult(
        alerts_deleted=alerts.deleted_count,
        actions_deleted=actions.deleted_count,
        transactions_deleted=txns.deleted_count,
        accounts_reset=accts.matched_count,
        stream_stopped=stopped,
    )
