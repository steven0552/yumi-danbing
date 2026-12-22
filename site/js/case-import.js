/* Build a reproducible lab input from one chart. Bar indices are trading bars, not calendar days. */
(function (root) {
  "use strict";
  function makeCase(row, chart, generated, market, local) {
    const r = row, c = chart;
    if (!r || r.rs_provisional || r.status === "forming" || r.breakout_basis !== "high" || r.profile !== "template") return null;
    if (!c || c.pattern_id !== r.pattern_id || c.symbol !== r.symbol || c.timeframe !== r.timeframe ||
        !Array.isArray(c.bars) || !Array.isArray(c.points) || !Number.isFinite(Date.parse(generated))) return null;
    const ix = new Map();
    for (const [i, bar] of c.bars.entries()) {
      if (!Array.isArray(bar) || !Number.isFinite(bar[0]) || (i && bar[0] <= c.bars[i-1][0])) return null;
      ix.set(bar[0], i);
    }
    const at = date => ix.get(Date.parse(date) / 1000);
    const first = at(r.LS_time), now = at(r.as_of_time);
    if (first == null || now == null || now !== c.bars.length-1 || c.bars[now][4] !== r.current_close) return null;
    const inp = {tf:r.timeframe, tNow:now-first, close:r.current_close, tB:null, highB:null};
    let prev = -1;
    for (const key of ["LS","N1","H","N2","RS"]) {
      const t = at(r[key+"_time"]), p = r[key+"_price"], point = c.points.find(x => x.label === key);
      if (t == null || t <= prev || t > now || !point || point.time !== c.bars[t][0] || point.price !== p || !(p > 0)) return null;
      inp["t"+key] = t-first;
      inp[key] = p;
      prev = t;
    }
    if (r.breakout_detected) {
      const t = at(r.breakout_time);
      if (t == null || t <= prev || t > now || !c.breakout || c.breakout.time !== c.bars[t][0] || !(c.bars[t][2] > 0)) return null;
      inp.tB = t-first;
      inp.highB = c.bars[t][2];
    } else if (r.breakout_time || c.breakout) return null;
    // A raw scan stores H even after a breakout. In the chart page raiseStops()
    // has already applied the RS rule. Preserve unrelated values for comparison.
    const rawHeadStop = r.stop_raised === undefined && r.breakout_detected && r.invalidation_price === r.H_price;
    const expected = {neckNow:r.current_neckline_price, broken:r.breakout_detected, tp1:r.tp1,
      tp2:r.tp2, invalidation:rawHeadStop ? r.RS_price : r.invalidation_price, score:r.pattern_score};
    if (typeof expected.broken !== "boolean" || Object.entries(expected).some(([k,v]) => k!=="broken" && !Number.isFinite(v))) return null;
    return {v:1, inp, source:{symbol:r.symbol, name:r.name || "", tf:inp.tf, market, id:r.pattern_id, asOf:r.as_of_time,
      generated, local, expected}};
  }
  if (typeof module !== "undefined" && module.exports) module.exports = makeCase;
  else root.makeYumiCase = makeCase;
})(this);
