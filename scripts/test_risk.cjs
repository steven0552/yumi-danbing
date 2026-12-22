// 部位風險計算核心的手算案例（node scripts/test_risk.cjs）。數字和 Excel「部位計算」分頁的範例欄相同。
const assert = require('node:assert/strict');
const { calc } = require('../site/js/risk-core.js');
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);
const tw = { market: 'tw', feeRate: 0.001425, discount: 1, minFee: 20, taxRate: 0.003, unit: 1000 };

// 1. 台股整張：4563 百德的例子
let r = calc({ ...tw, capital: 1000000, riskPct: 0.02, entry: 56.9, stop: 39.05, tp1: 74.22, tp2: 92.89 });
near(r.perUnit, 18.10387875, '每股最多虧');
assert.equal(r.qRisk, 1000); assert.equal(r.qCap, 17000); assert.equal(r.qty, 1000); assert.equal(r.lots, 1);
assert.equal(r.limitedBy, 'risk');
assert.equal(r.buyFee, 81); assert.equal(r.cost, 56981); assert.equal(r.loss, 18103);
assert.equal(r.t1.profit, 16912); near(r.t1.rr, 16912 / 18103, 'TP1 風報比');
assert.equal(r.overBudget, false);

// 2. 同一筆用零股：單位 1 股、最低手續費 1 元
r = calc({ ...tw, unit: 1, minFee: 1, capital: 1000000, riskPct: 0.02, entry: 56.9, stop: 39.05, tp1: 74.22 });
assert.equal(r.qty, 1104); near(r.cost, 62906.6, '零股總投入'); near(r.loss, 19985.4, '零股虧損');
assert.ok(r.loss <= r.budget);

// 3. 加密貨幣：沒有證交稅、手續費不捨去，數量到 0.0001
r = calc({ market: 'crypto', feeRate: 0.001, minFee: 0, taxRate: 0, unit: 0.0001,
  capital: 1000, riskPct: 0.01, entry: 168.41, stop: 123.09, tp1: 204.13 });
near(r.perUnit, 45.6115, '每顆最多虧'); near(r.qty, 0.2192, '數量'); assert.equal(r.lots, null);
assert.ok(r.loss <= r.budget);

// 4. 資金太少，整張買不起
r = calc({ ...tw, capital: 50000, riskPct: 0.02, entry: 56.9, stop: 39.05 });
assert.equal(r.qty, 0); assert.equal(r.limitedBy, 'none'); assert.equal(r.t1, null);

// 5. 資金先到上限（停損很近）
r = calc({ ...tw, capital: 100000, riskPct: 0.05, entry: 50, stop: 49.5 });
assert.equal(r.limitedBy, 'capital'); assert.equal(r.qty, 1000); assert.ok(r.cost <= 100000);

// 6. 最低手續費讓實際虧損超過上限
r = calc({ ...tw, unit: 1, capital: 10000, riskPct: 0.02, entry: 10, stop: 9.5 });
assert.equal(r.qty, 359); near(r.loss, 229.5, '含最低手續費的虧損'); assert.equal(r.overBudget, true);

// 7. 輸入錯誤
assert.equal(calc({ ...tw, capital: 1e6, riskPct: 0.02, entry: 50, stop: 50 }).error, 'stop');
assert.equal(calc({ ...tw, capital: 0, riskPct: 0.02, entry: 50, stop: 40 }).error, 'capital');
assert.equal(calc({ ...tw, capital: 1e6, riskPct: 0, entry: 50, stop: 40 }).error, 'risk');

// 8. 目標價低於進場價
r = calc({ ...tw, capital: 1e7, riskPct: 0.02, entry: 80, stop: 39.05, tp1: 74.22 });
assert.equal(r.t1.below, true); assert.ok(r.t1.profit < 0);
console.log('risk core: 8 cases passed');
