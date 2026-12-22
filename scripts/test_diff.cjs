// Use a local HTTP server by default. Only synthetic study data is pasted.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const site = new URL("lab/",process.env.SITE_URL || "http://127.0.0.1:63121/");
const shots = process.env.UI_SHOTS;
const resultA = ["110.0000","110.0000","2.7273%","是","125.5018","151.2500","93.0000","24.55","24.22","25.00","20.00","93.76"];
const inputB = ["0","96.0000","8","108.0000","18","84.0000","30","114.0000","38","99.0000","42","104.0000","",""];
const outputB = "0.2727\n110.7273\n111.0000\n117.2727\n\n\n否\n11.3178%\n124.5762\n31.8182%\n117.2727\n154.5868\n84.0000\n11.1111%\n13.1579%\n2.0468%\n12.5000%\n15.1515%\n2.1000\n26.7273\n0.2245\n17.72\n22.44\n17.52\n12.45\n70.13".split("\n");
const resultR1 = ["440.1200","438.4891","0.7733%","1","580.3890","854.1216","379.2300","24.37","25.00","24.55","20.00","93.93"];

async function capture(page,name) {
  if (!shots) return;
  fs.mkdirSync(shots,{recursive:true});
  await page.screenshot({path:path.join(shots,page.viewportSize().width+"-"+name+".png"),animations:"disabled"});
}
async function fits(page) {
  assert.ok(await page.locator("#diff-dialog").evaluate(d=>{
    const b = d.getBoundingClientRect();
    return d.open && d.contains(document.activeElement) && d.scrollWidth<=d.clientWidth+1 &&
      b.left>=0 && b.top>=0 && b.right<=innerWidth+1 && b.bottom<=innerHeight+1;
  }), "comparison dialog overflow or missing focus");
}
async function visit(page,query="") {
  assert.equal((await page.goto(site.href+query)).status(),200);
  await page.evaluate(()=>document.fonts.ready);
}
async function paste(page,txt) {
  await page.fill("#diff-input",txt);
  await page.click("#diff-run");
}
async function starter(page) {
  await visit(page);
  const original=await page.inputValue("[name=LS]");
  await capture(page,"lab-entry");
  await page.click("#diff-open");
  await fits(page);
  await capture(page,"diff-entry");
  await page.click("#diff-example");
  assert.ok(await page.locator("#diff-input").evaluate(i=>i.scrollTop>0));
  assert.match(await page.innerText("#diff-first"),/D61.*TP1/s);
  assert.match(await page.innerText("#diff-first"),/四捨五入/);
  const raw=await page.inputValue("#diff-input");
  assert.equal(raw.split("\n")[4],"125.502");
  await fits(page);
  await capture(page,"diff");
  await page.click("#diff-try");
  assert.match(await page.innerText("#diff-status"),/12 \/ 12/);
  assert.equal(await page.inputValue("#diff-input"),resultA.join("\n"));
  await capture(page,"diff-success");
  await page.click("#diff-restore");
  assert.equal(await page.inputValue("#diff-input"),raw);
  await page.locator("#diff-first button").first().click();
  assert.equal(await page.locator("#diff-input").evaluate(i=>i.value.slice(i.selectionStart,i.selectionEnd)),"125.502");
  await page.keyboard.press("Escape");
  await page.locator("#diff-open:focus").waitFor();
  assert.equal(await page.inputValue("[name=LS]"),original);
}
async function formatting(page) {
  await visit(page,"?diff=1#A");
  await page.locator("#diff-dialog[open]").waitFor();
  await fits(page);
  assert.match(await page.innerText("#diff-case"),/案例 A/);
  for (const [position,value,expected] of [
    [0,"","空白格"], [0," 110.0000 ","空格"], [1,"１１０．００００","格式不同"],
    [2,"2.7273","百分比"],[2,"0.027273","格式不同"],[2,"2.727%","四捨五入"],[3,"0","數值不同"],[4,"125.502","四捨五入"],
    [4,"125.503","數值不同"],[1,"9,6","無法辨識"],[1,"=1+1","無法辨識"],[10,"<img src=x>","無法辨識"]
  ]) {
    const data=resultA.slice();data[position]=value;
    const text=data.join("\t");
    await paste(page,text);
    const msg=await page.innerText("#diff-first");
    assert.ok(msg.includes("D"+(57+position)) && msg.includes(expected),msg);
    assert.equal(await page.inputValue("#diff-input"),text);
    assert.equal(await page.locator("#diff-first img").count(),0);
  }
  await paste(page,"1\t2\n3\t4");
  assert.match(await page.innerText("#diff-error"),/多欄/);
  await paste(page,"1\n2\n3");
  assert.match(await page.innerText("#diff-error"),/需要 12/);
  await paste(page,resultA.join("\n")+"\n");
  assert.match(await page.innerText("#diff-status"),/皆一致/);
}
async function blankCells(page) {
  await visit(page,"?diff=1#B");
  await page.selectOption("#diff-range","inputs");
  await paste(page,inputB.join("\n")+"\n");
  assert.match(await page.innerText("#diff-status"),/14 \/ 14/);
  await paste(page,["",...inputB.slice(1)].join("\n"));
  assert.match(await page.innerText("#diff-first"),/C6.*空白格/s);
  await page.click("#diff-try");
  assert.equal(await page.inputValue("#diff-input"),inputB.join("\n"));
  await page.selectOption("#diff-range","period");
  await paste(page,["4h","0.5%",...inputB].join("\t"));
  assert.match(await page.innerText("#diff-status"),/16 \/ 16/);
  await page.selectOption("#diff-range","full");
  await paste(page,outputB.join("\n"));
  assert.match(await page.innerText("#diff-status"),/26 \/ 26/);
  await page.click("#diff-breakdown summary");
  await fits(page);
  assert.equal(await page.locator("#diff-breakdown li").count(),26);
  await page.selectOption("#diff-range","inputs");
  assert.equal(await page.inputValue("#diff-input"),inputB.join("\n"));
  await page.click("#diff-clear");
  assert.equal(await page.inputValue("#diff-input"),"");
}
async function isolation(page) {
  await visit(page,"#R1");
  await page.click("#diff-open");
  const inputs=[];
  page.on("request",req=>{
    const text=decodeURIComponent(req.url())+" "+req.postData();
    if (text.includes("private-study-marker")) inputs.push(text);
  });
  await paste(page,resultR1.join("\n"));
  assert.match(await page.innerText("#diff-status"),/12 \/ 12/);
  const data=resultR1.slice();data[5]="private-study-marker";data[9]="1";
  await paste(page,data.join("\n"));
  assert.match(await page.innerText("#diff-status"),/2 處/);
  assert.match(await page.innerText("#diff-first"),/D98/);
  await page.click("#diff-close");
  await page.check("#exam-toggle");
  assert.ok(await page.locator("#diff-open").isHidden());
  assert.ok(await page.locator("#diff-again").isHidden());
  assert.equal(await page.locator("#diff-breakdown li").count(),0);
  assert.equal(await page.inputValue("#diff-input"),"");
  await page.click("#reveal-btn");
  await page.click("#diff-again");
  assert.equal(await page.inputValue("#diff-input"),data.join("\n"));
  await page.click("#diff-close");
  await page.fill("[name=LS]","375");
  assert.ok(await page.locator("#diff-open").isHidden());
  await page.uncheck("#exam-toggle");
  await page.click("#tab-5");
  await page.fill("[name=LS]","372.5");
  await page.click("#diff-open");
  assert.equal(await page.locator("#diff-range option").count(),3);
  assert.equal(await page.inputValue("#diff-input"),"");
  await page.click("#diff-example");
  assert.match(await page.innerText("#diff-first"),/G7.*372\.5000/s);
  await page.click("#diff-close");
  assert.equal(await page.inputValue("[name=LS]"),"372.5");
  await page.fill("[name=LS]","abc");
  assert.ok(await page.locator("#diff-open").isHidden());
  assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes("private-study-marker")),false);
  assert.deepEqual(inputs,[]);
}
(async()=>{
  const browser=await chromium.launch();
  let n=0,failed=0;
  try {
    for (const [width,test,mode] of [[390,starter],[1440,starter],[360,starter],[412,starter,"dark"],
        [390,formatting],[1440,formatting],[390,blankCells],[1440,blankCells],[390,isolation],[1440,isolation]]) {
      n++;
      const p=await browser.newPage({viewport:{width,height:width===360?740:width===1440?900:844},reducedMotion:"reduce",
        isMobile:width<960,hasTouch:width<960,colorScheme:mode||"light"});
      p.setDefaultTimeout(8000);
      p.setDefaultNavigationTimeout(24000);
      const errors=[];p.on("pageerror",e=>errors.push(e.message));
      try {await test(p);assert.deepEqual(errors,[]);console.log("PASS",width,test.name)}
      catch(e){failed++;console.log("FAIL",width,test.name,e.stack,errors);await capture(p,"fail-"+test.name)}
      finally {await p.close()}
    }
  } finally {await browser.close()}
  console.log((n-failed)+"/"+n+" comparison tests passed");
  if(failed)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1});
