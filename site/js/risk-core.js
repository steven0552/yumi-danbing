/* 部位風險計算的核心（沒有畫面）。公式和 Excel「部位計算」分頁逐列相同，
   改這裡也要改 scripts/lab/build_excel.py 的 build_risk()。

   做法：
   1. 可承受虧損 = 總資金 × 每筆最多虧幾 %
   2. 每單位最多虧 = (進場 − 停損) + 進場 × 手續費率 + 停損 × (手續費率 + 證交稅率)
   3. 風險上限數量 = 無條件捨去到交易單位 (可承受虧損 ÷ 每單位最多虧)
      資金上限數量 = 無條件捨去到交易單位 (總資金 ÷ (進場 × (1 + 手續費率)))
      建議數量 = 兩者取小
   4. 用建議數量算實際手續費和稅（台股：無條件捨去到元、有最低手續費），得出真正的虧損和獲利。
      最低手續費會讓實際虧損略高於第 1 步的上限，這時回傳 overBudget。 */
(function (root) {
  "use strict";
  function floorTo(x, unit) { return Math.floor(x / unit + 1e-9) * unit; }
  function round(x) { return Math.round(x * 1e8) / 1e8; } // 去掉浮點尾數，顯示用

  function calc(o) {
    var tw = o.market === "tw";
    var capital = +o.capital, risk = +o.riskPct, entry = +o.entry, stop = +o.stop;
    if (!(capital > 0)) return { error: "capital", msg: "請輸入總資金。" };
    if (!(risk > 0 && risk <= 1)) return { error: "risk", msg: "每筆最多虧的比例要在 0% 到 100% 之間。" };
    if (!(entry > 0)) return { error: "entry", msg: "請輸入進場價。" };
    if (!(stop > 0)) return { error: "stop", msg: "請輸入停損價。" };
    if (stop >= entry) return { error: "stop", msg: "停損價要低於進場價（這個計算機只算買進做多）。" };

    var unit = +o.unit > 0 ? +o.unit : (tw ? 1000 : 0.0001);
    var fee = (+o.feeRate || 0) * (o.discount === undefined ? 1 : +o.discount);
    var minFee = +o.minFee || 0, tax = +o.taxRate || 0;
    var feeOf = function (amount) {
      if (!(amount > 0)) return 0;
      return Math.max(minFee, tw ? Math.floor(amount * fee + 1e-9) : amount * fee);
    };
    var taxOf = function (amount) { return tw ? Math.floor(amount * tax + 1e-9) : amount * tax; };

    var budget = capital * risk;
    var perUnit = (entry - stop) + entry * fee + stop * (fee + tax);
    var qRisk = floorTo(budget / perUnit, unit);
    var qCap = floorTo(capital / (entry * (1 + fee)), unit);
    var qty = Math.max(0, Math.min(qRisk, qCap));

    var buy = entry * qty, buyFee = feeOf(buy), cost = buy + buyFee;
    var sellStop = stop * qty, lossAmt = cost - (sellStop - feeOf(sellStop) - taxOf(sellStop));
    function target(price) {
      if (!(price > 0) || !qty) return null;
      var sell = price * qty, net = sell - feeOf(sell) - taxOf(sell);
      var profit = net - cost;
      return { price: price, profit: round(profit), rr: lossAmt > 0 ? round(profit / lossAmt) : null, below: price <= entry };
    }
    return {
      qty: round(qty), lots: tw ? round(qty / 1000) : null, unit: unit,
      budget: round(budget), perUnit: round(perUnit), qRisk: round(qRisk), qCap: round(qCap),
      limitedBy: qty <= 0 ? "none" : qRisk <= qCap ? "risk" : "capital",
      buy: round(buy), buyFee: round(buyFee), cost: round(cost), costPct: round(cost / capital),
      loss: round(lossAmt), lossPct: round(lossAmt / capital), overBudget: qty > 0 && lossAmt > budget + 1e-6,
      stopPct: round(1 - stop / entry),
      t1: target(+o.tp1), t2: target(+o.tp2)
    };
  }

  var api = { calc: calc };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.YumiRiskCore = api;
})(this);
