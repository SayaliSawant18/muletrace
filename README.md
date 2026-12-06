# MuleDetect — Real-Time Mule Account Detection

> *"We follow the money, not just the transaction, so mule networks are caught in minutes instead of after the money is gone."*

[![Built with Emergent AI](https://img.shields.io/badge/Built%20with-Emergent%20AI-6366F1?style=for-the-badge)](https://emergent.sh)
[![Track: FinTech](https://img.shields.io/badge/Builders'%20Sprint%202026-FinTech%20Track-0EA5E9?style=for-the-badge)](https://unstop.com/p/yukticart-presents-builders-sprint-2026-yukticart-1834799)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.141-009688?style=flat-square)](https://fastapi.tiangolo.com)
[![React + Vite](https://img.shields.io/badge/React%20%2B%20Vite-TypeScript-3B82F6?style=flat-square)](https://vitejs.dev)
[![NetworkX](https://img.shields.io/badge/Graph-NetworkX%203.6-F59E0B?style=flat-square)](https://networkx.org)
[![MongoDB Atlas](https://img.shields.io/badge/Database-MongoDB%20Atlas-22C55E?style=flat-square)](https://www.mongodb.com/atlas)
[![License: MIT](https://img.shields.io/badge/License-MIT-A855F7?style=flat-square)](LICENSE)

---

## Live Links

| Resource | Link |
|---|---|
| **Live Web App** | https://MuleDetect-frontend.onrender.com |
| **1-Click Auto-Demo** *(auto-starts stream & injects a Hub-and-Spoke ring)* | https://MuleDetect-frontend.onrender.com/?demo=1 |
| **Live Backend API Health** | https://MuleDetect-backend-jwrz.onrender.com/api/health |
| **Demo Video (2 min, MP4)** | `<PASTE_GOOGLE_DRIVE_SHARE_LINK_HERE>` |
| **GitHub Repository** | https://github.com/SayaliSawant18/MuleDetect |

> **Note on Render Free Tier:** If the backend has been idle for >15 minutes, the first API request may take ~40–50 seconds to wake up. Refresh once if you see `"Reconnecting to engine…"` on initial load.

---

## 1. The Problem

Online financial fraud in India rarely stays inside the scammer's own account:

1. **Stolen funds move through mule chains:** Fraudsters rapidly route money across dormant or newly opened, minimal-KYC "mule" accounts over instant UPI and IMPS rails.
2. **Static threshold rules miss micro-splitting:** Legacy rules like *"flag transfers > ₹50,000"* evaluate single transactions in isolation. Mules split ₹45,000 into five ₹8,000–₹9,500 transfers within minutes — every hop looks harmless on its own, while genuine ₹65,000 salary credits get falsely flagged.
3. **Post-facto detection is too late:** By the time batch reviews surface an anomaly hours later, funds have hopped across multiple accounts and been cashed out.

---

## 2. Our Solution

**MuleDetect** is a network-first, real-time fraud detection engine and investigator workbench for Indian payment rails. Instead of judging isolated rupee amounts, it maintains a live directed account-to-account transaction graph, scores velocity and network topology in **< 1 ms**, explains every alert in plain English with exact rupee figures, and applies **graduated responses** that stop cash-outs without locking out legitimate customers.

### Three Mule Typologies Detected

| Pattern | How It Operates | How MuleDetect Catches It |
|---|---|---|
| **1. Rapid Pass-Through** | Victim transfers ₹40k–₹60k into a dormant/new mule; within 2–8 minutes, ≥80% is micro-split (`< ₹10,000`) to 4–5 new beneficiaries. | Pass-through ratio (`outflow / inflow`), sub-10-min dwell time, micro-split count, new-payee burst, dormancy/KYC context. |
| **2. Circular Flow** | Stolen funds loop `A → B → C → D → A` across 3–5 time-ordered hops within ~10–20 minutes (with 1–3% skim per hop) to obscure origin. | Time-ordered directed cycle detection (`≤ 5 hops`, retention check) across the live NetworkX MultiDiGraph, implicating every account in the loop. |
| **3. Hub-and-Spoke** | 6–10 spoke accounts funnel small transfers into a central mule hub (fan-in burst), which fans out to 5+ new beneficiaries; multiple spokes share the hub's device ID. | Fan-in / fan-out burst counters + shared device cluster matching + rapid outbound forwarding. |

---

## 3. Key Features

- **Live Synthetic UPI / IMPS Traffic Stream:** Realistic Indian accounts (savings, current/employer, kirana/merchant, utility) with P2P, bill-splits, merchant receipts, rent, and salary traffic — auto-seeded cleanly on an empty database (`225` accounts, `1,500` historical benign transactions).
- **One-Click Mule Ring Simulator:** Inject `Random`, `Rapid Pass-Through`, `Circular Flow`, or `Hub-and-Spoke` attacks on demand and watch detection + graph highlighting happen in under a second.
- **Interactive 2D Account Network Graph:** Powered by `react-force-graph-2d` with tier-colored nodes, score-scaled sizing, focus halo, directional money-flow arrows, animated particles, 1-hop/2-hop depth toggle, hover tooltips, and zero-jitter polling.
- **Explainable 0–100 Risk Scoring:** Plain-English evidence cards citing real rupee amounts, percentages, elapsed minutes, hop paths, shared devices, and dormancy days — no black-box scores.
- **Graduated Triage Gate (`Monitor → Hold 15m → Escalate → Freeze Ring → Clear`):**
  - `HOLD` blocks only the suspect account's **outbound debits** for 15 minutes while inbound credits stay open.
  - **Test Outbound Cash-Out** button demonstrates real-time cash-out prevention (`BLOCKED` tag in live feed + **Money Protected ₹** KPI).
  - **Freeze Ring** previews and freezes every linked suspect account in the ring in one click, with a full **Audit Trail**.
- **Impact & Analytics Dashboard:** Live comparison of **MuleDetect vs Static ₹50,000 Rule** (rings caught, mules flagged, false positives), tier distribution donut, real-time scoring latency chart vs `50 ms SLA Target`, and **Money Protected**.
- **RBI / FIU-IND Ready Evidence Packet:** One-click downloadable printable HTML & JSON STR/SAR dossier containing account profile, risk score, plain-English reasons, subgraph edges, and full audit trail.

---

## 4. Architecture

```mermaid
flowchart LR
    A["Synthetic UPI/IMPS Stream<br/>+ Mule Ring Simulator"] --> B["FastAPI Ingest<br/>(asyncio.Queue)"]
    B --> C["NetworkX Live MultiDiGraph<br/>(24h Rolling Window)"]
    C --> D["15m Sliding-Window<br/>Feature Extractor"]
    D --> E["Additive Risk Scorer<br/>(0–100 + Tiers)"]
    E --> F["Plain-English<br/>Explainer Engine"]
    F --> G["Graduated Gate<br/>(Monitor / Hold / Escalate)"]
    G --> H[("MongoDB Atlas<br/>+ In-Memory Alert Cache")]
    H --> I["FastAPI REST API<br/>(/api/*)"]
    I --> J["React + TypeScript<br/>Investigator Workbench"]
```

### 4-Layer Architecture Stack

| Layer | MVP Implementation | Production Scale Path |
|---|---|---|
| **Layer 1: Stream & Simulator** | FastAPI `asyncio.Queue` + curated Indian synthetic generator (`UPI`, `IMPS`, `NEFT`) | Apache Kafka / Redpanda wired to core banking & NPCI payment rails |
| **Layer 2: Graph & Window Engine** | In-memory `NetworkX` MultiDiGraph + 15-min sliding-window features | Distributed Neo4j / Graph DB with horizontal partitioning |
| **Layer 3: Risk & Explainability** | Deterministic additive scorer (0–100) + template-based plain-English evidence + MongoDB Atlas persistence | Hybrid rules + Graph Neural Networks (GNNs) + cross-bank federated signals |
| **Layer 4: Investigator Workbench** | React 18, TypeScript, Vite, Tailwind CSS, `react-force-graph-2d`, `recharts`, HTTP polling (1.5 s) | Bank SOC console with SSO/RBAC and automated FIU-IND STR/SAR filing |

---

## 5. Detection Engine & Scoring Weights

Every transaction updates the live graph and scores both counterparties across an additive 0–100 rubric (capped at 100):

| Signal | Trigger Condition (15-min window) | Points |
|---|---|---:|
| **Rapid Pass-Through** | `pass_through_ratio >= 0.80` AND `inflow >= ₹10,000` | **+25** |
| **Circular Flow** | Time-ordered directed cycle (`≤ 5 hops`, within 60 min) | **+20** |
| **New-Beneficiary Burst** | `>= 4` distinct first-time outbound payees | **+15** |
| **Fast Dwell Time** | Median inbound → outbound dwell `< 10 min` AND `outflow >= ₹5,000` | **+10** |
| **Fan-In Burst** | `>= 5` distinct inbound senders | **+10** |
| **Shared Device Cluster** | Shares `device_id` with `>= 2` other accounts (`>= 3` total) | **+10** |
| **Dormant / New Account** | Dormant (`90+` days) or newly opened (`< 30` days), awarded **only** alongside a behavioral signal | **+10** |
| **Micro-Splitting** | `>= 3` outbound transfers `< ₹10,000` after `>= ₹15,000` inflow | **+5** |

### Graduated Risk Tiers

| Score | Tier | Automatic Action |
|---|---|---|
| `0 – 39` | `NORMAL` | No alert (zero friction) |
| `40 – 59` | `MONITOR` | Silent tracking; customer unaffected |
| `60 – 79` | `HOLD` | 15-minute **outbound debit hold** (inbound UPI unaffected) |
| `80 – 100` | `ESCALATE` | Immediate alert escalation + outbound hold + investigator graph triage |

**Why Merchants & Salary Accounts Stay Safe:**
- A busy kirana store receiving 20 small UPI payments only triggers Fan-In (`+10` pts → `NORMAL`) because funds are not rapidly forwarded out.
- A ₹65,000 salary credit left in the account scores `0` pts (`NORMAL`), whereas a static `> ₹50,000` rule falsely flags both employer and employee.

---

## 6. Live Production Benchmarks

Verified end-to-end (`22 / 22` automated checks passed) on the live Render + MongoDB Atlas deployment:

| Metric | MuleDetect | Static `> ₹50,000` Rule |
|---|---|---|
| **Simulated Mule Rings Detected** | **3 / 3 (100%)** *(Pass-Through, Circular, Hub-and-Spoke)* | 0 / 3 (0%) |
| **False Positives on Benign Traffic** | **0** | 2 |
| **Average Engine Scoring Latency** | **0.35 ms** *(target `< 50 ms`)* | — |
| **P95 Engine Scoring Latency** | **0.76 ms** | — |
| **Backend Automated Tests (`pytest`)** | **12 / 12 passing** | — |

---

## 7. API Reference

All endpoints are served under `/api`:

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service health check |
| `POST` | `/api/stream/start` / `/stop` | Start or stop synthetic UPI/IMPS traffic stream (auto-stops after 15m or 60s idle) |
| `GET` | `/api/stream/status` | Stream status and event count |
| `GET` | `/api/dashboard/heartbeat` | Keeps live stream alive while workbench is open |
| `POST` | `/api/simulate/{pattern}` | Inject `pass_through`, `circular`, `hub_spoke`, or `random` mule ring |
| `POST` | `/api/demo/reset` | Clear alerts, actions, and simulated/live txns; restore 1,500 seeded baseline txns |
| `GET` | `/api/alerts` | List alerts sorted by risk score (supports `status`, `tier`, `limit`) |
| `GET` | `/api/alerts/{alert_id}` | Full alert detail, plain-English reasons, features, subgraph, and audit trail |
| `GET` | `/api/alerts/{alert_id}/freeze-preview` | Exact list of linked accounts that `Freeze Ring` will freeze |
| `POST` | `/api/alerts/{alert_id}/action` | Execute triage action: `monitor`, `hold`, `escalate`, `freeze_ring`, or `clear` |
| `GET` | `/api/alerts/{alert_id}/evidence` | Structured RBI / FIU-IND STR evidence packet JSON |
| `GET` | `/api/accounts/{account_id}` | Account profile and recent transactions |
| `GET` | `/api/accounts/{account_id}/graph` | 1-hop or 2-hop interactive subgraph (`nodes` + `edges`) |
| `GET` | `/api/accounts/{account_id}/features` | Current extracted velocity/graph features & score breakdown |
| `POST` | `/api/accounts/{account_id}/attempt-cashout` | Test outbound debit on a held/frozen account to verify real-time blocking |
| `GET` | `/api/transactions/recent` | Latest transactions with sender/receiver names and `blocked` status |
| `GET` | `/api/metrics` | Latency stats, `latency_history`, `money_protected`, and MuleDetect vs Static Rule comparison |
| `GET` | `/api/stats/basic` | Database account, transaction, and ring counts |

---

## 8. Quick Demo Walkthrough

1. Open **https://MuleDetect-frontend.onrender.com** *(or open **https://MuleDetect-frontend.onrender.com/?demo=1** to auto-run steps 2–3)*.
2. Click **`▶ Start Live Stream`** to watch live synthetic Indian UPI/IMPS transactions flow across the bottom feed.
3. Click **`⚡ Simulate Mule Ring`** (or pick `Rapid Pass-Through`, `Circular Flow`, or `Hub-and-Spoke` from the dropdown).
4. Within ~1 second, the highest-risk alert auto-selects: inspect the **2D interactive network graph**, the **0–100 risk gauge**, and the **plain-English evidence reasons**.
5. Click **`Hold 15m`**, then click **`🛡 Test Outbound Cash-Out`** — watch the attempted outbound transfer get **`BLOCKED`** in red and **`Money Protected`** rise immediately.
6. Click **`Freeze Ring`** to freeze all linked mule accounts in one click (nodes turn purple; Audit Trail records the action), and click **`📄 Evidence Packet`** to download the printable STR report.
7. Switch to **`Impact & Analytics`** to compare **MuleDetect vs Static ₹50,000 Rule** and inspect the sub-millisecond scoring latency chart.

---

## 9. Running Locally

### Prerequisites
- Python `3.11+` (or `3.12`)
- Node.js `18+` & Yarn
- MongoDB (local instance or free MongoDB Atlas M0 cluster)

### 1. Backend (FastAPI)
```bash
cd backend
cp .env.example .env   # set MONGO_URL, DB_NAME=MuleDetect, CORS_ORIGINS=*
pip install -r requirements.txt
uvicorn server:app --reload --port 8000
```
Run backend tests:
```bash
cd backend
pytest
```

### 2. Frontend (React + Vite + TypeScript)
```bash
cd frontend
cp .env.example .env   # set VITE_BACKEND_URL=http://localhost:8000
yarn install
yarn dev
```

### One-Click Deployment (Render + MongoDB Atlas)
This repository includes a [`render.yaml`](render.yaml) Blueprint configuring both `MuleDetect-backend` (Python Web Service) and `MuleDetect-frontend` (Static Site):
1. Create a free MongoDB Atlas M0 cluster and allow network access `0.0.0.0/0`.
2. In Render → **New + → Blueprint** → connect this repository → paste your `mongodb+srv://...` URI as `MONGO_URL` → Deploy.

---

## 10. Limitations & Roadmap

**Current MVP Limitations:** Synthetic transaction stream, single-bank intra-network scope, and single-instance in-memory graph (suited for MVP & demo volumes).

**Roadmap:**
- **P1 — Live Payment Rail Integration:** Kafka event ingestion + Neo4j distributed graph wired to UPI/IMPS & Core Banking.
- **P2 — Graph Neural Networks (GNNs):** Combine explainable heuristics with graph embeddings to detect low-and-slow multi-day rings.
- **P3 — Cross-Bank Federated Graph:** Privacy-preserving inter-bank risk signals to follow mule hops across institutions.
- **P4 — Automated Regulatory Filing:** Direct RBI & FIU-IND STR/SAR packet submission workflows.

---

## 11. Built with Emergent AI & Pre-Existing Code Disclosure

- **Development Platform:** All MuleDetect application code (backend FastAPI engine, NetworkX graph detector, synthetic Indian payment simulator, React + TypeScript investigator workbench, automated tests, and deployment configuration) was built using **Emergent AI** during **YuktiCart Presents: Builders' Sprint 2026** (6–7 December 2026).
- **Pre-Existing Code / Resources Disclosure:** No pre-existing application code was reused. The project uses only Emergent AI's blank full-stack project template and standard open-source libraries declared in `backend/requirements.txt` and `frontend/package.json`. Other AI tools were used strictly for research, planning, documentation, and verification in accordance with competition rules.

---

## 12. Team Fantastic Four

*Watumull Institute of Engineering and Technology — FinTech Track*

| Member | Role |
|---|---|
| **Ariba Gazi** | Team Lead |
| **Sayali Sawant** | Team Member |
| **Pragati Kawade** | Team Member |
| **Rutuja Gawade** | Team Member |

---

## License

Released under the [MIT License](LICENSE).
