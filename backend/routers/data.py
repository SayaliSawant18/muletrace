"""Read endpoints: recent transactions, account profile, basic stats."""

from fastapi import APIRouter, HTTPException, Query

from db import ACCOUNTS, TRANSACTIONS, db
from models import AccountDetail, AccountPublic, BasicStats, TransactionView

router = APIRouter()


async def _with_names(txns: list[dict]) -> list[TransactionView]:
    ids = {t["from_account"] for t in txns} | {t["to_account"] for t in txns}
    names = {
        a["account_id"]: a["holder_name"]
        async for a in db[ACCOUNTS].find({"account_id": {"$in": list(ids)}}, {"account_id": 1, "holder_name": 1})
    }
    return [
        TransactionView(**t, from_name=names.get(t["from_account"]), to_name=names.get(t["to_account"])) for t in txns
    ]


@router.get("/transactions/recent", response_model=list[TransactionView])
async def recent_transactions(limit: int = Query(50, ge=1, le=500)):
    txns = await db[TRANSACTIONS].find({}, {"_id": 0}).sort("timestamp", -1).to_list(limit)
    return await _with_names(txns)


@router.get("/accounts/{account_id}", response_model=AccountDetail)
async def get_account(account_id: str):
    acct = await db[ACCOUNTS].find_one({"account_id": account_id}, {"_id": 0, "is_mule_truth": 0})
    if not acct:
        raise HTTPException(status_code=404, detail="account not found")
    txns = (
        await db[TRANSACTIONS]
        .find({"$or": [{"from_account": account_id}, {"to_account": account_id}]}, {"_id": 0})
        .sort("timestamp", -1)
        .to_list(30)
    )
    return AccountDetail(account=AccountPublic(**acct), transactions=await _with_names(txns))


@router.get("/stats/basic", response_model=BasicStats)
async def basic_stats():
    total = await db[TRANSACTIONS].count_documents({})
    benign = await db[TRANSACTIONS].count_documents({"source": "benign"})
    rings = await db[TRANSACTIONS].aggregate(
        [
            {"$match": {"ring_id": {"$ne": None}}},
            {"$group": {"_id": "$ring_id", "source": {"$first": "$source"}}},
            {"$group": {"_id": "$source", "n": {"$sum": 1}}},
        ]
    ).to_list(None)
    by_pattern = {r["_id"].removeprefix("sim_"): r["n"] for r in rings}
    return BasicStats(
        accounts=await db[ACCOUNTS].count_documents({}),
        transactions=total,
        benign_transactions=benign,
        simulated_transactions=total - benign,
        simulated_rings=sum(by_pattern.values()),
        rings_by_pattern=by_pattern,
    )
