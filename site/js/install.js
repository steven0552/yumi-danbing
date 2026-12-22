/* 安裝到手機主畫面（期末專題）：註冊 service worker，選單裡的「安裝到手機主畫面」。
   Android／電腦版 Chrome、Edge：直接跳出瀏覽器的安裝視窗；iPhone／iPad 的 Safari 不支援，改顯示「分享 → 加入主畫面」的步驟。 */
(function () {
  "use strict";
  var deferred = null, dlg = null;
  var standalone = function () {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  };
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* 不能裝也不影響使用 */ }); });
  }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; });
  window.addEventListener("appinstalled", function () { deferred = null; });

  function help() {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "idlg";
      dlg.setAttribute("aria-labelledby", "idlg-t");
      document.body.appendChild(dlg);
      dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-iclose]")) dlg.close(); });
    }
    var steps = ios
      ? ["用 <b>Safari</b> 打開這個網站（其他 App 內建的瀏覽器不行）。", "點下方的 <b>分享</b> 按鈕（方框加往上的箭頭）。", "往下滑，選 <b>加入主畫面</b>，再按右上角的 <b>新增</b>。"]
      : ["點瀏覽器右上角的選單（三個點 <b>⋮</b>）。", "選 <b>安裝應用程式</b> 或 <b>加到主畫面</b>。", "如果沒有這個選項，請改用 Chrome 或 Edge 開啟。"];
    dlg.innerHTML = "<div class=\"idlg__in\"><img src=\"img/icon-192.png\" alt=\"\" width=\"72\" height=\"72\">" +
      "<h2 id=\"idlg-t\">把預米蛋餅放到主畫面</h2><ol>" + steps.map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ol>" +
      "<p class=\"idlg__note\">裝好之後從主畫面打開，會先看到入口主頁，用起來像 App；沒網路時也能看上次看過的資料。</p>" +
      "<button type=\"button\" class=\"idlg__ok\" data-iclose>知道了</button></div>";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  function install() {
    if (deferred) {
      var e = deferred; deferred = null;
      e.prompt();
      if (e.userChoice) e.userChoice.then(function () {}, function () {});
      return;
    }
    help();
  }
  function menuItem() {
    if (standalone()) return "";
    return "<li><button type=\"button\" class=\"dnav__btn dnav__btn--mkt\" data-act=\"install\"><span>安裝到手機主畫面</span>" +
      "<span class=\"dnav__sub\">像 App 一樣打開</span></button></li>";
  }
  window.YumiInstall = { install: install, menuItem: menuItem, standalone: standalone };
})();
