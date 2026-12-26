/* Keep each paste in memory, separate from editable case inputs. */
(function () {
  "use strict";
  const core = window.LabDiffCore;
  if (!core || !window.HTMLDialogElement) return;

  const status = {
    ok: ["一致", ""],
    blank: ["空白格", "網頁這格有值。請檢查複製時有沒有漏掉一格，數字 0 也要保留。"],
    extra: ["應留空", "這項是選填資料。網頁這格留空，請確認本次使用的檢查點。"],
    space: ["多了空格", "除去前後空白後內容相同。可以清除 Excel 儲存格裡的多餘空格。"],
    format: ["格式不同", "換算後的數值相同。請檢查全形字元、千分位、百分比或週期寫法。"],
    invalid: ["格式無法辨識", "請貼入儲存格顯示的值，檢查符號和小數點。這裡不會執行公式。"],
    percent: ["可能缺少 %", "這格使用百分比。請檢查 Excel 的百分比格式和小數位。"],
    rounded: ["可能是四捨五入", "增加 Excel 顯示的小數位，再複製一次確認。"],
    different: ["數值不同", "請先比對同一案例的輸入參數，再檢查這格公式引用的儲存格。"]
  };
  function create(meta) {
    const el = id => document.getElementById("diff-" + id);
    const dialog = el("dialog"), input = el("input"), range = el("range"), output = el("output");
    const breakdown = el("breakdown");
    const drafts = new Map();
    let groups = [], custom, key, current, opener, result, firstVisit = true;
    const draft = () => drafts.get(key + ":" + range.value);
    const resetResult = () => {
      result = null;
      output.hidden = true;
      el("first").replaceChildren();
      el("status").textContent = "";
      breakdown.open = false;
      breakdown.querySelector("ol").replaceChildren();
      input.removeAttribute("aria-invalid");
      el("error").hidden = true;
      el("error").textContent = "";
    };
    function update(c, index, inp, r, hidden, modified) {
      const active = r.ok && !hidden;
      el("open").hidden = el("again").hidden = !active;
      if (dialog.open) dialog.close();
      resetResult();
      input.value = "";
      groups = [];
      current = null;
      if (!active) return;
      key = c.id;
      custom = c.kind === "custom";
      groups = core.ranges(meta, c, index, inp, r.v);
      const title = c.kind === "real" ? "歷史快照 " + c.id : c.tab;
      el("case").textContent = title + (modified ? " · 已修改參數" : " · Excel 教學驗算表");
      const options = groups.map(g => new Option(g.title + "　" + g.address + "（" + g.cells.length + " 格）", g.id));
      range.replaceChildren(...options);
      if (firstVisit && new URLSearchParams(location.search).get("diff") === "1") {
        requestAnimationFrame(() => { if (groups.length && !dialog.open) open(el("open")); });
      }
      firstVisit = false;
    }
    function selectRange() {
      current = groups.find(g => g.id === range.value);
      const id = key + ":" + range.value;
      if (!drafts.has(id)) drafts.set(id,{text:"", original:null, example:false});
      input.value = draft().text;
      el("hint").textContent = "請貼單欄或一橫列，保留空白格，不含標題。" +
        (custom ? "自訂案例請先確認 G 欄與網頁使用相同參數。" : "");
      input.placeholder = "從 Excel 貼到這裡，或點「載入範例」";
      refresh();
    }
    function refresh() {
      resetResult();
      const d = draft();
      const n = current.cells.length;
      const parsed = core.split(input.value,n);
      el("count").textContent = d.example ? "練習範例 · " + n + " 格" :
        parsed.error ? "需要 " + n + " 格" : "已貼上 " + n + " 格";
      el("restore").hidden = d.original === null || d.original === input.value;
      el("example").hidden = input.value !== "" || !el("restore").hidden;
      el("clear").hidden = !el("example").hidden;
      el("run").textContent = "開始比對";
    }
    function open(source) {
      if (!groups.length) return;
      opener = source;
      selectRange();
      dialog.showModal();
      dialog.scrollTop = 0;
    }
    el("open").onclick = el("again").onclick = e => open(e.currentTarget);
    el("close").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      if (opener && !opener.hidden) opener.focus({preventScroll:true});
      input.value = "";
      resetResult();
    });
    range.onchange = () => {
      selectRange();
      dialog.scrollTop = 0;
    };
    input.addEventListener("input", () => {
      draft().text = input.value;
      draft().example = false;
      refresh();
    });
    el("clear").onclick = () => {
      Object.assign(draft(),{text:"", original:null, example:false});
      input.value = "";
      refresh();
      input.focus();
    };
    el("restore").onclick = () => {
      input.value = draft().text = draft().original;
      draft().example = false;
      refresh();
      run();
    };
    el("example").onclick = () => {
      // Generate one deliberate discrepancy for this case, never touching the form.
      const values = current.cells.map(c=>c.text);
      const idx = current.cells.findIndex(c=>c.row === 36);
      if (idx !== -1) {
        const c = current.cells[idx];
        const shortened = new Intl.NumberFormat("en-US",{useGrouping:false, minimumFractionDigits:3, maximumFractionDigits:3}).format(c.value);
        values[idx] = Number(shortened) === Number(c.text) ? " " + c.text : shortened;
      } else {
        const price = current.cells.findIndex(c=>c.row === 7);
        values[price] = " " + values[price];
      }
      input.value = draft().text = values.join("\n");
      draft().example = true;
      refresh();
      run();
    };
    function node(parent, tag, text, cls) {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      parent.appendChild(n);
      return n;
    }
    function display(s) {
      if (s === "") return "（空白）";
      return s.replace(/^\s+|\s+$/g, m=>"␣".repeat(Math.min(m.length,5)));
    }
    function revealLine(c) {
      if (result.separator === "\n") {
        input.scrollTop = Math.max(0,(c.index-1) * parseFloat(getComputedStyle(input).lineHeight));
      }
    }
    function showMismatch(c) {
      revealLine(c);
      const box = node(el("first"), "div", null, "diff-focus");
      const head = node(box, "div", null, "diff-row");
      node(head,"b",c.ref + " · " + c.label);
      node(head,"span",status[c.kind][0],"diff-tag");
      const vals = node(box,"div",null,"diff-vals");
      [[draft().example ? "範例值" : "貼上的值",display(c.input)],["網頁值",display(c.text)]].forEach(pair=>{
        const cell = node(vals,"div");
        node(cell,"small",pair[0]);
        node(cell,"strong",pair[1]);
      });
      let why = status[c.kind][1];
      if (c.kind === "different" && c.row <= 19) why = "這格和畫面上的輸入不同，請核對案例、週期及輸入數字。";
      if (c.kind === "rounded") why += " 原值約 " + Number((c.value * (c.percent ? 100 : 1)).toPrecision(10)) + (c.percent ? "%" : "") + "。";
      if (c.source) why += " 對應公式在 " + c.source + "。";
      node(box,"p",why);
      const controls = node(box, "div", null, "diff-row");
      const edit = node(controls,"button","選取這一格","btn btn--ghost");
      edit.type = "button";
      edit.onclick = () => {
        const offset = result.entries.slice(0,c.index).reduce((n,s)=>n+s.length+1,0);
        input.focus({preventScroll:true});
        input.setSelectionRange(offset,offset+c.input.length);
        revealLine(c);
        input.scrollIntoView({block:"center"});
      };
      const fix = node(controls,"button","用網頁值試算","btn");
      fix.type = "button";
      fix.id = "diff-try";
      fix.onclick = () => {
        const values = result.entries.slice();
        values[c.index] = c.text;
        draft().text = input.value = values.join(result.separator) + result.suffix;
        draft().example = false;
        run();
      };
      node(box,"small","只調整上方草稿，可按「還原原文」復原。");
    }
    function run() {
      resetResult();
      const d = draft();
      result = core.compare(input.value,current);
      if (result.error) {
        input.setAttribute("aria-invalid","true");
        el("error").hidden = false;
        el("error").textContent = result.error;
        el("error").scrollIntoView({block:"nearest"});
        return;
      }
      if (d.original === null) d.original = input.value;
      el("restore").hidden = d.original === input.value;
      el("run").textContent = "重新比對";
      el("count").textContent = d.example ? "練習範例" : d.original !== input.value ? "比對草稿" : "已貼上 " + result.cells.length + " 格";
      output.hidden = false;
      const n = result.cells.length, issues = result.differences.length;
      el("status").textContent = issues ? "共 " + issues + " 處差異，先看第 " + (result.first.index+1) + " 格" : "✓ " + n + " / " + n + " 格皆一致";
      el("status").classList.toggle("diff-pass", !issues);
      if (result.first) showMismatch(result.first);
      else node(el("first"),"p","以教學表的顯示精度核對。可展開逐格檢視，或換一段範圍再試。","diff-note");
      if (d.original !== input.value) {
        const original = core.compare(d.original,current);
        const count = original.error ? "待核對" : (n-original.differences.length) + " / " + n;
        node(el("first"),"p","原始內容 " + count + "，目前草稿 " + (n-issues) + " / " + n +
          "。試算不會改寫 Excel。修正試算表後，請重新貼上核對。","diff-note");
        const repaste = node(el("first"),"button","重新貼入核對","btn btn--ghost");
        repaste.type = "button";
        repaste.onclick = () => el("clear").click();
      }
      breakdown.querySelector("summary").textContent = "逐格檢視 · " + (n-issues) + " / " + n + " 格一致";
      const list = breakdown.querySelector("ol");
      for (const c of result.cells) {
        const item = node(list,"li");
        if (c.kind !== "ok") item.className="diff-flag";
        const row = node(item,"div",null,"diff-row");
        node(row,"b",c.ref + " · " + c.label);
        node(row,"span",status[c.kind][0]);
        node(item,"div","貼上 " + display(c.input) + "　／　網頁 " + display(c.text),"diff-values");
      }
      el("status").focus({preventScroll:true});
      if (output.offsetHeight > dialog.clientHeight - 110) {
        output.scrollIntoView({block:"start"});
      } else {
        output.scrollIntoView({block:"nearest"});
      }
    }
    el("run").onclick = run;
    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); }
    });
    return {update};
  }
  window.LabDiff = {create};
})();
