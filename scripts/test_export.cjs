// Tests are offline. Requires Playwright + Chromium and Python with openpyxl.
// NODE_PATH="$(npm root -g)" PYTHON=python3 node scripts/test_export.cjs
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const {execFileSync} = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs/promises");
const site = path.resolve(__dirname, "../site");
const origin = "https://yumi.example";
const row = {
  symbol:"0050", name:'名稱 "A" & <B>, 甲', market:"台股", exchange:"上市",
  kind:"頭肩底", tf:"日線", status:"右肩已確認", score:86.12,
  asOf:"2026-12-18 20:41", link:origin + "/?market=tw&view=chart#0050",
  note:"=1+1\n@a\tb"
};
const sets = [
  {label:"本次篩選", rows:[row, {...row, symbol:"009988", score:null, name:" =1+2", link:"https://example.com/"}]},
  {label:"收藏", rows:[]},
  {label:"關注", rows:[{symbol:"BTC", name:"比特幣", score:0}]}
];
const python = process.env.PYTHON || "python3";
async function download(page,ext) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.click("#export-run")]);
  assert.ok(file.suggestedFilename().endsWith("." + ext));
  return file.path();
}
async function verifyWorkbook(file) {
  execFileSync(python, ["-c", String.raw`
from zipfile import ZipFile
from openpyxl import load_workbook
import sys
p=sys.argv[1]
with ZipFile(p) as z:
    assert z.testzip() == None
    types=z.read('[Content_Types].xml').decode()
    assert 'spreadsheetml.styles+xml' in types and 'spreadsheetml.worksheet+xml' in types
with open(p, "rb") as f: s=load_workbook(f).active
assert s.max_column == 10 and s.max_row == 3
assert s['A2'].value=='0050' and s['A2'].number_format=='@' and s['A2'].data_type=='s'
assert s['B2'].value=='名稱 "A" & <B>, 甲' and s['B3'].value==' =1+2'
assert s['H2'].value==86.12 and s['H2'].data_type=='n'
assert s['H3'].value in (None,'')
assert s['J2'].hyperlink.target=='https://yumi.example/?market=tw&view=chart#0050'
assert s['J3'].hyperlink is None
assert s.auto_filter.ref=='A1:J3' and s.freeze_panes=='A2'
assert all(c.data_type!='f' and c.value!='私人筆記' for row in s for c in row)
`, file]);
}
async function test(page,w,h) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.route("**/*", r => r.fulfill({contentType:"text/html",body:
    '<!DOCTYPE html><html lang="zh-Hant"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body><dialog id="main"><button id="trigger">匯出</button></dialog></body></html>'}));
  await page.goto(origin + "/");
  for (const name of ["site.css","export.css"]) await page.addStyleTag({path:path.join(site,"css",name)});
  await page.addScriptTag({path:path.join(site,"js/export.js")});
  await page.evaluate(({sets,dark}) => {
    if (dark) document.documentElement.dataset.theme="dark";
    document.getElementById("main").showModal();
    document.getElementById("trigger").onclick = () => window.YumiExport.open({sets});
    // No dependence on clipboard permissions and no system clipboard writes.
    Object.defineProperty(navigator,"clipboard",{configurable:true, value:{
      write:async ([item]) => {
        window.copied = await (await item.getType("text/plain")).text();
        window.htmlCopy = await (await item.getType("text/html")).text();
      },writeText:async text => {window.copied=text;}
    }});
  },{sets,dark:w===320});
  await page.click("#trigger");
  const modal = page.locator("#export-dialog");
  await modal.waitFor();
  const fit = await modal.evaluate(el => [el,...el.querySelectorAll(".ex-head,.ex-body,.ex-foot,.ex-formats label")].every(n => n.scrollWidth<=n.clientWidth+1));
  assert.ok(fit);
  if (process.env.SCREENSHOTS) await page.screenshot({path:path.join(process.env.SCREENSHOTS,"export-"+w+".png")});
  assert.equal((await page.locator("#export-status").textContent()),"2 筆 · 10 欄");
  if(w===390) {
    await verifyWorkbook(await download(page,"xlsx"));
    await page.check('input[value="csv"]');
    await page.uncheck('input[value="tf"]');
    await page.check('input[value="note"]');
    const file = await download(page,"csv");
    const content=await fs.readFile(file,"utf8");
    assert.ok(content.startsWith('\ufeff"代號"') && content.includes('"0050"') && !content.includes("週期"));
    assert.ok(content.includes('"名稱 ""A"" & <B>, 甲"'));
    assert.ok(content.includes("'=1+1 @a b") && content.includes("' =1+2"));
    assert.equal(content.split("\r\n").length,3);
    await page.check('input[value="copy"]');
    await page.click("#export-run");
    await page.waitForFunction(() => !!window.copied);
    assert.ok((await page.evaluate(() => window.copied)).includes("0050\t"));
    const rich = await page.evaluate(() => window.htmlCopy);
    assert.ok(rich?.includes("mso-number-format") && rich.includes("&lt;B&gt;"));
    await page.evaluate(() => Object.defineProperty(navigator,"clipboard",{value:undefined}));
    await page.click("#export-run");
    assert.ok((await page.locator("#export-manual").inputValue()).includes("0050\t"));
  }
  await page.selectOption("#export-range","1");
  assert.equal(await page.isDisabled("#export-run"),true);
  await page.selectOption("#export-range","2");
  assert.equal(await page.isVisible('input[value="note"]'),false);
  assert.equal(await page.isChecked('input[value="note"]'),false);
  await page.selectOption("#export-range","0");
  await page.keyboard.press("Escape");
  await modal.waitFor({state:"detached"});
  assert.ok(await page.isVisible("#main"));
  assert.equal(await page.evaluate(() => document.activeElement.id),"trigger");
  assert.deepEqual(errors,[]);
  console.log("PASS",w,h);
}
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width,height] of [[390,844],[320,568],[1440,900],[844,390]]) {
      const page = await browser.newPage({viewport:{width,height},isMobile:width<1200,hasTouch:width<1200});
      await test(page,width,height);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(err => {console.error(err);process.exitCode=1;});
