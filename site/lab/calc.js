/* 預米蛋餅・驗算實驗室：核心計算（純函式，不碰畫面）
 *
 * 公式全部照掃描程式（scanner/）的實際程式：
 *   頸線價      ihs_scanner/neckline.py  price_at()
 *   突破判定    ihs_scanner/detector.py  D8 / D36（template 設定用 K 棒最高價判定）
 *   TP1 / TP2   ihs_scanner/detector.py  D23 / D28
 *   型態分數    ihs_scanner/scoring.py   calculate_template_score()（網站顯示的分數）
 *
 * 瀏覽器裡掛在 window.LabCalc；Node 裡用 require()（tools/ 的交叉驗算會用到）。
 */
(function (root) {
  "use strict";

  // 網站 template 設定的參數（ihs_scanner/config.py）
  var PARAMS = {
    fibLevel: 1.414,          // tp1_fib_level
    buffer: { "4h": 0.005, "1d": 0.01, "1w": 0.01 }, // breakout_buffer_by_timeframe
    maxDropDiff: 0.05,        // max_shoulder_drop_diff
    idealProminence: 1.5,     // ideal_head_prominence
    idealHeadRise: 0.40,      // ideal_head_rise
    maxTilt: 0.75,            // max_neckline_tilt_of_head
    distanceRange: 0.30       // breakout_distance_range（template）
  };

  function clip01(x) { return Math.min(1, Math.max(0, x)); }
  function isNum(x) { return typeof x === "number" && isFinite(x); }

  /**
   * inp = { tf, tLS, LS, tN1, N1, tH, H, tN2, N2, tRS, RS, tNow, close, tB, highB }
   *   t* 是「第幾根 K 棒」（左肩 = 0），價格是低點（LS/H/RS）或高點（N1/N2）。
   *   tB / highB：拿來檢查突破的那根 K 棒；沒有就填 null。
   * 回傳 { ok, errors[], warnings[], v{...所有中間值與結果} }
   */
  function compute(inp) {
    var errors = [], warnings = [];
    var need = ["tLS", "LS", "tN1", "N1", "tH", "H", "tN2", "N2", "tRS", "RS", "tNow", "close"];
    need.forEach(function (k) { if (!isNum(inp[k])) errors.push({ field: k, msg: "還沒填或不是數字" }); });
    if (!PARAMS.buffer.hasOwnProperty(inp.tf)) errors.push({ field: "tf", msg: "週期只能是 4h、1d、1w" });
    var hasB = isNum(inp.tB) || isNum(inp.highB);
    if (hasB && !(isNum(inp.tB) && isNum(inp.highB))) {
      errors.push({ field: isNum(inp.tB) ? "highB" : "tB", msg: "突破檢查 K 棒的根數和最高價要一起填（不檢查就兩格都留空）" });
    } else if (hasB && inp.highB <= 0) {
      errors.push({ field: "highB", msg: "最高價必須大於 0" });
    }
    if (errors.length) return { ok: false, errors: errors, warnings: warnings, v: null };

    ["LS", "N1", "H", "N2", "RS", "close"].forEach(function (k) {
      if (inp[k] <= 0) errors.push({ field: k, msg: "價格必須大於 0（TP1 要取對數）" });
    });
    if (inp.tN1 === inp.tN2) {
      errors.push({ field: "tN2", msg: "兩個頸線點的根數相同，分母為零，算不出頸線斜率" });
    }
    if (errors.length) return { ok: false, errors: errors, warnings: warnings, v: null };

    var v = { tf: inp.tf, hasB: hasB };
    var P = PARAMS;

    // ---------- C01 頸線價 ----------
    v.slope = (inp.N2 - inp.N1) / (inp.tN2 - inp.tN1);              // 每根 K 棒頸線變動
    v.neckAt = function (t) { return inp.N1 + (inp.N2 - inp.N1) * ((t - inp.tN1) / (inp.tN2 - inp.tN1)); };
    v.neckH = v.neckAt(inp.tH);
    v.neckMid = v.neckAt((inp.tN1 + inp.tN2) / 2);                   // 直線的時間中點 = (N1+N2)/2
    v.neckNow = v.neckAt(inp.tNow);
    v.neckB = hasB ? v.neckAt(inp.tB) : null;
    if (!(v.neckNow > 0)) errors.push({ field: "tNow", msg: "目前頸線價必須大於 0，請檢查最新 K 棒的位置或兩個頸線高點。" });
    if (hasB && !(v.neckB > 0)) errors.push({ field: "tB", msg: "檢查棒的頸線價必須大於 0，請檢查根數或兩個頸線高點。" });
    if (errors.length) return { ok: false, errors: errors, warnings: warnings, v: null };

    v.headHeight = v.neckH - inp.H;
    if (!(v.headHeight > 0)) {
      errors.push({ field: "H", msg: "頭部低點不在頸線下方（頭高 ≤ 0），不是頭肩底" });
      return { ok: false, errors: errors, warnings: warnings, v: null };
    }

    // ---------- C02 突破判定與距離 ----------
    v.buffer = P.buffer[inp.tf];
    v.threshold = hasB ? v.neckB * (1 + v.buffer) : null;
    v.broken = hasB ? inp.highB > v.threshold : false;
    v.breakGap = hasB ? (inp.highB - v.threshold) / v.threshold : null;  // 正 = 超過門檻多少
    v.distSigned = (inp.close - v.neckNow) / v.neckNow;
    v.distance = Math.abs(v.distSigned);

    // ---------- C03 TP1（對數斐波那契 1.414）----------
    v.tp1 = inp.H * Math.pow(v.neckMid / inp.H, P.fibLevel);

    // ---------- C04 TP2 與失效價 ----------
    v.headRise = v.neckH / inp.H - 1;
    v.breakLevel = v.broken ? v.neckB : v.neckNow;
    v.tp2 = v.breakLevel * (1 + v.headRise);
    v.tp2Estimate = !v.broken;
    v.invalidation = v.broken ? inp.RS : inp.H; // 突破後失效價上移到右肩低點

    // ---------- C05 型態分數（滿分 100）----------
    v.dropL = (inp.N1 - inp.LS) / inp.N1;
    v.dropR = (inp.N2 - inp.RS) / inp.N2;
    v.dropDiff = Math.abs(v.dropL - v.dropR);
    v.riseL = inp.N1 / inp.LS - 1;
    v.riseR = inp.N2 / inp.RS - 1;
    v.riseMax = Math.max(v.riseL, v.riseR);
    v.prominence = v.riseMax > 0 ? v.headRise / v.riseMax : 0;
    v.tilt = Math.abs(inp.N2 - inp.N1) / v.headHeight;

    v.sShoulder = 30 * Math.max(0, 1 - v.dropDiff / P.maxDropDiff);
    v.sHeadProm = 12.5 * clip01((v.prominence - 1) / (P.idealProminence - 1));
    v.sHeadRise = 12.5 * clip01(v.headRise / P.idealHeadRise);
    v.sHead = v.sHeadProm + v.sHeadRise;
    v.sNeck = 25 * Math.max(0, 1 - v.tilt / P.maxTilt);
    v.sBreak = v.broken ? 20 : 20 * Math.max(0, 1 - v.distance / P.distanceRange);
    v.score = v.sShoulder + v.sHead + v.sNeck + v.sBreak;

    // ---------- 提醒（不擋計算）----------
    var order = [["tLS", "左肩"], ["tN1", "頸線點一"], ["tH", "頭部"], ["tN2", "頸線點二"], ["tRS", "右肩"]];
    for (var i = 1; i < order.length; i++) {
      if (!(inp[order[i][0]] > inp[order[i - 1][0]])) {
        warnings.push({ field: order[i][0], msg: order[i][1] + "應該在" + order[i - 1][1] + "之後（根數要變大）" });
      }
    }
    if (inp.tNow < inp.tRS) warnings.push({ field: "tNow", msg: "最新 K 棒應該在右肩之後" });
    if (hasB && (inp.tB <= inp.tRS || inp.tB > inp.tNow)) {
      warnings.push({ field: "tB", msg: "突破檢查 K 棒應該在右肩之後、最新 K 棒（含）之前" });
    }
    if (!(inp.H < inp.LS && inp.H < inp.RS)) warnings.push({ field: "H", msg: "頭部應該比兩個肩膀都低" });
    if (inp.LS >= inp.N1 || inp.RS >= inp.N2) warnings.push({ field: "LS", msg: "肩膀低點應該在頸線高點下方" });

    return { ok: true, errors: errors, warnings: warnings, v: v };
  }

  var api = { PARAMS: PARAMS, compute: compute };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabCalc = api;
})(typeof window !== "undefined" ? window : this);
