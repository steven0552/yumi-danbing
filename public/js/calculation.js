/* 頭肩底詳情。沿用實驗室參數和掃描列的原始數值，顯示時才捨入。 */
(function () {
  "use strict";
  if (!window.LabCalc) return;
  const params = window.LabCalc.PARAMS;

  // 小額幣種保留足夠有效位數，避免把低於 0.0001 的價位顯示成零。
  function price(v) {
    if (!Number.isFinite(v)) return "—";
    const digits = v ? Math.max(4, Math.min(15, 5 - Math.floor(Math.log10(Math.abs(v))))) : 4;
    return String(+v.toFixed(digits));
  }
  function rule(r) {
    const rate = params.buffer[r.timeframe];
    return {
      label: r.breakout_basis === "close" ? "收盤價" : "最高價（含影線）",
      buffer: rate * 100 + "%",
      threshold: r.breakout_level * (1 + rate)
    };
  }
  function step(id, name, result, body) {
    return `<li class="calc-step" id="calc-${id}" tabindex="-1">
      <h4><span class="calc-code">${id}</span>${name}<strong>${result}</strong></h4>
      ${body}</li>`;
  }
  function render(r, h, levels, scoreBars) {
    const br = rule(r), detected = r.breakout_detected, forming = r.rs_provisional;
    const base = price(r.breakout_level), head = price(r.H_price), mid = price(r.neckline_mid);
    const status = forming ? "右肩形成中" : detected ? "已突破" : "未突破";
    const when = detected ? h.esc(h.bar(r.breakout_time, r.timeframe)) : "最新一根";
    const high = detected
      ? `${when} 的${br.label} ${price(r.breakout_price)} 已超過門檻。`
      : "";
    const step1 = step("C01", "頸線價格", price(r.current_neckline_price),
      `<p>連接兩個反彈高點，按交易 K 棒根數延伸到最新一根。</p>
      <p class="calc-math">頸線中點 ＝（${price(r.N1_price)} ＋ ${price(r.N2_price)}）÷ 2 ≈ ${mid}</p>
      <p id="calc-line">目前頸線 ＝ 第一高點 ＋ 每根斜率 × 從第一高點起經過的根數。</p>`);
    const step2 = step("C02", "突破判定", status,
      `<p>已收盤 K 棒的${br.label}須超過當根門檻。剛好相等仍未突破。</p>
      <p class="calc-math">${detected ? "檢查當根" : "目前"}門檻 ＝ ${base} ×（1 ＋ ${br.buffer}）≈ ${price(br.threshold)}</p>
      <p id="calc-high">${high}</p>
      <p>${forming ? "右肩未確認，型態仍屬形成中。" : ""}最新收盤 ${price(r.current_close)}，${h.esc(h.dist(r))}。</p>`);
    const step3 = step("C03", "TP1 目標價", price(r.tp1),
      `<p>把頸線中點與頭部低點的比值取 ${params.fibLevel} 次方，再乘回頭部低點。</p>
      <p class="calc-math">${head} ×（${mid} ÷ ${head}）<sup>${params.fibLevel}</sup> ≈ ${price(r.tp1)}</p>`);
    const rise = h.pct(r.head_rise_pct, 3);
    const step4 = step("C04", "TP2 與失效價", price(r.tp2) + (r.stop_raised ? "" : "（預估）"),
      `<p>頭部到當時頸線的漲幅約為 ${price(r.H_price + r.head_height)} ÷ ${head} − 1 ≈ ${rise}。以${detected ? "通過門檻當根的" : "目前"}頸線為基準。</p>
      <p class="calc-math">${base} ×（1 ＋ ${rise}）≈ ${price(r.tp2)}</p>
      <p>失效價${r.stop_raised ? "由頭部低點 " + head + " 上移至右肩低點" : "暫用頭部低點"} <b>${price(r.invalidation_price)}</b>。</p>`);
    const step5 = step("C05", "型態完整度評分", r.pattern_score.toFixed(2) + " / 100",
      `<div class="calc-grade"><div>${scoreBars}</div><div>
      <p>總分 ＝ 左右肩對稱 ＋ 頭部深度 ＋ 頸線平緩 ＋ 突破或接近頸線。四項先加總再四捨五入。</p>
      <p class="calc-math">左右肩跌幅相差 ${h.pct(r.shoulder_drop_diff, 3)}，對稱分 ＝ 30 × max(0, 1 − ${h.pct(r.shoulder_drop_diff, 3)} ÷ ${params.maxDropDiff * 100}%) ≈ ${r.shoulder_score.toFixed(2)} 分。</p>
      <p>每 20 分一顆星，四捨五入到半星，最低半星、最高五星。</p></div></div>`);
    return `<section class="calculation" aria-labelledby="calc-title">
      <div class="calc-top">
        <div><h3 id="calc-title">計算說明</h3>
          <p>兩個反彈高點連成頸線。右肩確認後，若已收盤 K 棒的${br.label}高於當根頸線加 ${br.buffer} 的門檻，就算突破。頭部低點和頸線用來推算 TP1、TP2。突破後失效價由頭部低點上移到右肩低點。</p>
          <p>完整度按雙肩對稱、頭部深度、頸線斜度和突破情況評分，滿分 100 分，分數不代表上漲機率。</p>
        </div>${levels}
      </div>
      <div class="calc-actions"><a id="calc-verify" href="lab/">進入驗算實驗室 →</a></div>
      <details id="calc-steps">
        <summary>五大核心計算<span>公式與數值代入</span></summary>
        <ol class="calc-list">${step1}${step2}${step3}${step4}${step5}</ol>
        <p class="note">畫面數值已四捨五入，門檻判斷與計算均使用完整精度。${forming ? "右肩確認後才可將這張圖帶入驗算。" : ""}</p>
      </details>
    </section>`;
  }

  // 只用同一張圖的成交 K 棒位置計算間距，避免台股休市日或舊快照造成偏差。
  function attach(r, chart, link) {
    const line = document.getElementById("calc-line");
    if (!line || chart.pattern_id !== r.pattern_id || chart.timeframe !== r.timeframe) return;
    const bars = chart.bars, at = t => bars.findIndex(b => b[0] === Date.parse(t) / 1000);
    const now = at(r.as_of_time), n1 = at(r.N1_time), n2 = at(r.N2_time);
    if (n1 < 0 || n1 >= n2 || n2 >= now || now !== bars.length - 1 || bars[now][4] !== r.current_close ||
        bars[n1][2] !== r.N1_price || bars[n2][2] !== r.N2_price) return;
    const slope = (r.N2_price - r.N1_price) / (n2 - n1);
    line.textContent = "每根斜率 ＝（" + price(r.N2_price) + " − " + price(r.N1_price) + "）÷ " +
      (n2 - n1) + " ≈ " + price(slope) + "。目前頸線 ＝ " + price(r.N1_price) + " ＋（" +
      price(slope) + "）× " + (now - n1) + " ≈ " + price(r.current_neckline_price) + "。";
    const rs = at(r.RS_time);
    if (!r.breakout_detected && rs >= 0 && rs < now) {
      const br = rule(r), value = bars[now][r.breakout_basis === "close" ? 4 : 2];
      document.getElementById("calc-high").textContent = "最新一根的" + br.label + "為 " + price(value) +
        (value > br.threshold ? "，高於門檻。" : "，未超過門檻。");
    }
    if (link) {
      const verify = document.getElementById("calc-verify");
      verify.href = link;
      verify.textContent = "驗算這張圖 →";
    }
  }
  window.YumiCalculation = { rule, render, attach };
})();
