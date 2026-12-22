/* 期末專題版：代號查詢、個股頁、案例與匯出共用同一批資料。 */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[c]);
  const norm = s => String(s || "").normalize("NFKC").trim().toUpperCase().replace(/[\s/]/g,"").replace(/臺/g,"台");
  const markets = ["tw","crypto"], kinds = ["ihs","tri"];
  const key = (m,s) => m+"|"+s;
  const follow = window.YumiFollow;
  let api, cache, stock, batch, selected, index, searchTimer, searchVersion=0, batchVersion=0;
  const title = it => it.symbol+(it.name ? " "+it.name : "");
  const kindLabel = k => k === "ihs" ? "頭肩底" : "收斂三角";
  const stamp = value => value && Number.isFinite(Date.parse(value)) ? api.stamp(value) : "時間未提供";
  const marketOf = r => r.market === "stock" || ["twse","tpex"].includes(r.exchange) ? "tw" : "crypto";
  const labUrl = obj => "lab/#import="+encodeURIComponent(JSON.stringify(obj));
  const itemAttrs = it => `data-yt-market="${it.market}" data-yt-symbol="${esc(it.symbol)}"`;
  const fromButton = b => ({market:b.dataset.ytMarket,symbol:b.dataset.ytSymbol});
  function link(m, kind, id, symbol) {
    const u = new URL("./", location.href);
    u.searchParams.set("market",m);
    if (api.local) u.searchParams.set("data","local");
    if (kind === "tri") u.searchParams.set("view","triangles");
    if (symbol) u.searchParams.set("stock",symbol);
    if (id) u.hash = encodeURIComponent(id);
    return u.href;
  }
  function allData() {
    return Promise.all(markets.map(m => Promise.allSettled([api.ensure(m), api.loadRec(m)])));
  }
  function catalogue() {
    // Include symbols with no current rows. Keep exchange / spot / perpetual separate on each case.
    const dict = new Map();
    function get(m,s,n) {
      if (!s) return;
      const id = key(m,s);
      if (!dict.has(id)) dict.set(id,{market:m,symbol:s,name:n||"",entries:[],history:[]});
      const it = dict.get(id);
      if (n && !it.name) it.name = n;
      return it;
    }
    Object.entries(window.TW_NAMES || {}).forEach(([s,n]) => get("tw",s,n));
    markets.forEach(m => {
      (cache.ihs[m]?.settings?.symbols || []).forEach(s => { if (typeof s === "string") get(m,s); });
      kinds.forEach(k => (cache[k][m]?.results || []).forEach(r => get(m,r.symbol,r.name).entries.push({k,r})));
      (cache.history[m]?.items || []).forEach(r => { if (!r.retro) get(m,r.symbol,r.name).history.push(r); });
    });
    follow.list().forEach(it => get(it.market,it.symbol,it.name));
    index = dict;
    return dict;
  }
  function find(q, exact=false) {
    const term = norm(q);
    if (!term) return [];
    const matches = [];
    for (const it of index.values()) {
      const s = norm(it.symbol), name = norm(it.name);
      const base = it.market === "crypto" ? s.replace(/USDT$/,"") : s;
      let rank = term === s || term === base ? 0 : name === term ? 1 :
        s.startsWith(term) || name.startsWith(term) ? 2 : name.includes(term) || s.includes(term) ? 3 : 4;
      if (rank < (exact ? 2 : 4)) matches.push({it,rank});
    }
    return matches.sort((a,b) => a.rank-b.rank ||
      Number(b.it.market===api.market())-Number(a.it.market===api.market()) ||
      b.it.entries.length-a.it.entries.length).map(x=>x.it);
  }
  function incomplete(it) {
    return kinds.some(k => follow.incomplete(cache[k][it.market],it.symbol,it.market,k));
  }
  function missing() {
    const failed = [];
    for (const m of markets) for (const k of [...kinds,"history"]) {
      if (!cache[k][m]) failed.push(api.marketName(m)+(k === "history" ? "歷史紀錄" : kindLabel(k)));
    }
    return failed.length ? "尚未取得"+failed.join("、")+"，結果可能不完整。" : "";
  }
  function summary(it) {
    const text = kinds.map(k => {
      const n = it.entries.filter(x => x.k === k).length;
      return n ? kindLabel(k)+" "+n : "";
    }).filter(Boolean);
    if (incomplete(it)) text.push("資料不完整");
    else if (!text.length) text.push("本次無符合型態");
    if (it.history.length) text.push("歷史 "+it.history.length);
    return text.join(" · ");
  }
  function itemButton(it) {
    return `<button class="yt-hit" type="button" data-yt-open ${itemAttrs(it)}>
      <span><b>${esc(title(it))}</b> <small>${api.marketName(it.market)}</small>
      <span>${esc(summary(it))}</span></span><i aria-hidden="true">›</i></button>`;
  }
  function query(q) {
    clearTimeout(searchTimer);
    const rev = ++searchVersion, box = $("global-results");
    box.hidden = !q;
    box.replaceChildren();
    if (!q) return;
    const render = (loading) => {
      if (rev !== searchVersion) return;
      catalogue();
      let hits = find(q);
      const warning = loading ? "" : missing();
      if (hits.length && find(q,true).length === 1) hits = hits.slice(0,1);
      box.innerHTML = `<div class="yt-meta">全站搜尋 · 不限型態與週期</div>` +
        (hits.length ? hits.slice(0,6).map(itemButton).join("") +
          (hits.length > 6 ? `<p>另有 ${hits.length-6} 項，補上代號或名稱可縮小範圍。</p>` : "") :
          loading ? "" : `<p>${warning ? "暫時找不到相關資料。" : "查無這個代號或名稱，請確認輸入內容。"}</p>`) +
        (loading ? "<p>正在讀取其他型態與歷史紀錄…</p>" : "") +
        (warning ? `<p>${esc(warning)} <button data-yt-retry class="yt-btn">重試</button></p>` : "");
    };
    box.textContent = "正在查詢各市場及歷史紀錄…";
    searchTimer = setTimeout(async () => {
      if (missing()) render(true);
      await allData();
      render(false);
    },140);
  }
  function followButton(it) {
    const on = follow.has(it.market,it.symbol);
    return `<button type="button" data-yt-follow ${itemAttrs(it)} data-yt-name="${esc(it.name)}" class="yt-btn" aria-pressed="${on}">${on ? "✓ 已自選" : "＋ 加入自選"}</button>`;
  }
  function refresh() {
    const badge = $("follow-count"), unread = follow.unread(), n = follow.list().length;
    badge.hidden = !n && !unread;
    badge.textContent = unread ? String(unread) : String(n);
    badge.classList.toggle("is-new",!!unread);
    badge.setAttribute("aria-label", unread ? unread+" 則未讀變化" : n+" 個自選");
    document.querySelectorAll("[data-yt-follow]").forEach(b => {
      const it = fromButton(b);
      const on = follow.has(it.market,it.symbol);
      b.setAttribute("aria-pressed",String(on));
      b.textContent = on ? "✓ 已自選" : "＋ 加入自選";
    });
    if (stock.open && selected && $("yt-note")) showNote();
  }
  function detail(head,r,tri) {
    const it = {market:marketOf(r),symbol:r.symbol,name:r.name};
    const lab = tri ? "" : r.rs_provisional || r.status === "forming"
      ? '<small>右肩確認後可驗算</small>' : '<a class="yt-btn yt-primary" id="import-case">驗算這張圖</a>';
    head.querySelector(".detail__title").insertAdjacentHTML("afterend",`<div class="yt-actions">
      <button type="button" data-yt-open ${itemAttrs(it)} class="yt-btn">${it.market==="tw" ? "個股資料" : "幣種資料"} ›</button>
      ${followButton(it)}${lab}</div>`);
  }
  function attachCase(r,c,generated) {
    const a = $("import-case");
    if (!a) return;
    const data = window.makeYumiCase(r,c,generated,marketOf(r),api.local);
    if (data) {
      a.href = labUrl(data);
      a.textContent = "驗算這張圖";
    } else {
      a.removeAttribute("href");
      a.textContent = "本圖資料無法完整驗算";
    }
  }
  function showNote() {
    const item = follow.list().find(x => x.market===selected.market && x.symbol===selected.symbol);
    $("yt-note").innerHTML = !item ? '<small>加入自選後，可為這個代號分類、記筆記及追蹤變化。</small>' :
      `<div class="yt-between"><b>${esc(item.group || "私人筆記")}</b><button type="button" id="yt-edit" class="yt-btn">編輯分類與筆記</button></div>
      ${item.note ? `<p class="yt-pre">${esc(item.note)}</p>` : ""}`;
  }
  function caseCard({r,k},i) {
    const l = api.labels(k,r);
    const canImport = k === "ihs" && !r.rs_provisional && r.status !== "forming";
    return `<article class="yt-card">
      <div><b>${esc(l.kind)} · ${esc(l.tf)}</b>
      <p>${esc(api.marketText(r))} · ${esc(l.status)}</p></div>
      <div class="yt-actions">
      ${canImport ? `<button type="button" class="yt-btn" data-yt-lab="${i}">驗算</button>` : ""}
      <button type="button" class="yt-btn yt-primary" data-yt-chart="${i}">看圖</button></div></article>`;
  }
  function renderStock(it) {
    const dates = new Set(kinds.map(k => cache[k][it.market]?.generated_at)).size === 1
      ? stamp(cache.ihs[it.market]?.generated_at)
      : kinds.map(k => kindLabel(k)+" "+stamp(cache[k][it.market]?.generated_at)).join("　");
    const history = it.history.slice().sort((a,b)=>Date.parse(b.breakout_time)-Date.parse(a.breakout_time));
    $("stock-body").innerHTML = `<div class="yt-between"><span class="yt-meta">${esc(api.marketName(it.market))} · 不限週期</span>
      ${followButton(it)}</div>
      <div id="yt-note"></div>
      <h3>目前型態 <small>${it.entries.length} 筆</small></h3>
      <p>更新於 ${esc(dates)}</p>
      ${incomplete(it) ? '<p class="yt-warn">部分資料未取得，清單可能不完整。<button type="button" class="yt-btn" data-yt-retry>重試</button></p>' : ""}
      ${it.entries.map(caseCard).join("") || (incomplete(it) ? "" : "<p class='yt-empty'>本次掃描結果中，沒有這個代號的頭肩底或收斂三角。</p>")}
      <h3>歷史觀察紀錄 <small>${history.length} 筆</small></h3>
      <p>僅列出開始追蹤後的紀錄。</p>
      ${history.map(r=> `<div class="yt-history"><b>${esc(api.historyLabel(r))}</b>
        <p>${esc(api.marketText(r))} · ${r.breakout_time ? esc(api.day(r.breakout_time,true)) : "日期未提供"}${r.anomaly ? " · 資料異常" : ""}</p></div>`).join("") ||
        (cache.history[it.market] ? '<p class="yt-empty">目前沒有可顯示的歷史紀錄。</p>' : '<p class="yt-warn">歷史資料暫時無法載入。<button type="button" class="yt-btn" data-yt-retry>重試</button></p>')}
      <div class="yt-actions"><button class="yt-btn" id="yt-link" type="button">複製本頁連結</button>
      <button type="button" id="yt-single-export" class="yt-btn">匯出目前資料</button></div>`;
    showNote();
  }
  // Keep stock pages addressable on reload without changing the underlying scanner view.
  function stockAddress(m,s) {
    const u = new URL(location.href);
    if (s) u.searchParams.set("stock",s); else u.searchParams.delete("stock");
    if (s && m !== api.market()) u.searchParams.set("stockMarket",m);
    else u.searchParams.delete("stockMarket");
    history.replaceState(history.state,"",u);
  }
  let stockVersion=0;
  async function openStock(m,s) {
    if (!markets.includes(m) || !s || s.length > 80) return;
    const rev = ++stockVersion;
    stockAddress(m,s);
    selected = null;
    $("stock-heading").textContent = s;
    $("stock-body").textContent = "正在讀取型態與歷史紀錄…";
    if (!stock.open) stock.showModal();
    stock.scrollTop = 0;
    await Promise.allSettled([api.ensure(m), api.loadRec(m)]);
    if (rev !== stockVersion || !stock.open) return;
    const it = catalogue().get(key(m,s));
    if (!it) {
      $("stock-body").textContent = "查無此代號，請確認名稱或資料是否已更新。";
      return;
    }
    selected = it;
    $("stock-heading").textContent = title(it);
    renderStock(it);
  }
  async function stockAction(b) {
    const it = selected;
    if (!it) return;
    if (b.id === "yt-edit") follow.edit(it.market,it.symbol);
    if (b.id === "yt-link") {
      const href = link(it.market,null,null,it.symbol);
      try { await navigator.clipboard.writeText(href); b.textContent = "連結已複製"; }
      catch (_) { window.prompt("複製個股連結",href); }
    }
    if (b.id === "yt-single-export") showExport([{label:title(it),rows:flatten([it])}]);
    if (b.hasAttribute("data-yt-retry")) openStock(it.market,it.symbol);
    if (b.hasAttribute("data-yt-chart")) {
      const {k,r} = it.entries[Number(b.dataset.ytChart)];
      stock.close();
      if (batch.open) batch.close();
      api.openCase(it.market,k,r.pattern_id);
    }
    if (b.hasAttribute("data-yt-lab")) {
      const {r} = it.entries[Number(b.dataset.ytLab)];
      b.disabled = true; b.textContent = "載入中…";
      try {
        const c = await api.chart(it.market,r);
        if (!stock.open || it!==selected || !b.isConnected) return;
        const obj = window.makeYumiCase(r,c,cache.ihs[it.market].generated_at,it.market,api.local);
        if (!obj) { b.textContent = "無法完整驗算"; return; }
        location.assign(labUrl(obj));
      } catch (_) { b.textContent = "重新載入驗算"; b.disabled = false; }
    }
  }

  function exportRow(m,k,r,note="") {
    const l = api.labels(k,r);
    return {symbol:r.symbol,name:r.name || "",market:api.marketName(m),exchange:api.marketText(r),kind:l.kind,
      tf:l.tf,status:l.status,score:k === "tri" ? r.score : r.pattern_score,asOf:r.as_of_time || cache[k][m]?.generated_at || "",
      link:link(m,k,r.pattern_id),note};
  }
  function flatten(items) {
    const notes = new Map(follow.list().map(it => [key(it.market,it.symbol),it.note]));
    return items.flatMap(it => {
      const note = notes.get(key(it.market,it.symbol)) || "";
      if (it.entries.length) return it.entries.map(x => exportRow(it.market,x.k,x.r,note));
      return [{symbol:it.symbol,name:it.name,market:api.marketName(it.market),status:summary(it),
        link:link(it.market,null,null,it.symbol),note,score:null,asOf:cache.ihs[it.market]?.generated_at || ""}];
    });
  }
  function showExport(sets,selected=0) {
    window.YumiExport.open({sets,selected});
  }
  async function exportList(watchFirst) {
    const owner = watchFirst ? $("follow-dialog") : $("export-open");
    if (owner.getAttribute("aria-busy")==="true") return;
    const view = api.filtered(), saved = api.saved(), list = follow.list();
    const notes = new Map(list.map(it => [key(it.market,it.symbol),it.note]));
    const row = r => exportRow(view.market,view.kind,r,notes.get(key(view.market,r.symbol)));
    const sets = [{label:"目前篩選結果",rows:view.rows.map(row)},
      {label:api.marketName(view.market)+" · 全部"+kindLabel(view.kind),rows:view.all.map(row)}];
    const required = new Set([...list,...saved].map(it => it.market));
    owner.setAttribute("aria-busy","true");
    try {
      await Promise.all(Array.from(required,api.ensure));
      if (watchFirst && !owner.open) return;
      const dict = catalogue(), entries = list.map(x=>dict.get(key(x.market,x.symbol))).filter(Boolean);
      const warn = entries.some(incomplete) ? "（部分來源未取得）" : "";
      sets.push({label:"我的自選 · 各型態"+warn,rows:flatten(entries)});
      sets.push({label:"觀察名單 · 收藏案例",rows:api.saved().map(({market:m,kind:k,row:r,saved:w}) =>
        r ? exportRow(m,k,r,notes.get(key(m,r.symbol))) : {
          market:api.marketName(m),kind:kindLabel(k),symbol:w.symbol,name:w.name || "",exchange:api.marketText(w),
          status:cache[k][m] ? "未在最新清單" : "資料未取得",score:null,link:link(m,null,null,w.symbol),note:notes.get(key(m,w.symbol))
        })});
      showExport(sets,watchFirst ? 2 : 0);
    } finally { owner.removeAttribute("aria-busy"); }
  }
  let batchItems=[], rejected=[];
  function clearBatch() {
    ++batchVersion;
    batchItems=[]; rejected=[];
    $("batch-status").textContent = "";
    $("batch-results").replaceChildren();
    $("batch-actions").hidden = true;
    $("batch-run").disabled = false;
  }
  async function runBatch() {
    clearBatch();
    const version = batchVersion;
    const terms = [...new Set($("batch-input").value.normalize("NFKC").split(/[\s,;、，；]+/).map(norm).filter(Boolean))];
    const status = $("batch-status");
    if (!terms.length || terms.length>100) {
      status.textContent = terms.length ? "超過 100 個查詢，請分批輸入。" : "請輸入代號或完整名稱。";
      $("batch-input").focus(); return;
    }
    $("batch-run").disabled = true;
    status.textContent = "正在核對各市場的掃描結果…";
    await allData();
    if (version !== batchVersion) return;
    catalogue();
    const matched = new Map();
    for (const q of terms) {
      const hits = find(q,true);
      if (hits.length===1) matched.set(key(hits[0].market,hits[0].symbol),hits[0]);
      else rejected.push({symbol:q,status:hits.length ? "多個相符項目，請使用完整代號" : missing() ? "資料不完整，無法辨識" : "無法辨識"});
    }
    batchItems = [...matched.values()];
    $("batch-run").disabled = false;
    $("batch-actions").hidden = false;
    $("batch-add").disabled = !batchItems.length;
    $("batch-add").textContent = "全部加入自選";
    const groups = new Map();
    for (const it of batchItems) {
      const ks = new Set(it.entries.map(x=>x.k));
      const group = incomplete(it) ? "資料不完整" : ks.size===2 ? "兩種型態皆有" :
        ks.size===1 ? kindLabel([...ks][0]) : "本次無符合型態";
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push(it);
    }
    status.textContent = "已辨識 "+batchItems.length+" 個代號，未確認 "+rejected.length+" 項。重複的代號已合併。"+missing();
    $("batch-results").innerHTML = [...groups].map(([label,items]) =>
      `<h3>${label} <small>${items.length}</small></h3>${items.map(itemButton).join("")}`).join("") +
      (rejected.length ? "<h3>待確認</h3>"+rejected.map(x=>`<p class="yt-history">${esc(x.symbol)} · ${esc(x.status)}</p>`).join("") : "");
  }
  function makeDialog(id,heading,body) {
    const d = document.createElement("dialog");
    d.id=id+"-dialog"; d.className="yt-dialog"; d.setAttribute("aria-labelledby",id+"-heading");
    d.innerHTML = `<header><h2 id="${id}-heading">${heading}</h2>
      <button type="button" class="yt-close" id="${id}-close" aria-label="關閉" autofocus>×</button></header>
      <div class="yt-body" id="${id}-body">${body}</div>`;
    document.body.append(d);
    $(id+"-close").onclick = () => d.close();
    d.onkeydown = e => e.stopPropagation();
    return d;
  }
  function init(adapter) {
    api=adapter; cache=adapter.cache;
    stock = makeDialog("stock","個股資料","");
    stock.onclose = () => { if (!stock.open) { stockAddress(); selected=null; } };
    batch = makeDialog("batch","批次查詢",`
      <label for="batch-input">代號或完整名稱</label>
      <p id="batch-hint">用換行、空格或逗號分隔，最多 100 個。可同時查台股與加密貨幣。</p>
      <textarea id="batch-input" rows="3" maxlength="5000" aria-describedby="batch-hint" placeholder="2330、台積電、BTC、ETH" spellcheck="false"></textarea>
      <div class="yt-actions">
        <button type="button" id="batch-run" class="yt-btn yt-primary">開始查詢</button>
        <button type="button" id="batch-example" class="yt-btn">試用範例</button>
        <button type="button" id="batch-clear" class="yt-btn">清空</button>
      </div>
      <p id="batch-status" role="status"></p>
      <div id="batch-actions" class="yt-actions" hidden>
        <button type="button" id="batch-add" class="yt-btn">全部加入自選</button>
        <button type="button" id="batch-export" class="yt-btn">匯出查詢結果</button>
      </div>
      <div id="batch-results"></div>`);
    follow.init({openStock, openCase:api.openCase, openSaved:api.openSaved, ensure:api.ensure, labels:api.labels,
      refresh, exportWatch:()=>exportList(true)});
    refresh();
    $("follow-open").onclick = () => follow.open();
    $("export-open").onclick = () => exportList(false);
    $("batch-open").onclick = () => { batch.showModal(); if (!$("batch-input").value) $("batch-input").focus(); };
    $("batch-input").oninput = clearBatch;
    $("batch-run").onclick = runBatch;
    $("batch-example").onclick = () => { $("batch-input").value = "2330、3494、1229、5324、BTC";runBatch(); };
    $("batch-clear").onclick = () => { $("batch-input").value="";clearBatch();$("batch-input").focus(); };
    $("batch-add").onclick = () => {
      const added = follow.addMany(batchItems);
      $("batch-add").disabled = true;
      $("batch-add").textContent = added ? "已加入 "+added+" 個" : "皆已在自選";
    };
    $("batch-export").onclick = () => showExport([{label:"批次查詢 · 依型態列出",rows:[...flatten(batchItems),...rejected]}]);
    $("q").maxLength=80;
    $("q").addEventListener("keydown", async e => {
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      const q = $("q").value, rev = searchVersion;
      if (!q.trim()) return;
      await allData();
      if ($("q").value !== q || stock.open || document.activeElement !== $("q")) return;
      catalogue();
      const hits = find(q);
      if (hits.length && searchVersion === rev) openStock(hits[0].market,hits[0].symbol);
    });
    document.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-yt-open")) {
        const it = fromButton(b); openStock(it.market,it.symbol);
      } else if (b.hasAttribute("data-yt-follow")) {
        const it = fromButton(b); follow.toggle(it.market,it.symbol,b.dataset.ytName);
      } else if (stock.contains(b)) stockAction(b);
      else if (b.hasAttribute("data-yt-retry")) query($("q").value);
    });
  }
  function restore(qs,m) {
    // Direct links intentionally contain no private notes, groups or other watched symbols.
    for (const market of new Set(follow.list().map(it=>it.market))) setTimeout(()=>api.ensure(market),0);
    if (!qs) return;
    const symbol=qs.get("stock"), tool=qs.get("tool");
    if (tool) {
      const u=new URL(location.href);
      u.searchParams.delete("tool");
      history.replaceState(null,"",u);
    }
    if (symbol) openStock(qs.get("stockMarket") || m,symbol.toUpperCase());
    else if (tool==="batch") $("batch-open").click();
    else if (tool==="follow") follow.open();
  }
  window.YumiTools={init,restore,query,detail,attachCase};
})();
