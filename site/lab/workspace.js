/* The URL carries only a versioned snapshot. Drafts and named copies live on this device. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const keys = ["neckNow", "broken", "tp1", "tp2", "invalidation", "score"];
  const rows = ["最新頸線", "突破判定", "TP1", "TP2", "失效價", "型態總分"];
  const points = ["左肩", "頸線一", "頭部", "頸線二", "右肩", "收盤", "突破檢查"];
  const prefix = "yumi.lab.v1.";
  const stamp = ms => new Date(ms).toLocaleString("zh-TW", {
    year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hour12:false
  });
  const shortText = (s,max) => typeof s === "string" && s.length <= max && !/[\x00-\x1f]/.test(s);
  const isTF = tf => ["1d","1w","4h"].includes(tf);
  const finite = n => Number.isFinite(n) && Math.abs(n) <= 1e15;
  const format = val => val == null ? "—" : typeof val === "boolean" ? (val ? "是" : "否") :
    typeof val === "number" ? String(Number(val.toPrecision(9))) : val;

  function node(parent,type,text,cls) {
    const el = document.createElement(type);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  }
  function create({fields, periods, state, form, curCase, restoreRaw, load, templates}) {
    const compute = window.LabCalc.compute;
    const dialog = $("wb-dialog");
    const originals = templates.map(c=>c.id);
    const copies = new Map(), drafts = new Map();
    let available = true, linked = null, waiting = false;
    function valid(inp) {
      if (!inp || !isTF(inp.tf) || !fields.every(k=>finite(inp[k]) || (["highB","tB"].includes(k) && inp[k] === null))) return false;
      const r = compute(inp);
      return r.ok && keys.every(k=>k === "broken" || Number.isFinite(r.v[k]));
    }
    function readSource(s,tf) {
      if (!s || !shortText(s.id,500) || !s.id || !shortText(s.symbol,60) || !s.symbol ||
          !shortText(s.name,100) || !["tw","crypto"].includes(s.market) || s.tf !== tf || typeof s.local !== "boolean" ||
          ![s.asOf,s.generated].every(d=>shortText(d,40) && Number.isFinite(Date.parse(d))) ||
          !s.expected || !keys.every(k=>k==="broken" ? typeof s.expected[k]==="boolean" : finite(s.expected[k]))) return null;
      return s;
    }
    const clean = inp => Object.fromEntries(["tf"].concat(fields).map(k=>[k,inp[k]]));
    const encode = data => encodeURIComponent(JSON.stringify(data));
    function parseLinked(hash) {
      if (hash.startsWith("copy=")) {
        const save = copies.get(hash);
        if (!save) return null;
        return Object.assign({}, save, {tab:"我的副本", kind:"custom", excelCol:"G", desc:save.name + " · 重設可回到另存時的數值。"});
      }
      if (hash.length > 12000) return null;
      const type = hash.startsWith("import=") ? "import" : "share";
      const data = JSON.parse(decodeURIComponent(hash.slice(type.length + 1)));
      if (!data || data.v !== 1 || !valid(data.inp)) return null;
      const inp = clean(data.inp);
      if (type === "import") {
        const source = readSource(data.source,inp.tf);
        if (!source) return null;
        return {id:hash, tab:"圖表匯入", name:(source.symbol+" "+source.name).trim(), inp, source,
          desc:"原始快照會保留，修改只影響此處的草稿。可用教學表 G 欄核對。",
          kind:"custom", excelCol:"G"};
      }
      return {id:hash, tab:"分享案例", name:"收到的參數", inp, exam:data.exam === true,
        desc:"已依分享的參數重新計算。你可以在這裡修改，不會影響分享者。", kind:"custom", excelCol:"G"};
    }
    function resolve(hash) {
      $("case-error").hidden = true;
      if (!/^(import|share|copy)=/.test(hash)) return Math.max(0,originals.indexOf(hash));
      let item;
      try { item = parseLinked(hash); } catch (e) { /* corrupted or partial link */ }
      if (!item) {
        $("case-error").textContent = "無法開啟此案例，請檢查分享連結是否完整。私人副本僅能在儲存的瀏覽器開啟。已切回案例 A。";
        $("case-error").hidden = false;
        return 0;
      }
      linked = item;
      if (item.exam) $("exam-toggle").checked = state.exam = true;
      return originals.length;
    }

    function readFiles() {
      try {
        const saved = JSON.parse(localStorage.getItem(prefix+"files") || "{}");
        const validId = id => shortText(id,12000) && (originals.includes(id) || /^((import|share)=.+|copy=[a-z0-9-]+)$/.test(id));
        for (const item of Array.isArray(saved.copies) ? saved.copies : []) {
          if (item && validId(item.id) && item.id.startsWith("copy=") && shortText(item.name,48) && valid(item.inp) &&
             finite(item.time) && (!item.source || readSource(item.source,item.source.tf))) copies.set(item.id,item);
        }
        for (const d of Array.isArray(saved.drafts) ? saved.drafts : []) {
          if (d && validId(d.id) && d.raw && isTF(d.raw.tf) && fields.every(k=>shortText(d.raw[k],128)) &&
            valid(d.initial) && shortText(d.name,200) && finite(d.time)) drafts.set(d.id,d);
        }
      } catch (e) { available = false; }
    }
    readFiles();
    function sync() {
      try {
        localStorage.setItem(prefix+"files", JSON.stringify({drafts:[...drafts.values()],copies:[...copies.values()]}));
        available = true;
      } catch (e) { available = false; }
      return available;
    }
    function saveDraft(reset) {
      const c = curCase();
      waiting = false;
      if (reset || !state.modified) drafts.delete(c.id);
      else {
        const raw = clean(Object.fromEntries(new FormData(form)));
        drafts.set(c.id,{id:c.id,name:c.tab+(c===linked ? " · "+c.name : ""),raw,initial:clean(state.initial),
          ok:state.res.ok,time:Date.now()});
      }
      sync();
      renderStatus();
    }
    function restore(explicit) {
      const d = drafts.get(curCase().id);
      waiting = !!(d && !explicit && (!d.ok || curCase().id.startsWith("share=") || curCase().id.startsWith("import=")));
      if (d && !waiting) {
        if (d.id === "X") state.initial = d.initial;
        restoreRaw(d.raw);
      }
      renderStatus();
    }
    $("draft-resume").onclick = () => restore(true);
    // The URL fragment holds the case, so keep it intact when jumping down to the table.
    $("source-check").onclick = e => {
      e.preventDefault();
      const panel = $("compare");
      panel.tabIndex = -1;
      panel.focus({preventScroll:true});
      panel.scrollIntoView({block:"start"});
    };

    function renderStatus() {
      const d = drafts.get(curCase().id);
      const el = $("draft-status");
      el.className = !available ? "problem" : d && !waiting ? "saved" : "";
      el.textContent = !available ? "裝置無法儲存，暫存至分頁關閉" :
        waiting ? "有上次的草稿" :
        d ? "✓ 草稿已存於此裝置 · " + stamp(d.time).slice(-5) : "修改後自動儲存在此裝置";
      $("draft-resume").hidden = !waiting;
    }
    function renderChanges(res,hide) {
      const panel = $("case-changes"), body = $("change-table").tBodies[0];
      panel.hidden = !state.modified || hide || !res.ok;
      body.replaceChildren();
      if (panel.hidden) { panel.open=false; return; }
      const base = compute(state.initial);
      function row(name,a,b) {
        const tr=node(body,"tr");
        node(tr,"td",name);
        const fa=format(a), fb=format(b);
        node(tr,"td", fa===fb && a!==b ? String(a) : fa);
        node(tr,"td", fa===fb && a!==b ? String(b) : fb);
        const numerical=Number.isFinite(a) && Number.isFinite(b);
        const delta = a===b ? "相同" : numerical ? (b>a?"+":"")+format(b-a) : "已改";
        node(tr,"td",delta,a!==b?"changed":"");
      }
      const changed = ["tf"].concat(fields).filter(k=>state.initial[k] !== state.inp[k]);
      changed.forEach(k=>{
        const i=fields.indexOf(k);
        row(i<0?"週期":points[i>>1]+(i%2?"價格":"根數"),state.initial[k],state.inp[k]);
      });
      keys.forEach((k,i)=>row(rows[i],base.v[k],res.v[k]));
      const count = keys.filter(k=>base.v[k]!==res.v[k]).length;
      $("change-summary").textContent = "修改前後比較 · " + changed.length + " 項輸入、" + count + " 項結果有變化";
    }
    function render(res,hide) {
      const c = curCase(), s = c === linked && c.source;
      $("source-card").hidden = !s || hide;
      $("case-tabs").classList.toggle("linked",!!linked);
      $("share-case").hidden = $("save-copy").hidden = $("draft-open").hidden = hide;
      $("share-case").disabled = $("save-copy").disabled = $("source-trial").disabled = !res.ok;
      if (dialog.open) dialog.close();
      if (s && !hide) {
        $("source-title").textContent = (s.symbol+" "+s.name).trim()+" · "+periods[s.tf]+" · 頭肩底";
        $("source-origin").textContent = (s.local?"本機":"掃描")+"快照 · 最新 K 棒 "+stamp(s.asOf)+" · 產生於 "+stamp(s.generated);
        const back = new URL("../",location.href);
        back.searchParams.set("market",s.market);
        if (s.local) back.searchParams.set("data","local");
        back.hash=encodeURIComponent(s.id);
        $("source-back").href = back.href;
        $("source-check").hidden=!res.ok;
        $("source-check").textContent = $("cmp-table").querySelector("tfoot")?.textContent.split("，")[0] + " · 查看對照 ↓";
      }
      renderStatus();
      renderChanges(res,hide);
    }

    function notice(text,ok) {
      $("wb-note").className = ok ? "saved" : "";
      $("wb-note").textContent = text;
    }
    function open(mode,title) {
      notice("");
      for (const id of ["save","library","share"]) $("wb-"+id).hidden=id!==mode;
      $("wb-title").textContent=title;
      dialog.showModal();
      dialog.scrollTop=0;
    }
    $("wb-close").onclick=()=>dialog.close();
    $("save-copy").onclick=$("source-trial").onclick=()=>{
      open("save","儲存試算副本");
      const c=curCase();
      $("copy-name").value=(c===linked?c.name:c.tab).slice(0,30)+" · "+stamp(Date.now()).slice(5);
      $("copy-name").select();
    };
    $("wb-save").onsubmit=e=>{
      e.preventDefault();
      const name=$("copy-name").value.trim();
      if (!name) return notice("請填寫副本名稱。");
      if (!valid(state.inp)) return notice("請檢查輸入與數值範圍再儲存。");
      const time=Date.now(), id="copy="+time.toString(36)+"-"+Math.random().toString(36).slice(2,8);
      const c=curCase();
      copies.set(id,{id,name,inp:clean(state.inp),time,source:c===linked?c.source:undefined});
      if (!sync()) {
        copies.delete(id);
        return notice("無法寫入裝置，請檢查瀏覽器儲存空間。");
      }
      dialog.close();
      load(id,true);
    };
    function library() {
      const host=$("case-files");
      host.replaceChildren();
      function section(files,title,isDraft) {
        node(host,"h3",title+" · "+files.size);
        if (!files.size) node(host,"p",isDraft?"修改參數後，草稿會顯示在這裡。":"使用「儲存副本」可為驗算命名。");
        for (const item of [...files.values()].sort((a,b)=>b.time-a.time)) {
          const row=node(host,"div",null,"wb-file"), line=node(row,"div");
          node(line,"strong",item.name);
          node(line,"small",stamp(item.time)+(item.ok===false?" · 待完成":""));
          const button=node(row,"button",isDraft?"繼續":"開啟","btn btn--ghost");
          button.onclick=()=>{
            dialog.close();
            load(item.id,isDraft);
          };
          const remove=node(row,"button","刪除","btn btn--ghost remove");
          remove.onclick=()=>{
            if (!confirm(!isDraft && drafts.has(item.id) ? "刪除此副本與它的草稿？" : "確定刪除此"+(isDraft?"草稿":"副本")+"？")) return;
            files.delete(item.id);
            drafts.delete(item.id);
            const ok=sync();
            if (curCase().id===item.id) {
              dialog.close();
              if (!isDraft) linked=null;
              load(isDraft?item.id:"A",false);
            } else library();
            if (!ok) notice("裝置無法更新，請檢查瀏覽器儲存空間。");
          };
        }
      }
      section(drafts,"自動草稿",true);
      section(copies,"已存副本",false);
    }
    $("draft-open").onclick=()=>{library();open("library","我的案例");};
    function shareURL() {
      const url = new URL(location.pathname,location.origin);
      url.hash="share="+encode({v:1,inp:clean(state.inp),exam:$("share-quiz").checked});
      $("share-link").value=url.href;
      notice("");
    }
    $("share-case").onclick=()=>{
      open("share","預覽分享內容");
      $("share-quiz").checked=state.exam;
      $("share-copy").disabled=!valid(state.inp);
      $("share-summary").textContent = periods[state.inp.tf]+" · 檢查分享參數";
      const body=$("share-preview").tBodies[0];
      body.replaceChildren();
      points.forEach((name,i)=>{
        const tr=node(body,"tr");
        [name,state.inp[fields[i*2]],state.inp[fields[i*2+1]]].forEach(v=>node(tr,"td",v??"—"));
      });
      shareURL();
      if ($("share-copy").disabled) { $("share-link").value=""; notice("請檢查數值範圍再分享。"); }
    };
    $("share-quiz").onchange=shareURL;
    $("share-link").onclick=e=>e.target.select();
    $("share-copy").onclick=async()=>{
      try {
        await navigator.clipboard.writeText($("share-link").value);
        notice("已複製分享連結。",true);
      } catch (e) {
        $("share-link").focus(); $("share-link").select();
        notice("已選取連結，請長按或用鍵盤複製。");
      }
    };
    return {resolve, all:()=>linked ? templates.concat(linked) : templates, saveDraft, restore, render};
  }
  window.LabWorkspace = {create};
})();
