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

## Frontend (Phase 3) — Investigator Workbench at `/` (no login)
- pages/Workbench.tsx + components/workbench/{Header,ControlStrip,AlertList,NetworkGraph,RiskPanel,TxnFeed,primitives}.tsx
- hooks/useWorkbenchPolling.ts: 1.5s polls of /alerts?limit=200, /metrics, /transactions/recent?limit=15, /stream/status,
  /dashboard/heartbeat; 3s polls of /alerts/{id} (alert selected) or /accounts/{id}/features (non-alert node) + /accounts/{id}/graph?hops.
- Simulate (random or dropdown pattern) -> toast -> refetch alerts -> auto-select highest-score alert among accounts_involved.
- Graph: react-force-graph-2d, signature-memoised graphData (ids/scores/tiers/statuses/edge ids) + node object reuse
  => no jitter on polls; zoom capped at 3x after fit. Node click selects its alert if any, else features view.
- Triage buttons are placeholders (toast "Coming in Phase 4").
- Fonts: Inter + JetBrains Mono via @fontsource (no CDN). Theme tokens in index.css (canvas/panel/elev/line/ink/mute).
- Simulator picks mule accounts active-first (held/frozen mules last) so repeated rings without reset still score.

## Phase 4 — triage, blocking, analytics
- POST /api/alerts/{id}/action {action: monitor|hold|escalate|freeze_ring|clear, note?} -> {alert, frozen_accounts}.
  freeze_ring freezes focus + 2-hop subgraph nodes with tier HOLD/ESCALATE, an open alert, OR same device_id as focus
  (device rule added so hub-and-spoke rings freeze their shared-phone spokes). Every action logs actor=investigator.
- Auto-hold only fires on alert creation/escalation (investigator Monitor/Clear isn't overridden).
- Hold expiry: engine task every 15s + on GET /alerts: HELD->MONITORING (ESCALATED keeps status), hold_until=null,
  account active, action AUTO_HOLD_EXPIRED.
- Blocking: outbound from held (until hold_until)/frozen -> blocked=true, saved, not in graph, adds to money_protected.
  POST /api/accounts/{id}/attempt-cashout (₹15k-35k IMPS, source sim_cashout). Stream: ~10% ticks attempt cash-out from a held/frozen account.
- Startup rebuild skips blocked txns; money_protected = sum(blocked amounts); hold_until restored into cache; mt_rings_detected re-derived.
- GET /api/alerts/{id}/evidence -> STR packet (case_id MT-STR-YYYYMMDD-xxxx). Frontend downloads printable HTML or JSON.
- /api/metrics adds latency_history (last 30) and money_protected. Reset zeroes both.
- Frontend: view switcher Workbench | Impact & Analytics (recharts bar/donut/area + SLA line), How It Works modal,
  Protected KPI pill, BLOCKED feed rows, audit trail, Test Outbound Cash-Out (held/frozen focus), inline error + Retry,
  auto-switch to alert when an inspected account gets one, footer.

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

## Phase 5 — hardening
- Freeze Ring set = Engine.freeze_targets(acc): focus + accounts within 2 hops over non-benign (simulated) edges anywhere in the 24h graph,
  that are MONITOR+ tier, have an open alert, or share the focus device; CLEARED / already-frozen excluded.
  GET /api/alerts/{id}/freeze-preview -> {alert_id, account_id, targets}; the confirm dialog lists exactly these.
- Audit trail (alert detail + evidence) shows only actions whose account_id == the alert's account (one FREEZE_RING per frozen account).
- Transactions carry seed=true for the 1,500 backfill rows. Reset deletes every non-seed txn (stream, sims, blocked).
- Restart rebuild: events_processed = non-seed non-blocked txns; static baseline replayed on non-seed txns; rings_simulated from ring_ids
  (incl. blocked); rings_detected = distinct ring_id with ring_detected=true (set on the txn whose processing pushed a member to HOLD+).
- Simulations return 409 when too few active mules remain (pass_through 8, circular 5, hub_spoke 18).
- ?demo=1 auto-starts the stream and injects hub_spoke after 2s, once per page load.
- Risk panel: refresh failure with cached data shows an amber "Refresh failed" banner + Retry; with no data a full error + Retry.

## Visual redesign (frontend only)
- Tokens in `frontend/src/index.css` `:root`: surfaces `--bg-canvas #070B14`, `--bg-pane #0C1220`, `--bg-surface #121B2E`, `--bg-surface-hover #17233B`; hairline borders (white 6/10/18%); text `#F1F5F9/#94A3B8/#64748B`; status escalate `#F43F5E`, hold `#F59E0B`, monitor `#38BDF8`, frozen `#A78BFA`, cleared `#10B981`. Tailwind aliases: canvas/panel/elev/elev-hover/line/line-subtle/line-strong/ink/mute/faint.
- Type: Plus Jakarta Sans (UI, sentence-case headings), JetBrains Mono only for IDs, ₹, ms, timestamps, scores (`tabular-nums`).
- Header = command rail (mark, Workbench/Impact segmented toggle with motion pill, hairline KPI readout, How it works, Live/Paused). ControlStrip = crimson split primary "Simulate Mule Ring" + ghost Stream/Reset.
- Alert rows: 3px status rail, ID + name / score + status dot, patterns + relative time. Graph: full-bleed vignette canvas, glass overlay controls + legend, halo/matte nodes, pill labels (dense graphs label only focus/risky nodes until zoom >= 4x).
- Global focus-visible ring (sky 60%), dialog scale-in 150ms, prefers-reduced-motion respected. All data-testids unchanged.
