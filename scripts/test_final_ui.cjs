// Run with site/ served locally and the Playwright package + Chromium installed.
// Example: SITE_URL=http://127.0.0.1:63121/ node scripts/test_final_ui.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = process.env.SITE_URL || "http://127.0.0.1:63121/";

const url = (suffix = "") => new URL("?data=local&splash=0" + suffix, base).href;
const selected = '#list .row[aria-current="true"]';
const share = "[data-share]";

async function chartReady(page) {
  await page.locator("#detail #chart canvas").first().waitFor();
  await page.locator("#chart-state").waitFor({ state: "hidden" });
  await page.locator(share + ":enabled").waitFor();
}

async function searchRecovery(page, view) {
  await page.goto(url(view));
  await chartReady(page);
  const original = await page.locator(selected).getAttribute("data-id");
  const input = page.locator("#q");
  await input.fill("NO_SUCH_ROW_898988");
  await page.locator("#notice").waitFor();
  assert.equal(await page.locator("#list .row").count(), 0);
  if (page.viewportSize().width === 1440 && !view) {
    await page.locator(".empty-detail").waitFor();
    await snapshot(page, "1440-empty");
  }
  await input.clear();
  await page.locator("#notice").waitFor({ state: "hidden" });
  await chartReady(page);
  assert.equal(await page.locator(selected).getAttribute("data-id"), original);
  if (page.viewportSize().width === 1440 && !view) await snapshot(page, "1440-cleared");
}

async function missingLink(page, view) {
  await page.goto(url(view + "#twse%7CnoSuchEntry"));
  await page.locator("#list .row").first().waitFor();
  await page.locator("#detail").getByText(/找不到|無法/).first().waitFor();
  if (!view) await snapshot(page, page.viewportSize().width+"-missing");
  assert.equal(await page.locator(selected).count(), 0, "Missing link selected another item");
  assert.equal(await page.locator("#detail [data-share]:visible").count(), 0);
  await page.click("#dismiss-link");
  await chartReady(page);
  assert.equal(new URL(page.url()).hash,"");
}

async function shareWhileLoading(page) {
  await page.goto(url());
  await chartReady(page);
  const button = page.locator(share);
  await page.locator(share + ":enabled").waitFor();
  // Pause the second file until we have checked the button. No timing sleeps.
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  const file = /\/data\/tw\/bars\/[^/]+\.json(?:\?.*)?$/;
  await page.route(file, async route => {
    await paused;
    await route.continue();
  }, { times: 1 });
  try {
    await Promise.all([
      page.waitForRequest(file),
      page.locator("#list .row").nth(1).click(),
    ]);
    assert.ok(await button.isDisabled(), "Share enabled while the next chart was still loading");
    assert.ok(await page.locator("#sharebox").isHidden());
  } finally {
    release();
  }
  await chartReady(page);
  await page.locator(share + ":enabled").waitFor();
  await button.click();
  await page.locator("#sharebox img").waitFor();
  await page.locator("#sharebox [data-share-close]").click();
  await page.locator("#sharebox").waitFor({ state: "hidden" });
}

