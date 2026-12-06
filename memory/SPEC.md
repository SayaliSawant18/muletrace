# MuleTrace — spec (Phase 2 complete)

Real-time mule account detection for Indian banks. Network-first engine: live account graph,
3 patterns, 0-100 risk score + plain-English reasons, tiers MONITOR -> HOLD -> ESCALATE.
Constraints: polling (no WebSockets), in-process asyncio (no Kafka/Redis/etc.), template-based
explanations (no LLM), INR, curated Indian names (simulator/indian_data.py). No auth.

## Backend layout
- server.py lifespan: ensure_indexes -> seed_if_empty -> load_cache -> engine.start(); shutdown stops stream + engine.
- engine/pipeline.py: `ingest_transactions()` (ONLY insert path) inserts to Mongo then enqueues (ts-sorted) on
  `engine.queue`; single consumer task -> graph.add_txn -> static baseline -> extract+score both parties
  (+ all cycle members when a loop closes) -> upsert alert / actions / account. `flush_queue()` used by /simulate/*.
  Latency rolling window of 500 events (perf_counter). Engine.reset() drains queue, clears counters, reloads graph.
- engine/graph.py TxnGraph (MultiDiGraph, key=txn_id, 24h retention, 20k edge cap, prune every 30s).
  find_cycles: time-ordered loop, every hop >= ₹10,000 and 85–102% of previous hop, <=5 hops, 60-min window, 10ms budget.
- engine/features.py (15-min window relative to account's latest txn), scorer.py (weights per spec; dormant/new only
  with a behavioral signal; shared device is not behavioral), explain.py (₹ Indian grouping, sorted by points).
- routers/: stream.py, simulate.py, data.py, alerts.py, metrics.py.

## Alert rules
- Outbound txns from held (until hold_until) / frozen senders are stored with blocked=true and NOT added to the graph.
- find_cycles window ends at the newest graph event, so intermediate ring members see the closing hop.
- MuleTrace ring "detected" only when an event of THAT ring pushes a member to HOLD+ at that moment (mt_rings_detected).
- score >= 40 upserts one alert per account (keeps PEAK score; lower later scores don't overwrite).
- status: MONITOR->MONITORING, HOLD->HELD, ESCALATE->ESCALATED; never overwrites investigator FROZEN/CLEARED.
- HOLD and ESCALATE both set hold_until = now+15m and account.status=held (if active). Actions (actor=auto):
  AUTO_ALERT_CREATED, AUTO_TIER_ESCALATED, AUTO_HOLD.
- GET /alerts list omits subgraph (detail includes it) and includes last 5 actions.

## Metrics
- comparison: MuleTrace flagged = accounts with tier != NORMAL; ring detected = any ring account >= HOLD.
  Static rule (> ₹50,000 single txn) is evaluated on the same live events the engine processes (not on backfill).
  FP = flagged accounts with is_mule_truth=false. Counters are in-memory (reset on restart/reset); rings re-derived from DB.

## Known behaviour
- Live benign stream (2-4 txn/s over only 200 accounts) is unrealistically dense: after ~8-15 min of continuous
  streaming, 25-65 benign accounts reach MONITOR (pass-through + dwell + fan-in). None reach HOLD. <5 min: ~0-5.

## Data
- 225 accounts (150 savings, 30 current incl. 10 employers, 20 merchants, 25 hidden mule pool), 1,500 benign backfill.
