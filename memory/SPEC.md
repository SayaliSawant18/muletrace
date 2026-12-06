# MuleTrace — spec (Phase 1 complete)

Real-time mule account detection for Indian banks. Network-first engine: live account graph,
3 patterns (rapid pass-through >=80% out in ~10 min; circular flow <=5 hops; hub-and-spoke fan-in/out,
shared device), 0-100 risk score + plain-English reasons, tiers MONITOR -> BRIEF HOLD -> ESCALATE.
Constraints: polling every 1.5s (no WebSockets), in-process asyncio (no Kafka/Redis/etc.),
template-based explanations (no LLM), INR, curated Indian names (simulator/indian_data.py; Faker not used for names).

## Backend layout
- server.py (lifespan: ensure_indexes, seed_if_empty, load_cache; stops stream on shutdown)
- db.py (collection names + index specs), models.py (Pydantic; mirrored in frontend/src/lib/types.ts)
- engine/pipeline.py: `ingest_transactions(list)` / `ingest_transaction(txn)` = the ONLY insert path; `_on_ingested` = Phase 2 hook (no-op now)
- simulator/: indian_data.py, seed.py, generator.py (benign gen + ring injection, in-memory account cache), stream.py (StreamManager singleton)
- routers/: stream.py, simulate.py, data.py

## Data
- accounts (225): 150 savings, 30 current (10 employers named "... Payroll"/"Salary"), 20 merchants (16 shops, 4 utilities),
  25 mule pool (is_mule_truth=true, hidden from API; 13 dormant last_active 90-400d ago, 12 new <30d, minimal KYC,
  device groups 4/3/3 share device IDs). IDs ACC-1001..ACC-1225 shuffled.
- transactions: 1,500 benign backfill over past 24h; mule pool has zero benign txns. Mongo client tz_aware=True.
- alerts, actions: schema defined, populated from Phase 2.

## Endpoints (/api)
health; stream/start|stop|status; dashboard/heartbeat; simulate/{pass_through|circular|hub_spoke|random};
demo/reset (deletes alerts, actions, non-benign txns; resets account status/score/tier; stops stream);
transactions/recent?limit; accounts/{id}; stats/basic.
Stream: 2-4 txns/sec, single task, auto-stop 15 min or 60s without heartbeat.

## Frontend
Placeholder dark page at / polling /api/health. No auth.