async function threeSelections(page) {
  await page.goto(url());
  await chartReady(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  const rows = page.locator("#list .row");
  const expected = await rows.nth(3).getAttribute("data-id");
  const file = /\/data\/tw\/bars\/[^/]+\.json(?:\?.*)?$/;
  const delayed = [];
  await page.route(file, async route => {
    if (delayed.length < 2) {
      await new Promise(release => delayed.push({release, req:route.request()}));
    }
    await route.continue();
  });
  async function preview() {
    await page.locator(share + ":enabled").waitFor();
    await page.click(share);
    const img = page.locator("#sharebox img");
    await img.waitFor();
    const link = await page.getAttribute("[data-share-copy]", "data-share-copy");
    assert.equal(decodeURIComponent(new URL(link).hash.slice(1)), expected);
    const bytes = await img.evaluate(async e => {
      await e.decode();
      const c = document.createElement("canvas");
      c.width = e.naturalWidth;
      c.height = e.naturalHeight;
      c.getContext("2d").drawImage(e,0,0);
      return c.toDataURL();
    });
    await page.keyboard.press("Escape");
    return bytes;
  }
  for (const index of [1,2,3]) {
    await Promise.all([page.waitForRequest(file),rows.nth(index).click()]);
    if (index < 3) assert.ok(await page.locator(share).isDisabled());
  }
  await chartReady(page);
  await page.mouse.move(1,1);
  const before = await preview();
  assert.equal(delayed.length,2);
  for (const r of delayed.reverse()) {
    r.release();
    await (await r.req.response()).finished();
  }
  await page.waitForLoadState("networkidle");
  assert.equal(await page.getAttribute(selected, "data-id"), expected);
  const after = await preview();
  if (out) {
    fs.writeFileSync(path.join(out,"preview-before.png"),Buffer.from(before.split(",")[1],"base64"));
    fs.writeFileSync(path.join(out,"preview-after.png"),Buffer.from(after.split(",")[1],"base64"));
  }
  assert.ok(before === after, "Late responses changed the rendered preview");
}
async function loadFailure(page) {
  await page.route(/\/data\/tw\/scan\.json(?:\?.*)?$/, r => r.fulfill({ status: 503, body: "" }), { times: 1 });
  await page.goto(url());
  const notice = page.locator("#notice");
  await notice.waitFor();
  await snapshot(page, "390-failure");
  assert.ok(await page.locator(".phone-actions").isHidden());
  const message = await notice.innerText();
  assert.ok(message.trim(), "Missing user-facing error");
  assert.doesNotMatch(message, /https?:\/\/|scan\.json|data\/tw|python|http\.server|file:\/\//i);
  await page.click("#notice-action");
  await chartReady(page);
}

async function linkWithFilter(page, view) {
  await page.goto(url(view));
  await chartReady(page);
  const id = await page.locator("#list .row").nth(2).getAttribute("data-id");
  await page.goto(url(view + "&q=NO_SUCH_ROW_898988#" + encodeURIComponent(id)));
  await page.locator("#show-original").waitFor();
  assert.equal(await page.locator(selected).count(), 0);
  await page.click("#show-original");
  await chartReady(page);
  assert.equal(await page.getAttribute(selected, "data-id"), id);
}

async function retryChart(page) {
  await page.route(/\/data\/tw\/bars\/[^/]+\.json(?:\?.*)?$/, r => r.fulfill({status:404}), {times:1});
  await page.goto(url());
  await page.locator("#chart-retry").waitFor();
  assert.ok(await page.locator(share).isDisabled());
  await page.click("#chart-retry");
  await chartReady(page);
  await page.locator(share + ":enabled").waitFor();
}
async function storageWarning(page) {
  await page.goto(url());
  await chartReady(page);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
  await page.click("#detail .star");
  await page.locator("#toast").filter({hasText:"無法儲存"}).waitFor();
}
async function outOfOrder(page) {
  let release;
  const paused = new Promise(resolve => { release = resolve; });
  const file = /\/data\/tw\/scan\.json(?:\?.*)?$/;
  await page.route(file, async route => { await paused; await route.continue(); }, {times:1});
  const [req] = await Promise.all([page.waitForRequest(file), page.goto(url())]);
  try {
    await page.click("#menu-btn");
    await page.click('[data-act="tri"][data-market="tw"]');
    await chartReady(page);
  } finally { release(); }
  await (await req.response()).finished();
  await page.waitForLoadState("networkidle");
  assert.equal(await page.getAttribute("html","data-view"),"tri");
  assert.ok(await page.locator("#tri-legend").isVisible());
  assert.ok(await page.locator("#dl-xlsx-row").isHidden());
}
async function fileCheck(page) {
  await page.goto(url());
  await chartReady(page);
  const [file] = await Promise.all([page.waitForEvent("download"),page.click("#dl-xlsx")]);
  assert.ok(fs.readFileSync(await file.path()).equals(fs.readFileSync(path.join(__dirname,"../site/data/tw/rs_confirmed.xlsx"))));
  await page.route("**/rs_confirmed.xlsx", r => r.fulfill({status:404}));
  await page.click("#dl-xlsx");
  await page.locator("#toast").filter({hasText:"檔案暫時無法取得"}).waitFor();
}
async function scheduledRefresh(page) {
  // Exercise the production URL shape without publishing or using live data.
  const root = new URL("./", base).href;
  const now = 1797000000000;
  await page.clock.setFixedTime(new Date(now));
  await page.route(root+"data/**", route => {
    const file = new URL(route.request().url()).pathname.slice(new URL(root).pathname.length);
    const src = path.join(__dirname,"../site",file);
    const headers = {"access-control-allow-origin":"*"};
    if (file === "data/tw/scan.json") {
      const scan = JSON.parse(fs.readFileSync(src,"utf8"));
      scan.next_scan_at = new Date(now+60000).toISOString();
      return route.fulfill({json:scan, headers});
    }
    return route.fulfill({path:src, headers});
  });
  await page.goto(new URL("?splash=0", base).href);
  await chartReady(page);
  assert.equal(await page.locator("#dl-xlsx").evaluate(a => a.href),root+"data/tw/rs_confirmed.xlsx");
  assert.doesNotMatch(await page.innerText("#data-status"),/延遲|快照/);
  const original = await page.getAttribute(selected,"data-id");
  await page.clock.setFixedTime(new Date(now+120000));
  await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  assert.match(await page.innerText("#data-status"),/更新延遲/);
  assert.equal(await page.getAttribute(selected,"data-id"),original);
  const [file] = await Promise.all([page.waitForEvent("download"),page.click("#dl-xlsx")]);
  assert.equal(file.suggestedFilename(),"rs_confirmed.xlsx");
}
async function historyReturn(page) {
  await page.goto(url("&view=record"));
  await page.locator(".record__title").filter({hasText:"歷史觀察紀錄"}).waitFor();
  await page.locator("#record .note").filter({hasText:"比例不可相加"}).waitFor();
  await snapshot(page,"390-record");
  await widthOK(page);
  await page.click("#menu-btn");
  await page.click('[data-act="market"][data-market="tw"]');
  await chartReady(page);
  assert.ok(await page.locator("#record").isHidden());
}

const fs = require("node:fs");
const path = require("node:path");
const out = process.env.UI_SHOTS;
if (out) fs.mkdirSync(out, {recursive:true});
async function snapshot(page, name, target) {
  if (!out) return;
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const file = path.join(out, name + ".png");
  await (target ? page.locator(target) : page).screenshot({path:file, animations:"disabled"});
}
async function widthOK(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, "Horizontal page overflow " + overflow);
}
async function practice(page) {
  await page.goto(new URL("lab/index.html",base).href);
  const w = page.viewportSize().width;
  await widthOK(page);
  await snapshot(page,w+"-lab");
  const input = page.locator('[name=LS]');
  const original = await input.inputValue();
  await input.fill("abc");
  await page.locator("#msgs .msg--err").first().waitFor();
  await page.click("#reset-btn");
  assert.equal(await input.inputValue(),original);
  assert.equal(await page.locator(".msg--err").count(),0);
  await input.fill("abc");
  await page.click("#tab-1");
  assert.equal(await page.locator(".msg--err").count(),0);
  await page.click("#tab-5");
  const initial = await input.inputValue();
  await input.fill("3");
  await page.click("#reset-btn");
  assert.equal(await input.inputValue(),initial);
  await page.click("#tab-0");
  await page.locator("#chart text").first().waitFor();
  await page.locator("#chart").evaluate(e=>e.scrollIntoView({block:'center'}));
  await snapshot(page,w+"-plot");
  const font = await page.locator("#chart text").evaluateAll(items => Math.min(...items.map(t=>parseFloat(getComputedStyle(t).fontSize)*t.getScreenCTM().a)));
  console.log(w,"min label px",font);
  assert.ok(font>=11.5);
  await page.click("#chart-zoom");
  assert.ok(await page.locator("#chart-scroll").evaluate(e=>e.scrollWidth>e.clientWidth));
  await widthOK(page);
  await page.click("#chart-zoom");
  await page.locator(".rc__sum").first().click();
  await page.locator(".rc__locate").first().click();
  await page.click("#chart-return");
  assert.ok(await page.locator(".rc__sum").first().evaluate(e=>e===document.activeElement));
  const download = page.waitForEvent("download");
  await page.click("#lab-download");
  assert.ok(fs.readFileSync(await (await download).path()).equals(fs.readFileSync(path.join(__dirname,"../site/lab/downloads/yumi-lab.xlsx"))));
}
async function exam(page) {
  await page.goto(new URL("lab/index.html",base).href);
  await page.locator("#exam-toggle").check();
  for (const i of [0,1,2,3,4,5]) {
    await page.click("#tab-"+i);
    assert.ok(await page.locator("#compare").isHidden());
    assert.equal(await page.locator("#cmp-table td, #chart text, .rc__body table").count(),0);
    assert.ok(await page.locator("#lab-download").isHidden());
    assert.doesNotMatch(await page.locator("#case-tabs").innerText(),/已突破|還沒突破/);
    if(i===3) {
      await page.evaluate(()=>window.scrollTo(0,0));
      await snapshot(page,page.viewportSize().width+"-exam");
    }
    await page.click("#reveal-btn");
    if(i===3||i===4) assert.equal(await page.locator("#cmp-table tbody tr").count(),12);
    await page.fill('[name=LS]',"abc");
    assert.equal(await page.locator("#cmp-table td").count(),0);
    await page.click("#reset-btn");
  }
}
async function lessons(page) {
  await page.goto(new URL("learn/index.html#kline",base).href);
  await page.evaluate(()=>document.fonts.ready);
  await widthOK(page);
  await snapshot(page,page.viewportSize().width+"-lesson");
  for (const id of ["kline","triangle"]) {
    if(id==="triangle") await page.click('.toc [href="#triangle"]');
    await page.waitForFunction(id => {
      const y=document.getElementById(id).querySelector("h2").getBoundingClientRect().top;
      return y>=document.querySelector("header").getBoundingClientRect().bottom-1 && y < document.querySelector("header").getBoundingClientRect().bottom+80;
    },id);
  }
  await page.click("#theme-btn");
  await snapshot(page,page.viewportSize().width+"-dark");
  if (page.viewportSize().width <= 820) {
    await page.locator("#triangle .back-toc").first().click();
    await page.waitForFunction(()=>location.hash==="#toc");
  } else {
    await page.click('.toc [href="#kline"]');
    await page.waitForFunction(()=>location.hash==="#kline");
  }
}
async function mobileTools(page) {
  await page.goto(url());
  await chartReady(page);
  const w=page.viewportSize().width;
  await widthOK(page);
  await snapshot(page,w+"-home");
  if(w<960){
    await page.click("#filters-toggle");
    await snapshot(page,w+"-filters");
    await page.click("#filters-toggle");
    await page.locator(".row").nth(6).click();
    await chartReady(page);
    await page.mouse.move(1,1);
    await snapshot(page,w+"-detail");
  }
  await page.click("#chart-expand");
  assert.ok(await page.locator("#chart-wrap").evaluate(el=>el.getBoundingClientRect().height>innerHeight*.9));
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#chart-expand","aria-pressed"),"false");
  if(w<960) {
    const item = await page.locator(selected).getAttribute("data-id");
    const scrollTop = await page.locator("#scroller").evaluate(e=>e.scrollTop);
    await page.click("#back-list");
    assert.equal(await page.locator(selected).getAttribute("data-id"),item);
    assert.equal(await page.locator("#scroller").evaluate(e=>e.scrollTop),scrollTop);
    await page.click("#sprite-btn");
    await page.locator("#sprite-bubble").waitFor();
    await page.click("#sprite-close");
  }
  if (w>=960) {
    const dock = await page.locator("#sprite-btn").boundingBox();
    assert.ok(dock.y+dock.height < (await page.locator("#panel").boundingBox()).y);
    await page.click("#sprite-btn");
    await page.locator("#sprite-bubble").waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await page.locator("#sprite-bubble").isHidden());
  }
  await page.fill("#q","xxxxNEVERFIND");
  await page.click("#clear-query");
  await chartReady(page);
  await page.click("#guide-btn");
  for(let i=0;i<3;i++) await page.click("[data-tour=next]");
  assert.ok(await page.locator("#tour").isHidden());
}

