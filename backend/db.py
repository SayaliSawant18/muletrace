"""Mongo connection helper and MuleTrace collection names.

Re-exports the shared motor `client`/`db` handle from lib.db (which reads
MONGO_URL / DB_NAME from backend/.env) so every module uses one client.
"""

from lib.db import client, db, ensure_indexes  # noqa: F401

TRANSACTIONS = "transactions"
ACCOUNTS = "accounts"
ALERTS = "alerts"
ACTIONS = "actions"
