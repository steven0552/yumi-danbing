"""驗算實驗室交叉驗算：用 Python 獨立重寫一次公式，跟網站的 JavaScript（site/lab/calc.js）和網站的線上數值三方比對。

用法：
    python scripts/lab/verify_cases.py                       # 比對 site/lab/cases.js 的所有案例
    python scripts/lab/verify_cases.py --scan site/data/scan.json  # 另外把整份 scan.json 的每個型態都重算一次
    python scripts/lab/verify_cases.py --scan site/data/tw/scan.json  # 台股必須有同一份快照的 bars/ 圖表

這支程式「不」引用 calc.js 的任何程式碼，公式是照網站 ihs_scanner 的 Python 原始碼另外寫的，
所以三邊一致才代表公式真的對。
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # repo 根目錄

FIB = 1.414
BUFFER = {"4h": 0.005, "1d": 0.01, "1w": 0.01}
MAX_DROP_DIFF, IDEAL_PROM, IDEAL_RISE, MAX_TILT, DIST_RANGE = 0.05, 1.5, 0.40, 0.75, 0.30


def clip01(x: float) -> float:
    return min(1.0, max(0.0, x))


def compute(i: dict) -> dict:
    def neck(t: float) -> float:
        return i["N1"] + (i["N2"] - i["N1"]) * (t - i["tN1"]) / (i["tN2"] - i["tN1"])

    has_b = i.get("tB") is not None
    neck_h = neck(i["tH"])
    neck_mid = (i["N1"] + i["N2"]) / 2  # 直線在兩點時間中點的值
    neck_now = neck(i["tNow"])
    neck_b = neck(i["tB"]) if has_b else None
    threshold = neck_b * (1 + BUFFER[i["tf"]]) if has_b else None
    broken = bool(has_b and i["highB"] > threshold)
    distance = abs(i["close"] - neck_now) / neck_now
    tp1 = math.exp(math.log(i["H"]) + FIB * (math.log(neck_mid) - math.log(i["H"])))  # 對數空間的 1.414 延伸
    head_rise = neck_h / i["H"] - 1
    break_level = neck_b if broken else neck_now
    tp2 = break_level * (1 + head_rise)
    drop_diff = abs((i["N1"] - i["LS"]) / i["N1"] - (i["N2"] - i["RS"]) / i["N2"])
    rise_max = max(i["N1"] / i["LS"] - 1, i["N2"] / i["RS"] - 1)
    prominence = head_rise / rise_max if rise_max > 0 else 0.0
    tilt = abs(i["N2"] - i["N1"]) / (neck_h - i["H"])
    s_sh = 30 * max(0.0, 1 - drop_diff / MAX_DROP_DIFF)
    s_hd = 12.5 * clip01((prominence - 1) / (IDEAL_PROM - 1)) + 12.5 * clip01(head_rise / IDEAL_RISE)
    s_nk = 25 * max(0.0, 1 - tilt / MAX_TILT)
    s_bk = 20.0 if broken else 20 * max(0.0, 1 - distance / DIST_RANGE)
    return {
        "slope": (i["N2"] - i["N1"]) / (i["tN2"] - i["tN1"]), "neckH": neck_h, "neckMid": neck_mid,
        "neckNow": neck_now, "neckB": neck_b, "threshold": threshold, "broken": broken, "distance": distance,
        "tp1": tp1, "headRise": head_rise, "breakLevel": break_level, "tp2": tp2,
        "invalidation": i["RS"] if broken and not i.get("rs_provisional") else i["H"],
        "dropDiff": drop_diff, "prominence": prominence, "tilt": tilt,
        "sShoulder": s_sh, "sHead": s_hd, "sNeck": s_nk, "sBreak": s_bk, "score": s_sh + s_hd + s_nk + s_bk,
    }


def same(a, b, tol: float) -> bool:
    if a is None or b is None or isinstance(a, bool) or isinstance(b, bool):
        return a == b
    return abs(a - b) <= tol * max(1.0, abs(a), abs(b))


def load_cases() -> list[dict]:
    src = (ROOT / "site" / "lab" / "cases.js").read_text(encoding="utf-8")
    return json.loads(src[src.index("["): src.rindex("]") + 1])


def check_cases() -> int:
    cases = load_cases()
    js = json.loads(subprocess.run(["node", str(ROOT / "scripts" / "lab" / "run_calc.js")],
                                   check=True, capture_output=True, text=True).stdout)
    bad = 0
    for c in cases:
        py = compute(c["inp"])
        jr = js[c["id"]]
        diffs = [k for k in py if not same(py[k], jr.get(k), 1e-9)]
        line = f"[{c['id']}] {c['name']}：Python 與網站 JS {'一致' if not diffs else '不一致 ' + str(diffs)}"
        if c.get("site"):
            # 線上分數四捨五入到小數 2 位，所以分數容許 0.005；價格用相對誤差 1e-9
            sd = []
            for k, want in c["site"].items():
                tol = 0.0051 if k.startswith("s") and k != "broken" else 1e-9
                got = py[k]
                if k.startswith("s") and not isinstance(want, bool):
                    ok = abs(got - want) <= tol
                else:
                    ok = same(got, want, tol)
                if not ok:
                    sd.append(f"{k}: 算出 {got} / 線上 {want}")
            line += f"；與期末版歷史快照 {'一致' if not sd else '不一致 ' + '; '.join(sd)}"
            bad += bool(sd)
        bad += bool(diffs)
        print(line)
        print(f"     頸線中點 {py['neckMid']:.4f}  突破={py['broken']}  TP1 {py['tp1']:.4f}  TP2 {py['tp2']:.4f}  "
              f"分數 {py['sShoulder']:.2f}+{py['sHead']:.2f}+{py['sNeck']:.2f}+{py['sBreak']:.2f}={py['score']:.2f}")
    return bad


HOURS = {"4h": 4, "1d": 24, "1w": 168}


def scan_input(p: dict, folder: Path) -> dict:
    """依交易 K 棒索引重建座標。台股休市、週末或缺棒都不算一根。"""
    tf = p["timeframe"]
    chart_path = (folder / p.get("chart_file", "")).resolve()
    if not chart_path.is_relative_to(folder.resolve()):
        raise ValueError("圖表檔案不在快照資料夾內")

    def timestamp(t: str) -> float:
        return datetime.fromisoformat(t.replace("Z", "+00:00")).timestamp()

    if chart_path.is_file():
        chart = json.loads(chart_path.read_text(encoding="utf-8"))
        bars = chart["bars"]
        if chart["pattern_id"] != p["pattern_id"] or not bars:
            raise ValueError("圖表和掃描結果不是同一筆型態")
        if any(b[0] <= a[0] for a, b in zip(bars, bars[1:])):
            raise ValueError("圖表 K 棒時間有重複或順序錯誤")
        indices = {bar[0]: i for i, bar in enumerate(bars)}
        first = indices[timestamp(p["LS_time"])]

        def index(t: str) -> int:
            return indices[timestamp(t)] - first

        if timestamp(p["as_of_time"]) != bars[-1][0] or p["current_close"] != bars[-1][4]:
            raise ValueError("最新一根 K 棒與掃描快照不符")
    else:
        # 相容只有 scan.json 的連續交易加密市場快照。
        if p.get("market") not in ("perp", "spot"):
            raise ValueError("缺少圖表，無法核對交易 K 棒根數")
        bars = None

        def index(t: str) -> float:
            return (timestamp(t) - timestamp(p["LS_time"])) / 3600 / HOURS[tf]

    inp = {"tf": tf, "close": p["current_close"], "tNow": index(p["as_of_time"]),
           "tB": index(p["breakout_time"]) if p["breakout_detected"] else None,
           "highB": p.get("breakout_price"), "rs_provisional": p.get("rs_provisional", False)}
    for key in ("LS", "N1", "H", "N2", "RS"):
        inp[key] = p[key + "_price"]
        inp["t" + key] = index(p[key + "_time"])
    if not 0 < inp["tN1"] < inp["tH"] < inp["tN2"] < inp["tRS"] <= inp["tNow"]:
        raise ValueError("型態五點順序有誤")
    if bars:
        # 獨立檢查右肩之後所有 K 棒，避免只拿已標註的突破棒反推結果。
        slope = (inp["N2"] - inp["N1"]) / (inp["tN2"] - inp["tN1"])
        for t in range(inp["tRS"] + 1, inp["tNow"] + 1):
            high = bars[first + t][2]
            neck = inp["N1"] + slope * (t - inp["tN1"])
            if high > neck * (1 + BUFFER[tf]):
                if t != inp["tB"] or high != inp["highB"]:
                    raise ValueError("突破標記與首根超過門檻的最高價不符")
                break
        else:
            if inp["tB"] is not None:
                raise ValueError("標記已突破，但沒有任何最高價超過門檻")
    return inp


def check_scan(path: str) -> int:
    """以每筆掃描結果的五點重算，核對期末版五大核心計算。"""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    rows, bad = data["results"], 0
    for p in rows:
        tf = p["timeframe"]
        try:
            inp = scan_input(p, Path(path).parent)
        except (ValueError, KeyError, OSError) as exc:
            print(f"  資料不符：{p['symbol']} {tf} → {exc}")
            bad += 1
            continue
        r = compute(inp)
        stop = p["invalidation_price"]
        if "stop_raised" not in p and p["breakout_detected"] and not p.get("rs_provisional") and stop == p["H_price"]:
            stop = p["RS_price"]
        checks = {"neckMid": (r["neckMid"], p["neckline_mid"], 1e-9),
                  "neckNow": (r["neckNow"], p["current_neckline_price"], 1e-9),
                  "distance": (r["distance"], p["distance_to_neckline"], 1e-9),
                  "breakLevel": (r["breakLevel"], p["breakout_level"], 1e-9),
                  "tp1": (r["tp1"], p["tp1"], 1e-9), "tp2": (r["tp2"], p["tp2"], 1e-9),
                  "invalidation": (r["invalidation"], stop, 1e-9),
                  "shoulder": (r["sShoulder"], p["shoulder_score"], 0.0051),
                  "head": (r["sHead"], p["head_depth_score"], 0.0051),
                  "neck": (r["sNeck"], p["neckline_score"], 0.0051),
                  "break": (r["sBreak"], p["breakout_score"], 0.0051),
                  "base": (r["score"], p["base_score"], 0.0151),
                  "score": (r["score"], p["pattern_score"], 0.0051)}
        wrong = [k for k, (g, w, tol) in checks.items()
                 if not (abs(g - w) <= tol if tol > 0.001 else same(g, w, tol))]
        if r["broken"] != bool(p.get("breakout_detected")):
            wrong.append("broken")
        if wrong:
            bad += 1
            print(f"  不一致：{p['symbol']} {p.get('exchange')} {tf} → {wrong}")
    print(f"網站 scan.json（{data.get('generated_at')}）：{len(rows) - bad} / {len(rows)} 個型態完全重現")
    return bad


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--scan", help="site/data/scan.json 的路徑（選用，可從 scan-state 分支取）")
    a = ap.parse_args()
    bad = check_cases()
    if a.scan:
        bad += check_scan(a.scan)
    print("全部通過" if not bad else f"有 {bad} 項不一致")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
