/* iOS / 触屏适配：加类名、安装引导、点按释义、键盘避让
 * 只在 iOS 或触屏设备上做额外动作，桌面行为完全不变。
 */
(function () {
  "use strict";

  var ua = navigator.userAgent || "";
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var isTouch = isIOS || (navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window;
  var standalone = (window.navigator.standalone === true) ||
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);

  var root = document.documentElement;
  if (isIOS) root.classList.add("ios");
  if (isTouch) root.classList.add("touch");

  window.__JP_IOS__ = { isIOS: isIOS, isTouch: isTouch, standalone: standalone };

  function whenReady(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  /* ---------- 安装引导（Safari 里未添加到主屏幕时显示） ---------- */
  var HIDE_KEY = "jp-ios-install-hidden";

  function showInstallTip() {
    if (!isIOS || standalone) return;
    try { if (localStorage.getItem(HIDE_KEY) === "1") return; } catch (e) { /* ignore */ }
    if (document.getElementById("iosInstallTip")) return;

    var bar = document.createElement("div");
    bar.className = "ios-install";
    bar.id = "iosInstallTip";
    bar.innerHTML =
      '<span class="share-icon">⬆️</span>' +
      '<span><b>装到主屏幕</b><br>点底部分享按钮 → 「添加到主屏幕」，之后可全屏、离线使用</span>' +
      '<button type="button" id="iosInstallOk">知道了</button>';
    document.body.appendChild(bar);

    bar.querySelector("#iosInstallOk").addEventListener("click", function () {
      try { localStorage.setItem(HIDE_KEY, "1"); } catch (e) { /* ignore */ }
      bar.remove();
    });
  }

  /* ---------- 键盘弹起时把输入框滚进可视区 ---------- */
  function keepInputVisible() {
    var vv = window.visualViewport;
    if (!vv) return;
    vv.addEventListener("resize", function () {
      var el = document.activeElement;
      if (!el || !/INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
      var bottom = vv.height + vv.offsetTop;
      var rect = el.getBoundingClientRect();
      if (rect.bottom > bottom - 12) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
  }

  /* ---------- 双击缩放兜底（iOS 对某些容器仍会放大） ---------- */
  function blockDoubleTapZoom() {
    var last = 0;
    document.addEventListener("touchend", function (e) {
      var now = Date.now();
      if (now - last < 300) e.preventDefault();
      last = now;
    }, { passive: false });
  }

  whenReady(function () {
    showInstallTip();
    keepInputVisible();
    if (isTouch) blockDoubleTapZoom();
    // 输入框获得焦点后，让浏览器自己滚动到位（Safari 有时不滚）
    document.addEventListener("focusin", function (e) {
      var el = e.target;
      if (!el || !/INPUT|TEXTAREA/.test(el.tagName || "")) return;
      setTimeout(function () { el.scrollIntoView({ block: "center" }); }, 250);
    });
  });
})();
