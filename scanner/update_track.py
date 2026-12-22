"""Update the breakout tracker and data[/tw]/track_record.json after a scan. No notifications, no keys.

    python update_track.py --scan site/data/scan.json    --tracker tp_tracker.json
    python update_track.py --scan site/data/tw/scan.json --tracker tp_tracker_tw.json

New breakouts of the scan are added to the tracker, every open item is checked against its newest closed bars
(ihs_scanner/tp_tracker.py), and ihs_scanner/track_record.py turns the tracker into the page's JSON.
A failed fetch leaves that item unchanged; the next run tries it again.

Items recorded before the invalidation price moved up to the right-shoulder low (RS) after a breakout are judged again
from the breakout bar with that price, finished ones included. When their bars no longer reach back to the breakout
bar they keep the old result, and track_record.py counts them in `stop_old`.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping

import pandas as pd
import requests

from ihs_scanner import tp_tracker as tt
from ihs_scanner import track_record

Fetcher = Callable[[Mapping[str, Any], int], pd.DataFrame]


def load_json(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def load_tracker(path: Path) -> dict[str, Any] | None:
    """None = no tracker yet (first run). An unreadable file raises, so history is never overwritten by accident."""
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("version") != tt.TRACKER_VERSION or not isinstance(data.get("items"), dict):
        raise ValueError(f"{path} is not a version {tt.TRACKER_VERSION} tracker file")
    return data["items"]


def save_tracker(path: Path, items: Mapping[str, Any], market: str, now: datetime) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps({"version": tt.TRACKER_VERSION, "market": market, "updated_at": tt.utc_text(now),
                               "items": items}, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    tmp.replace(path)


def fetch_key(item: Mapping[str, Any]) -> tuple[str, str, str, str]:
    return tuple(str(item.get(k)) for k in ("exchange", "market", "symbol", "timeframe"))  # type: ignore[return-value]


class CryptoFetcher:
    def __init__(self) -> None:
        from ihs_scanner import data_gate, data_okx
        from ihs_scanner.data_binance import WeightLimiter
        self.session = requests.Session()
        self.binance = WeightLimiter()
        self.okx = data_okx.new_limiter()
        self.gate = data_gate.new_limiter()

    def __call__(self, item: Mapping[str, Any], limit: int) -> pd.DataFrame:
        from ihs_scanner import data_binance, data_binance_futures, data_gate, data_okx
        ex, mk, sym, tf = fetch_key(item)
        base = sym[:-4] if sym.endswith("USDT") and len(sym) > 4 else sym
        if ex == "binance" and mk == "spot":
            return data_binance.fetch_klines(sym, tf, limit, session=self.session, limiter=self.binance)
        if ex == "binance" and mk == "perp":
            return data_binance_futures.fetch_klines(sym, tf, limit, session=self.session)
        if ex == "okx":
            inst = f"{base}-USDT" + ("-SWAP" if mk == "perp" else "")
            return data_okx.fetch_klines(inst, tf, limit, session=self.session, limiter=self.okx)
        if ex == "gate":
            return data_gate.fetch_klines(f"{base}_USDT", tf, limit, session=self.session, limiter=self.gate)
        raise ValueError(f"unknown source {ex}-{mk}")


class TwFetcher:
    def __init__(self) -> None:
        from ihs_scanner import data_tw
        self.client = data_tw.YahooClient(limiter=data_tw.new_limiter())
        self.client.refresh_crumb(min_age=0)

    def __call__(self, item: Mapping[str, Any], limit: int) -> pd.DataFrame:
        from ihs_scanner import data_tw
        from ihs_scanner.sources import Instrument, SourceFetchError
        ex, _mk, sym, tf = fetch_key(item)
        inst = Instrument(base=sym, symbol=sym, native=sym + data_tw.YAHOO_SUFFIX.get(ex, ".TW"), exchange=ex,
                          market="stock", name=str(item.get("name") or ""))
        frames, errors = data_tw.fetch_series(inst, [tf], limit, self.client)
        if tf not in frames:
            raise SourceFetchError(errors.get(tf, "no bars"))
        return frames[tf]


def fetch_frames(items: list[Mapping[str, Any]], fetch: Fetcher, now: datetime, workers: int
                 ) -> dict[tuple, pd.DataFrame]:
    """One fetch per exchange / market / symbol / timeframe, with the largest window any of its items needs."""
    need: dict[tuple, tuple[int, Mapping[str, Any]]] = {}
    for it in items:
        k, n = fetch_key(it), tt.bars_needed(it, now, max_bars=tt.TP_CONFIG["max_bars"])
        if k not in need or n > need[k][0]:
            need[k] = (n, it)
    frames: dict[tuple, pd.DataFrame] = {}

    def one(k: tuple) -> None:
        n, it = need[k]
        try:
            frames[k] = fetch(it, n)
        except Exception as exc:  # noqa: BLE001 - one symbol never stops the others
            print(f"[track] fetch failed {' '.join(k)}: {type(exc).__name__}: {str(exc)[:120]}", file=sys.stderr)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(one, need))
    print(f"[track] fetched {len(frames)}/{len(need)} series")
    return frames


def stop_to_raise(items: Mapping[str, dict[str, Any]]) -> list[tuple[dict[str, Any], float]]:
    """IHS items still on the head low, with their RS.low. Items already at RS.low only get the mark."""
    out = []
    for it in items.values():
        rs = tt.right_shoulder_low(it) if tt.uses_head_low(it) else None
        if rs is None or rs <= 0:
            continue
        if math.isclose(rs, float(it["invalidation_price"]), rel_tol=1e-9):
            it["stop_rule"] = tt.STOP_RULE
        elif rs > float(it["invalidation_price"]):
            out.append((it, rs))
    return out


def has_breakout_bar(item: Mapping[str, Any], frame: pd.DataFrame) -> bool:
    return bool((frame["timestamp"] == tt.parse_utc(item["breakout_time"])).any())


def closed_by(frame: pd.DataFrame, bar_time: str, when: Any) -> bool:
    """Had the bar that opened at bar_time closed by `when`?"""
    close = frame.loc[frame["timestamp"] == tt.parse_utc(bar_time), "close_time"]
    limit = tt.parse_utc(when)
    return bool(len(close)) and limit is not None and close.iloc[0] < limit


def update(scan_path: Path, tracker_path: Path, *, fetch: Fetcher | None = None, now: datetime | None = None,
           workers: int = 4) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    scan = load_json(scan_path)
    if scan is None:
        raise ValueError(f"{scan_path} is missing or unreadable")
    market = "tw" if scan.get("market") == "tw" else "crypto"
    data_dir = scan_path.parent
    triangles = load_json(data_dir / "triangles.json")
    stored = load_tracker(tracker_path)
    items: dict[str, dict[str, Any]] = {k: copy.deepcopy(v) for k, v in (stored or {}).items()}
    first_added = min((it["added_at"] for it in items.values() if it.get("added_at")), default=None)

    rows = [r for r in scan.get("results") or [] if r.get("status") == "confirmed"] + \
           [r for r in (triangles or {}).get("results") or [] if r.get("status") == "breakout_up"]
    charts = {}
    for r in rows:
        rel = r.get("chart_file")
        if rel and r.get("pattern_id") not in items:
            doc = load_json(data_dir / rel)
            if doc is not None:
                charts[rel] = doc
    added = 0
    for cand in tt.new_items(scan, triangles, charts=charts, now=now):
        if (market == "tw") != tt.is_tw_row(cand):
            continue
        pid = cand["pattern_id"]
        if pid not in items:
            items[pid] = cand
            added += 1
        elif items[pid].get("status") in tt.OPEN_STATUSES and cand.get("chart_file"):
            items[pid]["chart_file"] = cand["chart_file"]

    raising = {id(it): rs for it, rs in stop_to_raise(items)}
    work = [it for it in items.values() if it.get("status") in tt.OPEN_STATUSES or id(it) in raising]
    if fetch is None and work:
        fetch = TwFetcher() if market == "tw" else CryptoFetcher()
    frames = fetch_frames(work, fetch, now, workers) if work else {}
    now_text, new_events, rejudged = tt.utc_text(now), 0, 0
    for it in work:
        frame = frames.get(fetch_key(it))
        if frame is None:
            continue
        before: dict[str, Any] = {}
        redo = id(it) in raising and has_breakout_bar(it, frame)
        if redo:
            before = {e["type"]: e for e in it.get("events") or []}
            tt.raise_stop(it, raising[id(it)])
            it["events"] = []
            rejudged += 1
        elif it.get("status") not in tt.OPEN_STATUSES:
            continue
        res = tt.evaluate(it, frame, now=now, max_bars=tt.TP_CONFIG["max_bars"])
        done = tt.recorded_types(it)
        for e in res["events"]:
            if e["type"] in done:
                continue
            old = before.get(e["type"])
            if old and old.get("time") == e["time"]:  # the same event as before: keep how it was recorded
                it["events"].append({**old, **e})
                continue
            sig = tt.parse_utc(it.get("signal_time"))
            # track_record.py keeps results that had already happened before tracking out of its live summary
            first = stored is None or (redo and it.get("added_at") == first_added
                                       and closed_by(frame, e["time"], first_added))
            reason = "first_run" if first else \
                "before_signal" if e["type"] in ("tp1", "tp2") and sig and tt.parse_utc(e["time"]) < sig else None
            it.setdefault("events", []).append({**e, "silent_reason": reason})
            new_events += 1
        it.update(status=res["status"], bars_since_breakout=res["bars_since_breakout"],
                  last_bar_time=res["last_bar_time"], last_checked_at=now_text)
        if res.get("last_close") is not None:
            it["last_close"] = res["last_close"]
        if res["status"] not in tt.END_STATUSES:
            it["ended_at"] = None
        elif not it.get("ended_at"):
            it["ended_at"] = now_text
    items = tt.prune(items, now, int(tt.TP_CONFIG["prune_days"]))
    save_tracker(tracker_path, items, market, now)
    track_record.write_from_tracker(tracker_path, data_dir / "track_record.json", market, now)
    print(f"[track] {market}: {len(stored or {})} -> {len(items)} items (+{added} new), {len(work)} checked, "
          f"{rejudged} rejudged with the RS low, {new_events} new events; {tt.summarize(items.values())}")
    return items


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--scan", required=True)
    p.add_argument("--tracker", required=True)
    args = p.parse_args(argv)
    update(Path(args.scan), Path(args.tracker))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
