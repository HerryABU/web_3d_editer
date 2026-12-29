/**
 * HTML 成品导出注入的浏览器端脚本（原生 JS，无依赖，可离线运行）。
 * 路径：src/publish/scripts.ts —— 每段脚本只负责一种翻页逻辑，避免一个巨型脚本；
 * 单文件 PPT 放映脚本拆在 src/publish/presentation/ 下（见 ppt-script.ts）。
 */

/** 单文件 scroll 预设：滚动容器纵向吸附，滚轮 / 触摸 / 方向键 / 导航点切换。 */
export const SCROLL_SCRIPT = `(function () {
  var stage = document.querySelector('[data-pub-stage]');
  var pages = Array.prototype.slice.call(document.querySelectorAll('[data-publish-page]'));
  if (!stage || pages.length < 2) return;
  var dots = Array.prototype.slice.call(document.querySelectorAll('[data-pub-dot]'));
  var prev = document.querySelector('[data-pub-prev]');
  var next = document.querySelector('[data-pub-next]');
  var jump = document.querySelector('[data-pub-jump]');
  var active = 0;
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function mark(index) {
    active = Math.max(0, Math.min(pages.length - 1, index));
    dots.forEach(function (dot, i) { dot.classList.toggle('active', i === active); });
    if (prev) prev.disabled = active === 0;
    if (next) next.disabled = active === pages.length - 1;
    if (jump) jump.value = String(active);
  }
  function go(index) {
    var target = pages[Math.max(0, Math.min(pages.length - 1, index))];
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    mark(index);
  }
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      ticking = false;
      var best = 0;
      var bestDist = Infinity;
      for (var i = 0; i < pages.length; i += 1) {
        var dist = Math.abs(pages[i].offsetTop - stage.scrollTop);
        if (dist < bestDist) { bestDist = dist; best = i; }
      }
      mark(best);
    });
  }
  stage.addEventListener('scroll', onScroll, { passive: true });
  if (jump) jump.addEventListener('change', function () { go(Number(jump.value)); });
  document.addEventListener('click', function (event) {
    if (event.target && event.target.closest && event.target.closest('[data-pub-jump]')) return;
    var el = event.target && event.target.closest ? event.target.closest('[data-action],[data-pub-prev],[data-pub-next],[data-pub-dot]') : null;
    if (!el) return;
    if (el.hasAttribute('data-pub-prev')) { go(active - 1); return; }
    if (el.hasAttribute('data-pub-next')) { go(active + 1); return; }
    if (el.hasAttribute('data-pub-dot')) { go(Number(el.getAttribute('data-pub-dot'))); return; }
    var action = el.getAttribute('data-action');
    if (action === 'next') go(active + 1);
    else if (action === 'prev') go(active - 1);
    else if (action === 'restart') go(0);
    else if (action === 'jump' && el.getAttribute('data-target')) {
      for (var i = 0; i < pages.length; i += 1) {
        if (pages[i].getAttribute('data-page-id') === el.getAttribute('data-target')) { go(i); break; }
      }
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === ' ' || event.key === 'PageDown') { event.preventDefault(); go(active + 1); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') { event.preventDefault(); go(active - 1); }
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(pages.length - 1);
  });
  mark(0);
})();`;

/**
 * 多文件模式：每页独立 HTML，方向键 / 空格 / 触屏滑动通过上一页/下一页链接跳转；
 * 每页加「⛶ 放映」按钮与 F 键全屏（全屏后隐藏浏览器外框，链接翻页保持不变）。
 */
export const MULTI_FILE_SCRIPT = `(function () {
  var prev = document.querySelector('[data-pub-nav="prev"]');
  var next = document.querySelector('[data-pub-nav="next"]');
  var jump = document.querySelector('[data-pub-jump-link]');
  var presentBtn = document.querySelector('[data-pub-fullscreen]');
  if (jump) jump.addEventListener('change', function () { if (jump.value) window.location.href = jump.value; });
  function go(link) { if (link && link.getAttribute('href')) window.location.href = link.getAttribute('href'); }
  function fullscreenElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function syncPresent() {
    var active = Boolean(fullscreenElement()) || document.body.classList.contains('pub-presenting');
    if (presentBtn) {
      presentBtn.textContent = active ? '退出放映' : '⛶ 放映';
      presentBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }
  function togglePresent() {
    var root = document.documentElement;
    if (fullscreenElement()) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { try { exit.call(document); } catch (error) { /* ignore */ } }
      return;
    }
    if (document.body.classList.contains('pub-presenting')) { document.body.classList.remove('pub-presenting'); syncPresent(); return; }
    var request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (request) {
      try {
        var pending = request.call(root);
        if (pending && typeof pending.then === 'function') pending.then(syncPresent, function () { document.body.classList.add('pub-presenting'); syncPresent(); });
        else { document.body.classList.add('pub-presenting'); syncPresent(); }
        return;
      } catch (error) { /* 退化到页面内放映 */ }
    }
    document.body.classList.add('pub-presenting');
    syncPresent();
  }
  document.addEventListener('fullscreenchange', function () {
    if (!fullscreenElement()) document.body.classList.remove('pub-presenting');
    syncPresent();
  });
  if (presentBtn) presentBtn.addEventListener('click', function () { togglePresent(); if (presentBtn.blur) presentBtn.blur(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'f' || event.key === 'F') { event.preventDefault(); togglePresent(); return; }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === ' ' || event.key === 'PageDown') { event.preventDefault(); go(next); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') { event.preventDefault(); go(prev); }
  });
  var touchX = null;
  document.addEventListener('touchstart', function (event) { if (event.touches.length === 1) touchX = event.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (event) {
    if (touchX === null) return;
    var dx = event.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 48) go(dx < 0 ? next : prev);
  }, { passive: true });
})();`;
