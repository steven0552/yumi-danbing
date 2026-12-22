/* 部位風險計算機的畫面。計算在 risk-core.js（和 Excel「部位計算」分頁同一套公式）。
   資金、比例和手續費設定存在這個瀏覽器；進場價和停損價只跟著目前這個型態。 */
(function () {
  "use strict";
  var KEY = "yumi.risk.v1";
  var DEF = { riskPct: 2, tw: { capital: 1000000, unit: "lot", discount: 10, minLot: 20, minOdd: 1 },
    crypto: { capital: 1000, feePct: 0.1 } };
  var cfg = load(), cur = null, edits = {}; // edits: entry/stop typed for the current pattern only

  function load() {
    var c = JSON.parse(JSON.stringify(DEF));
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (s.riskPct > 0 && s.riskPct <= 100) c.riskPct = +s.riskPct;
      ["tw", "crypto"].forEach(function (m) {
        if (!s[m]) return;
        Object.keys(c[m]).forEach(function (k) {
          var v = s[m][k];
          if (k === "unit") { if (v === "lot" || v === "odd") c[m][k] = v; }
          else if (typeof v === "number" && v >= 0 && isFinite(v)) c[m][k] = v;
        });
      });
    } catch (e) { /* storage off: defaults */ }
    return c;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* private mode */ } }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v) { var x = parseFloat(String(v).replace(/[,\s，]/g, "")); return isFinite(x) ? x : NaN; }
  function group(x, d) {
    return x.toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function money(x) { return cur.market === "tw" ? group(Math.round(x), 0) + " 元" : group(x, 2) + " USDT"; }
  function pctText(x) { return (x * 100).toFixed(x < 0.1 ? 2 : 1).replace(/\.?0+$/, "") + "%"; }
  function qtyText(q) {
    if (cur.market === "tw") return group(q, 0) + " 股";
    var t = q >= 1000 ? group(q, 0) : String(+q.toFixed(4));
    return t + " 顆" + (cur.base ? " " + cur.base : "");
  }

  function field(id, label, value, suffix, hint, attrs) {
    return "<label class=\"rk__f\" for=\"rk-" + id + "\"><span class=\"rk__l\">" + label + "</span>" +
      "<span class=\"rk__in\"><input id=\"rk-" + id + "\" data-k=\"" + id + "\" type=\"text\" inputmode=\"decimal\" autocomplete=\"off\" value=\"" +
      esc(value) + "\"" + (attrs || "") + "><span class=\"rk__u\">" + suffix + "</span></span>" +
      (hint ? "<span class=\"rk__h\" id=\"rk-" + id + "-h\">" + hint + "</span>" : "") + "</label>";
  }

  function mount(el, ctx) {
    if (!el) return;
    if (!cur || cur.id !== ctx.id) edits = {};
    cur = ctx;
    if (ctx.off) {
      el.innerHTML = "<h3>部位風險計算機</h3><p class=\"rk__off\">" + esc(ctx.off) + "</p>";
      return;
    }
    var m = ctx.market, s = cfg[m], tw = m === "tw";
    var entry = edits.entry !== undefined ? edits.entry : ctx.price(ctx.close);
    var stop = edits.stop !== undefined ? edits.stop : ctx.price(ctx.stop);
    el.innerHTML =
      "<div class=\"rk__top\"><h3>部位風險計算機</h3><span class=\"rk__tag\">只做試算，不會下單</span></div>" +
      "<p class=\"rk__lead\">先決定這筆<b>最多願意虧多少</b>，再算可以買多少。停損預設用圖上的" + esc(ctx.stopLabel) + "。</p>" +
      "<div class=\"rk__grid\"><form class=\"rk__form\" novalidate>" +
      field("capital", "總資金", group(s.capital, tw ? 0 : 2), tw ? "元" : "USDT", "") +
      field("risk", "這筆最多虧", cfg.riskPct, "%", "", " aria-describedby=\"rk-risk-h\"") +
      field("entry", "進場價", entry, "", "預設：最新收盤 " + esc(ctx.price(ctx.close)) +
        (ctx.breakAt ? "　<button type=\"button\" class=\"rk__use\" data-rk-entry>等突破再買：改用" + esc(ctx.breakAt.label) +
          " " + esc(ctx.price(ctx.breakAt.price)) + "</button>" : "")) +
      field("stop", "停損價", stop, "", "預設：" + esc(ctx.stopLabel) + " " + esc(ctx.price(ctx.stop))) +
      (tw ? "<div class=\"rk__f\"><span class=\"rk__l\" id=\"rk-unit-l\">交易單位</span><span class=\"rk__seg\" role=\"group\" aria-labelledby=\"rk-unit-l\">" +
        "<button type=\"button\" data-unit=\"lot\" aria-pressed=\"" + (s.unit === "lot") + "\">整張</button>" +
        "<button type=\"button\" data-unit=\"odd\" aria-pressed=\"" + (s.unit === "odd") + "\">零股</button></span>" +
        "<span class=\"rk__h\">1 張＝1,000 股；零股可以 1 股 1 股買</span></div>" : "") +
      "<details class=\"rk__more\"><summary>手續費設定</summary>" +
      (tw ? field("discount", "手續費折扣", s.discount, "折", "10 折＝不打折（0.1425%）") +
          field("minLot", "整張最低手續費", s.minLot, "元", "") +
          field("minOdd", "零股最低手續費", s.minOdd, "元", "依券商不同") +
          "<p class=\"rk__fix\">賣出時另收證交稅 0.3%（股票）。手續費和稅都無條件捨去到元。</p>"
        : field("fee", "手續費（每邊）", s.feePct, "%", "現貨常見 0.1%；不計槓桿和資金費率")) +
      "</details>" +
      "<button type=\"button\" class=\"text-action rk__reset\" data-rk-reset>還原成圖上的價位</button>" +
      "</form><div class=\"rk__out\" aria-live=\"polite\"></div></div>" +
      "<p class=\"note\">怎麼算：每股最多虧＝（進場 − 停損）＋買賣手續費" + (tw ? "＋證交稅" : "") +
      "；可買數量＝可承受虧損 ÷ 每股最多虧，再捨去到交易單位，而且不超過總資金。" +
      "想試算其他情境，可下載<a href=\"lab/downloads/yumi-tools.xlsx\" download=\"預米蛋餅_完整工具.xlsx\">完整工具版 Excel（含部位計算）</a>，" +
      "在「部位計算」分頁填入相同的數字。</p>";
    el.oninput = function (e) {
      var k = e.target.getAttribute("data-k");
      if (!k) return;
      var v = num(e.target.value);
      if (k === "entry" || k === "stop") edits[k] = e.target.value;
      else if (isFinite(v) && v >= 0) {
        if (k === "capital") s.capital = v;
        else if (k === "risk") cfg.riskPct = v;
        else if (k === "fee") s.feePct = v;
        else s[k] = v;
        save();
      }
      update(el);
    };
    el.onclick = function (e) {
      var b = e.target.closest("[data-unit]");
      if (b) {
        s.unit = b.getAttribute("data-unit"); save();
        el.querySelectorAll("[data-unit]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        update(el);
      } else if (e.target.closest("[data-rk-entry]")) {
        var v = ctx.price(ctx.breakAt.price), inp = el.querySelector("[data-k=\"entry\"]");
        edits.entry = inp.value = v;
        update(el);
      } else if (e.target.closest("[data-rk-reset]")) {
        edits = {}; mount(el, cur);
      }
    };
    el.onsubmit = function (e) { e.preventDefault(); };
    el.querySelector("#rk-capital").onblur = function () {
      if (s.capital > 0) this.value = group(s.capital, tw ? 0 : 2);
    };
    update(el);
  }

  // 目標價用畫面上顯示的數字（四捨五入後），這樣照著畫面填 Excel 會得到一樣的結果
  function shown(i) { var t = cur.targets[i]; return t && t.price > 0 ? num(cur.price(t.price)) : NaN; }
  function input(el, k) { return num(el.querySelector("[data-k=\"" + k + "\"]").value); }
  function opts(el, unitKind) {
    var m = cur.market, s = cfg[m], tw = m === "tw", unit = unitKind || s.unit;
    return tw
      ? { market: "tw", capital: input(el, "capital"), riskPct: input(el, "risk") / 100, entry: input(el, "entry"), stop: input(el, "stop"),
          tp1: shown(0), tp2: shown(1),
          unit: unit === "lot" ? 1000 : 1, feeRate: 0.001425, discount: s.discount / 10,
          minFee: unit === "lot" ? s.minLot : s.minOdd, taxRate: 0.003 }
      : { market: "crypto", capital: input(el, "capital"), riskPct: input(el, "risk") / 100, entry: input(el, "entry"), stop: input(el, "stop"),
          tp1: shown(0), tp2: shown(1),
          unit: 0.0001, feeRate: s.feePct / 100, discount: 1, minFee: 0, taxRate: 0 };
  }

  function update(el) {
    var out = el.querySelector(".rk__out"), core = window.YumiRiskCore;
    if (!out || !core) return;
    var o = opts(el), r = core.calc(o), tw = cur.market === "tw";
    el.querySelectorAll("input").forEach(function (x) { x.removeAttribute("aria-invalid"); });
    var rh = el.querySelector("#rk-risk-h");
    var budget = o.capital * o.riskPct;
    if (rh) rh.textContent = isFinite(budget) && budget > 0 ? "＝最多虧 " + money(budget) : "";
    var sh = el.querySelector("#rk-stop-h");
    if (sh && o.entry > o.stop && o.stop > 0) {
      sh.textContent = "預設：" + cur.stopLabel + " " + cur.price(cur.stop) + "（離進場 −" + pctText(1 - o.stop / o.entry) + "）";
    }
    if (r.error) {
      var bad = el.querySelector("[data-k=\"" + r.error + "\"]");
      if (bad) bad.setAttribute("aria-invalid", "true");
      var fromChart = r.error === "stop" && edits.stop === undefined && edits.entry === undefined;
      out.innerHTML = "<p class=\"rk__err\">" + esc(fromChart
        ? "目前收盤已經在" + cur.stopLabel + "附近或下方，圖上的" + cur.stopLabel + "不適合直接當停損。請在左邊自己輸入一個低於進場價的停損價" +
          (cur.breakAt ? "，或改用突破價當進場價" : "") + "。"
        : r.msg) + "</p>";
      return;
    }
    if (!r.qty) {
      var alt = tw && cfg.tw.unit === "lot" ? core.calc(opts(el, "odd")) : null;
      out.innerHTML = "<p class=\"rk__big\">買不到 1 " + (tw && cfg.tw.unit === "lot" ? "張" : "個單位") + "</p>" +
        "<p class=\"rk__why\">最多虧 " + esc(money(r.budget)) + "，但" + (tw && cfg.tw.unit === "lot" ? "買 1 張" : "最小單位") +
        "跌到停損就會虧超過這個數字。可以把停損設近一點、提高比例，或" + (alt && alt.qty ? "改用零股：大約可買 <b>" + esc(qtyText(alt.qty)) + "</b>。" : "增加資金。") + "</p>";
      return;
    }
    var main = tw && cfg.tw.unit === "lot" ? group(r.lots, 0) + " 張<small>（" + qtyText(r.qty) + "）</small>" : esc(qtyText(r.qty));
    var rows = "<li class=\"rk__row rk__row--loss\"><span>跌到停損 " + esc(cur.price(o.stop)) + "</span><b>虧 " + esc(money(r.loss)) +
      "</b><small>總資金的 " + pctText(r.lossPct) + "</small></li>";
    cur.targets.forEach(function (t, i) {
      var x = i ? r.t2 : r.t1;
      if (!x) return;
      var rr = x.rr === null ? "" : x.rr.toFixed(1) + " 倍";
      rows += "<li class=\"rk__row " + (x.profit > 0 ? "rk__row--win" : "rk__row--flat") + "\"><span>到 " + esc(t.label) + " " + esc(cur.price(t.price)) + "</span><b>" +
        (x.profit >= 0 ? "賺 " + esc(money(x.profit)) : "虧 " + esc(money(-x.profit))) + "</b><small>" +
        (x.below ? "目標已低於進場價" : "報酬風險比 " + rr) + "</small></li>";
    });
    var notes = [];
    if (r.limitedBy === "capital") notes.push("資金先用完了：全部買進後，跌到停損只會虧總資金的 " + pctText(r.lossPct) + "，比你設定的少。");
    else notes.push("數量由「最多虧 " + esc(cfg.riskPct) + "%」決定，不是由資金決定。");
    if (r.overBudget) notes.push("因為最低手續費，實際虧損比上限多 " + esc(money(r.loss - r.budget)) + "。");
    var rr1 = r.t1 && r.t1.rr;
    if (rr1 !== null && rr1 !== undefined && rr1 < 1 && !r.t1.below) notes.push("到第一目標的報酬風險比小於 1：可能賺的比可能虧的少。");
    if (cur.stale) notes.push("這個型態已過期，數字只供練習。");
    out.innerHTML = "<p class=\"rk__k\">建議最多買</p><p class=\"rk__big\">" + main + "</p>" +
      "<p class=\"rk__cost\">需要資金 <b>" + esc(money(r.cost)) + "</b>（總資金的 " + pctText(r.costPct) + "，含買進手續費）</p>" +
      "<ul class=\"rk__rows\">" + rows + "</ul>" +
      "<ul class=\"rk__notes\">" + notes.map(function (n) { return "<li>" + n + "</li>"; }).join("") + "</ul>";
  }

  window.YumiRisk = { mount: mount };
})();
