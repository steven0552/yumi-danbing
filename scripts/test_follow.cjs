// Isolated browser check. All assets are local and all changes are synthetic.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const site = file => path.resolve(__dirname, '../site', file);
async function run(browser, width) {
  const p = await browser.newPage({ viewport: {width, height:800}, hasTouch:width < 500 });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('http://follow.test/**', r => r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-TW"><body></body></html>'}));
  async function start() {
    await p.goto('http://follow.test/?data=local');
    for (const file of ['css/site.css','css/follow.css']) await p.addStyleTag({path:site(file)});
    await p.addScriptTag({path:site('js/follow.js')});
    await p.evaluate(() => {
      window.F = window.YumiFollow;
      window.last = [];
      F.init({
        ensure: async () => {}, refresh: () => {},
        labels: (k,r) => ({kind:k==='tri'?'收斂三角':'頭肩底',tf:r.timeframe,status:r.status}),
        openCase: (...args) => {last=args;}, openStock: (...args) => {last=args;},
        exportWatch: () => {last=['export'];}, openSaved: () => {last=['saved'];}
      });
      window.sync = (day, kind, status, failed=false) => {
        const r = {symbol:'0050',market:'stock',timeframe:'日線',pattern_id:kind+'-id',pattern_key:kind+'-key',status};
        F.sync('tw',kind,{generated_at:new Date(2026,1,day,8).toISOString(),failures:failed?[{symbol:'0050'}]:[],results:status?[r]:[]});
      };
    });
  }
  await start();
  assert.deepEqual(await p.evaluate(() => {
    sync(1,'ihs','右肩形成中'); sync(1,'tri',null);
    const added=F.addMany([{market:'tw',symbol:'0050',name:'測試'},{market:'tw',symbol:'0050'},{market:'tw',symbol:'2330',name:'台積電'}]);
    F.open();
    return [added,F.has('tw','0050'), F.unread(), F.list().length];
  }), [2,true,0,2]);
  const act = action => p.locator('[data-follow-action="'+action+'"]').first();
  await act('edit').click();
  const note = '測試筆記\n<img src=x onerror=alert(1)>\n'+'X'.repeat(100);
  await p.fill('#follow-group','課堂組'); await p.fill('#follow-note',note); await p.click('#follow-save');
  assert.equal(await p.locator('#follow-body img').count(),0);
  await p.selectOption('#follow-filter',{label:'課堂組'});
  assert.equal(await p.locator('.yf-card').count(),1);
  await p.click('#follow-export');
  assert.deepEqual(await p.evaluate(()=>last),['export']);
  await act('case').click();
  assert.deepEqual(await p.evaluate(()=>last),['tw','ihs','ihs-id']);
  await start();
  assert.equal(await p.evaluate(() => F.list()[0].note),note);
  assert.deepEqual(await p.evaluate(() => {
    F.open();
    sync(2,'ihs',null,true);
    const failed = F.unread();
    sync(3,'ihs','右肩已確認'); sync(3,'tri','收斂中'); sync(3,'tri',null); sync(1,'ihs',null);
    const first = F.unread();
    sync(4,'tri',null);
    sync(5,'ihs','右肩已確認');
    return [failed,first,F.unread()];
  }),[0,2,3]);
  await p.click('#follow-new');
  assert.equal(await p.locator('.yf-card').count(),1);
  const checkWidth = () => p.evaluate(() => [...document.querySelectorAll('#follow-dialog, #follow-main, .yf-card')].every(e => e.scrollWidth <= e.clientWidth+1));
  assert.ok(await checkWidth());
  if (process.env.FOLLOW_SHOTS) await p.screenshot({path:'/private/tmp/yumi-follow-'+width+'.png'});
  await act('updates').click();
  assert.match(await p.innerText('#follow-body'),/右肩形成中 → 右肩已確認/);
  assert.match(await p.innerText('#follow-body'),/已不在本次清單/);
  assert.match(await p.innerText('#follow-body'),/新增型態/);
  assert.ok(await checkWidth());
  await act('read').click();
  assert.equal(await p.evaluate(()=>F.unread()),2);
  await p.click('#follow-read-all');
  assert.equal(await p.evaluate(()=>F.unread()),0);
  await p.click('#follow-list');
  await act('stock').click();
  assert.deepEqual(await p.evaluate(()=>last),['tw','0050']);
  await p.evaluate(()=>F.edit('tw','0050'));
  await p.fill('#follow-note','新的私人筆記');
  await p.click('#follow-save');
  assert.equal(await p.evaluate(()=>F.list()[0].note),'新的私人筆記');
  assert.equal(await p.locator('#follow-dialog[open]').count(),0);
  // Omitted per-series info in the triangle file must not disable every crypto symbol.
  assert.deepEqual(await p.evaluate(() => {
    const d = {generated_at:"2026-12-01T15:00:00Z",series_total:10,series_scanned:9,results:[]};
    F.addMany([{market:"crypto",symbol:"BTCUSDT"}]);
    F.sync("crypto","tri",d);
    F.sync("crypto","ihs",{...d,skipped:[{symbol:"OTHER"}]});
    const incomplete = F.incomplete(d,"OTHER","crypto","tri");
    const next = {...d,generated_at:"2026-12-02T15:00:00Z"};
    F.sync("crypto","tri",{...next,results:[{symbol:"BTCUSDT",pattern_id:"btc",timeframe:"1w",status:"forming"}]});
    F.sync("crypto","ihs",{...next,skipped:[{symbol:"OTHER"}]});
    return [incomplete,F.unread()];
  }),[true,1]);
  assert.deepEqual(errors,[]);
  console.log(width,'follow flow OK');
  await p.close();
}
(async () => {
  const b = await chromium.launch();
  try {for (const width of [320,390,1280]) await run(b,width);}
  finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
