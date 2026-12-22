/* 驗算實驗室：畫面（輸入、圖表、結果卡片、Excel 對照、考試模式、蛋餅精靈）
 * 計算全部交給 calc.js（LabCalc.compute），這裡只負責顯示。
 */
(function () {
  "use strict";

  var Calc = window.LabCalc;
  var CASES = window.LAB_CASES;
  var FIELDS = ["tLS", "LS", "tN1", "N1", "tH", "H", "tN2", "N2", "tRS", "RS", "tNow", "close", "tB", "highB"];
  var TF_NAME = { "4h": "4 小時", "1d": "日線", "1w": "週線" };
  var CUSTOM = { id: "X", tab: "自訂數值", name: "自己輸入", kind: "custom", excelCol: "G",
    desc: "從目前的數字開始改。想對照 Excel，就把同樣的數字填進「驗算」工作表 G 欄。" };

  // ---------- Excel「驗算」工作表配置（docs/lab-excel-layout.md 有同一份表）。{c} = 這個案例的欄 ----------
  var XL = {
    buffer:      [5,  "突破緩衝", "=IF({c}4=\"4h\",0.005,0.01)"],
    slope:       [28, "頸線斜率（每根）", "=({c}13-{c}9)/({c}12-{c}8)"],
    neckH:       [29, "頭部那根的頸線價", "={c}9+{c}28*({c}10-{c}8)"],
    neckMid:     [30, "頸線中點", "=({c}9+{c}13)/2"],
    neckNow:     [31, "最新 K 棒的頸線價", "={c}9+{c}28*({c}16-{c}8)"],
    neckB:       [32, "突破 K 棒的頸線價", "=IF({c}18=\"\",\"\",{c}9+{c}28*({c}18-{c}8))"],
    threshold:   [33, "突破門檻價", "=IF({c}18=\"\",\"\",{c}32*(1+{c}5))"],
    broken:      [34, "是否突破（1 是、0 否）", "=IF({c}18=\"\",0,IF({c}19>{c}33,1,0))"],
    distance:    [35, "距離頸線", "=ABS({c}17-{c}31)/{c}31"],
    tp1:         [36, "TP1", "={c}11*({c}30/{c}11)^$B$21"],
    headRise:    [37, "頭到頸線漲幅", "={c}29/{c}11-1"],
    breakLevel:  [38, "TP2 基準價", "=IF({c}34,{c}32,{c}31)"],
    tp2:         [39, "TP2", "={c}38*(1+{c}37)"],
    invalidation:[40, "失效價", "=IF({c}34,{c}15,{c}11)"],
    dropL:       [41, "左肩跌幅", "=({c}9-{c}7)/{c}9"],
    dropR:       [42, "右肩跌幅", "=({c}13-{c}15)/{c}13"],
    dropDiff:    [43, "左右跌幅差", "=ABS({c}41-{c}42)"],
    riseL:       [44, "左段漲幅", "={c}9/{c}7-1"],
    riseR:       [45, "右段漲幅", "={c}13/{c}15-1"],
    prominence:  [46, "頭突出度", "=IF(MAX({c}44,{c}45)>0,{c}37/MAX({c}44,{c}45),0)"],
    headHeight:  [47, "頭高（價差）", "={c}29-{c}11"],
    tilt:        [48, "頸線傾斜度", "=ABS({c}13-{c}9)/{c}47"],
    sShoulder:   [49, "肩膀分（30）", "=30*MAX(0,1-{c}43/$B$22)"],
    sHead:       [50, "頭部分（25）", "=12.5*MIN(1,MAX(0,({c}46-1)/($B$23-1)))+12.5*MIN(1,MAX(0,{c}37/$B$24))"],
    sNeck:       [51, "頸線分（25）", "=25*MAX(0,1-{c}48/$B$25)"],
    sBreak:      [52, "突破分（20）", "=IF({c}34,20,20*MAX(0,1-{c}35/$B$26))"],
    score:       [53, "型態總分", "=SUM({c}49:{c}52)"]
  };

  var SUMMARY_ROWS = [
    ["頸線中點", "neckMid", "p"], ["TP2 基準價", "breakLevel", "p"], ["離頸線距離", "distance", "%"], ["是否突破", "broken", "b"],
    ["TP1", "tp1", "p"], ["TP2", "tp2", "p"], ["失效價", "invalidation", "p"],
    ["肩膀分", "sShoulder", "s"], ["頭部分", "sHead", "s"], ["頸線分", "sNeck", "s"], ["突破分", "sBreak", "s"], ["型態總分", "score", "s"]
  ];
  var diff = window.LabDiff && window.LabDiff.create({ fields: FIELDS, xl: XL, summary: SUMMARY_ROWS });

  var state = { caseIdx: 0, inp: null, initial: null, modified: false, exam: false, revealed: false, open: {}, res: null, zoom: false, pinned: null };
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form");
  var guide = $("core-guide");
  var coreButtons = guide.querySelectorAll("[data-core]");

  // ---------- 數字格式 ----------
  function n(x, d) { // 代入用：最多 d 位小數，去掉多餘的 0
    if (x === null || x === undefined || !isFinite(x)) return "—";
    var s = Number(x).toFixed(d === undefined ? 4 : d);
    if (s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return s === "-0" ? "0" : s;
  }
  function px(x) { return (x === null || x === undefined || !isFinite(x)) ? "—" : Number(x).toFixed(4); }
  function pct(x, d) { return (x === null || x === undefined || !isFinite(x)) ? "—" : (x * 100).toFixed(d === undefined ? 2 : d) + "%"; }
  function sc(x) { return Number(x).toFixed(2); }
  function neg(x) { return x < 0 ? "(" + n(x) + ")" : n(x); } // 負數代入時加括號
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]; }); }

  var workspace = window.LabWorkspace.create({
    fields: FIELDS, periods: TF_NAME, state: state, form: form, curCase: curCase,
    restoreRaw: restoreRaw, load: loadFile, templates: CASES.concat(CUSTOM)
  });
  function curCase() { return workspace.all()[state.caseIdx]; }
  function hiddenAnswers() { return state.exam && !state.revealed; }

  // ---------- 案例分頁 ----------
  function renderTabs() {
    var all = workspace.all();
    $("case-tabs").innerHTML = all.map(function (c, i) {
      var selected = i === state.caseIdx;
      var title = c.kind === "real" ? "歷史快照 " + c.id : c.tab;
      var caption = c.kind === "real" ? "2026/12/10" : hiddenAnswers() ? "練習題" : c.name.split("・")[0];
      return '<button type="button" role="tab" class="case-tab" id="tab-' + i + '" data-i="' + i +
        '" aria-controls="practice" tabindex="' + (selected ? 0 : -1) + '" aria-selected="' + selected + '">' +
        "<b>" + esc(title) + "</b><small>" + esc(caption) + "</small></button>";
    }).join("");
    $("practice").setAttribute("aria-labelledby", "tab-" + state.caseIdx);
  }
  $("case-tabs").addEventListener("click", function (e) {
    var b = e.target.closest(".case-tab");
    if (b && +b.dataset.i !== state.caseIdx) selectCase(+b.dataset.i, true);
  });
  $("case-tabs").addEventListener("keydown", function (e) {
    var idx = state.caseIdx, count = workspace.all().length;
    if (e.key === "Home") idx = 0;
    else if (e.key === "End") idx = count - 1;
    else if (e.key === "ArrowRight") idx = (idx + 1) % count;
    else if (e.key === "ArrowLeft") idx = (idx + count - 1) % count;
    else return;
    e.preventDefault();
    if (idx !== state.caseIdx) selectCase(idx, true);
  });

  function selectCase(i, push, resume) {
    // Keep an immutable reset point even when a custom case started from edited fields.
    var prev = state.res && state.res.ok ? state.inp : state.initial;
    state.caseIdx = i;
    state.initial = Object.assign({}, curCase().inp || prev || CASES[0].inp);
    if (push && history.replaceState) {
      $("case-error").hidden = true;
      var url = new URL(location.href);
      url.searchParams.delete("diff");
      url.hash = curCase().id;
      history.replaceState(null, "", url);
    }
    resetCase();
    workspace.restore(resume);
    if (push) $("tab-" + i).focus({ preventScroll: true });
  }

  function resetCase() {
    state.inp = Object.assign({}, state.initial);
    parseErrors = [];
    state.modified = false;
    state.revealed = false;
    state.open = {};
    state.zoom = false;
    state.pinned = null;
    fillForm();
    update();
  }

  function fillForm() {
    form.elements.tf.value = state.inp.tf;
    FIELDS.forEach(function (k) {
      var v = state.inp[k];
      form.elements[k].value = (v === null || v === undefined) ? "" : String(v);
    });
  }

  // ---------- 輸入 ----------
  var parseErrors = [];
  FIELDS.forEach(function (k) {
    var input = form.elements[k], cell = input.closest("td");
    input.maxLength = 128;
    var row = input.closest("tr").querySelector("th").textContent.split("選填")[0];
    var column = form.querySelector("thead tr").cells[cell.cellIndex].textContent;
    input.setAttribute("aria-label", row + " " + column);
  });
  function readForm() {
    parseErrors = [];
    var inp = { tf: form.elements.tf.value };
    FIELDS.forEach(function (k) {
      var s = form.elements[k].value.trim().replace(/,/g, "");
      if (s === "") { inp[k] = null; return; }
      var x = Number(s);
      if (!isFinite(x)) { parseErrors.push({ field: k, msg: "「" + s + "」不是數字" }); inp[k] = null; }
      else inp[k] = x;
    });
    return inp;
  }
  function restoreRaw(raw) {
    ["tf"].concat(FIELDS).forEach(function(k) { form.elements[k].value = raw[k]; });
    applyInput();
  }
  function applyInput() {
    state.inp = readForm();
    state.modified = parseErrors.length > 0 || Object.keys(state.initial).some(function (k) { return state.inp[k] !== state.initial[k]; });
    state.revealed = false;
    state.pinned = null;
    update();
  }
  form.addEventListener("input", function () {
    applyInput();
    workspace.saveDraft(false);
  });
  $("reset-btn").addEventListener("click", function () {
    resetCase();
    workspace.saveDraft(true);
  });
  $("jump-error").addEventListener("click", function () {
    var el = form.querySelector(".bad");
    if (el) { el.focus(); el.scrollIntoView({block: "center"}); }
  });

  // ---------- 主更新 ----------
  function update() {
    var c = curCase();
    var r = parseErrors.length ? { ok: false, errors: parseErrors, warnings: [], v: null } : Calc.compute(state.inp);
    state.res = r;

    var hide = hiddenAnswers();
    renderTabs();
    $("lab-download").hidden = hide;
    guide.hidden = hide;
    coreButtons.forEach(function (button) {
      button.disabled = !r.ok || hide;
    });
    $("exam-note").hidden = !hide;
    $("reset-btn").textContent = c === CUSTOM ? "還原初始值" : "重設本案例";
    var desc = hide ? "依下列參數完成五項練習，再按「揭曉答案」核對。" :
      (c.kind === "real" ? "2026/12/10 歷史快照 · " + c.name : c.desc);
    if (state.modified) desc = "已修改參數。按「" + $("reset-btn").textContent + "」即可還原。";
    $("case-desc").textContent = desc;
    var t = c.times;
    $("times").innerHTML = t && !hide && !state.modified ? "時間對照：左肩 " + t.LS + "、頸線一 " + t.N1 + "、頭 " + t.H + "、頸線二 " + t.N2 +
      "、右肩 " + t.RS + "、最新 " + t.now + (t.B ? "、突破 " + t.B : "") + "（" + TF_NAME[state.inp.tf] + "）" : "";

    FIELDS.forEach(function (k) {
      var el = form.elements[k];
      el.classList.remove("bad", "warn");
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
    });
    var warnings = hide ? [] : r.warnings || [];
    warnings.forEach(function (m) { if (form.elements[m.field]) form.elements[m.field].classList.add("warn"); });
    $("msgs").innerHTML = (r.errors || []).map(function (m, i) {
      var el = form.elements[m.field];
      if (el) {
        el.classList.add("bad");
        el.setAttribute("aria-invalid", "true");
        el.setAttribute("aria-describedby", "error-" + i);
      }
      return '<div id="error-' + i + '" class="msg msg--err"><b>' + esc(el && el.getAttribute("aria-label") || "輸入錯誤") +
        '</b> · ' + esc(m.msg) + '</div>';
    }).join("") + warnings.map(function (m) { return '<div class="msg msg--warn">' + esc(m.msg) + '</div>'; }).join("");
    $("jump-error").hidden = r.ok;

    drawChart(r);
    renderCards(r);
    renderCompare(r);
    workspace.render(r, hide);
    if (diff) diff.update(c, state.caseIdx, state.inp, r, hide, state.modified);
    renderBuddy(r);
    $("reveal-btn").hidden = !hide;
    $("reveal-btn").disabled = !r.ok;
    $("expand-btn").hidden = hide || !r.ok;
  }

  // ---------- 圖表 ----------
  var chartScroll = $("chart-scroll");
  function drawChart(r) {
    var svg = $("chart");
    var available = chartScroll.clientWidth || 720;
    var active = r.ok && !hiddenAnswers();
    var zoom = active && state.zoom;
    var W = zoom ? Math.max(800, Math.round(available * 1.45)) : available;
    var compact = W < 630;
    var Hh = compact ? 294 : 420, PL = compact ? 39 : 58, PR = compact ? 18 : 118, PT = 22, PB = 44;
    svg.setAttribute("viewBox", "0 0 " + W + " " + Hh);
    svg.style.width = zoom ? W + "px" : "100%";
    svg.classList.toggle("compact", compact);
    svg.classList.remove("dim");
    chartScroll.tabIndex = zoom ? 0 : -1;
    $("chart-zoom").textContent = zoom ? "回到全圖" : "放大圖表";
    $("chart-zoom").setAttribute("aria-pressed", String(zoom));
    $("chart-zoom").hidden = !active;
    $("chart-legend").hidden = !active;
    $("chart-return").hidden = true;
    if (!active) {
      svg.innerHTML = "";
      svg.setAttribute("hidden", "");
      $("chart-hint").textContent = !r.ok ? "請先修正標紅的欄位，圖表會自動恢復。" : "作答完成後，按「揭曉答案」顯示圖表與計算過程。";
      return;
    }
    svg.removeAttribute("hidden");
    $("chart-hint").textContent = zoom ? "左右捲動查看細節，按「回到全圖」還原。" :
      compact ? "簡圖標出五個座標。放大看數值，或點結果卡對照。" : "點下方結果卡可標出圖中對應位置。";
    var i = state.inp, v = r.v;
    var tEnd = Math.max(i.tNow, v.hasB ? i.tB : -Infinity, i.tRS);
    var t0 = i.tLS, span = Math.max(1, tEnd - t0);
    var x0 = t0 - span * 0.04, x1 = tEnd + span * 0.06;

    var core = [i.LS, i.N1, i.H, i.N2, i.RS, i.close, v.neckNow, v.neckH];
    if (v.hasB) core.push(i.highB, v.threshold, v.neckB);
    var lo = Math.min.apply(null, core), hi = Math.max.apply(null, core), rg = hi - lo || hi * 0.1;
    var limit = hi + rg * 0.9;
    var showTp1 = v.tp1 <= limit, showTp2 = v.tp2 <= limit;
    if (showTp1) hi = Math.max(hi, v.tp1);
    if (showTp2) hi = Math.max(hi, v.tp2);
    var y0 = lo - (hi - lo) * 0.08, y1 = hi + (hi - lo) * 0.1;
    // 超出圖面的目標價寫在最上方，先把那一條空間讓出來
    var offCount = (showTp1 ? 0 : 1) + (showTp2 ? 0 : 1);
    var top = PT + (offCount && !compact ? offCount * 16 + 22 : 0);

    function X(t) { return PL + (t - x0) / (x1 - x0) * (W - PL - PR); }
    function Y(p) { return top + (y1 - p) / (y1 - y0) * (Hh - top - PB); }
    var s = [];

    // 格線與座標
    var ticks = niceTicks(y0, y1, 5);
    ticks.forEach(function (tk) {
      s.push("<line class=\"gridl\" x1=\"" + PL + "\" x2=\"" + (W - PR) + "\" y1=\"" + Y(tk) + "\" y2=\"" + Y(tk) + "\"/>");
      s.push("<text x=\"" + (PL - 8) + "\" y=\"" + (Y(tk) + 4) + "\" text-anchor=\"end\">" + n(tk, 4) + "</text>");
    });
    niceTicks(x0, x1, compact ? 4 : 6).forEach(function (tk) {
      s.push("<text class=\"axis-label\" x=\"" + X(tk) + "\" y=\"" + (Hh - PB + 16) + "\" text-anchor=\"middle\">" + n(tk, 1) + "</text>");
    });
    s.push("<text class=\"axis-label\" x=\"" + (W - PR) + "\" y=\"" + (Hh - 6) + "\" text-anchor=\"end\">第幾根 K 棒 →</text>");

    // 水平價位線：TP1、TP2、失效價（從右肩往右）
    var lvX = X(i.tRS);
    function level(k, cls, p, label) {
      s.push("<g data-k=\"" + k + "\"><line class=\"lvl lvl--" + cls + "\" x1=\"" + lvX + "\" x2=\"" + (W - PR) + "\" y1=\"" + Y(p) + "\" y2=\"" + Y(p) + "\"/>" +
        "<text class=\"lvl-t--" + cls + "\" x=\"" + (W - PR + 6) + "\" y=\"" + (Y(p) + 4) + "\">" + label + " " + n(p, 4) + "</text></g>");
    }
    function offLevel(k, cls, p, label, slot) {
      s.push("<g data-k=\"" + k + "\"><text class=\"lvl-t--" + cls + "\" x=\"" + (W - PR) + "\" y=\"" + (PT + 6 + slot * 16) + "\" text-anchor=\"end\">↑ " + label + " " + n(p, 4) + "</text></g>");
    }
    var slot = 0;
    if (showTp2) level("tp2", "tp2", v.tp2, "TP2" + (v.tp2Estimate ? "*" : "")); else offLevel("tp2", "tp2", v.tp2, "TP2" + (v.tp2Estimate ? "*" : ""), slot++);
    if (showTp1) level("tp1", "tp1", v.tp1, "TP1"); else offLevel("tp1", "tp1", v.tp1, "TP1", slot++);
    level("stop", "stop", v.invalidation, "失效");
    if (slot && !compact) s.push("<text class=\"axis-label\" x=\"" + (W - PR + 6) + "\" y=\"" + (PT + 6 + (slot - 1) * 16) + "\">（超出圖面）</text>");

    // 頸線：N1→N2 實線，往後延伸虛線
    s.push("<g data-k=\"neck\" class=\"neck-g\"><line class=\"neck\" x1=\"" + X(i.tN1) + "\" y1=\"" + Y(i.N1) + "\" x2=\"" + X(i.tN2) + "\" y2=\"" + Y(i.N2) + "\"/>" +
      "<line class=\"neck-ext\" x1=\"" + X(i.tN2) + "\" y1=\"" + Y(i.N2) + "\" x2=\"" + X(tEnd) + "\" y2=\"" + Y(v.neckAt(tEnd)) + "\"/></g>");

    // 頸線中點
    var tm = (i.tN1 + i.tN2) / 2;
    s.push("<g data-k=\"mid\"><path class=\"mid\" d=\"M" + X(tm) + " " + (Y(v.neckMid) - 6) + " l6 6 l-6 6 l-6 -6z\"/>" +
      "<text class=\"note\" x=\"" + X(tm) + "\" y=\"" + (Y(v.neckMid) - 10) + "\" text-anchor=\"middle\">中點 " + n(v.neckMid) + "</text></g>");

    // 頭到頸線的漲幅（垂直線）
    s.push("<g data-k=\"rise\"><line class=\"rise\" x1=\"" + X(i.tH) + "\" x2=\"" + X(i.tH) + "\" y1=\"" + Y(i.H) + "\" y2=\"" + Y(v.neckH) + "\"/>" +
      "<text class=\"note\" x=\"" + (X(i.tH) + 6) + "\" y=\"" + ((Y(i.H) + Y(v.neckH)) / 2) + "\">漲幅 " + pct(v.headRise, 1) + "</text></g>");

    // 左右肩跌幅（頸線高點到肩膀低點）
    s.push("<g data-k=\"shoulder\"><line class=\"drop\" x1=\"" + X(i.tN1) + "\" x2=\"" + X(i.tN1) + "\" y1=\"" + Y(i.N1) + "\" y2=\"" + Y(i.LS) + "\"/>" +
      "<line class=\"drop\" x1=\"" + X(i.tLS) + "\" x2=\"" + X(i.tN1) + "\" y1=\"" + Y(i.LS) + "\" y2=\"" + Y(i.LS) + "\"/>" +
      "<text class=\"note\" x=\"" + (X(i.tN1) + 5) + "\" y=\"" + ((Y(i.N1) + Y(i.LS)) / 2 + 4) + "\">跌 " + pct(v.dropL, 1) + "</text>" +
      "<line class=\"drop\" x1=\"" + X(i.tN2) + "\" x2=\"" + X(i.tN2) + "\" y1=\"" + Y(i.N2) + "\" y2=\"" + Y(i.RS) + "\"/>" +
      "<line class=\"drop\" x1=\"" + X(i.tN2) + "\" x2=\"" + X(i.tRS) + "\" y1=\"" + Y(i.RS) + "\" y2=\"" + Y(i.RS) + "\"/>" +
      "<text class=\"note\" x=\"" + (X(i.tN2) + 5) + "\" y=\"" + ((Y(i.N2) + Y(i.RS)) / 2 + 4) + "\">跌 " + pct(v.dropR, 1) + "</text></g>");

    // 型態折線
    var pts = [[i.tLS, i.LS], [i.tN1, i.N1], [i.tH, i.H], [i.tN2, i.N2], [i.tRS, i.RS]];
    s.push("<g data-k=\"pattern\"><polyline class=\"pat\" points=\"" + pts.map(function (p) { return X(p[0]) + "," + Y(p[1]); }).join(" ") + "\"/>" +
      "<polyline class=\"pat-tail\" points=\"" + X(i.tRS) + "," + Y(i.RS) + " " + X(i.tNow) + "," + Y(i.close) + "\"/></g>");

    // 突破門檻與突破 K 棒
    if (v.hasB) {
      var bx0 = X(Math.min(i.tRS, i.tB)), bx1 = X(tEnd);
      var thr0 = v.neckAt(Math.min(i.tRS, i.tB)) * (1 + v.buffer), thr1 = v.neckAt(tEnd) * (1 + v.buffer);
      var ok = v.broken ? "" : "--no";
      s.push("<g data-k=\"break\"><line class=\"thr\" x1=\"" + bx0 + "\" y1=\"" + Y(thr0) + "\" x2=\"" + bx1 + "\" y2=\"" + Y(thr1) + "\"/>" +
        "<line class=\"brk brk" + ok + "\" x1=\"" + X(i.tB) + "\" x2=\"" + X(i.tB) + "\" y1=\"" + Y(Math.min(v.neckB, i.highB)) + "\" y2=\"" + Y(i.highB) + "\"/>" +
        "<circle class=\"brk-dot brk-dot" + ok + "\" cx=\"" + X(i.tB) + "\" cy=\"" + Y(i.highB) + "\" r=\"4.5\"/>" +
        "<text class=\"note\" x=\"" + X(i.tB) + "\" y=\"" + (Y(Math.max(i.highB, v.threshold)) - 10) + "\" text-anchor=\"middle\">" + (v.broken ? "突破" : "未過門檻") + "</text></g>");
    }

    // 最新收盤
    s.push("<g data-k=\"close\"><circle class=\"close-dot\" cx=\"" + X(i.tNow) + "\" cy=\"" + Y(i.close) + "\" r=\"4\"/>" +
      "<text class=\"note\" x=\"" + (X(i.tNow) + 7) + "\" y=\"" + (Y(i.close) + 14) + "\">收盤 " + n(i.close) + "</text></g>");

    // 五個點
    var names = ["LS", "N1", "H", "N2", "RS"];
    pts.forEach(function (p, k) {
      var high = k === 1 || k === 3;
      s.push("<g data-k=\"pattern\"><circle class=\"dot" + (high ? " dot--high" : "") + "\" cx=\"" + X(p[0]) + "\" cy=\"" + Y(p[1]) + "\" r=\"5\"/>" +
        "<text class=\"lbl\" x=\"" + X(p[0]) + "\" y=\"" + (Y(p[1]) + (high ? -11 : 20)) + "\" text-anchor=\"middle\">" + names[k] + "</text></g>");
    });

    svg.innerHTML = s.join("");
    if (compact) {
      svg.querySelectorAll(".note,.lvl + text").forEach(function (label) { label.remove(); });
      // An off-scale marker still needs a visible target when its card is selected.
      svg.querySelectorAll("g[data-k^='tp'] > text:only-child").forEach(function (label) {
        label.textContent = label.parentNode.dataset.k.toUpperCase() + " ↑";
        label.setAttribute("y", (Number(label.getAttribute("y")) - PT) + 10);
      });
    }
    if (state.pinned) highlight(state.pinned.keys);
  }

  $("chart-zoom").addEventListener("click", function () {
    state.zoom = !state.zoom;
    drawChart(state.res);
    chartScroll.scrollLeft = (chartScroll.scrollWidth - chartScroll.clientWidth) / 2;
  });
  var measuredWidth = 0;
  function measureChart() {
    if (!state.res || measuredWidth === chartScroll.clientWidth) return;
    measuredWidth = chartScroll.clientWidth;
    drawChart(state.res);
  }
  if ("ResizeObserver" in window) new ResizeObserver(measureChart).observe(chartScroll);
  else window.addEventListener("resize", measureChart);

  function niceTicks(a, b, count) {
    var span = b - a; if (!(span > 0)) return [a];
    var step = Math.pow(10, Math.floor(Math.log10(span / count)));
    var err = span / count / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var out = [];
    for (var t = Math.ceil(a / step) * step; t <= b + step * 1e-9 && out.length < count * 2; t += step) out.push(+t.toFixed(10));
    return out;
  }

  function highlight(keys) {
    if (!keys && state.pinned) keys = state.pinned.keys;
    var svg = $("chart");
    var on = keys ? keys.split(" ") : [];
    svg.classList.toggle("dim", on.length > 0);
    Array.prototype.forEach.call(svg.querySelectorAll("[data-k]"), function (el) {
      el.classList.toggle("on", on.indexOf(el.getAttribute("data-k")) >= 0);
    });
    var back = $("chart-return");
    back.hidden = !state.pinned;
    if (state.pinned) back.textContent = "回到 " + state.pinned.id + " " + state.pinned.name;
  }

  // ---------- 結果卡片 ----------
  function kv(label, val, cls) {
    var hide = state.exam && !state.revealed;
    return "<div class=\"kv\"><span>" + label + "</span><b class=\"" + (hide ? "hidden" : (cls || "")) + "\">" + (hide ? "？？" : val) + "</b></div>";
  }
  function formula(html, note) { return "<div class=\"formula\">" + html + (note ? "<small>" + note + "</small>" : "") + "</div>"; }
  function excelTable(keys) {
    var col = curCase().excelCol;
    return "<p>第 54 列會檢查輸入、頭部與頸線。數值有效時才會顯示計算結果。</p>" +
      "<div class=\"table-wrap\"><table class=\"excel\"><thead><tr><th>儲存格</th><th>項目</th><th>Excel 公式</th></tr></thead><tbody>" +
      keys.map(function (k) {
        var x = XL[k];
        var expr = x[2].replace(/\{c\}/g, col);
        if (x[0] >= 28) expr = '=IF(' + col + '$54="有效",' + expr.slice(1) + ',"")';
        return "<tr><td class=\"cell\">驗算!" + col + x[0] + "</td><td>" + x[1] + "</td><td><code>" + esc(expr) + "</code></td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  function R(x) { return "<span class=\"r\">" + x + "</span>"; }

  function cardDefs(v) {
    var i = state.inp, P = Calc.PARAMS;
    return [
      {
        id: "C01", name: "頸線價格", hl: "neck mid",
        vals: kv("斜率（每根）", n(v.slope)) + kv("頭部那根的頸線", px(v.neckH)) + kv("頸線中點", px(v.neckMid)) + kv("最新 K 棒的頸線", px(v.neckNow)),
        body: function () {
          return "<h4>金融概念</h4><p>頸線是兩個反彈高點（N1、N2）連成的壓力線。頸線如果是斜的，不同時間點的頸線價就不一樣，所以要先算出「某一根 K 棒當下的頸線價」，後面的突破、TP1、TP2 都要用到。</p>" +
            "<h4>公式</h4>" + formula("N(t) = N1 + (N2 − N1) × (t − t<sub>N1</sub>) ÷ (t<sub>N2</sub> − t<sub>N1</sub>)") +
            formula("頸線中點 = N((t<sub>N1</sub> + t<sub>N2</sub>) ÷ 2) = (N1 + N2) ÷ 2", "直線在時間中點的值剛好是兩端平均") +
            "<h4>代入本案例</h4>" +
            formula("斜率 = (" + n(i.N2) + " − " + n(i.N1) + ") ÷ (" + n(i.tN2) + " − " + n(i.tN1) + ") = " + R(n(v.slope))) +
            formula("N(" + n(i.tH) + ") = " + n(i.N1) + " + " + neg(v.slope) + " × (" + n(i.tH) + " − " + n(i.tN1) + ") = " + R(px(v.neckH)), "頭部那根") +
            formula("中點 = (" + n(i.N1) + " + " + n(i.N2) + ") ÷ 2 = " + R(px(v.neckMid))) +
            formula("N(" + n(i.tNow) + ") = " + n(i.N1) + " + " + neg(v.slope) + " × (" + n(i.tNow) + " − " + n(i.tN1) + ") = " + R(px(v.neckNow)), "最新 K 棒") +
            "<h4>Excel 對照</h4>" + excelTable(["slope", "neckH", "neckMid", "neckNow"]) +
            "<p class=\"src\">掃描程式：<code>ihs_scanner/neckline.py</code> 的 <code>price_at()</code></p>";
        }
      },
      {
        id: "C02", name: "突破判定", hl: "break close neck",
        vals: kv("突破門檻", v.hasB ? px(v.threshold) : "—") +
          kv("是否突破", v.hasB ? (v.broken ? "是" : "否") : "否（未指定）", v.broken ? "good" : v.hasB ? "bad" : "") +
          kv("收盤與頸線距離", pct(v.distance, 4) + (v.distSigned < 0 ? " 下方" : v.distSigned > 0 ? " 上方" : " 持平")),
        body: function () {
          var sameDisplay = v.hasB && px(v.threshold) === px(i.highB);
          var b = v.hasB
            ? formula("門檻 = N(" + n(i.tB) + ") × (1 + " + n(v.buffer) + ") = " + n(v.neckB) + " × " + n(1 + v.buffer) + " = " + R(px(v.threshold))) +
              formula("最高價 " + i.highB + (v.broken ? " &gt; " : " ≤ ") + "門檻 " + (sameDisplay ? v.threshold : px(v.threshold)) + " → " + R(v.broken ? "已突破" : "不算突破"),
                sameDisplay ? "以未四捨五入的數值判斷，相等仍算未突破" : (v.broken ? "超過門檻 " : "還差 ") + pct(Math.abs(v.breakGap)))
            : "<p>未指定檢查棒，門檻留空，Excel 將突破判定設為 0（否）。TP2 先用最新頸線價估算。</p>";
          return "<h4>金融概念</h4><p>右肩確認後，掃描器會檢查右肩之後每根已收盤 K 棒的<b>最高價（含上影線）</b>。第一根最高價嚴格高於門檻的 K 棒才算突破，等於門檻仍算未突破。4 小時的緩衝為 0.5%，日線與週線為 1%。實驗室只檢查你指定的一根 K 棒。</p>" +
            "<p>還沒突破時，網站用「最新收盤價離頸線多遠」來表示接近程度（後面的突破分也用它）。</p>" +
            "<h4>公式</h4>" + formula("突破門檻 = N(t<sub>B</sub>) × (1 + 緩衝)") + formula("已突破 ⇔ 最高價 &gt; 突破門檻") +
            formula("離頸線距離 = |收盤價 − N(t<sub>最新</sub>)| ÷ N(t<sub>最新</sub>)") +
            "<h4>代入本案例</h4>" + b +
            formula("距離 = |" + n(i.close) + " − " + n(v.neckNow) + "| ÷ " + n(v.neckNow) + " = " + R(pct(v.distance, 4))) +
            "<h4>Excel 對照</h4>" + excelTable(["buffer", "neckB", "threshold", "broken", "distance"]) +
            "<p class=\"src\">掃描程式：<code>ihs_scanner/detector.py</code>（D8 突破緩衝、D36 用最高價判定）</p>";
        }
      },
      {
        id: "C03", name: "TP1 目標價", hl: "tp1 mid stop",
        vals: kv("TP1", px(v.tp1), "good") + kv("頸線中點", px(v.neckMid)) + kv("距頭部低點", pct(v.tp1 / i.H - 1, 1)),
        body: function () {
          return "<h4>金融概念</h4><p>TP1 在<b>對數座標</b>上把頭部低點當 0、頸線中點當 1，延伸到 1.414。這樣能比較不同價格的相對漲幅，例如 100 到 110 和 10 到 11 都是上漲 10%。</p>" +
            "<h4>公式</h4>" + formula("TP1 = H × (頸線中點 ÷ H)<sup>1.414</sup>") +
            formula("等同於 ln(TP1) = ln(H) + 1.414 × [ln(中點) − ln(H)]", "在對數座標上延伸 1.414 倍") +
            "<h4>代入本案例</h4>" +
            formula("TP1 = " + n(i.H) + " × (" + n(v.neckMid) + " ÷ " + n(i.H) + ")<sup>" + P.fibLevel + "</sup> = " + n(i.H) + " × " + n(v.neckMid / i.H, 6) + "<sup>" + P.fibLevel + "</sup> = " + R(px(v.tp1))) +
            "<h4>Excel 對照</h4>" + excelTable(["neckMid", "tp1"]) +
            "<p class=\"src\">掃描程式：<code>ihs_scanner/detector.py</code>（D28，<code>tp1_fib_level = 1.414</code>、<code>tp1_fib_log = True</code>）。$B$21 是參數區的 1.414。</p>";
        }
      },
      {
        id: "C04", name: "TP2 與失效價", hl: "tp2 rise stop",
        vals: kv("頭到頸線漲幅", pct(v.headRise)) + kv("TP2 基準價", px(v.breakLevel)) +
          kv("TP2" + (!hiddenAnswers() && v.tp2Estimate ? "（預估）" : ""), px(v.tp2), "good") + kv("失效價", px(v.invalidation), "bad"),
        body: function () {
          return "<h4>金融概念</h4><p>TP2 把頭部低點到當根頸線的<b>漲幅百分比</b>套用至基準價。未突破時以最新頸線價預估，失效價取頭部低點 H。突破後改用突破當根的頸線價，<b>失效價上移到右肩低點 RS</b>。突破緩衝只用於判斷是否突破，不加在基準價上。</p>" +
            "<h4>公式</h4>" + formula("頭到頸線漲幅 = N(t<sub>H</sub>) ÷ H − 1") +
            formula("TP2 基準價 = IF(已突破, N(t<sub>B</sub>), N(t<sub>最新</sub>))") +
            formula("TP2 = 基準價 × (1 + 頭到頸線漲幅)") + formula("失效價 = IF(已突破, RS, H)") +
            "<h4>代入本案例</h4>" +
            formula("漲幅 = " + n(v.neckH) + " ÷ " + n(i.H) + " − 1 = " + R(pct(v.headRise, 4))) +
            formula("基準價 = N(" + n(v.broken ? i.tB : i.tNow) + ") = " + R(px(v.breakLevel)), v.broken ? "已突破，用突破 K 棒的頸線價" : "還沒突破，先用目前頸線價") +
            formula("TP2 = " + n(v.breakLevel) + " × (1 + " + n(v.headRise, 6) + ") = " + R(px(v.tp2))) +
            (v.hasB && i.tB === i.tNow ? "<p>這次檢查的正是最新一根 K 棒。即使只調整最高價讓突破判定改變，TP2 的基準價和結果也相同。你可以觀察預估標記與失效價的變化。</p>" : "") +
            formula("失效價 = " + (v.broken ? "RS = " + n(i.RS) : "H = " + n(i.H)) + " = " + R(px(v.invalidation)), v.broken ? "已突破，上移到右肩低點" : "還沒突破，用頭部低點") +
            "<h4>Excel 對照</h4>" + excelTable(["headRise", "breakLevel", "tp2", "invalidation"]) +
            "<p class=\"src\">掃描程式：<code>ihs_scanner/detector.py</code>（D23：<code>tp2 = breakout_level × (1 + head_rise)</code>）</p>";
        }
      },
      {
        id: "C05", name: "型態完整度評分", hl: "shoulder rise neck break pattern",
        vals: kv("肩膀 /30", sc(v.sShoulder)) + kv("頭部 /25", sc(v.sHead)) + kv("頸線 /25", sc(v.sNeck)) + kv("突破 /20", sc(v.sBreak)) + kv("總分 /100", sc(v.score), "good"),
        body: function () {
          return "<h4>金融概念</h4><p>型態完整度滿分 100 分，反映雙肩對稱、頭部深度、頸線平緩程度，以及價格突破或接近頸線的情況。各項得分介於 0 和該項滿分之間。<b>分數不代表未來上漲機率。</b></p>" +
            "<h4>① 肩膀分（30）：左右肩跌幅要差不多</h4>" +
            formula("左肩跌幅 = (N1 − LS) ÷ N1 = (" + n(i.N1) + " − " + n(i.LS) + ") ÷ " + n(i.N1) + " = " + R(pct(v.dropL, 4))) +
            formula("右肩跌幅 = (N2 − RS) ÷ N2 = (" + n(i.N2) + " − " + n(i.RS) + ") ÷ " + n(i.N2) + " = " + R(pct(v.dropR, 4))) +
            formula("肩膀分 = 30 × MAX(0, 1 − |" + pct(v.dropL, 4) + " − " + pct(v.dropR, 4) + "| ÷ " + pct(P.maxDropDiff, 0) + ") = " + R(sc(v.sShoulder)), "跌幅差上限 5%") +
            "<h4>② 頭部分（25）：頭要夠突出、夠深</h4>" +
            formula("左段漲幅 = N1 ÷ LS − 1 = " + pct(v.riseL, 4) + "；右段漲幅 = N2 ÷ RS − 1 = " + pct(v.riseR, 4)) +
            (v.riseMax > 0 ? formula("頭突出度 = 頭到頸線漲幅 ÷ MAX(左段, 右段) = " + pct(v.headRise, 4) + " ÷ " + pct(v.riseMax, 4) + " = " + R(n(v.prominence))) :
              formula("兩段漲幅都不大於 0，頭突出度設為 " + R("0"))) +
            formula("頭部分 = 12.5 × MIN(1, MAX(0, (" + n(v.prominence) + " − 1) ÷ 0.5)) + 12.5 × MIN(1, MAX(0, " + pct(v.headRise, 2) + " ÷ 40%))") +
            formula("　　　 = " + sc(v.sHeadProm) + " + " + sc(v.sHeadRise) + " = " + R(sc(v.sHead)), "理想突出度 1.5 倍、理想漲幅 40%") +
            "<h4>③ 頸線分（25）：頸線越平越好</h4>" +
            formula("頭高 = N(t<sub>H</sub>) − H = " + n(v.neckH) + " − " + n(i.H) + " = " + n(v.headHeight)) +
            formula("頸線傾斜度 = |N2 − N1| ÷ 頭高 = " + n(Math.abs(i.N2 - i.N1)) + " ÷ " + n(v.headHeight) + " = " + R(n(v.tilt))) +
            formula("頸線分 = 25 × MAX(0, 1 − " + n(v.tilt) + " ÷ 0.75) = " + R(sc(v.sNeck)), "傾斜度上限 0.75") +
            "<h4>④ 突破分（20）：已突破或離頸線越近越高</h4>" +
            (v.broken ? formula("已突破 → 突破分 = " + R("20"))
              : formula("突破分 = 20 × MAX(0, 1 − " + pct(v.distance, 4) + " ÷ 30%) = " + R(sc(v.sBreak)), "距離 30% 以上就是 0 分")) +
            "<h4>總分</h4>" + formula(n(v.sShoulder, 6) + " + " + n(v.sHead, 6) + " + " + n(v.sNeck, 6) + " + " + n(v.sBreak, 6) + " ≈ " + R(sc(v.score)),
              "先加總完整精度的四個分項，再四捨五入至小數第 2 位") +
            "<h4>Excel 對照</h4>" + excelTable(["dropL", "dropR", "dropDiff", "riseL", "riseR", "prominence", "headHeight", "tilt", "sShoulder", "sHead", "sNeck", "sBreak", "score"]) +
            "<p class=\"src\">掃描程式：<code>ihs_scanner/scoring.py</code> 的 <code>calculate_template_score()</code>。$B$22～$B$26 是參數區（0.05、1.5、0.40、0.75、0.30）。</p>";
        }
      }
    ];
  }

  function renderCards(r) {
    var box = $("rcards");
    if (!r.ok) { box.innerHTML = '<p class="msg msg--err">輸入有誤，修正後就能看到結果。</p>'; return; }
    var defs = cardDefs(r.v);
    var hide = hiddenAnswers();
    $("expand-btn").textContent = defs.every(function (d) { return state.open[d.id]; }) ? "收合全部公式" : "展開全部公式";
    box.innerHTML = defs.map(function (d) {
      var open = state.open[d.id] && !hide;
      var locate = '<button type="button" class="btn btn--ghost rc__locate" aria-label="在圖上查看' + d.name + '">查看圖上標示 ↑</button>' +
        '<button type="button" class="btn btn--ghost rc__overview">回到總覽 ↑</button>';
      return "<article class=\"rc" + (open ? " open" : "") + "\" data-id=\"" + d.id + "\" data-hl=\"" + d.hl + "\">" +
        '<button type="button" class="rc__sum" ' + (hide ? "disabled " : "") + 'aria-controls="body-' + d.id + '" aria-expanded="' + !!open + '"><span><span class="rc__id">' + d.id + '</span><span class="rc__name">' + d.name + '</span></span>' +
        "<span class=\"rc__vals\">" + d.vals + "</span><span class=\"rc__more\">" + (hide ? "揭曉後可看" : open ? "收合公式" : "查看公式") + "</span></button>" +
        '<div class="rc__body" id="body-' + d.id + '">' + (open ? locate + d.body() : "") + "</div></article>";
    }).join("");
  }
  function pinCard(card) {
    return { id: card.dataset.id, name: card.querySelector(".rc__name").textContent, keys: card.dataset.hl };
  }
  function focusCard(id, jump) {
    var b = $("rcards").querySelector('[data-id="' + id + '"] .rc__sum');
    b.focus({ preventScroll: true });
    if (jump) b.scrollIntoView({block: "start"});
  }
  guide.addEventListener("click", function (e) {
    var button = e.target.closest("[data-core]");
    if (!button || hiddenAnswers() || !state.res.ok) return;
    var id = button.dataset.core;
    state.open[id] = true;
    state.pinned = pinCard($("rcards").querySelector('[data-id="' + id + '"]'));
    renderCards(state.res);
    highlight(null);
    focusCard(id, true);
  });
  $("chart-return").addEventListener("click", function () {
    if (state.pinned) focusCard(state.pinned.id, true);
  });
  $("rcards").addEventListener("click", function (e) {
    var card = e.target.closest("article[data-hl]");
    if (!card || hiddenAnswers()) return;
    var id = card.dataset.id;
    if (e.target.closest(".rc__overview")) {
      guide.querySelector('[data-core="' + id + '"]').focus({ preventScroll: true });
      guide.scrollIntoView({block: "start"});
      return;
    }
    if (e.target.closest(".rc__locate")) {
      state.pinned = pinCard(card);
      state.zoom = false;
      drawChart(state.res);
      $("chart-return").focus({preventScroll: true});
      chartScroll.parentNode.scrollIntoView({block: "start"});
      return;
    }
    if (!e.target.closest(".rc__sum")) return;
    state.open[id] = !state.open[id];
    state.pinned = state.open[id] ? pinCard(card) : null;
    renderCards(state.res);
    focusCard(id, false);
    highlight(null);
  });
  $("rcards").addEventListener("mouseover", function (e) { if (!hiddenAnswers()) { var c = e.target.closest(".rc"); highlight(c ? c.getAttribute("data-hl") : null); } });
  $("rcards").addEventListener("mouseleave", function () { highlight(null); });
  $("rcards").addEventListener("focusin", function (e) { var c = e.target.closest(".rc"); highlight(c ? c.getAttribute("data-hl") : null); });
  $("rcards").addEventListener("focusout", function () { highlight(null); });

  $("expand-btn").addEventListener("click", function () {
    if (hiddenAnswers() || !state.res.ok) return;
    var allOpen = Array.from(coreButtons).every(function (button) { return state.open[button.dataset.core]; });
    coreButtons.forEach(function (button) { state.open[button.dataset.core] = !allOpen; });
    state.pinned = null;
    highlight(null);
    renderCards(state.res);
  });

  // ---------- 考試模式 ----------
  $("exam-toggle").addEventListener("change", function (e) {
    state.exam = e.target.checked;
    state.revealed = false;
    state.open = {};
    state.pinned = null;
    state.zoom = false;
    update();
  });
  $("reveal-btn").addEventListener("click", function () {
    state.revealed = true;
    update();
    $("expand-btn").focus({preventScroll: true});
    $("res-title").parentNode.scrollIntoView({block:"start"});
  });

  // ---------- 與網站對照 ----------
  function renderCompare(r) {
    var c = curCase(), sec = $("compare");
    var imported = c.kind === "custom" && c.source;
    if ((!imported && c.kind !== "real") || !r.ok || hiddenAnswers()) {
      sec.hidden = true;
      $("cmp-table").innerHTML = "";
      $("compare-src").textContent = "";
      return;
    }
    sec.hidden = false;
    $("cmp-title").innerHTML = '<span class="step">04</span>' + (imported ? "匯入快照對照" : "歷史快照對照");
    if (imported) {
      $("compare-src").textContent = "以連結中的快照為準，分數容許小數第二位四捨五入。" +
        (state.modified ? "正在比較修改後的參數。" : "") +
        (!r.v.hasB ? "未附突破檢查 K 棒，突破欄沿用未觸發狀態。" : "");
    } else $("compare-src").innerHTML = '2026/12/10 固定教學資料 · ' +
      (state.modified ? "<b>輸入已修改，結果可能與快照不同。</b>" : "快照的分數保留至小數點後兩位。") +
      (c.id === "R1" ? " 歷史檔原記頭部低點 " + n(c.inp.H) + "。對照表依本版規則，以突破後的右肩低點 " + n(c.inp.RS) + " 作為失效價。" : "") +
      "<details><summary>資料來源</summary>" + esc(c.source) + "</details>";
    var v = r.v, s = imported ? c.source.expected : c.site;
    var rows = imported ? [
      ["最新頸線", "neckNow", "p"], ["是否突破", "broken", "b"], ["TP1", "tp1", "p"],
      ["TP2", "tp2", "p"], ["失效價", "invalidation", "p"], ["型態總分", "score", "s"]
    ] : SUMMARY_ROWS;
    var pass = 0;
    var body = rows.map(function (row) {
      var a = v[row[1]], b = s[row[1]], ok, fa, fb;
      if (row[2] === "b") { ok = a === b; fa = a ? "是" : "否"; fb = b ? "是" : "否"; }
      else if (row[2] === "s") { ok = Math.abs(a - b) <= 0.0051; fa = sc(a); fb = sc(b); }
      else { ok = Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)); fa = row[2] === "%" ? pct(a, 4) : px(a); fb = row[2] === "%" ? pct(b, 4) : px(b); }
      if (ok) pass++;
      return "<tr><td>" + row[0] + "</td><td>" + fb + "</td><td>" + fa + "</td><td class=\"" + (ok ? "pass" : "fail") + "\">" + (ok ? "✓ 一致" : "✗ 不一致") + "</td></tr>";
    }).join("");
    $("cmp-table").innerHTML = "<thead><tr><th>項目</th><th>歷史快照</th><th>本次驗算</th><th>結果</th></tr></thead><tbody>" + body + "</tbody>" +
      "<tfoot><tr><td colspan=\"4\" class=\"" + (pass === rows.length ? "" : "fail") + "\">" + pass + " / " + rows.length + " 項一致" + (pass === rows.length ? "，一致率 100%" : "") + "</td></tr></tfoot>";
  }

  // ---------- 蛋餅精靈 ----------
  function renderBuddy(r) {
    var b = $("buddy"), tips = [];
    if (!r.ok) { b.innerHTML = "<p>請查看輸入區的提示，也能按重設按鈕重新練習。</p>"; return; }
    if (state.exam && !state.revealed) { b.innerHTML = "<p>考試模式開著喔！先用 Excel 算算看，算好再按「揭曉答案」對答案。</p>"; return; }
    var v = r.v, i = state.inp;
    if (Math.abs(v.slope) < 1e-12) tips.push("這次頸線是<b>水平</b>的（N1 和 N2 一樣高），所以每一根 K 棒的頸線價都一樣，頸線分也拿滿 25 分。");
    else tips.push("頸線是<b>" + (v.slope > 0 ? "往上斜" : "往下斜") + "</b>的，每過一根 K 棒頸線" + (v.slope > 0 ? "升高 " : "降低 ") + n(Math.abs(v.slope)) + "，所以要先算出「那一根」的頸線價。");
    if (v.hasB && v.broken) tips.push("突破 K 棒最高價 " + n(i.highB) + " 超過門檻 " + px(v.threshold) + "，算<b>已突破</b>，突破分直接 20 分，TP2 用突破那根的頸線價計算。");
    else if (v.hasB && i.highB === v.threshold) tips.push("最高價剛好等於門檻 " + px(v.threshold) + "。必須嚴格高於門檻才算突破，所以這根 K 棒<b>未突破</b>。");
    else if (v.hasB && i.highB > v.neckB) tips.push("最高價已經比頸線高了，但還沒超過「頸線 ×（1＋" + pct(v.buffer, 1) + "）」的門檻，差 " + pct(Math.abs(v.breakGap)) + "，所以<b>不算突破</b>。這就是緩衝的用意！");
    else tips.push((v.hasB ? "最高價未超過門檻。" : "未指定檢查棒，先視為未突破。") + "TP2 以目前頸線價 " + px(v.neckNow) + " 為基準，顯示為<b>預估值</b>。");
    if (v.sShoulder === 0) tips.push("左右肩跌幅差 " + pct(v.dropDiff) + "，達到或超過上限 5%，肩膀分為<b>0 分</b>。");
    else if (v.sHeadProm < 12.5 || v.sHeadRise < 12.5) tips.push("頭部分沒拿滿：" + (v.sHeadRise < 12.5 ? "頭到頸線漲幅 " + pct(v.headRise) + " 還不到理想的 40%" : "頭突出度 " + n(v.prominence, 2) + " 倍還不到理想的 1.5 倍") + "。");
    if (curCase().kind === "real" && !state.modified) tips.push("上方的表格列出 12 個數值和歷史快照的比對結果。");
    b.innerHTML = tips.slice(0, 3).map(function (t) { return "<p>🌽 " + t + "</p>"; }).join("");
  }

  // ---------- 深淺色 ----------
  $("theme-btn").addEventListener("click", function () {
    var t = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    try { // 寫回掃描頁的設定，兩邊主題一致
      var st = JSON.parse(localStorage.getItem("ihs.settings.v1") || "{}") || {};
      st.theme = t; localStorage.setItem("ihs.settings.v1", JSON.stringify(st));
    } catch (e) {}
  });

  function loadFile(hash, resume) {
    selectCase(workspace.resolve(hash), true, resume);
  }
  function fromLocation() {
    selectCase(workspace.resolve(location.hash.slice(1)), false);
  }
  window.addEventListener("hashchange", fromLocation);
  fromLocation();
})();
