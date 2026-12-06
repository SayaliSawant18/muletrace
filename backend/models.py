"""Pydantic v2 models for MuleTrace (transactions, accounts, alerts) — filled in later phases."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    service: str
    time: str
