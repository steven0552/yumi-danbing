/* One pasted Excel range, compared against the lab's current values. No DOM or I/O. */
(function (root) {
  "use strict";
  const percentRows = new Set([5, 35, 37, 41, 42, 43, 44, 45]);
  const inputNames = ["左肩", "頸線點一", "頭部", "頸線點二", "右肩", "最新 K 棒", "突破檢查"];
  const formatters = new Map();
  function fixed(x, places) {
    if (!formatters.has(places)) formatters.set(places, new Intl.NumberFormat("en-US", {
      useGrouping: false, minimumFractionDigits: places, maximumFractionDigits: places
    }));
    const value = formatters.get(places).format(x);
    return Number(value) === 0 ? value.replace(/^-/, "") : value;
  }
  function cell(col, row, label, value) {
    const percent = percentRows.has(row);
    const places = row === 5 ? 1 : row <= 19 && row % 2 === 0 ? 0 : row >= 49 ? 2 : 4;
    const text = value == null ? "" : row === 4 ? value : row === 34 ? (value ? "是" : "否") :
      fixed(value * (percent ? 100 : 1), places) + (percent ? "%" : "");
    return {ref: col + row, row, label, value, percent, places, text};
  }
  function ranges(meta, current, index, inp, values) {
    const col = current.excelCol;
    const inputs = meta.fields.map((key, i) => {
      const kind = i % 2 ? (i === 11 ? "收盤價" : i === 13 ? "最高價" : "價格") : "根數";
      return cell(col, i + 6, inputNames[Math.floor(i / 2)] + kind, inp[key]);
    });
    const output = key => cell(col, meta.xl[key][0], meta.xl[key][1], values[key]);
    const groups = [];
    function add(id, title, cells) {
      groups.push({id, title, cells, address: cells[0].ref + ":" + cells[cells.length - 1].ref});
    }
    if (current.kind !== "custom") {
      // Column D of the lower comparison area references the calculated cells.
      add("summary", "結果摘要", meta.summary.map((item, i) => {
        const c = output(item[1]);
        return Object.assign({}, c, {ref:"D" + (57 + index * meta.summary.length + i), source:c.ref});
      }));
    }
    add("inputs", "輸入參數", inputs);
    add("full", "全部計算結果", Object.keys(meta.xl).filter(k => meta.xl[k][0] >= 28)
      .map(output).sort((a,b) => a.row - b.row));
    add("period", "週期、緩衝與輸入", [cell(col, 4, "週期", inp.tf), output("buffer")].concat(inputs));
    return groups;
  }

  // Clipboard text often ends in CRLF. Never trim the range: null and 0 are different.
  function split(raw, count) {
    if (raw.length > 8192) return {error:"內容過長。請只複製所選範圍的數值。"};
    const text = raw.replace(/\r\n?/g, "\n");
    if (text === "") return {error:"請先貼上 Excel 數值，或載入範例試試看。"};
    const horizontal = text.includes("\t");
    const line = horizontal ? text.replace(/\n$/, "") : text;
    if (horizontal && line.includes("\n")) return {error:"偵測到多欄資料。請複製一欄數值，或只貼一橫列。"};
    const separator = horizontal ? "\t" : "\n";
    const entries = line.split(separator);
    if (!horizontal && entries.length === count + 1 && entries[count] === "") entries.pop();
    if (entries.length !== count) {
      return {error:"收到 " + entries.length + " 格，這個範圍需要 " + count + " 格。請確認範圍，空白格也要保留。"};
    }
    return {entries, separator, suffix:text.endsWith("\n") && entries.join(separator) !== text ? "\n" : ""};
  }

  const close = (a,b) => Math.abs(a-b) <= 2e-14 * Math.max(Math.abs(a), Math.abs(b));
  const numeric = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  function classify(c, raw) {
    const trimmed = raw.trim();
    // Limit normalization to full-width ASCII and the typographic minus sign.
    const str = trimmed.replace(/[！-～]/g, s=>String.fromCharCode(s.charCodeAt(0)-65248)).replace(/−/g,"-");
    const same = raw !== trimmed ? "space" : str !== trimmed ? "format" : "ok";
    if (str === "") return c.value == null ? same : "blank";
    if (c.value == null) return "extra";
    if (c.row === 4) {
      const tf = ({"日線":"1d","週線":"1w","4 小時":"4h","4小時":"4h"})[str] || str.toLowerCase();
      if (!["4h","1d","1w"].includes(tf)) return "invalid";
      return tf !== c.value ? "different" : tf === str ? same : "format";
    }
    if (c.row === 34) {
      if (!/^(?:1|0|是|否|true|false)$/i.test(str)) return "invalid";
      return /^(?:1|是|true)$/i.test(str) === c.value ? same : "different";
    }
    const percent = str.endsWith("%");
    const token = percent ? str.slice(0,-1) : str;
    if (!numeric.test(token)) return "invalid";
    const number = Number(token.replace(/,/g,""));
    if (!Number.isFinite(number)) return "invalid";
    const scaled = c.value * (percent ? 100 : 1);
    const precision = c.places + (c.percent ? 2 : 0) - (percent ? 2 : 0);
    const digits = (token.split(".")[1] || "").length;
    const normal = c.percent === percent && !/[,eE+]/.test(token);
    const shown = Number(c.text.replace("%",""));
    const converted = shown * (percent ? 100 : 1) / (c.percent ? 100 : 1);
    if (close(number, scaled) || close(number, converted)) {
      return normal ? same : "format";
    }
    // A missing % symbol must not turn e.g. 2.7273 into a 272.73% calculation.
    if (c.percent && !percent && close(number, shown)) return "percent";
    if (!/[Ee]/.test(token) && digits < precision && number === Number(fixed(scaled, digits))) return "rounded";
    return "different";
  }
  function compare(raw, group) {
    const parsed = split(raw, group.cells.length);
    if (parsed.error) return parsed;
    const cells = group.cells.map((c,i) => {
      const input = parsed.entries[i];
      return Object.assign({}, c, {input, kind:classify(c,input), index:i});
    });
    const differences = cells.filter(c=>c.kind !== "ok");
    return Object.assign(parsed, {cells, differences, first:differences[0]});
  }
  const api = {ranges, split, compare, classify};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LabDiffCore = api;
})(typeof window !== "undefined" ? window : this);
