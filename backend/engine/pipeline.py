"""Event processing pipeline.

ingest_transactions() is the ONE entry point for every transaction (seed backfill,
live stream, simulated rings). Phase 2 hooks detection into _on_ingested().
"""

from typing import Any

from db import TRANSACTIONS, db
from models import Transaction


async def ingest_transactions(txns: list[dict[str, Any]]) -> int:
    if not txns:
        return 0
    docs = [Transaction(**t).model_dump() for t in txns]  # validate + copy (insert_many mutates with _id)
    await db[TRANSACTIONS].insert_many(docs)
    await _on_ingested(docs)
    return len(docs)


async def ingest_transaction(txn: dict[str, Any]) -> int:
    return await ingest_transactions([txn])


async def _on_ingested(txns: list[dict[str, Any]]) -> None:
    """Phase 2 hook: features -> graph -> score -> explain -> alerts."""
    return None
