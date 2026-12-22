/* 建立信任：過去同類成績、白話解說、星等拆解、相似歷史案例。
   只讀 scan.json / triangles.json 的一筆資料和 track_record.json，不改任何資料。
   app.js 透過 h（格式化工具）呼叫這裡，這裡不碰 app.js 的狀態。 */
(function () {
  "use strict";
  var MIN_N = 10; // 樣本少於這個數就不算比例（和歷史觀察紀錄頁一致）
  var RESULT = { tp2: "達 TP2", tp1: "達 TP1", failed: "失效", expired: "過期" };
  // 三角形在紀錄裡的 tp1／tp2 是保守目標和目標價
  var RESULT_TRI = { tp2: "達目標價", tp1: "達保守目標", failed: "失效", expired: "過期" };

  function stat(rec, kind, tf) {
    var list = rec && rec.summary && rec.summary.live;
    return list ? list.find(function (s) { return s.kind === kind && s.timeframe === tf; }) || null : null;
  }
  function rate(x) { return Math.round(x * 100) + "%"; }
  // 綠色要「達標率過半」而且「平均報酬不是負的」，避免達標率高但平均虧錢時看起來很好
  function tone(s) {
    var ret = typeof s.avg_return === "number" ? s.avg_return : 0;
    return s.tp1_rate >= 0.5 && ret >= 0 ? "good" : s.tp1_rate < 0.35 || ret < -0.03 ? "weak" : "mid";
  }

  // 清單上的小標籤：同類型態（市場＋型態＋週期）突破後達到 TP1 的比例
  function badge(r, kind, rec, h) {
    if (kind === "triangle" && r.status === "breakout_down") return ""; // 只追蹤向上突破
    if (r.status === "stale") return "";
    var s = stat(rec, kind, r.timeframe);
    if (!s || s.n < MIN_N || typeof s.tp1_rate !== "number") return "";
    var goal = kind === "triangle" ? "保守目標" : "TP1";
    return "<span class=\"trb trb--" + tone(s) + "\" title=\"" + h.esc("同類型態（" + h.tf(r.timeframe) +
      "）過去突破後 " + s.n + " 筆中，" + s.tp1 + " 筆達到" + goal + "。是過去的統計，不代表這一檔。") + "\">同類達標 " +
      rate(s.tp1_rate) + "</span>";
  }

  // 詳情頁看得見的一行：過去同類成績
  function recStrip(r, kind, rec, h) {
    if (kind === "triangle" && r.status === "breakout_down") {
      return "<p class=\"trs trs--na\">網站只追蹤<b>向上突破</b>的三角形，向下突破沒有過去成績可以參考。</p>";
    }
    var s = stat(rec, kind, r.timeframe);
    var who = h.market(r) + "・" + (kind === "triangle" ? "收斂三角" : "頭肩底") + "・" + h.tf(r.timeframe);
    var goal = kind === "triangle" ? "保守目標" : "TP1";
    if (!s) return "";
    if (s.n < MIN_N || typeof s.tp1_rate !== "number") {
      return "<p class=\"trs trs--na\"><span class=\"trs__k\">過去同類成績</span>" + h.esc(who) + " 目前只有 " + s.n +
        " 筆結束的紀錄，樣本太少，先不算比例。</p>";
    }
    var ret = typeof s.avg_return === "number" ? s.avg_return : null;
    return "<div class=\"trs trs--" + tone(s) + "\"><span class=\"trs__k\">過去同類成績" + h.tip("rec") + "</span>" +
      "<span class=\"trs__who\">" + h.esc(who) + "，突破後已結束 " + s.n + " 筆</span>" +
      "<span class=\"trs__bar\" aria-hidden=\"true\"><i style=\"width:" + Math.round(s.tp1_rate * 100) + "%\"></i></span>" +
      "<span class=\"trs__v\"><b>" + rate(s.tp1_rate) + "</b> 達到" + (goal === "TP1" ? " TP1" : goal) +
      (ret === null ? "" : "<span class=\"trs__sep\">｜</span>平均每筆 <b class=\"" + (ret > 0 ? "up" : ret < 0 ? "down" : "") + "\">" +
        h.signedPct(ret) + "</b>") + "</span>" +
      "<span class=\"trs__note\">這是同一類型態過去的統計，不代表這一檔的結果。</span></div>";
  }

  /* ---------- 白話解說：現在怎樣、接下來看哪裡、什麼時候不成立 ---------- */
  // 價位在上方：還差多少；已經越過：已在上方多少。往下看的線（支撐線）反過來。
  function gapUp(p, c, h) { return c < p ? "還差 " + h.pct(p / c - 1) : "已在上方 " + h.pct(c / p - 1); }
  function gapDown(p, c, h) { return c > p ? "再跌 " + h.pct(1 - p / c) : "已在下方 " + h.pct(1 - c / p); }
  function story(r, kind, h) {
    var lines = kind === "triangle" ? storyTri(r, h) : storyIhs(r, h);
    if (!lines) return "";
    var keys = ["現在", "接下來看", "不成立"];
    return "<ul class=\"story\" aria-label=\"白話解說\">" + lines.map(function (t, i) {
      return t ? "<li><span class=\"story__k story__k--" + i + "\">" + keys[i] + "</span><span>" + t + "</span></li>" : "";
    }).join("") + "</ul>";
  }
  function storyIhs(r, h) {
    if (!h.breakRule) return null;
    var c = r.current_close, P = function (p) { return "<b>" + h.esc(h.price(p, c)) + "</b>"; };
    var gap = function (p) { return h.esc(gapUp(p, c, h)); };
    var neck = r.current_neckline_price, inv = r.invalidation_price;
    var stop = r.stop_raised
      ? "突破後失效價已上移。收盤跌破右肩低點 " + P(inv) + "，這個頭肩底就不成立。"
      : "收盤跌破頭部低點 " + P(inv) + "，這個頭肩底就不成立。確認突破後失效價會上移到右肩低點。";
    var dist = h.esc(h.dist(r));
    var rule = h.breakRule(r);
    var cross = "右肩之後已收盤 K 棒的" + rule.label + "須高於當根頸線加 " + rule.buffer +
      " 的門檻（目前約 " + P(rule.threshold) + "），相等不算突破。";
    if (r.status === "forming") return [
      "左肩和頭都出現了，右肩還在形成（暫定在 " + P(r.RS_price) + "，還可能再變）。收盤 " + P(c) + "。",
      r.breakout_detected ? "已有 K 棒的" + rule.label + "超過當根門檻，但右肩未確認，仍處於形成中。" : "先等右肩確認。" + cross,
      stop];
    if (r.status === "watchlist") return [
      "五個轉折點都已確認，尚未突破。收盤 " + P(c) + "，" + dist + "。",
      cross,
      stop];
    if (r.status === "confirmed") {
      var when = h.bar(r.breakout_time, r.timeframe);
      if (r.neckline_side === "below") return [
        h.esc(when) + " 的" + rule.label + "曾超過突破門檻。最新收盤 " + P(c) + "，" + dist + "。",
        "目前頸線約 " + P(neck) + "。突破看當時的" + rule.label + "，現在的位置則看最新收盤價。",
        stop];
      var next = c >= r.tp2 ? "已經超過 TP2 " + P(r.tp2) + "，型態的兩個目標都走完了，追高要更小心。"
        : c >= r.tp1 ? "已碰到 TP1，下一個參考目標是 TP2 " + P(r.tp2) + "（" + gap(r.tp2) + "）。"
        : "第一個參考目標是 TP1 " + P(r.tp1) + "（" + gap(r.tp1) + "）。";
      return [
        h.esc(when) + " 的" + rule.label + "超過突破門檻。最新收盤 " + P(c) + "，" + dist + "。",
        next,
        stop];
    }
    return [
      r.stale_reason === "runaway" ? "突破後已經漲很多，超過網站追蹤的範圍。"
        : r.stale_reason === "failed_breakout" ? "突破後又跌回頸線下方太多，視為突破失敗。" : "型態已經過期。",
      "這個型態只供回顧，網站不再更新它的狀態。", ""];
  }
  function storyTri(r, h) {
    var c = r.current_close, P = function (p) { return "<b>" + h.esc(h.price(p, c)) + "</b>"; };
    var gap = function (p) { return h.esc(gapUp(p, c, h)); };
    var gapD = function (p) { return h.esc(gapDown(p, c, h)); };
    var inv = r.invalidation_price;
    if (r.status === "forming") return [
      "價格還在兩條線之間越擠越緊，已走到頂點的 " + h.esc(h.pct(r.apex_progress, 0)) + "。收盤 " + P(c) + "。",
      "收盤站上阻力線約 " + P(r.current_resistance) + "（" + gap(r.current_resistance) + "）算向上突破；" +
        "跌破支撐線約 " + P(r.current_support) + "（" + gapD(r.current_support) + "）算向下突破。",
      "一路走到頂點都沒有突破，型態就過期。"];
    if (r.status === "breakout_up") {
      var reached = c >= r.target_conservative;
      return [
        h.esc(h.bar(r.breakout_time, r.timeframe)) + " 收盤站上阻力線，向上突破。現在收盤 " + P(c) + "。",
        reached ? "已碰到保守目標，下一個參考是目標價 " + P(r.target) + "（" + gap(r.target) + "）。"
          : "第一個參考是保守目標 " + P(r.target_conservative) + "（" + gap(r.target_conservative) + "）。",
        "收盤跌破 " + P(inv) + "（型態裡最後一個低點），突破就不成立。"];
    }
    if (r.status === "breakout_down") return [
      h.esc(h.bar(r.breakout_time, r.timeframe)) + " 跌破支撐線，向下突破，價格偏弱。收盤 " + P(c) + "。",
      "這是<b>偏空</b>的訊號，不是進場點；網站只追蹤向上突破的結果。",
      "收盤站回 " + P(inv) + " 之上，向下突破就不成立。"];
    return [
      r.stale_reason === "apex" ? "走到頂點都沒有突破，型態已過期。"
        : r.stale_reason === "failed_breakout" ? "突破後又跌回三角形裡，視為突破失敗。" : "突破已經很久，型態已過期。",
      "這個型態只供回顧，網站不再更新它的狀態。", ""];
  }

  /* ---------- 星等怎麼來的 ---------- */
  var IHS_PARTS = [["shoulder_score", "左右肩對稱", 30], ["head_depth_score", "頭部深度", 25],
    ["neckline_score", "頸線平緩", 25], ["breakout_score", "突破／接近頸線", 20]];
  var TRI_PARTS = [["touch_score", "觸碰次數", 20], ["fit_score", "貼線程度", 15], ["convergence_score", "收斂程度", 20],
    ["fill_score", "型態填滿", 15], ["breakout_score", "突破／接近突破", 20], ["clarity_score", "類型明確", 10]];
  function scoreHtml(r, kind, h, barsOnly) {
    var parts = (kind === "triangle" ? TRI_PARTS : IHS_PARTS).filter(function (p) { return typeof r[p[0]] === "number"; });
    var total = kind === "triangle" ? r.score : r.pattern_score;
    if (!parts.length || typeof total !== "number") return "";
    var ranked = parts.map(function (p) { return { k: p[0], name: p[1], v: r[p[0]], max: p[2], f: r[p[0]] / p[2] }; });
    var best = ranked.reduce(function (a, b) { return b.f > a.f ? b : a; });
    var worst = ranked.reduce(function (a, b) { return b.f < a.f ? b : a; });
    var broke = kind === "triangle" ? r.status === "breakout_up" || r.status === "breakout_down" : r.breakout_detected;
    var why = worst.k === "breakout_score" && !broke ? "（還沒突破，這項分數低是正常的）" : "";
    var bars = "<div class=\"why__bars\">" + ranked.map(function (p) {
        var cls = p === best ? " why__i--best" : p === worst ? " why__i--worst" : "";
        return "<div class=\"why__i" + cls + "\"><span class=\"why__n\">" + h.esc(p.name) + "</span>" +
          "<span class=\"why__t\" aria-hidden=\"true\"><i style=\"width:" + Math.max(0, Math.min(100, p.f * 100)).toFixed(2) + "%\"></i></span>" +
          "<span class=\"why__v\">" + p.v.toFixed(barsOnly ? 2 : 1) + " / " + p.max + "</span></div>";
      }).join("") + "</div>";
    if (barsOnly) return bars + (best === worst ? "" :
      '<p class="why__say">得分比例最高的是<b>' + h.esc(best.name) + '</b>，最低的是<b>' + h.esc(worst.name) + '</b>' + why + '。</p>');
    return "<section class=\"why\"><h3>星等怎麼來的<span class=\"checks-sum\">" + h.stars(total) + "分數 " + total.toFixed(1) + " / 100</span></h3>" + bars +
      "<p class=\"why__say\">最加分：<b>" + h.esc(best.name) + "</b>；最扣分：<b>" + h.esc(worst.name) + "</b>" + why + "。</p>" +
      "<p class=\"note\">星等只代表「形狀標不標準」。網站的回測發現，分數高低和之後的漲跌沒有明顯關係，" +
      "所以請把它當成看圖的參考，不要當成成功機率。</p></section>";
  }

  /* ---------- 過去相似的型態 ---------- */
  function similar(r, kind, rec, h) {
    if (!rec || !Array.isArray(rec.items)) return "";
    var tf = r.timeframe, score = kind === "triangle" ? r.score : r.pattern_score;
    var pool = rec.items.filter(function (it) {
      return it.kind === kind && !it.retro && !it.anomaly && RESULT[it.status] && it.pattern_id !== r.pattern_id;
    });
    var same = pool.filter(function (it) { return it.timeframe === tf; });
    var useSame = same.length >= 3, list = useSame ? same : pool;
    if (!list.length) return "";
    // 分數最接近的成功例和失敗例各一筆，再補一筆最接近的：只挑成功例會讓人誤以為每次都會成功
    var near = list.slice().sort(function (a, b) {
      return (Math.abs(a.score - score) - Math.abs(b.score - score)) || (Date.parse(b.result_time) - Date.parse(a.result_time));
    });
    var pick = [], add = function (it) { if (it && pick.indexOf(it) < 0 && pick.length < 3) pick.push(it); };
    add(near.find(function (it) { return it.had_tp1 || it.status === "tp1" || it.status === "tp2"; }));
    add(near.find(function (it) { return !it.had_tp1 && (it.status === "failed" || it.status === "expired"); }));
    near.forEach(add);
    pick.sort(function (a, b) { return near.indexOf(a) - near.indexOf(b); });
    var count = { tp2: 0, tp1: 0, failed: 0, expired: 0 };
    list.forEach(function (it) { count[it.status]++; });
    var label = kind === "triangle" ? "收斂三角" : "頭肩底", names = kind === "triangle" ? RESULT_TRI : RESULT;
    return "<section class=\"sim\"><h3>過去相似的型態<span class=\"checks-sum\">" + h.esc(useSame ? h.tf(tf) : "不分週期") +
      "・分數相近的成功與失敗例</span></h3><ol class=\"sim__list\">" + pick.map(function (it) {
        var res = it.status === "failed" && it.had_tp1 ? "先" + names.tp1 + "，後失效" : names[it.status];
        var ret = typeof it["return"] === "number" ? it["return"] : null;
        return "<li class=\"sim__i\"><a href=\"" + h.esc(h.tv(it)) + "\" target=\"_blank\" rel=\"noopener\" class=\"sim__a\">" +
          "<span class=\"sim__name\"><b>" + h.esc(it.symbol.replace(/USDT$/, "")) + "</b> " + h.esc(it.name || "") +
          "<small>" + h.esc(h.tf(it.timeframe)) + "・" + h.esc(h.day(it.breakout_time)) + "突破・分數 " + it.score.toFixed(0) + "</small></span>" +
          "<span class=\"sim__res sim__res--" + it.status + (it.had_tp1 ? " sim__res--hit" : "") + "\">" + h.esc(res) + "</span>" +
          "<span class=\"sim__ret " + (ret > 0 ? "up" : ret < 0 ? "down" : "") + "\">" + (ret === null ? "—" : h.esc(h.signedPct(ret))) +
          "<small>" + (typeof it.days === "number" ? Math.max(1, Math.round(it.days)) + " 天" : "") + "</small></span></a></li>";
      }).join("") + "</ol>" +
      "<p class=\"sim__sum\">" + h.esc(h.market(r) + label + (useSame ? "・" + h.tf(tf) : "")) + " 已結束 " + list.length + " 筆：" +
      names.tp2 + " " + count.tp2 + "、" + names.tp1 + " " + count.tp1 + "、失效 " + count.failed + (count.expired ? "、過期 " + count.expired : "") +
      "。<a href=\"" + h.esc(h.recordUrl(r)) + "\">看全部歷史觀察紀錄 ›</a></p>" +
      "<p class=\"note\">報酬以突破價為起點、到結果出現那天為止，沒有扣手續費。點名稱會在 TradingView 開啟那一檔。</p></section>";
  }

  window.YumiTrust = { stat: stat, badge: badge, recStrip: recStrip, story: story, scoreHtml: scoreHtml, similar: similar };
})();
