/* 期末版自選。代號獨立於原有的型態書籤。每個市場和型態各自保留一份成功讀取的快照。 */
(function () {
  "use strict";
  const storageKey = "yumi.follow.v1" + (new URLSearchParams(location.search).get("data") === "local" ? ".local" : "");
  const kinds = ["ihs", "tri"], maxEvents = 300;
  const cache = new Map(), pending = new Map();
  let api, dialog, book = { items: [], events: [] }, saveError = false;
  let mode = "list", group = "", onlyNew = false, editing = null, externalEdit = false;
  const $ = id => document.getElementById("follow-" + id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const normalize = symbol => String(symbol || "").trim().toUpperCase();
  const title = item => item.symbol + (item.name && item.name !== item.symbol ? " " + item.name : "");
  const find = (market, symbol) => book.items.find(x => x.market === market && x.symbol === normalize(symbol));
  const has = (market, symbol) => !!find(market, symbol);
  const unread = () => book.events.filter(e => !e.read).length;
  const list = () => book.items.map(({ market, symbol, name, note, group, addedAt }) =>
    ({ market, symbol, name, note, group, addedAt }));
  const date = at => new Date(at).toLocaleString("zh-TW", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
  });
  const valid = x => x && ["tw","crypto"].includes(x.market) && typeof x.symbol === "string" &&
    normalize(x.symbol) && x.symbol.length <= 80;
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{"items":[],"events":[]}');
      if (!Array.isArray(saved.items) || !Array.isArray(saved.events)) return;
      book.items = saved.items.filter(x => valid(x) && x.snaps && typeof x.snaps === "object");
      book.events = saved.events.filter(e => valid(e) && kinds.includes(e.kind) && find(e.market, e.symbol)).slice(0, maxEvents);
    } catch (_) { saveError = true; }
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(book)); saveError = false; }
    catch (_) { saveError = true; }
    if (dialog) $("warning").hidden = !saveError;
    if (api && api.refresh) api.refresh();
  }

  // If a source or the relevant series failed, do not treat its absence as a removal.
  function incomplete(data, symbol, market, kind) {
    if (!data || Object.keys(data.source_errors || {}).length) return true;
    // The triangle feed omits skipped rows. Reuse the scan's coverage only for
    // identical snapshots with the very same series and processing counts.
    const scan = cache.get(market+"ihs");
    const paired = kind==="tri" && scan && scan.generated_at===data.generated_at &&
      scan.series_total===data.series_total && scan.series_scanned===data.series_scanned;
    const skipped = data.skipped || (paired ? scan.skipped : null) || [];
    const gaps = [...skipped, ...(data.failures || [])];
    if (gaps.some(x => !x || !x.symbol || normalize(x.symbol) === symbol)) return true;
    if (paired && (scan.failures || []).some(x => !x?.symbol || normalize(x.symbol)===symbol)) return true;
    return data.requested_symbols > data.scanned_symbols ||
      data.series_total - data.series_scanned > gaps.length ||
      (data.settings && data.settings.symbols_source && data.settings.symbols_source !== "all" &&
        (!Array.isArray(data.settings.symbols) || !data.settings.symbols.includes(symbol)));
  }
  function entry(kind, r) {
    const l = api.labels(kind, r);
    const venue = r.market === "stock" ? "" : [r.exchange, r.market === "spot" ? "現貨" : "永續"].filter(Boolean).join(" ");
    return {
      id: r.pattern_id, key: r.pattern_key || r.pattern_id, status: r.status, state: l.status,
      label: [l.kind, l.tf, venue].filter(Boolean).join(" · ")
    };
  }
  function compare(item, kind, data) {
    const before = item.snaps[kind], at = data.generated_at;
    if ((before && Date.parse(before.at) >= Date.parse(at)) || incomplete(data, item.symbol, item.market, kind)) return false;
    const rows = data.results.filter(r => r && normalize(r.symbol) === item.symbol);
    if (rows.some(r => !r.pattern_id || !r.status || !r.timeframe)) return false;
    const current = [...new Map(rows.map(r => [r.pattern_key || r.pattern_id, entry(kind, r)])).values()];
    item.snaps[kind] = { at, rows: current };
    if (!before || !Array.isArray(before.rows)) return true; // Adding a symbol establishes a baseline.
    function change(row, text) {
      book.events.unshift({
        market: item.market, symbol: item.symbol, kind, key: row.key, at, from: before.at,
        label: row.label, text, read: false
      });
    }
    const prior = new Map(before.rows.map(r => [r.key, r]));
    for (const row of current) {
      const old = prior.get(row.key);
      if (!old) change(row, "新增型態 · " + row.state);
      else if (old.status !== row.status) change(row, old.state + " → " + row.state);
      else if (old.id !== row.id) change(row, "型態位置已更新 · " + row.state);
      prior.delete(row.key);
    }
    for (const row of prior.values()) change(row, row.state + " → 已不在本次清單");
    return true;
  }
  function sync(market, kind, data) {
    if (!data || !Array.isArray(data.results) || !kinds.includes(kind) || !Number.isFinite(Date.parse(data.generated_at))) return;
    const key = market + kind, old = cache.get(key);
    if (old && Date.parse(old.generated_at) > Date.parse(data.generated_at)) return;
    cache.set(key, data);
    let changed = false;
    const tri = cache.get(market+"tri");
    for (const item of book.items) {
      if (item.market !== market) continue;
      if (compare(item, kind, data)) changed = true;
      if (kind==="ihs" && tri && tri.generated_at===data.generated_at && compare(item,"tri",tri)) changed = true;
    }
    if (changed) {
      book.events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      book.events = book.events.slice(0, maxEvents);
      save();
    }
    if (dialog && dialog.open && !editing) render();
  }
  function ensure(market) {
    if (pending.has(market)) return;
    const task = Promise.resolve().then(() => api.ensure(market)).catch(() => {
      // Keep the previous good snapshots. The list shows which sources remain unavailable.
    }).finally(() => {
      pending.delete(market);
      if (dialog.open && !editing) render();
    });
    pending.set(market, task);
  }
  function addMany(rows) {
    const added = [];
    for (const r of rows) {
      if (!valid(r) || has(r.market, r.symbol)) continue;
      const item = { market: r.market, symbol: normalize(r.symbol), name: String(r.name || ""),
        group: "", note: "", addedAt: new Date().toISOString(), snaps: {} };
      for (const k of kinds) {
        const data = cache.get(item.market + k);
        if (data) compare(item, k, data);
      }
      book.items.push(item);
      added.push(item);
    }
    if (added.length) {
      save();
      for (const m of new Set(added.map(x => x.market))) ensure(m);
    }
    return added.length;
  }
  function toggle(market, symbol, name) {
    const item = find(market, symbol);
    if (!item) return !!addMany([{ market, symbol, name }]);
    if ((item.note || item.group || book.events.some(e => find(e.market, e.symbol) === item)) &&
        !window.confirm("取消關注「" + title(item) + "」會一併刪除這筆自選的分類、筆記及變化紀錄。要繼續嗎？")) return true;
    book.events = book.events.filter(e => e.market !== market || e.symbol !== item.symbol);
    book.items = book.items.filter(x => x !== item);
    save();
    return false;
  }

  function button(action, i, label, cls = "", extra = "") {
    return '<button type="button" class="' + cls + '" data-follow-action="' + action + '" data-index="' +
      i + '" ' + extra + '>' + label + '</button>';
  }
  const groups = () => [...new Set(book.items.map(x => x.group).filter(Boolean))];
  function card(item, i, count) {
    const unavailable = [], cases = [];
    for (const k of kinds) {
      const snap = item.snaps[k], d = cache.get(item.market + k);
      if (!snap || !d || d.generated_at !== snap.at || incomplete(d, item.symbol, item.market, k)) {
        unavailable.push(k === "ihs" ? "頭肩底" : "收斂三角");
        continue;
      }
      snap.rows.forEach((r, n) => cases.push(button("case", i,
        '<span>' + esc(r.label) + '</span><strong>' + esc(r.state) + ' ›</strong>',
        "yf-case", 'data-kind="' + k + '" data-row="' + n + '"')));
    }
    return '<article class="yf-card"><div class="yf-row">' +
      button("stock", i, esc(title(item)) + " ›", "yf-title") +
      (count ? button("updates", i, count + " 則未讀", "yf-badge") : "") + '</div>' +
      '<p class="yf-meta">' + (item.market === "tw" ? "台股" : "加密貨幣") +
      (item.group ? " · " + esc(item.group) : "") + '</p>' +
      (cases.length ? '<div class="yf-cases">' + cases.join("") + '</div>' :
        unavailable.length ? "" : '<p class="yf-msg">本次兩份清單都沒有符合的型態。</p>') +
      (unavailable.length ? '<p class="yf-msg">' + unavailable.join("、") +
        (pending.has(item.market) ? "讀取中…" : "資料未齊，已暫停比對。") + '</p>' : '') +
      (item.note ? '<p class="yf-note">' + esc(item.note) + '</p>' : '') +
      '<div class="yf-row yf-tools">' + button("edit", i, "分類與筆記") +
      button("remove", i, "取消關注", "yf-quiet") + '</div></article>';
  }
  function eventCard(e, i) {
    const item = find(e.market, e.symbol);
    return '<article class="yf-card' + (e.read ? "" : " yf-new") + '"><div class="yf-row">' +
      button("stock", book.items.indexOf(item), esc(title(item)) + " ›", "yf-title") +
      button("read", i, e.read ? "標為未讀" : "標為已讀", "yf-quiet") + '</div>' +
      '<p class="yf-meta">' + esc(e.label) + '</p><strong>' + esc(e.text) + '</strong>' +
      '<p class="yf-meta">' + date(e.from) + ' → ' + date(e.at) + '</p></article>';
  }
  let eventSymbol = null;
  function render() {
    const changes = mode === "changes", count = unread(), allGroups = groups();
    if (group && !allGroups.includes(group)) group = "";
    $("list").textContent = "自選 " + book.items.length;
    $("changes").textContent = "變化紀錄" + (count ? " · " + count + " 未讀" : "");
    $("list").setAttribute("aria-pressed", String(!changes));
    $("changes").setAttribute("aria-pressed", String(changes));
    $("read-all").hidden = !changes || !count;
    $("export").hidden = changes || !book.items.length;
    $("filter").hidden = changes || !allGroups.length;
    $("filter").innerHTML = '<option value="">全部分類</option>' + allGroups.map(g =>
      '<option' + (group === g ? ' selected' : '') + ' value="' + esc(g) + '">' + esc(g) + '</option>').join("");
    $("new").textContent = changes ? "只看未讀" : "有未讀變化";
    $("new").setAttribute("aria-pressed", String(onlyNew));
    $("new").hidden = !book.events.length;
    $("scope").hidden = !changes || !eventSymbol;
    $("scope").textContent = eventSymbol ? title(eventSymbol) + " ×" : "";
    if (changes) {
      $("hint").textContent = "比較前後兩次成功讀取的掃描資料，時間依此裝置顯示。保留最近 300 筆變化。";
      $("body").innerHTML = book.events.map((e, i) =>
        (onlyNew && e.read) || (eventSymbol && find(e.market, e.symbol) !== eventSymbol) ? "" : eventCard(e, i)
      ).join("") || '<p class="yf-empty">' + (onlyNew ? "未讀變化都看完了。" : "還沒有變化。首次關注會先記下這次的資料，方便下次比對。") + '</p>';
    } else {
      $("hint").textContent = "按代號看全部週期，按型態開啟圖表。自選和筆記只存在這個瀏覽器。";
      const counts = new Map();
      for (const e of book.events) if (!e.read) {
        const item = find(e.market, e.symbol);
        counts.set(item, (counts.get(item) || 0) + 1);
      }
      $("body").innerHTML = book.items.map((item, i) =>
        (group && item.group !== group) || (onlyNew && !counts.has(item)) ? "" : card(item, i, counts.get(item))
      ).join("") || '<p class="yf-empty">' + (book.items.length ? "此條件下沒有自選項目。" : "先搜尋股票或幣種，再點「加入自選」。即使暫時沒有型態，也能持續追蹤同一代號。") + '</p>';
    }
  }
  function view(next, scoped) {
    mode = next;
    onlyNew = false;
    eventSymbol = scoped || null;
    render();
    $("main").scrollTop = 0;
  }
  function open(tab) {
    editing = null;
    group = "";
    $("form").hidden = true;
    $("main").hidden = false;
    for (const market of new Set(book.items.map(i => i.market))) ensure(market);
    view(tab === "changes" ? "changes" : "list");
    if (!dialog.open) dialog.showModal();
  }
  function edit(market, symbol) {
    const item = find(market, symbol);
    if (!item) return false;
    editing = item;
    externalEdit = !dialog.open;
    $("form").hidden = false;
    $("main").hidden = true;
    $("subject").textContent = title(item);
    $("group").value = item.group;
    $("groups").innerHTML = groups().map(g => '<option value="' + esc(g) + '"></option>').join("");
    $("note").value = item.note;
    if (!dialog.open) dialog.showModal();
    $("note").focus();
    return true;
  }
  function finishEdit() {
    const i = book.items.indexOf(editing);
    editing = null;
    if (externalEdit) { dialog.close(); return; }
    $("form").hidden = true;
    $("main").hidden = false;
    group = "";
    render();
    const btn = dialog.querySelector('[data-follow-action="edit"][data-index="' + i + '"]');
    if (btn) btn.focus();
  }
  function click(e) {
    const b = e.target.closest("[data-follow-action]");
    if (!b) return;
    const i = Number(b.dataset.index), item = book.items[i];
    switch (b.dataset.followAction) {
      case "stock": dialog.close(); api.openStock(item.market, item.symbol); break;
      case "case": {
        const k = b.dataset.kind, row = item.snaps[k].rows[b.dataset.row];
        dialog.close(); api.openCase(item.market, k, row.id); break;
      }
      case "edit": edit(item.market, item.symbol); break;
      case "remove": toggle(item.market, item.symbol); render(); break;
      case "updates": view("changes", item); break;
      case "read": {
        const ev = book.events[i];
        ev.read = !ev.read; save(); render();
        const next = dialog.querySelector('[data-follow-action="read"][data-index="' + i + '"]');
        (next || $("changes")).focus();
        break;
      }
    }
  }
  function init(callbacks) {
    api = callbacks;
    if (dialog) return;
    load();
    dialog = document.createElement("dialog");
    dialog.id = "follow-dialog";
    dialog.setAttribute("aria-labelledby", "follow-heading");
    dialog.innerHTML = `
      <header class="yf-row"><h2 id="follow-heading">我的自選</h2>
        <button type="button" id="follow-close" aria-label="關閉自選" autofocus>×</button></header>
      <p id="follow-warning" role="alert" hidden>無法寫入瀏覽器，變更只在這次開啟網頁時保留。</p>
      <div id="follow-main">
        <div class="yf-nav"><button id="follow-list"></button><button id="follow-changes"></button>
          <button id="follow-saved">收藏案例 ›</button></div>
        <p id="follow-hint" class="yf-meta"></p>
        <div class="yf-filters">
          <select id="follow-filter" aria-label="自選分類"></select><button id="follow-scope" aria-label="取消代號篩選"></button>
          <button id="follow-new"></button><button id="follow-read-all">全部標為已讀</button>
          <button id="follow-export">匯出自選</button>
        </div>
        <div id="follow-body"></div>
      </div>
      <form id="follow-form" hidden>
        <h3 id="follow-subject"></h3>
        <label for="follow-group">分類</label>
        <input id="follow-group" list="follow-groups" maxlength="24" placeholder="例如，課堂案例" autocomplete="off">
        <datalist id="follow-groups"></datalist>
        <label for="follow-note">私人筆記</label>
        <textarea id="follow-note" maxlength="1200" rows="5" placeholder="記錄想驗算的地方，或下次要回來看的原因"></textarea>
        <p class="yf-meta">最多 1,200 字，儲存在這個瀏覽器。匯出時預設不附筆記。</p>
        <div class="yf-row"><button id="follow-cancel" type="button">取消</button>
          <button id="follow-save" type="submit">儲存</button></div>
      </form>`;
    document.body.appendChild(dialog);
    $("warning").hidden = !saveError;
    $("close").onclick = () => dialog.close();
    $("list").onclick = () => view("list");
    $("changes").onclick = () => view("changes");
    $("saved").onclick = () => { dialog.close(); api.openSaved(); };
    $("filter").onchange = () => { group = $("filter").value; render(); };
    $("scope").onclick = () => view("changes");
    $("new").onclick = () => { onlyNew = !onlyNew; render(); };
    $("read-all").onclick = () => { book.events.forEach(e => { e.read = true; }); save(); render(); $("changes").focus(); };
    $("export").onclick = () => api.exportWatch();
    $("body").onclick = click;
    $("cancel").onclick = finishEdit;
    $("form").onsubmit = e => {
      e.preventDefault();
      editing.group = $("group").value.trim();
      editing.note = $("note").value.trim();
      save(); finishEdit();
    };
    dialog.addEventListener("keydown", e => e.stopPropagation());
    dialog.onclose = () => { if (!dialog.open) editing = null; };
    window.addEventListener("storage", e => {
      if (e.key !== storageKey || editing) return;
      load();
      if (dialog.open) view(mode);
      api.refresh();
    });
  }
  window.YumiFollow = { init, open, edit, has, toggle, addMany, list, sync, unread, incomplete };
})();
