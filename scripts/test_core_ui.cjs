// Run in an isolated Chromium context against a local preview, or LIVE_DATA=1 for the deployed release.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const site=process.env.SITE_URL || "http://127.0.0.1:63747/";
const live=!!process.env.LIVE_DATA;
const shots=process.env.UI_SHOTS;
const preview=site+"?market=tw"+(live?"":"&data=local");
const widths=live?[390,1440]:[390,1440,360,768];
if(shots)fs.mkdirSync(shots,{recursive:true});

async function run(browser,width){
 const phone=width<960;
 const context=await browser.newContext({viewport:{width,height:phone?844:960},reducedMotion:'reduce',
    isMobile:phone,hasTouch:phone,colorScheme:width===360?'dark':'light'});
 const page=await context.newPage(), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(live?21000:10500);
 const el=q=>page.locator(q).first();
 const tap=q=>el(q).click();
 const read=q=>el(q).innerText();
 async function capture(id,target){
  await page.evaluate(()=>document.fonts.ready);
  const over=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.calculation,.calc-step,.core-guide,.rc__sum')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.id||n.className,n.clientWidth,n.scrollWidth]));
  assert.deepEqual(over,[],id+' layout '+JSON.stringify(over));
  if(shots)await (target?el(target):page).screenshot({path:path.join(shots,width+'-'+id+'.png'),animations:'disabled'});
 }
 async function download(q,name){
  const [item]=await Promise.all([page.waitForEvent('download'),tap(q)]);
  assert.ok(fs.readFileSync(await item.path()).equals(fs.readFileSync(path.join(__dirname,'../site/lab/downloads',name+'.xlsx'))));
 }
 try{
  await page.goto(preview,{waitUntil:'domcontentloaded'});
  await tap('#splash-go');
  await el('#list .row').waitFor();
  if(live){
   const above=page.locator('#list .row').filter({hasText:'高於頸線'}).filter({hasText:'右肩已確認'}).first();
   if(await above.count()){
    await above.click();await el('.story').waitFor({state:'attached'});
    await page.waitForFunction(()=>document.querySelector('.story')?.textContent.includes('高於頸線'));
    const content=await read('.story');
    assert.doesNotMatch(content,/在頸線下方|收盤站上頸線/);
    console.log(width,'above neck',content.slice(0,110));
   }
  }
  const ready=page.locator('#list .row').filter({hasText:live?/右肩已確認|已突破/:/已突破/}).first();
  if(!await ready.isVisible()&&phone)await page.goto(preview+'&splash=0',{waitUntil:'domcontentloaded'});
  await ready.click();
  await page.waitForSelector('#import-case[href]',{state:'attached'});
  if(phone && !await el('.calculation').isVisible())await tap('#phone-chart');
  await el('.calculation').waitFor();
  await page.waitForSelector('#chart canvas',{state:'attached'});
  await page.waitForFunction(()=>document.querySelector('#calc-line').textContent.includes('≈'));
  assert.match(await read('.calculation'),/計算說明/);
  assert.equal(await el('#calc-verify').getAttribute("href"),await el('#import-case').getAttribute("href"));
  assert.equal(await page.locator('.calc-step').count(),5);
  await capture('intro','.calculation');
  await tap('#calc-steps summary');
  assert.match(await read('#calc-C02'),/最高價/);
  assert.match(await read('#calc-C03'),/1.414/);
  assert.equal(await page.locator('#calc-C05 .why__i').count(),4);
  if(!live)assert.match(await read('#calc-C04'),/上移至右肩低點/);
  await capture('chart','.calculation');
  await tap('#calc-steps summary');
  await tap('#calc-score-link');
  assert.ok(await el('#calc-C05').isVisible());
  assert.equal(await el('#calc-C05').evaluate(n=>n===document.activeElement),true);
  const riskLink='#risk a[href$="yumi-tools.xlsx"]';
  assert.equal(await page.locator(riskLink).count(),1);
  await download(riskLink,'yumi-tools');
  await tap('#calc-verify');
  await el('#source-card').waitFor();
  await page.waitForFunction(()=>document.querySelector('#source-check')?.textContent.trim());
  assert.match(await read('#source-check'),/6.*6|一致/);
  console.log(width,'real chart import:',(await read('#source-check')).slice(0,90));
  await page.goto(site+'lab/#C',{waitUntil:'domcontentloaded'});
  await el('#core-guide').waitFor();
  assert.equal(await page.locator('#core-guide [data-core]').count(),5);
  await page.evaluate(()=>window.scrollTo(0,0));
  await capture('lab');
  for (const id of ['C01','C02','C03','C04','C05']){
    const guide='[data-core="'+id+'"]',card='[data-id="'+id+'"] ';
    await tap(guide);
    assert.equal(await el(card+'.rc__sum').getAttribute("aria-expanded"),'true');
    assert.equal(await el(card+'.rc__sum').evaluate(n=>n===document.activeElement),true);
    if(id==='C04')await capture('formula',card.trim());
    assert.match(await read('#body-'+id),/Excel/);
    await tap(card+'.rc__overview');
  }
  await tap('#expand-btn');
  assert.match(await read('#rcards'),/62.51/);
  await page.fill('[name=highB]','108.5');
  await page.waitForFunction(()=>document.querySelector('#rcards').innerText.includes('63.33'));
  assert.match(await read('#rcards'),/93.0000/);
  assert.match(await read('#rcards'),/163.8246/);
  await capture('case-C','#rcards');
  for(const [key,invalid,restore] of [['highB','0','108.2'],['tNow','372','50'],['tB','373','50']]){
   const field='[name='+key+']';
   await page.fill(field,invalid);
   assert.equal(await el(field).getAttribute('aria-invalid'),'true');
   assert.equal(await page.locator('#rcards .rc__sum').count(),0);
   await page.fill(field,restore);
  }
  await tap('#tab-0');
  await page.fill('[name=highB]','111.10');
  assert.match(await read('#rcards'),/80.0000/);
  await page.fill('[name=highB]','111.11');
  assert.match(await read('#rcards'),/93.0000/);
  await tap('#exam-toggle');
  assert.ok(await el('#core-guide').isHidden());
  assert.ok(await el('#lab-download').isHidden());
  assert.doesNotMatch(await read('#rcards'),/93.0000/);
  await tap('#reveal-btn');
  await tap('#exam-toggle');
  await download('#lab-download','yumi-lab');
  await page.goto(preview+'&splash=0&view=triangles',{waitUntil:'domcontentloaded'});
  await el('#list .row').waitFor();
  assert.equal(await page.locator('#calc-steps').count(),0);
  assert.deepEqual(errors,[]);
  console.log(width,'PASS: chart, summary, scores, lab, change, threshold, exam, downloads and triangle isolation');
 }catch(e){
   console.log(width,errors,page.url().slice(0,125),(await page.innerText('body')).slice(0,180));
   if(shots)await page.screenshot({path:path.join(shots,width+'-error.png')});
   throw e;
 }finally{await context.close()}
}
(async()=>{const b=await chromium.launch();try{for(const w of widths)await run(b,w)}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
