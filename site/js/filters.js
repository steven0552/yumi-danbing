/* 進階篩選＋我的篩選（期末專題）
   進階條件：離頸線（三角形是離阻力線）、股價區間、完整度、一年位置、突破量能。
   「我的篩選」把目前的週期、狀態、頸線斜率／三角類型、排序和進階條件存成一組，存在這個瀏覽器（localStorage），一鍵套用。
   成交量只有「已突破」的型態有資料（突破那根和前 20 根平均），所以量能條件只看已突破的型態。 */
(function () {
  "use strict";
  var KEY = "yumi.myfilters.v1", MAX = 8;
  var EMPTY = { dist: "", pmin: "", pmax: "", stars: "", pos: "", vol: "" };
  var adv = clone(EMPTY), api = null, saving = false;
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; }); }
  function num(v) { var x = parseFloat(String(v).replace(/,/g, "")); return isFinite(x) ? x : null; }
  function load() { try { var a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function store(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } }

  var OPT = {
    dist: [["", "不限"], ["0.02", "2% 以內"], ["0.05", "5% 以內"], ["0.1", "10% 以內"]],
    stars: [["", "不限"], ["60", "3 顆星以上"], ["80", "4 顆星以上"], ["90", "4.5 顆星以上"]],
    pos: [["", "不限"], ["0.5", "50% 以上"], ["0.8", "80% 以上（接近一年高點）"]],
    vol: [["", "不限"], ["1.2", "1.2 倍以上"], ["1.5", "1.5 倍以上"], ["2", "2 倍以上"]]
  };
  var LABEL = { dist: "離頸線", stars: "完整度", pos: "一年位置", vol: "突破量能" };

  // 一筆型態有沒有通過進階條件（tri＝收斂三角清單）
  function pass(r, tri) {
    var d = num(adv.dist), lo = num(adv.pmin), hi = num(adv.pmax), st = num(adv.stars), pos = num(adv.pos), vol = num(adv.vol);
    if (d !== null) {
      var dist = tri ? Math.abs(r.distance_to_resistance) : r.distance_to_neckline;
      if (!(typeof dist === "number" && dist <= d + 1e-12)) return false;
    }
    if (lo !== null && !(r.current_close >= lo)) return false;
    if (hi !== null && !(r.current_close <= hi)) return false;
    if (st !== null && !((tri ? r.score : r.pattern_score) >= st)) return false;
    if (!tri && pos !== null && !(typeof r.pos_52w === "number" && r.pos_52w >= pos)) return false;
    if (!tri && vol !== null && !(r.breakout_detected && typeof r.volume_ratio === "number" && r.volume_ratio >= vol)) return false;
    return true;
  }
  function active(tri) {
    return ["dist", "pmin", "pmax", "stars"].concat(tri ? [] : ["pos", "vol"]).filter(function (k) { return adv[k] !== ""; }).length;
  }
  function summary(tri, a) {
    a = a || adv;
    var p = [];
    if (a.dist) p.push((tri ? "離阻力線 " : "離頸線 ") + Math.round(a.dist * 100) + "% 內");
    if (a.pmin || a.pmax) p.push("股價 " + (a.pmin || "0") + "～" + (a.pmax || "不限"));
    if (a.stars) p.push((a.stars / 20) + " 星以上");
    if (!tri && a.pos) p.push("一年位置 " + Math.round(a.pos * 100) + "%+");
    if (!tri && a.vol) p.push("突破量 " + a.vol + " 倍+");
    return p;
  }

  function sel(k, tri) {
    var lab = k === "dist" && tri ? "離阻力線" : LABEL[k];
    return "<label class=\"advf__f\"" + (k === "pos" || k === "vol" ? " data-ihs-only" : "") + "><span>" + lab + "</span><select data-adv=\"" + k + "\">" +
      OPT[k].map(function (o) { return "<option value=\"" + o[0] + "\"" + (adv[k] === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") +
      "</select></label>";
  }
  function render() {
    var box = document.getElementById("advf"); if (!box || !api) return;
    var tri = api.isTri(), n = active(tri), mine = load().filter(function (f) { return f.view === (tri ? "triangle" : "ihs"); });
    var unit = api.market() === "tw" ? "元" : "USDT";
    var open = box.querySelector("details") ? box.querySelector("details").open : n > 0;
    box.innerHTML =
      "<details class=\"advf__d\"" + (open ? " open" : "") + "><summary>進階篩選" + (n ? "<span class=\"advf__n\">" + n + "</span>" : "") + "</summary>" +
      "<div class=\"advf__grid\">" + sel("dist", tri) +
      "<label class=\"advf__f advf__f--price\"><span>股價（" + unit + "）</span><span class=\"advf__rng\">" +
      "<input data-adv=\"pmin\" inputmode=\"decimal\" placeholder=\"最低\" aria-label=\"股價最低\" value=\"" + esc(adv.pmin) + "\">～" +
      "<input data-adv=\"pmax\" inputmode=\"decimal\" placeholder=\"最高\" aria-label=\"股價最高\" value=\"" + esc(adv.pmax) + "\"></span></label>" +
      sel("stars", tri) + (tri ? "" : sel("pos", tri) + sel("vol", tri)) + "</div>" +
      (tri ? "" : "<p class=\"advf__hint\">突破量能＝突破那根 K 線的成交量是前 20 根平均的幾倍，只有已突破的型態有這個資料；選了就只看已突破的型態。一年位置＝現價在過去一年價格區間的位置。</p>") +
      (n ? "<button type=\"button\" class=\"advf__clr\" data-adv-clear>清除進階條件</button>" : "") + "</details>" +
      "<div class=\"myf\"><span class=\"filters__name\">我的篩選</span><div class=\"myf__list\">" +
      (mine.length ? mine.map(function (f) {
        return "<span class=\"myf__item\"><button type=\"button\" class=\"chip\" data-myf=\"" + esc(f.name) + "\" title=\"" + esc(f.desc || "") + "\">" + esc(f.name) + "</button>" +
          "<button type=\"button\" class=\"myf__del\" data-myf-del=\"" + esc(f.name) + "\" aria-label=\"刪除我的篩選：" + esc(f.name) + "\">×</button></span>";
      }).join("") : "<span class=\"myf__empty\">還沒有，設好條件後可以存起來，下次一鍵套用。</span>") +
      "</div>" + (saving
        ? "<span class=\"myf__new\"><input id=\"myf-name\" maxlength=\"16\" aria-label=\"篩選名稱\" placeholder=\"取個名字\" value=\"" + esc(defaultName(tri)) + "\">" +
          "<button type=\"button\" class=\"chip chip--on\" data-myf-ok>儲存</button><button type=\"button\" class=\"chip\" data-myf-cancel>取消</button></span>"
        : "<button type=\"button\" class=\"chip myf__add\" data-myf-save>＋ 存成我的篩選</button>") +
      "</div><p class=\"myf__msg\" id=\"myf-msg\" role=\"status\"></p>";
    if (saving) { var i = document.getElementById("myf-name"); if (i) { i.focus(); i.select(); } }
  }
  function defaultName(tri) {
    var cur = api.get(), p = [api.tfText(cur.tf)].concat(summary(tri));
    return p.slice(0, 2).join("・").slice(0, 16) || "我的篩選";
  }
  function msg(t) { var m = document.getElementById("myf-msg"); if (m) m.textContent = t; }
  function changed() { render(); api.refresh(); }
  function badge() {
    var d = document.querySelector("#advf summary"); if (!d) return;
    var n = active(api.isTri()), b = d.querySelector(".advf__n");
    if (!n && b) b.remove(); else if (n) { if (!b) { b = document.createElement("span"); b.className = "advf__n"; d.appendChild(b); } b.textContent = n; }
    var clr = document.querySelector("#advf [data-adv-clear]");
    if (n && !clr) document.querySelector("#advf .advf__d").insertAdjacentHTML("beforeend", "<button type=\"button\" class=\"advf__clr\" data-adv-clear>清除進階條件</button>");
    if (!n && clr) clr.remove();
  }
  var lastKey = "";
  function sync() { // 換清單（頭肩底／三角）或換市場時重畫（股價單位、可用的條件不同）
    var k = (api.isTri() ? "t" : "i") + api.market();
    if (k !== lastKey) { lastKey = k; saving = false; render(); }
  }
  function reset() { adv = clone(EMPTY); saving = false; render(); }

  function onInput(e) {
    var k = e.target.getAttribute && e.target.getAttribute("data-adv");
    if (!k) return;
    var v = e.target.value.trim();
    if (adv[k] === v) return;
    adv[k] = v;
    badge();
    api.refresh();
  }
  function onClick(e) {
    var t = e.target.closest("button"); if (!t) return;
    var tri = api.isTri(), view = tri ? "triangle" : "ihs";
    if (t.hasAttribute("data-adv-clear")) { adv = clone(EMPTY); changed(); return; }
    if (t.hasAttribute("data-myf-save")) { saving = true; render(); return; }
    if (t.hasAttribute("data-myf-cancel")) { saving = false; render(); return; }
    if (t.hasAttribute("data-myf-ok")) {
      var name = (document.getElementById("myf-name").value || "").trim().slice(0, 16);
      if (!name) { msg("請幫這組篩選取個名字。"); return; }
      var all = load().filter(function (f) { return !(f.view === view && f.name === name); });
      if (all.filter(function (f) { return f.view === view; }).length >= MAX) { msg("最多存 " + MAX + " 組，請先刪掉一組。"); return; }
      var cur = api.get();
      all.push({ name: name, view: view, filters: cur, adv: clone(adv), desc: [api.tfText(cur.tf)].concat(summary(tri)).join("・"), at: new Date().toISOString() });
      saving = false;
      var ok = store(all);
      render(); msg(ok ? "已存成「" + name + "」。" : "瀏覽器停用了儲存空間，沒有存起來。");
      return;
    }
    var del = t.getAttribute("data-myf-del");
    if (del !== null) {
      store(load().filter(function (f) { return !(f.view === view && f.name === del); }));
      render(); msg("已刪除「" + del + "」。");
      return;
    }
    var use = t.getAttribute("data-myf");
    if (use !== null) {
      var f = load().find(function (x) { return x.view === view && x.name === use; });
      if (!f) return;
      adv = Object.assign(clone(EMPTY), f.adv || {});
      api.set(f.filters || {});
      changed();
      msg("已套用「" + use + "」。");
    }
  }
  function init(o) {
    api = o;
    var box = document.getElementById("advf");
    if (!box) return;
    box.addEventListener("change", onInput);
    box.addEventListener("input", function (e) { if (e.target.tagName === "INPUT" && e.target.hasAttribute("data-adv")) { clearTimeout(box._t); box._t = setTimeout(function () { onInput(e); }, 300); } });
    box.addEventListener("click", onClick);
    box.addEventListener("keydown", function (e) {
      if (e.target.id === "myf-name" && e.key === "Enter") { e.preventDefault(); box.querySelector("[data-myf-ok]").click(); }
      if (e.target.id === "myf-name" && e.key === "Escape") { saving = false; render(); }
    });
    sync();
  }
  window.YumiFilters = { init: init, pass: pass, render: render, sync: sync, reset: reset, active: active, summary: summary };
})();
