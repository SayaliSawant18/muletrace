"""Startup seeding: 200 benign accounts, 25 mule-pool accounts, 1,500 benign backfill txns (only if empty)."""

import random
import re
import uuid
from datetime import datetime, timedelta, timezone

from db import ACCOUNTS, TRANSACTIONS, db
from models import Account
from simulator.generator import backfill_benign, load_cache
from simulator.indian_data import (
    BUSINESS_SUFFIXES,
    EMPLOYERS,
    FIRST_NAMES,
    SHOP_MERCHANTS,
    SURNAMES,
    UPI_HANDLES,
    UTILITY_MERCHANTS,
)


def _device() -> str:
    return "DEV-" + uuid.uuid4().hex[:8].upper()


SEED_TXNS = 1500


async def tag_legacy_seed() -> int:
    """Pre-Phase-5 databases lack seed=true: tag the first-inserted benign backfill rows so Reset Demo keeps them."""
    if await db[TRANSACTIONS].count_documents({"seed": True}, limit=1):
        return 0
    ids = [d["_id"] async for d in db[TRANSACTIONS].find({"source": "benign"}, {"_id": 1}).sort("_id", 1).limit(SEED_TXNS)]
    if not ids:
        return 0
    return (await db[TRANSACTIONS].update_many({"_id": {"$in": ids}}, {"$set": {"seed": True}})).modified_count


async def seed_if_empty() -> bool:
    if await db[ACCOUNTS].count_documents({}, limit=1):
        await tag_legacy_seed()
        return False

    now = datetime.now(timezone.utc)
    ids = iter(random.sample([f"ACC-{1001 + i}" for i in range(225)], 225))  # mules not clustered by id
    used_upi: set[str] = set()
    accounts: list[dict] = []

    def upi(local: str, handle: str | None = None) -> str:
        base = re.sub(r"[^a-z0-9.]", "", local.lower().replace(" ", "."))
        cand = base
        while cand + (handle or "") in used_upi or not handle:
            handle = handle or random.choice(UPI_HANDLES)
            if cand + handle in used_upi:
                cand = f"{base}{random.randint(10, 99)}"
        used_upi.add(cand + handle)
        return cand + handle

    def add(name, local, typ, created, last_active, kyc="full", device=None, dormant=False, new=False, mule=False):
        accounts.append(
            Account(
                account_id=next(ids), holder_name=name, upi_id=upi(local), account_type=typ,
                created_at=created, last_active_at=last_active, kyc_level=kyc, device_id=device or _device(),
                is_dormant=dormant, is_new=new, is_mule_truth=mule,
            ).model_dump()
        )

    def aged() -> tuple[datetime, datetime]:
        return now - timedelta(days=random.uniform(365, 8 * 365)), now - timedelta(hours=random.uniform(0.5, 72))

    def kyc() -> str:
        return "full" if random.random() < 0.95 else "minimal"

    for _ in range(150):
        f, s = random.choice(FIRST_NAMES), random.choice(SURNAMES)
        add(f"{f} {s}", f"{f}.{s}", "savings", *aged(), kyc=kyc())
    for e in EMPLOYERS:
        add(e, e, "current", *aged())
    for _ in range(20):
        s = random.choice(SURNAMES)
        name = f"{s} {random.choice(BUSINESS_SUFFIXES)}"
        add(name, name, "current", *aged(), kyc=kyc())
    for m in random.sample(SHOP_MERCHANTS, 16) + random.sample(UTILITY_MERCHANTS, 4):
        add(m, m, "merchant", *aged())

    # 25 mule pool: 13 dormant, 12 newly opened; device groups of 4/3/3 share a phone
    shared = [_device() for _ in range(3)]
    devices = [shared[0]] * 4 + [shared[1]] * 3 + [shared[2]] * 3 + [None] * 15
    random.shuffle(devices)
    kinds = ["dormant"] * 13 + ["new"] * 12
    random.shuffle(kinds)
    for kind, dev in zip(kinds, devices):
        f, s = random.choice(FIRST_NAMES), random.choice(SURNAMES)
        if kind == "dormant":
            created = now - timedelta(days=random.uniform(550, 6 * 365))
            last = now - timedelta(days=random.uniform(90, 400))
        else:
            created = now - timedelta(days=random.uniform(2, 29))
            last = created + timedelta(hours=random.uniform(0.2, 6))
        add(f"{f} {s}", f"{f}.{s}", "savings", created, last, kyc="minimal", device=dev,
            dormant=kind == "dormant", new=kind == "new", mule=True)

    await db[ACCOUNTS].insert_many(accounts)
    await load_cache()
    await backfill_benign(SEED_TXNS)  # mule pool gets no benign activity (generator only uses benign accounts)
    return True
