/* 驗算實驗室的預設案例。
 * 這個檔案內容是合法 JSON（只多了開頭的 window.LAB_CASES = 和結尾分號），scripts/lab/verify_cases.py 會直接讀它。
 * excelCol：這個案例在 Excel「驗算」工作表放在哪一欄（docs/lab-excel-layout.md 有完整欄位配置）。
 * site：真實案例在網站（scan.json）上的數值，用來對答案；教學案例沒有。
 */
window.LAB_CASES = [
  {
    "id": "A",
    "tab": "案例 A",
    "name": "水平頸線・已突破",
    "kind": "teach",
    "excelCol": "B",
    "desc": "兩個頸線高點一樣高（斜率 0），突破 K 棒的最高價超過門檻，算已突破。",
    "inp": { "tf": "1d", "tLS": 0, "LS": 92, "tN1": 10, "N1": 110, "tH": 20, "H": 80, "tN2": 30, "N2": 110,
             "tRS": 40, "RS": 93, "tNow": 48, "close": 113, "tB": 46, "highB": 112.5 }
  },
  {
    "id": "B",
    "tab": "案例 B",
    "name": "上斜頸線・還沒突破",
    "kind": "teach",
    "excelCol": "C",
    "desc": "頸線往上斜，價格還在頸線下面。TP2 先用目前頸線價估算，會隨頸線移動。",
    "inp": { "tf": "4h", "tLS": 0, "LS": 96, "tN1": 8, "N1": 108, "tH": 18, "H": 84, "tN2": 30, "N2": 114,
             "tRS": 38, "RS": 99, "tNow": 42, "close": 104, "tB": null, "highB": null }
  },
  {
    "id": "C",
    "tab": "案例 C",
    "name": "下斜頸線・差一點突破",
    "kind": "teach",
    "excelCol": "D",
    "desc": "頸線往下斜。最高價已經高過頸線，但沒超過「頸線 ×（1＋緩衝）」的門檻，所以不算突破。",
    "inp": { "tf": "1w", "tLS": 0, "LS": 90, "tN1": 12, "N1": 120, "tH": 24, "H": 76, "tN2": 36, "N2": 112,
             "tRS": 44, "RS": 93, "tNow": 50, "close": 106, "tB": 50, "highB": 108.2 }
  },
  {
    "id": "R1",
    "tab": "真實 APP",
    "name": "APPUSDT（OKX 永續）4 小時・已突破",
    "kind": "real",
    "excelCol": "E",
    "desc": "網站 2026-12-10 掃描結果。K 棒根數由時間換算（左肩 = 第 0 根，每根 4 小時）。已突破，所以失效價用右肩低點 379.23（網站 scan.json 仍給頭部低點 225.61）。",
    "source": "掃描結果 scan.json，generated_at 2026-12-10T02:58:32Z",
    "times": { "LS": "2026-07-31 12:00", "N1": "2026-08-05 12:00", "H": "2026-10-30 16:00", "N2": "2026-12-01 16:00",
               "RS": "2026-12-04 16:00", "now": "2026-12-09 20:00", "B": "2026-12-09 12:00" },
    "inp": { "tf": "4h", "tLS": 0, "LS": 377.58, "tN1": 30, "N1": 441.56, "tH": 547, "H": 225.61, "tN2": 739, "N2": 438.68,
             "tRS": 757, "RS": 379.23, "tNow": 788, "close": 435.09, "tB": 786, "highB": 444.36 },
    "site": { "neckMid": 440.12, "breakLevel": 438.4890832157969, "distance": 0.007733423828257016,
              "broken": true, "tp1": 580.3890182678341, "tp2": 854.1216054356379, "invalidation": 379.23,
              "sShoulder": 24.37, "sHead": 25.0, "sNeck": 24.55, "sBreak": 20.0, "score": 93.93 }
  },
  {
    "id": "R2",
    "tab": "真實 BUD",
    "name": "BUDUSDT（Gate 永續）日線・還沒突破",
    "kind": "real",
    "excelCol": "F",
    "desc": "網站 2026-12-10 掃描結果，四項分數都不是滿分，最適合拿來驗算評分公式。",
    "source": "掃描結果 scan.json，generated_at 2026-12-10T02:58:32Z",
    "times": { "LS": "2026-07-27", "N1": "2026-08-03", "H": "2026-10-02", "N2": "2026-11-05",
               "RS": "2026-11-30", "now": "2026-12-09", "B": null },
    "inp": { "tf": "1d", "tLS": 0, "LS": 79.85, "tN1": 7, "N1": 87.55, "tH": 67, "H": 72.65, "tN2": 101, "N2": 86.21,
             "tRS": 126, "RS": 77.48, "tNow": 135, "close": 78.72, "tB": null, "highB": null },
    "site": { "neckMid": 86.88, "breakLevel": 85.72531914893617, "distance": 0.08171820435880059,
              "broken": false, "tp1": 93.5580299712096, "tp2": 102.29771761146057, "invalidation": 72.65,
              "sShoulder": 22.01, "sHead": 18.54, "sNeck": 21.82, "sBreak": 14.55, "score": 76.92 }
  }
];
