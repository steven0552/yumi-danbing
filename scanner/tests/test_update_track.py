"""update_track.py: breakouts are recorded, history is kept, failed fetches change nothing."""
import json
from datetime import datetime, timedelta, timezone

import pandas as pd
import pytest

import update_track as ut
from ihs_scanner import tp_tracker as tt

T0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
NOW = T0 + timedelta(days=6)


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def item(**kw):
    base = {"pattern_id": "p1", "kind": "ihs", "symbol": "AAAUSDT", "exchange": "binance", "market": "spot",
            "timeframe": "1d", "status": "open", "breakout_time": iso(T0), "breakout_price": 100.0, "tp1": 110.0,
            "tp2": 120.0, "invalidation_price": 95.0, "signal_time": iso(T0), "added_at": iso(T0), "events": []}
    return {**base, **kw}


def bars(highs, lows):
    t = [pd.Timestamp(T0 + timedelta(days=i)) for i in range(len(highs))]
    return pd.DataFrame({"timestamp": t, "open": 100.0, "high": highs, "low": lows, "close": 101.0, "volume": 1.0,
                         "close_time": [x + pd.Timedelta(days=1) - pd.Timedelta(milliseconds=1) for x in t]})


@pytest.fixture
def paths(tmp_path):
    (tmp_path / "scan.json").write_text(json.dumps({"market": "crypto", "results": []}), encoding="utf-8")
    return tmp_path / "scan.json", tmp_path / "tracker.json"


def test_tp1_then_tp2(paths):
    scan, tracker = paths
    ut.save_tracker(tracker, {"p1": item()}, "crypto", T0)
    got = ut.update(scan, tracker, fetch=lambda it, n: bars([101, 111, 112], [99, 100, 101]), now=NOW)
    assert got["p1"]["status"] == "tp1" and [e["type"] for e in got["p1"]["events"]] == ["tp1"]
    got = ut.update(scan, tracker, fetch=lambda it, n: bars([101, 111, 112, 121], [99, 100, 101, 101]), now=NOW)
    assert got["p1"]["status"] == "tp2" and [e["type"] for e in got["p1"]["events"]] == ["tp1", "tp2"]
    rec = json.loads((scan.parent / "track_record.json").read_text(encoding="utf-8"))
    assert rec["market"] == "crypto"


def test_failed_fetch_keeps_item(paths):
    scan, tracker = paths
    ut.save_tracker(tracker, {"p1": item()}, "crypto", T0)

    def broken(it, n):
        raise ValueError("offline")
    assert ut.update(scan, tracker, fetch=broken, now=NOW)["p1"] == item()


def test_damaged_tracker_is_not_overwritten(paths):
    scan, tracker = paths
    tracker.write_text("{broken", encoding="utf-8")
    with pytest.raises(ValueError):
        ut.update(scan, tracker, now=NOW)
    assert tracker.read_text(encoding="utf-8") == "{broken"


def with_rs(rs, **kw):
    chart = {"points": [{"label": "H", "price": 90.0}, {"label": "RS", "price": rs}],
             "levels": [{"key": "invalidation_price", "label": "失效", "price": 90.0}]}
    return item(invalidation_price=90.0, chart=chart, **kw)


def test_old_items_are_rejudged_with_the_right_shoulder_low(paths):
    scan, tracker = paths
    tp1 = {"type": "tp1", "time": iso(T0 + timedelta(days=1)), "price": 110.0, "silent_reason": None, "notify": True}
    tp2 = {"type": "tp2", "time": iso(T0 + timedelta(days=3)), "price": 120.0, "silent_reason": None}
    ut.save_tracker(tracker, {"open": with_rs(95.0), "ended": with_rs(95.0, status="tp2", events=[tp1, tp2],
                                                                      ended_at=iso(T0 + timedelta(days=4)))}, "crypto", T0)
    # bar 2 dips to 94: above the head low (90), below the right-shoulder low (95); TP2 comes only on bar 3
    got = ut.update(scan, tracker, fetch=lambda it, n: bars([101, 111, 112, 121], [99, 100, 94, 101]), now=NOW)
    for it in got.values():
        assert it["status"] == "failed" and it["invalidation_price"] == 95.0 and it["stop_rule"] == "rs"
        assert [e["type"] for e in it["events"]] == ["tp1", "failed"] and it["events"][1]["price"] == 95.0
        assert it["chart"]["levels"][0]["price"] == 95.0
    assert got["ended"]["events"][0]["notify"] is True  # an unchanged event keeps how it was recorded
    rec = json.loads((scan.parent / "track_record.json").read_text(encoding="utf-8"))
    assert rec["counts"]["stop_old"] == 0 and rec["counts"]["failed"] == 2
    calls = []
    assert ut.update(scan, tracker, fetch=lambda it, n: calls.append(it), now=NOW) == got and not calls


def test_old_item_stays_when_the_breakout_bar_is_gone(paths):
    scan, tracker = paths
    old = with_rs(95.0, status="failed", breakout_time=iso(T0 - timedelta(days=9)))
    ut.save_tracker(tracker, {"p1": old}, "crypto", T0)
    assert ut.update(scan, tracker, fetch=lambda it, n: bars([101], [80]), now=NOW)["p1"] == old
    rec = json.loads((scan.parent / "track_record.json").read_text(encoding="utf-8"))
    assert rec["counts"]["stop_old"] == 1


def test_failure_before_tracking_began_is_not_a_live_result(paths):
    scan, tracker = paths
    added = iso(T0 + timedelta(days=3))
    ut.save_tracker(tracker, {"p1": with_rs(95.0, added_at=added)}, "crypto", T0)
    got = ut.update(scan, tracker, fetch=lambda it, n: bars([101, 102], [99, 94]), now=NOW)
    assert got["p1"]["events"][0]["silent_reason"] == "first_run"


def test_new_breakout_uses_the_right_shoulder_low():
    row = {"status": "confirmed", "pattern_id": "p", "breakout_time": iso(T0), "breakout_level": 100, "tp1": 110,
           "tp2": 120, "timeframe": "1d", "invalidation_price": 95, "RS_price": 95.0}
    assert tt.ihs_item(row)["stop_rule"] == "rs" and "stop_rule" not in tt.ihs_item({**row, "invalidation_price": 90})
