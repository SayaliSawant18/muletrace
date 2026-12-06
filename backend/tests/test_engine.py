"""MuleTrace detection engine tests: live API (rings, metrics, reset) + in-process false-positive checks."""

from datetime import datetime, timedelta, timezone

import pytest

from engine.features import extract
from engine.graph import TxnGraph
from engine.scorer import score


@pytest.fixture(autouse=True)
def _reset(client):
    assert client.post("/demo/reset").status_code == 200
    yield


def _ring_alerts(client, result):
    involved = set(result["accounts_involved"])
    alerts = client.get("/alerts", params={"limit": 500}).json()
    return [a for a in alerts if a["account_id"] in involved]


def test_pass_through_ring_detected(client):
    r = client.post("/simulate/pass_through").json()
    hits = [a for a in _ring_alerts(client, r) if a["score"] >= 60 and "Rapid Pass-Through" in a["patterns"]]
    assert hits, "expected a HOLD+ Rapid Pass-Through alert"
    texts = [x["text"] for x in hits[0]["reasons"]]
    pts = [x["points"] for x in hits[0]["reasons"]]
    assert pts == sorted(pts, reverse=True)
    assert any("₹" in t and "forwarded" in t.lower() for t in texts)
    assert hits[0]["summary"]


def test_circular_ring_detected(client):
    r = client.post("/simulate/circular").json()
    hits = [a for a in _ring_alerts(client, r) if a["score"] >= 60 and "Circular Flow" in a["patterns"]]
    assert hits
    assert any("looped back" in x["text"] for x in hits[0]["reasons"])


def test_hub_spoke_ring_detected(client):
    r = client.post("/simulate/hub_spoke").json()
    hits = [a for a in _ring_alerts(client, r) if a["score"] >= 75 and "Hub-and-Spoke" in a["patterns"]]
    assert hits
    detail = client.get(f"/alerts/{hits[0]['alert_id']}").json()
    assert detail["subgraph"]["nodes"] and detail["actions"]
    assert all("is_mule_truth" not in n for n in detail["subgraph"]["nodes"])


def test_latency_under_50ms(client):
    for p in ("pass_through", "circular", "hub_spoke"):
        client.post(f"/simulate/{p}")
    m = client.get("/metrics").json()
    assert m["events_processed"] > 0
    assert m["avg_latency_ms"] < 50, m
    assert m["comparison"]["muletrace"]["rings_detected"] >= 2


def test_reset_clears_everything(client):
    client.post("/simulate/hub_spoke")
    assert client.get("/alerts").json()
    body = client.post("/demo/reset").json()
    assert body["graph_edges"] > 0
    assert client.get("/alerts").json() == []
    m = client.get("/metrics").json()
    assert m["events_processed"] == 0 and m["rings_simulated"] == 0 and m["open_alerts"] == 0
    assert m["comparison"]["muletrace"]["rings_detected"] == 0
    assert m["comparison"]["static_rule"] == {"rings_detected": 0, "mule_accounts_flagged": 0, "false_positives": 0}
    assert client.get("/stats/basic").json()["simulated_rings"] == 0


# ---------- Phase 4/5: triage, blocking, freeze ring, restart consistency ----------
def _top_alert(client, result):
    return sorted(_ring_alerts(client, result), key=lambda a: -a["score"])[0]


def test_triage_actions_and_blocked_cashout(client):
    a = _top_alert(client, client.post("/simulate/pass_through").json())
    aid, acc = a["alert_id"], a["account_id"]
    assert client.post(f"/alerts/{aid}/action", json={"action": "bogus"}).status_code == 422
    assert client.post("/alerts/ALT-NOPE/action", json={"action": "hold"}).status_code == 404
    r = client.post(f"/alerts/{aid}/action", json={"action": "monitor"}).json()
    assert r["alert"]["status"] == "MONITORING" and r["alert"]["hold_until"] is None
    assert client.post(f"/accounts/{acc}/attempt-cashout").json()["blocked"] is False
    r = client.post(f"/alerts/{aid}/action", json={"action": "hold"}).json()
    assert r["alert"]["status"] == "HELD" and r["alert"]["hold_until"]
    before = client.get("/metrics").json()["money_protected"]
    c = client.post(f"/accounts/{acc}/attempt-cashout").json()
    assert c["blocked"] is True and c["money_protected"] == pytest.approx(before + c["amount"])
    feed = client.get("/transactions/recent", params={"limit": 50}).json()
    assert any(t["txn_id"] == c["txn_id"] and t["blocked"] for t in feed)
    assert client.post(f"/alerts/{aid}/action", json={"action": "escalate"}).json()["alert"]["status"] == "ESCALATED"
    r = client.post(f"/alerts/{aid}/action", json={"action": "clear"}).json()
    assert r["alert"]["status"] == "CLEARED" and r["alert"]["score"] == a["score"]


