"""Live benign stream: one asyncio task, 2-4 txns/sec, auto-stops after 15 min or 60s without a heartbeat."""

import asyncio
import logging
import random
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from typing import Optional

from engine.pipeline import ingest_transactions
from simulator.generator import attempt_cashout, gen_benign

logger = logging.getLogger(__name__)

MAX_RUNTIME = timedelta(minutes=15)
HEARTBEAT_TIMEOUT = timedelta(seconds=60)


class StreamManager:
    def __init__(self) -> None:
        self.task: Optional[asyncio.Task] = None
        self.started_at: Optional[datetime] = None
        self.last_heartbeat: Optional[datetime] = None
        self.events_emitted = 0
        self.stopped_reason: Optional[str] = None

    @property
    def running(self) -> bool:
        return self.task is not None and not self.task.done()

    def heartbeat(self) -> None:
        self.last_heartbeat = datetime.now(timezone.utc)

    def start(self) -> None:
        if self.running:  # never two tasks
            return
        self.started_at = datetime.now(timezone.utc)
        self.last_heartbeat = self.started_at
        self.events_emitted = 0
        self.stopped_reason = None
        self.task = asyncio.create_task(self._run())

    async def stop(self, reason: str = "stopped by user") -> bool:
        if not self.running:
            return False
        assert self.task is not None
        self.task.cancel()
        with suppress(asyncio.CancelledError):
            await self.task
        self.stopped_reason = reason
        return True

    async def _run(self) -> None:
        while True:
            now = datetime.now(timezone.utc)
            if self.started_at and now - self.started_at > MAX_RUNTIME:
                self.stopped_reason = "auto-stopped: 15 minute limit"
                return
            if self.last_heartbeat and now - self.last_heartbeat > HEARTBEAT_TIMEOUT:
                self.stopped_reason = "auto-stopped: no dashboard heartbeat for 60s"
                return
            try:
                txns: list = []
                target = random.randint(2, 4)
                while len(txns) < target:
                    txns += gen_benign(datetime.now(timezone.utc))
                self.events_emitted += await ingest_transactions(txns)
                if random.random() < 0.10:  # organic cash-out attempt from a held/frozen account
                    from engine.pipeline import engine

                    held = [a for a, m in engine.graph.accounts.items() if m.get("status") in ("held", "frozen")]
                    if held:
                        await attempt_cashout(random.choice(held), 2_000, 20_000)
                        self.events_emitted += 1
            except Exception:  # keep streaming; log the failure
                logger.exception("stream tick failed")
            await asyncio.sleep(1)


stream = StreamManager()
