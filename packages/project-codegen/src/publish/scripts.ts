/**
 * HTML 成品导出注入的浏览器端脚本（原生 JS，无依赖，可离线运行）。
 * 路径：src/publish/scripts.ts —— 每段脚本只负责一种翻页逻辑，避免一个巨型脚本。
 */

/** 单文件 PPT 预设：方向键 / 空格 / 按钮 / 触屏左右滑动 / 进度点切换页面。 */
export const PPT_SCRIPT = `(function () {
  var pages = Array.prototype.slice.call(document.querySelectorAll('[data-publish-page]'));
  if (pages.length < 2) return;
  var dots = Array.prototype.slice.call(document.querySelectorAll('[data-pub-dot]'));
  var prev = document.querySelector('[data-pub-prev]');
  var next = document.querySelector('[data-pub-next]');
  var index = 0;
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function show(target) {
    index = Math.max(0, Math.min(pages.length - 1, target));
    pages.forEach(function (page, i) { page.hidden = i !== index; });
    dots.forEach(function (dot, i) { dot.classList.toggle('active', i === index); });
    if (prev) prev.disabled = index === 0;
    if (next) next.disabled = index === pages.length - 1;
  }
  function jump(pageId) {
    for (var i = 0; i < pages.length; i += 1) {
      if (pages[i].getAttribute('data-page-id') === pageId) { show(i); return; }
    }
  }
  document.addEventListener('click', function (event) {
    var el = event.target && event.target.closest ? event.target.closest('[data-action],[data-pub-prev],[data-pub-next],[data-pub-dot]') : null;
    if (!el) return;
    if (el.hasAttribute('data-pub-prev')) { show(index - 1); return; }
    if (el.hasAttribute('data-pub-next')) { show(index + 1); return; }
    if (el.hasAttribute('data-pub-dot')) { show(Number(el.getAttribute('data-pub-dot'))); return; }
    var action = el.getAttribute('data-action');
    if (action === 'next') show(index + 1);
    else if (action === 'prev') show(index - 1);
    else if (action === 'restart') show(0);
    else if (action === 'jump' && el.getAttribute('data-target')) jump(el.getAttribute('data-target'));
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === ' ' || event.key === 'PageDown') { event.preventDefault(); show(index + 1); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') { event.preventDefault(); show(index - 1); }
    else if (event.key === 'Home') show(0);
    else if (event.key === 'End') show(pages.length - 1);
  });
  var touchX = null;
  document.addEventListener('touchstart', function (event) { if (event.touches.length === 1) touchX = event.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (event) {
    if (touchX === null) return;
    var dx = event.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 48) show(index + (dx < 0 ? 1 : -1));
  }, { passive: true });
  show(0);
})();`;

/** 单文件 scroll 预设：滚动容器纵向吸附，滚轮 / 触摸 / 方向键 / 导航点切换。 */
export const SCROLL_SCRIPT = `(function () {
  var stage = document.querySelector('[data-pub-stage]');
  var pages = Array.prototype.slice.call(document.querySelectorAll('[data-publish-page]'));
  if (!stage || pages.length < 2) return;
  var dots = Array.prototype.slice.call(document.querySelectorAll('[data-pub-dot]'));
  var prev = document.querySelector('[data-pub-prev]');
  var next = document.querySelector('[data-pub-next]');
  var active = 0;
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function mark(index) {
    active = Math.max(0, Math.min(pages.length - 1, index));
    dots.forEach(function (dot, i) { dot.classList.toggle('active', i === active); });
    if (prev) prev.disabled = active === 0;
    if (next) next.disabled = active === pages.length - 1;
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
  document.addEventListener('click', function (event) {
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

/** 多文件模式：每页独立 HTML，方向键 / 空格 / 触屏滑动通过上一页/下一页链接跳转。 */
export const MULTI_FILE_SCRIPT = `(function () {
  var prev = document.querySelector('[data-pub-nav="prev"]');
  var next = document.querySelector('[data-pub-nav="next"]');
  function go(link) { if (link && link.getAttribute('href')) window.location.href = link.getAttribute('href'); }
  document.addEventListener('keydown', function (event) {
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
