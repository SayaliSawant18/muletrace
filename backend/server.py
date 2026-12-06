"""MuleTrace FastAPI app: /api router, CORS, startup/shutdown hooks."""

import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import FileResponse
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from db import client, ensure_indexes  # noqa: E402
from models import HealthResponse  # noqa: E402
from engine.pipeline import engine  # noqa: E402
from routers import alerts, data, metrics, simulate, stream as stream_router  # noqa: E402
from simulator.generator import load_cache  # noqa: E402
from simulator.seed import seed_if_empty  # noqa: E402
from simulator.stream import stream  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(ensure_indexes())
    if await seed_if_empty():
        logger.info("Seeded MuleTrace accounts + benign backfill")
    await load_cache()
    await engine.start()  # loads last 24h into the graph, starts the single consumer task
    yield
    await stream.stop("server shutdown")
    await engine.stop()
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(title="MuleTrace", lifespan=lifespan)
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "MuleTrace API"}


@api_router.get("/health", response_model=HealthResponse)
async def health():
    return HealthResponse(status="ok", service="MuleTrace", time=datetime.now(timezone.utc).isoformat())


DEMO_VIDEO = "/tmp/demo_video/MuleTrace_Demo_2026.mp4"  # temporary: hackathon demo download (not in git)


@api_router.get("/demo-video")
async def demo_video():
    if not os.path.isfile(DEMO_VIDEO):
        raise HTTPException(status_code=404, detail="Demo video not generated yet")
    return FileResponse(DEMO_VIDEO, media_type="video/mp4", filename="MuleTrace_Demo_2026.mp4")


api_router.include_router(stream_router.router)
api_router.include_router(simulate.router)
api_router.include_router(data.router)
api_router.include_router(alerts.router)
api_router.include_router(metrics.router)

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=[o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()] or ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
