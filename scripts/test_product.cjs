/* Exercise an isolated browser profile. Set SITE_URL and optionally LIVE_DATA=1 for the published app. */
const {chromium}=require("playwright"), assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const base=process.env.SITE_URL || "http://127.0.0.1:63289/";
const live=!!process.env.LIVE_DATA;
const root=base+"?market=tw&splash=0"+(live?"":"&data=local"), out=process.env.UI_SHOTS;
if(out) fs.mkdirSync(out,{recursive:true});
async function run(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:width<960?844:900},reducedMotion:"reduce",
    isMobile:width<960,hasTouch:width<960,colorScheme:width===360?"dark":"light"});
  const p=await ctx.newPage(), errors=[];
  p.setDefaultTimeout(live?25000:9500);p.setDefaultNavigationTimeout(live?45000:25000);
  if(live) {
    p.on("requestfailed",r=>console.log("Request",r.url().split("?")[0].slice(0,95),r.failure()?.errorText));
    p.on("response",r=>{if(r.status()>=400 || r.request().isNavigationRequest()) console.log(r.status(),r.url().split("?")[0].slice(0,95))});
  }
  ctx.on("page",q=>q.on("pageerror",e=>errors.push(e.stack)));
  p.on("pageerror",e=>errors.push(e.stack));
  const log=s=>console.log("PASS",width,s);
  const text=sel=>p.innerText(sel);
  const click=sel=>p.locator(sel).first().click();
  async function shot(name){
    await p.evaluate(()=>document.fonts.ready);
    const wide=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll("dialog[open]")].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id || "page"));
    assert.deepEqual(wide,[],name+" overflow: "+wide.join());
    if(out)await p.screenshot({path:path.join(out,width+"-"+name+".png"),animations:"disabled"});
  }
  try{
    await p.goto(root);
    await p.locator("#list .row").first().waitFor();
    // 右肩形成中的型態沒有驗算連結，所以固定選一筆右肩已確認或已突破的。
    await p.locator("#list .row").filter({hasText:/右肩已確認|已突破/}).first().click();
    await p.waitForSelector("#import-case[href]");
    const id=await p.getAttribute("#list [aria-current=true]","data-id");
    const symbol=id.split("|")[2];
    await shot("home");
    if (width<960) await click("#phone-chart");
    await p.locator("#import-case").scrollIntoViewIfNeeded();
    await shot("chart-tools");
    await click("#import-case");
    await p.waitForSelector("#source-card");
    await p.waitForFunction(()=>document.querySelector("#source-check")?.textContent.trim());   // 等驗算腳本載入完
    assert.match(await text("#source-title"),new RegExp(symbol));
    const check=await text("#source-check");
    assert.match(check,/6.*6|一致/);
    await shot("import");
    const sourceUrl=p.url();
    await click("#source-check");
    await p.waitForSelector("#cmp-table tbody tr");
    assert.equal(await p.locator("#cmp-table tbody tr").count(),6);
    assert.equal(p.url(),sourceUrl);
    const original=await p.inputValue("[name=LS]");
    const changed=String(Number(original)*0.99);
    await p.fill("[name=LS]",changed);
    await p.waitForSelector("#case-changes");
    await p.reload();
    assert.equal(await p.inputValue("[name=LS]"),original);
    await click("#draft-resume");assert.equal(await p.inputValue("[name=LS]"),changed);
    await click("#reset-btn");
    assert.equal(await p.inputValue("[name=LS]"),original);
    await click("#diff-open");
    assert.match(await p.locator("#diff-range option:checked").innerText(),/G6:G19/);
    await click("#diff-close");
    await click("#source-back");
    await p.waitForSelector("#import-case[href]");
    assert.equal(await p.getAttribute("#list [aria-current=true]","data-id"),id);
    log("real chart → lab "+check+" → same chart");
    const other=live?"1229":"1903";
    await p.fill("#q",other);
    await p.waitForSelector("#global-results [data-yt-symbol='"+other+"']");
    if(!live)await p.locator("#global-results").getByText(/收斂三角/).first().waitFor();
    await shot("search");
    await click("#global-results [data-yt-open]");
    await p.waitForSelector("#stock-dialog [data-yt-follow]");
    if(!live)assert.match(await text("#stock-body"),/收斂三角/);
    await shot("stock");
    assert.equal(new URL(p.url()).searchParams.get("stock"),other);
    await p.reload();await p.waitForSelector("#stock-dialog [data-yt-follow]");
    await click("#stock-dialog [data-yt-follow]");
    await click("#yt-edit");
    await p.fill("#follow-group","課堂");
    await p.fill("#follow-note","myPrivateNote<> 聯絡測試");
    await click("#follow-save");
    await p.waitForSelector("#follow-dialog",{state:"hidden"});
    assert.match(await text("#yt-note"),/myPrivateNote/);
    if(await p.locator("#stock-dialog [data-yt-chart]").count()){
      await click("#stock-dialog [data-yt-chart]");
      await p.waitForSelector("#detail-head .star");
      if(!live)assert.ok(p.url().includes("triangles"));
      await click("#detail-head .star");
      assert.equal(await p.getAttribute("#detail-head .star","aria-pressed"),"true");
      await p.reload();
      await p.waitForSelector("#detail-head .star[aria-pressed=true]");
      await click("#only-wl");
      assert.equal(await p.locator("#list .row").count(),1);
      await click("#only-wl");
      await click("#follow-open"); await click("#follow-saved");
      await p.waitForSelector(".wl__open"); await click(".wl__open");
      await p.waitForSelector("#detail-head .star[aria-pressed=true]");
    } else { await click("#stock-close"); }
    log("global result → stock → note and pattern saved");
    await p.goto(root);
    await p.fill("#q","台積電");await p.waitForSelector('#global-results [data-yt-symbol="2330"]');
    await p.press("#q","Enter");await p.waitForSelector("#stock-dialog [data-yt-follow]");
    assert.match(await text("#stock-heading"),/2330/);
    await click("#stock-close");
    await p.fill("#q","BTC");await p.waitForSelector('#global-results [data-yt-symbol="BTCUSDT"]');
    if(!live) {
      await p.fill("#q","2353");await p.waitForSelector('#global-results [data-yt-symbol="2353"]');
      await click("#global-results [data-yt-open]");await p.waitForSelector("#stock-body .yt-history");
      await click("#stock-close");
    }
    await click("#clear-query");
    await click("#batch-open");
    await p.fill("#batch-input","2330、台積電, BTC\n"+other+" 5324  TRIAL_XYZ_999");
    await click("#batch-run");
    await p.waitForSelector("#batch-results .yt-hit");
    assert.equal(await p.locator("#batch-results .yt-hit").count(),4);
    assert.match(await text("#batch-results"),/TRIAL_XYZ_999/);
    await click("#batch-add");
    await shot("batch");
    await click("#batch-export");
    await p.waitForSelector("#export-range");
    assert.equal(await p.isChecked('#export-dialog input[value="note"]'),false);
    await shot("export");
    const [d]=await Promise.all([p.waitForEvent("download"),click("#export-run")]);
    const file=fs.readFileSync(await d.path());
    assert.equal(file.toString("ascii",0,2),"PK");assert.ok(!file.includes("myPrivateNote"));
    if(out) await d.saveAs(path.join(out,width+"-batch.xlsx"));
    await click("#export-close");await click("#batch-close");
    await p.reload();await p.waitForSelector("#list .row");
    await click("#follow-open");await p.waitForSelector("#follow-body [data-follow-action]");
    assert.match(await text("#follow-list"),/4/);
    assert.match(await text("#follow-body"),/myPrivateNote/);
    await shot("follow");
    await click("#follow-export");await p.waitForSelector("#export-range");
    assert.equal(await p.inputValue("#export-range"),"2");
    await click("#export-close");await click("#follow-changes");await click("#follow-close");
    log("batch dedup, unknowns, private notes, self-selected export & persistence");
    await p.fill("#q",symbol);
    const count=await p.locator("#list .row").count();
    await click("#export-open");
    await p.waitForSelector("#export-range");
    assert.ok((await text("#export-status")).startsWith(count+" 筆"));
    await p.check('#export-dialog input[value="csv"]');
    const [csv]=await Promise.all([p.waitForEvent("download"),click("#export-run")]);
    const raw=fs.readFileSync(await csv.path(),"utf8");
    assert.ok(raw.includes(symbol));assert.equal(raw.trim().split(/\r?\n/).length,count+1);
    await click("#export-close");
    log("filtered CSV count and symbol");
    await p.goto(base+"lab/#X");
    await p.fill("[name=LS]","91.249");
    await p.reload();assert.equal(await p.inputValue("[name=LS]"),"91.249");
    await p.fill("[name=LS]","abc");
    await p.reload();await click("#draft-resume");
    assert.equal(await p.inputValue("[name=LS]"),"abc");
    assert.ok(await p.isDisabled("#share-case"));
    await click("#reset-btn");
    await p.goto(base+"lab/#A");
    await p.fill("[name=LS]","91.25");
    await click("#tab-1");await click("#tab-0");
    assert.equal(await p.inputValue("[name=LS]"),"91.25");
    await p.reload();assert.equal(await p.inputValue("[name=LS]"),"91.25");
    await click("#share-case");await p.waitForSelector("#share-link");
    const link=await p.inputValue("#share-link");
    assert.ok(link.includes("#share=")&&!link.includes("myPrivateNote"));
    await shot("share");
    await p.check("#share-quiz");
    const examLink=await p.inputValue("#share-link");
    const q=await browser.newPage(); try {
      await q.goto(link);assert.equal(await q.inputValue("[name=LS]"),"91.25");
      await q.goto(examLink);
      await q.waitForSelector("#reveal-btn");
      assert.ok(await q.isHidden("#share-case"));
      await q.goto(base+"lab/#import=invalid");
      await q.waitForSelector("#case-error");
    }finally{await q.close();}
    await click("#wb-close");await click("#save-copy");await p.fill("#copy-name","核對用");
    await click("#copy-create");await click("#draft-open");
    assert.match(await text("#wb-library"),/核對用/);
    await shot("drafts");
    log("draft switch/reload, named copy, share opened in new profile");
    assert.deepEqual(errors,[]);
  }catch(e){
    console.error(e.message,errors);
    if(out)await p.screenshot({path:path.join(out,width+"-fail.png"),timeout:3500}).catch(()=>{});
    console.error(p.url().slice(0,90), errors, (await p.locator("body").innerText()).slice(0,170));throw e;
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch();
  try {for(const width of (process.env.WIDTHS || "390,1440,360").split(",").map(Number)) await run(browser,width);}
  finally {await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
