/* 預米蛋餅 service worker（期末專題）：讓網站可以安裝到手機主畫面，沒網路時顯示上次看過的畫面與資料。
   一律「先連網、失敗才用快取」：有網路時永遠拿最新的程式和掃描資料，不會卡在舊版。影片（.mp4）不快取。 */
var CACHE = "yumi-v2-core";
var SHELL = ["./", "index.html", "manifest.webmanifest", "css/site.css", "css/tools.css", "css/follow.css", "css/export.css",
  "css/trust.css", "css/risk.css", "js/app.js", "js/tools.js", "js/follow.js", "js/export.js", "js/case-import.js",
  "css/calculation.css", "lab/calc.js", "js/calculation.js", "js/trust.js", "js/risk-core.js", "js/risk.js", "js/filters.js", "js/install.js", "js/tw-names.js",
  "lab/", "lab/base.css", "lab/lab.css", "lab/diff.css", "lab/workspace.css",
  "lab/cases.js", "lab/diff-core.js", "lab/diff.js", "lab/workspace.js", "lab/lab.js",
  "img/icon.svg", "img/mascot.svg", "img/icon-192.png", "learn/index.html", "lab/index.html"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // 一個檔案抓不到不要讓整個安裝失敗
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("yumi-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || /\.mp4(\?|$)/.test(req.url) || req.headers.has("range")) return;
  var url = new URL(req.url);
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  e.respondWith(fetch(req).then(function (res) {
    if (res && (res.ok || res.type === "opaque")) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: req.mode === "navigate" }).then(function (hit) {
      if (hit) return hit;
      if (req.mode !== "navigate") return Response.error();
      return caches.match("index.html").then(function (page) { return page || Response.error(); });
    });
  }));
});