async function main() {
  const browser = await chromium.launch();
  let total = 0, failed = 0;
  async function run(name, width, test) {
    if (process.argv[2] && !name.includes(process.argv[2])) return;
    total++;
    const mobile = width < 960;
    const page = await browser.newPage({
      viewport: { width, height: mobile ? (width === 360 ? 740 : 844) : (width === 1280 ? 800 : 900) },
      isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce",
      serviceWorkers: "block", // page.route() does not see requests that go through sw.js
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    try {
      await page.addInitScript(() => {
        // Force local preview only. Never open a native share sheet.
        Object.defineProperty(navigator, "share", { value: undefined });
        Object.defineProperty(navigator, "canShare", { value: undefined });
      });
      await test(page);
      assert.deepEqual(errors,[]);
      console.log("PASS", width, name);
    } catch (error) {
      failed++;
      console.error("FAIL", width, name, error.message);
    } finally {
      await page.close();
    }
  }
  try {
    await run("three selections in reverse order", 1440, threeSelections);
    await run("simulated update deadline and download",390,scheduledRefresh);
    for (const width of [1440, 390]) {
      for (const view of ["", "&view=triangles"]) {
        const label = view ? "triangles" : "default";
        await run(label + " clear search", width, page => searchRecovery(page, view));
        await run(label + " missing link", width, page => missingLink(page, view));
      }
    }
    await run("delayed share preview", 1440, shareWhileLoading);
    await run("compact desktop and helper", 1280, mobileTools);
    await run("friendly 503 and retry", 390, loadFailure);
    await run("filtered link",390, page => linkWithFilter(page,""));
    await run("triangles filtered link",1440, page => linkWithFilter(page,"&view=triangles"));
    await run("chart retry",390,retryChart);
    await run("storage warning",390,storageWarning);
    await run("out-of-order response",1440,outOfOrder);
    await run("list file / 404",390,fileCheck);
    await run("history return",390,historyReturn);
    for (const width of [390, 1440, 360, 412]) {
      await run("navigation and chart", width, mobileTools);
      await run("lab reset / zoom / download", width, practice);
      await run("hide and reveal", width, exam);
      await run("lesson anchors", width, lessons);
    }
  } finally {
    await browser.close();
  }
  assert.ok(total, "No matching tests");
  console.log(`${total - failed}/${total} UI checks passed`);
  if (failed) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
