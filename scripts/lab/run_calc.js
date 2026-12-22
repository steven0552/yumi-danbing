// 用網站同一份 lab/calc.js 算出所有預設案例，輸出 JSON 給 verify_cases.py 比對。
// 用法：node scripts/lab/run_calc.js
"use strict";
const fs = require("fs");
const path = require("path");
const calc = require(path.join(__dirname, "..", "..", "site", "lab", "calc.js"));

const src = fs.readFileSync(path.join(__dirname, "..", "..", "site", "lab", "cases.js"), "utf8");
const json = src.slice(src.indexOf("["), src.lastIndexOf("]") + 1);
const cases = JSON.parse(json);

const KEYS = ["slope", "neckH", "neckMid", "neckNow", "neckB", "threshold", "broken", "distance", "tp1",
  "headRise", "breakLevel", "tp2", "invalidation", "dropDiff", "prominence", "tilt",
  "sShoulder", "sHead", "sNeck", "sBreak", "score"];

const out = {};
for (const c of cases) {
  const r = calc.compute(c.inp);
  if (!r.ok) { out[c.id] = { errors: r.errors }; continue; }
  const row = {};
  for (const k of KEYS) row[k] = r.v[k];
  out[c.id] = row;
}
process.stdout.write(JSON.stringify(out));