def test_freeze_ring_matches_preview_and_logs_once(client):
    a = _top_alert(client, client.post("/simulate/hub_spoke").json())
    aid = a["alert_id"]
    preview = client.get(f"/alerts/{aid}/freeze-preview").json()
    assert preview["targets"][0] == a["account_id"]
    r = client.post(f"/alerts/{aid}/action", json={"action": "freeze_ring"}).json()
    assert r["frozen_accounts"] == preview["targets"]
    assert r["alert"]["status"] == "FROZEN"
    trail = client.get(f"/alerts/{aid}").json()["actions"]
    assert [x["action"] for x in trail].count("FREEZE_RING") == 1
    assert all(x["account_id"] == a["account_id"] for x in trail)
    ev = client.get(f"/alerts/{aid}/evidence").json()
    assert [x["action"] for x in ev["audit_trail"]].count("FREEZE_RING") == 1
    for acc in r["frozen_accounts"]:
        assert client.post(f"/accounts/{acc}/attempt-cashout").json()["blocked"] is True


async def test_restart_rebuilds_metrics(client):
    from engine.pipeline import Engine

    for p in ("pass_through", "circular", "hub_spoke"):
        client.post(f"/simulate/{p}")
    a = _top_alert(client, client.post("/simulate/pass_through").json())
    client.post(f"/alerts/{a['alert_id']}/action", json={"action": "hold"})
    client.post(f"/accounts/{a['account_id']}/attempt-cashout")
    live = client.get("/metrics").json()
    fresh = Engine()
    await fresh.load()  # exactly what startup does after a backend restart
    assert fresh.events_processed == live["events_processed"] > 0
    assert len(fresh.ring_accounts) == live["rings_simulated"] == 4
    assert fresh.money_protected == pytest.approx(live["money_protected"]) and fresh.money_protected > 0
    assert fresh.comparison() == live["comparison"]
    assert live["comparison"]["muletrace"]["rings_detected"] >= 3


def test_simulation_rejected_when_mule_pool_frozen(client):
    for _ in range(15):
        res = client.post("/simulate/hub_spoke")
        if res.status_code == 409:
            assert "Reset the demo" in res.json()["detail"]
            return
        top = [x for x in _ring_alerts(client, res.json()) if x["status"] != "FROZEN"]
        if top:
            client.post(f"/alerts/{max(top, key=lambda x: x['score'])['alert_id']}/action", json={"action": "freeze_ring"})
    pytest.fail("expected 409 once the mule pool is frozen")


# ---------- in-process false-positive safety ----------
NOW = datetime.now(timezone.utc)


def _acct(aid, typ="savings", device=None, **kw):
    return {
        "account_id": aid, "holder_name": aid, "account_type": typ, "device_id": device or f"DEV-{aid}",
        "is_dormant": False, "is_new": False, "kyc_level": "full",
        "created_at": NOW - timedelta(days=900), "last_active_at": NOW - timedelta(hours=2), **kw,
    }


def _txn(i, src, dst, amount, minutes_ago, new=False):
    return {"txn_id": f"T{i}", "from_account": src, "to_account": dst, "amount": amount,
            "timestamp": NOW - timedelta(minutes=minutes_ago), "source": "benign", "is_new_beneficiary": new}


def test_busy_merchant_stays_normal():
    g = TxnGraph()
    g.set_accounts([_acct("M1", "merchant")] + [_acct(f"C{i}") for i in range(20)])
    for i in range(20):
        g.add_txn(_txn(i, f"C{i}", "M1", 150 + i * 90, 14 - i * 0.6))
    s = score(extract(g, "M1"))
    assert s["score"] < 40 and s["tier"] == "NORMAL", s
    assert [x["key"] for x in s["signals"]] == ["fan_in_burst"]


def test_salary_credit_stays_normal():
    g = TxnGraph()
    g.set_accounts([_acct("E1", "current"), _acct("S1")])
    g.add_txn(_txn(1, "E1", "S1", 65_000, 5))
    s = score(extract(g, "S1"))
    assert s["score"] == 0 and s["tier"] == "NORMAL"


def test_bill_split_stays_normal():
    g = TxnGraph()
    g.set_accounts([_acct("P1")] + [_acct(f"F{i}") for i in range(4)])
    for i in range(4):
        g.add_txn(_txn(i, "P1", f"F{i}", 600, 3 - i * 0.5, new=True))
    s = score(extract(g, "P1"))
    assert s["score"] < 40 and s["tier"] == "NORMAL", s
