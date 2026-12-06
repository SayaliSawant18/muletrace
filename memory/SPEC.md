# MuleTrace — spec (Phase 0 complete)

Real-time mule account detection for Indian banks. Network-first engine: live account graph,
3 patterns (rapid pass-through >=80% out in ~10 min; circular flow <=5 hops; hub-and-spoke fan-in/out,
shared device), 0-100 risk score + plain-English reasons, tiers MONITOR -> BRIEF HOLD -> ESCALATE.
Constraints: polling every 1.5s (no WebSockets), in-process asyncio queue (no Kafka/Redis/etc.),
template-based explanations (no LLM), all money in INR, Indian synthetic names/UPI IDs.

## Status
- Phase 0: setup only. `GET /api/health` -> {status:"ok", service:"MuleTrace", time:<iso>}.
- Frontend `/` = dark placeholder "MuleTrace: Investigator Workbench" polling /api/health.
- Backend modules (stubs): db.py, models.py, simulator/generator.py, engine/{features,graph,scorer,explain,pipeline}.py.
- Collections reserved in db.py: transactions, accounts, alerts, actions.
- No auth, no seed data.
