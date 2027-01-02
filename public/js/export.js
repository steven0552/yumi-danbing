/* On-device export of a snapshot of the rows supplied by the scanner. */
(function () {
  "use strict";
  const columns = [
    ["symbol", "代號", 18], ["name", "名稱", 22], ["market", "市場", 14],
    ["exchange", "交易所", 18], ["kind", "型態", 18], ["tf", "週期", 13],
    ["status", "狀態", 28], ["score", "分數", 11], ["asOf", "資料時間", 28],
    ["link", "案例連結", 42], ["note", "私人筆記", 52]
  ];
  const sheetMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const mime = sheetMime + "sheet";
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const mainNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const rels = body => xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + body + '</Relationships>';
  const escape = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const clean = s => String(s ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "");

  // A single worksheet needs only a few XML parts. Use stored ZIP entries so
  // creation works offline, including browsers without CompressionStream.
  const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  function archive(parts) {
    const encoder = new TextEncoder(), files = [], directory = [];
    let offset = 0, size = 0;
    for (const [path, body] of Object.entries(parts)) {
      const name = encoder.encode(path), data = encoder.encode(body);
      let crc = 0xffffffff;
      for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 33, true); // DOS date 1980-01-01
      local.setUint32(14, ~crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      files.push(local, name, data);
      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
      entry.setUint32(42, offset, true);
      directory.push(entry, name);
      size += 46 + name.length;
      offset += 30 + name.length + data.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, directory.length / 2, true);
    end.setUint16(10, directory.length / 2, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end], {type: mime});
  }

  const styles = xml + '<styleSheet xmlns="' + mainNS + '">' +
    '<fonts count="3"><font><sz val="11"/><color rgb="FF2B1E12"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/></font><font><u/><sz val="11"/><color rgb="FF075F9F"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF925009"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border/></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="5">' +
    [[0,0,0],[1,2,0],[0,0,49],[0,0,2],[2,0,49]].map(([font, fill, fmt]) =>
      '<xf fontId="' + font + '" fillId="' + fill + '" numFmtId="' + fmt + '" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf>'
    ).join("") + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function workbook(fields, table) {
    const hyperlinks = [], targets = [];
    const ref = (c, r) => String.fromCharCode(65 + c) + (r + 1);
    const range = "A1:" + ref(fields.length - 1, table.length - 1);
    const widths = fields.map((field, i) => '<col min="' + (i+1) + '" max="' + (i+1) + '" width="' + field[2] + '" customWidth="1"/>').join("");
    const data = table.map((row, r) => {
      const cells = row.map((val, c) => {
        const pos = ref(c, r);
        if (Number.isFinite(val)) return '<c r="' + pos + '" s="3"><v>' + val + '</v></c>';
        let style = r ? 2 : 1;
        // Only activate links to this site. All other input stays literal text.
        if (r && fields[c][0] === "link" && val.startsWith(location.origin + "/") && /^https?:/.test(val)) {
          const id = "rId" + (targets.length + 1);
          hyperlinks.push('<hyperlink ref="' + pos + '" r:id="' + id + '"/>');
          targets.push('<Relationship Id="' + id + '" Type="' + relNS + '/hyperlink" Target="' + escape(val) + '" TargetMode="External"/>');
          style = 4;
        }
        const text = escape(val).replace(/_x([\da-f]{4})_/gi, "_x005F_x$1_");
        return '<c r="' + pos + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + text + '</t></is></c>';
      });
      return '<row r="' + (r + 1) + '" ht="' + (r ? 21 : 27) + '" customHeight="1">' + cells.join("") + '</row>';
    }).join("");
    const sheet = xml + '<worksheet xmlns="' + mainNS + '" xmlns:r="' + relNS + '"><dimension ref="' + range + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + widths + '</cols><sheetData>' + data + '</sheetData><autoFilter ref="' + range + '"/>' +
      (targets.length ? '<hyperlinks>' + hyperlinks.join("") + '</hyperlinks>' : '') + '</worksheet>';
    const parts = {
      "[Content_Types].xml": xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + mime + '.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="' + sheetMime + 'styles+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + sheetMime + 'worksheet+xml"/></Types>',
      "_rels/.rels": rels('<Relationship Id="rId1" Type="' + relNS + '/officeDocument" Target="xl/workbook.xml"/>'),
      "xl/workbook.xml": xml + '<workbook xmlns="' + mainNS + '" xmlns:r="' + relNS + '"><sheets><sheet name="預米蛋餅" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": rels('<Relationship Id="rId1" Type="' + relNS + '/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="' + relNS + '/styles" Target="styles.xml"/>'),
      "xl/styles.xml": styles,
      "xl/worksheets/sheet1.xml": sheet
    };
    if (targets.length) parts["xl/worksheets/_rels/sheet1.xml.rels"] = rels(targets.join(""));
    return archive(parts);
  }

  // CSV and pasted text have no data types. Neutralize formula-like fields
  // and keep one record on each line, even if a note contains tabs or CRs.
  function safeText(val) {
    if (Number.isFinite(val)) return String(val);
    const s = val.replace(/[\t\r\n]/g, " ");
    return /^[\s\u200b]*[=+@\-＝＋＠－]/.test(s) ? "'" + s : s;
  }
  function csv(table) {
    return new Blob(["\ufeff", table.map(row =>
      row.map(v => '"' + safeText(v).replace(/"/g, '""') + '"').join(",")
    ).join("\r\n")], {type:"text/csv;charset=utf-8"});
  }
  async function copy(table, text) {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      // Rich paste tells Excel which cells, including codes like 0050, are text.
      const html = '<table xmlns:x="urn:schemas-microsoft-com:office:excel">' + table.map(row =>
        '<tr>' + row.map(v => Number.isFinite(v) ? '<td>' + v + '</td>' :
          '<td x:str style=\'mso-number-format:"\\@"\'>' + escape(safeText(v)) + '</td>').join("") + '</tr>'
      ).join("") + '</table>';
      try {
        await navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([html], {type:"text/html"}),
          "text/plain": new Blob([text], {type:"text/plain"})
        })]);
        return;
      } catch (_) { /* Some browsers allow only plain text. */ }
    }
    await navigator.clipboard.writeText(text);
  }
  function download(blob, format) {
    const a = document.createElement("a"), now = new Date();
    const date = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0,10);
    a.download = "預米蛋餅_" + date + "." + format;
    a.href = URL.createObjectURL(blob);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  function open({sets, selected = 0}) {
    if (!sets.length || document.getElementById("export-dialog")?.open) return;
    const dialog = document.createElement("dialog");
    dialog.id = "export-dialog";
    dialog.setAttribute("aria-labelledby", "export-title");
    dialog.innerHTML =
      '<div class="ex-head"><h2 id="export-title" tabindex="-1" autofocus>匯出資料</h2>' +
        '<button type="button" id="export-close" aria-label="關閉匯出視窗">×</button></div>' +
      '<div class="ex-body">' +
        '<label for="export-range">匯出範圍</label><select id="export-range"></select>' +
        '<fieldset><legend>格式</legend><div class="ex-formats">' +
          '<label><input type="radio" name="export-format" value="xlsx" checked>Excel</label>' +
          '<label><input type="radio" name="export-format" value="csv">CSV</label>' +
          '<label><input type="radio" name="export-format" value="copy">複製表格</label>' +
        '</div><p id="export-tip"></p></fieldset>' +
        '<fieldset><legend>匯出欄位</legend>' +
          '<div class="ex-columns">' + columns.map(([key,label]) =>
            '<label><input type="checkbox" name="export-column" value="' + key + '"' +
              (key === "note" ? "" : " checked") + '>' + label + '</label>'
          ).join("") + '</div></fieldset>' +
        '<p id="export-private" hidden>已包含私人筆記，分享前請確認內容。</p>' +
        '<textarea id="export-manual" aria-label="手動複製表格" readonly hidden></textarea>' +
      '</div>' +
      '<div class="ex-foot"><p id="export-status" role="status"></p><button id="export-run" type="button"></button></div>';
    const $ = selector => dialog.querySelector(selector);
    const scope = $("#export-range"), note = $('input[value="note"]'), status = $("#export-status");
    const action = $("#export-run"), manual = $("#export-manual");
    sets.forEach((set, i) => scope.add(new Option(set.label + "（" + set.rows.length + " 筆）", String(i))));
    scope.selectedIndex = sets[selected] ? selected : 0;
    const current = () => sets[scope.selectedIndex].rows;
    const format = () => $('input[name="export-format"]:checked').value;
    const fields = () => columns.filter(([key]) => $('input[value="' + key + '"]').checked);
    const messages = {
      xlsx: ["下載 Excel", "活頁簿會保留代號開頭的 0，並附上欄位篩選。"],
      csv: ["下載 CSV", "UTF-8 編碼。匯入試算表時將代號設為文字，以保留開頭的 0。"],
      copy: ["複製表格", "貼到 Excel 或 Google 試算表即可分欄。若代號開頭有 0，建議先將該欄設為文字。"]
    };
    let revision = 0;
    function refresh(resetNotes) {
      revision++;
      manual.hidden = true;
      manual.value = "";
      if (resetNotes) {
        note.checked = false;
        note.parentElement.hidden = !current().some(row => row.note);
      }
      $("#export-private").hidden = !note.checked;
      const n = current().length, count = fields().length;
      status.textContent = !n ? "此範圍沒有資料" : !count ? "請選擇至少一個欄位" : n + " 筆 · " + count + " 欄";
      action.disabled = !n || !count;
      [action.textContent, $("#export-tip").textContent] = messages[format()];
    }
    dialog.addEventListener("change", e => refresh(e.target === scope));
    action.addEventListener("click", async () => {
      const token = ++revision;
      const selected = fields(), rows = current(), type = format();
      const table = [selected.map(f => f[1]), ...rows.map(row => selected.map(([key]) =>
        key === "score" && Number.isFinite(row[key]) ? row[key] : clean(row[key])
      ))];
      manual.hidden = true;
      if (type === "copy") {
        const text = table.map(row => row.map(safeText).join("\t")).join("\r\n");
        action.disabled = true;
        try {
          await copy(table, text);
          if (token === revision) status.textContent = "已複製 " + rows.length + " 筆";
        } catch (_) {
          if (token !== revision || !dialog.open) return;
          status.textContent = "請手動複製已選取的表格";
          manual.hidden = false;
          manual.value = text;
          manual.focus();
          manual.select();
          manual.scrollIntoView({block:"nearest"});
        } finally {
          if (token === revision) action.disabled = false;
        }
        return;
      }
      try {
        download(type === "csv" ? csv(table) : workbook(selected, table), type);
        status.textContent = "已開始下載 " + rows.length + " 筆";
      } catch (_) {
        status.textContent = "無法下載，請改用複製表格";
      }
    });
    $("#export-close").onclick = () => dialog.close();
    dialog.addEventListener("keydown", e => e.stopPropagation());
    dialog.addEventListener("close", () => dialog.remove(), {once:true});
    refresh(true);
    document.body.append(dialog);
    dialog.showModal();
  }
  window.YumiExport = { open };
})();
