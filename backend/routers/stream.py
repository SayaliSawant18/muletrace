"""Live stream control + dashboard heartbeat."""

from datetime import datetime, timezone

from fastapi import APIRouter

from models import HeartbeatResponse, StreamStatus
from simulator.stream import stream

router = APIRouter()


def _status() -> StreamStatus:
    return StreamStatus(
        running=stream.running,
        events_emitted=stream.events_emitted,
        started_at=stream.started_at,
        last_heartbeat_at=stream.last_heartbeat,
        stopped_reason=stream.stopped_reason,
    )


@router.post("/stream/start", response_model=StreamStatus)
async def start_stream():
    stream.start()
    return _status()


@router.post("/stream/stop", response_model=StreamStatus)
async def stop_stream():
    await stream.stop()
    return _status()


@router.get("/stream/status", response_model=StreamStatus)
async def stream_status():
    return _status()


@router.get("/dashboard/heartbeat", response_model=HeartbeatResponse)
async def heartbeat():
    stream.heartbeat()
    return HeartbeatResponse(ok=True, time=datetime.now(timezone.utc), stream_running=stream.running)
