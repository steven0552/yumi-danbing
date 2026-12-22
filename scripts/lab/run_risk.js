// 用網站的部位計算核心（site/js/risk-core.js）算範例，給 build_excel.py 的自動比對用。
// 用法：node scripts/lab/run_risk.js '<JSON 陣列>'，每一筆是 calc() 的輸入。
const { calc } = require('../../site/js/risk-core.js');
const cases = JSON.parse(process.argv[2]);
process.stdout.write(JSON.stringify(cases.map(calc)));
