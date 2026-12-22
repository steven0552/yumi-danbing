"use strict";
const assert = require("node:assert/strict");
const makeCase = require("../site/js/case-import.js");
const {compute} = require("../site/lab/calc.js");
for (const market of ["tw","crypto"]) {
  const base = "../site/data/" + (market === "tw" ? "tw/" : "");
  const data = require(base+"scan.json");
  let tested=0, raised=0, provisional=0, skipped=[];
  for (const r of data.results) {
    const c = require(base+r.chart_file);
    const obj = makeCase(r,c,data.generated_at,market,true);
    if (r.rs_provisional) { assert.equal(obj,null); provisional++; continue; }
    if (!obj) {skipped.push(r.symbol);continue;}
    const {v,ok,warnings}=compute(obj.inp);
    assert.ok(ok && !warnings.length,r.pattern_id);
    assert.equal(obj.source.expected.invalidation,r.breakout_detected ? r.RS_price : r.H_price);
    if (r.breakout_detected) {
      const raw = {...r,stop_raised:undefined,invalidation_price:r.H_price};
      const adjusted = {...r,stop_raised:true,invalidation_price:r.RS_price};
      assert.deepEqual(makeCase(raw,c,data.generated_at,market,true),makeCase(adjusted,c,data.generated_at,market,true));
      assert.equal(raw.invalidation_price,r.H_price);
      // Do not hide a real discrepancy in a chart that already applied the stop rule.
      const stale = {...adjusted,invalidation_price:r.H_price};
      assert.equal(makeCase(stale,c,data.generated_at,market,true).source.expected.invalidation,r.H_price);
      raised++;
    }
    for (const [key,x] of Object.entries(obj.source.expected)) {
      if (key==="broken") assert.equal(v.broken,x);
      else assert.ok(Math.abs(v[key]-x) < (key==="score" ? .005001 : Math.max(1e-10,Math.abs(x)*1e-9)),r.symbol+" "+key+" "+x+" "+v[key]);
    }
    assert.equal(makeCase(r,{...c,pattern_id:"stale"},data.generated_at,market,true),null);
    assert.equal(makeCase(r,{...c,bars:c.bars.slice(0,-1)},data.generated_at,market,true),null);
    tested++;
  }
  console.log(market, {tested,raised,provisional,skipped:skipped.length},skipped.slice(0,6));
  assert.ok(tested>0);
  assert.deepEqual(skipped,[]);
}
