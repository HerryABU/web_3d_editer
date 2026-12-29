/**
 * PPT 放映脚本 · 核心片段：共享状态、翻页（show / nextSlide / prevSlide / 跳转）、
 * 进度条 / 读屏播报 / #页码 深链同步，以及 [data-action] / 翻页按钮 / 进度点的点击委托。
 *
 * 共享闭包约定（见 ppt-script.ts）：pages / total / index / dots / prevBtn / nextBtn /
 * overviewBtn / presentBtn / helpBtn / progressBar / liveRegion / overviewEl / helpEl / blankEl。
 * 可调用其它片段声明的函数（函数声明在整个 IIFE 内提升）：syncOverviewActive、wakeControls、setPresenting。
 */
export const PPT_CORE_SNIPPET = String.raw`
var body = document.body;
var pages = Array.prototype.slice.call(document.querySelectorAll('[data-publish-page]'));
var total = pages.length;
var index = 0;
var dots = Array.prototype.slice.call(document.querySelectorAll('[data-pub-dot]'));
var prevBtn = document.querySelector('[data-pub-prev]');
var nextBtn = document.querySelector('[data-pub-next]');
var jumpSelect = document.querySelector('[data-pub-jump]');
var overviewBtn = document.querySelector('[data-pub-overview-toggle]');
var presentBtn = document.querySelector('[data-pub-present]');
var helpBtn = document.querySelector('[data-pub-help-toggle]');
var progressBar = document.querySelector('[data-pub-progress]');
var liveRegion = document.querySelector('[data-pub-live]');
var overviewEl = null;
var helpEl = document.querySelector('[data-pub-help]');
var blankEl = document.querySelector('[data-pub-blank]');
var TRANSITION = body.getAttribute('data-pub-transition') || 'slide';

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function blurControl(el) {
  if (el && typeof el.blur === 'function') el.blur();
}

/** 将选择的转场解析为 data-pub-enter 值：slide 按方向区分，其余固定。 */
function enterMode(direction) {
  if (TRANSITION === 'fade' || TRANSITION === 'zoom' || TRANSITION === 'none') return TRANSITION;
  return direction === 'prev' ? 'prev' : 'next';
}

/** 读取 #N（1 起）深链；非法值回退第 1 页。 */
function readHash() {
  var raw = String(window.location.hash || '');
  if (raw.charAt(0) === '#') raw = raw.slice(1);
  var page = parseInt(raw, 10);
  if (page >= 1 && page <= total && String(page) === raw) return page - 1;
  return 0;
}

function syncHash() {
  try {
    var next = '#' + (index + 1);
    if (window.location.hash !== next) window.history.replaceState(null, '', next);
  } catch (error) {
    /* 个别环境（如受限的 file:// 策略）禁止 replaceState：忽略，不影响翻页 */
  }
}

/** 切到第 target 页（0 起），direction 决定入场转场：next / prev / init。 */
function show(target, direction) {
  index = Math.max(0, Math.min(total - 1, Number(target) || 0));
  for (var i = 0; i < pages.length; i += 1) {
    var page = pages[i];
    var active = i === index;
    page.hidden = !active;
    page.removeAttribute('data-pub-enter');
    if (active && direction && direction !== 'init') {
      // 读取一次布局属性强制回流，确保同一页重复入场也能重放动画
      void page.offsetWidth;
      page.setAttribute('data-pub-enter', enterMode(direction));
    }
  }
  for (var d = 0; d < dots.length; d += 1) dots[d].classList.toggle('active', d === index);
  if (prevBtn) prevBtn.disabled = index === 0;
  if (nextBtn) nextBtn.disabled = index === total - 1;
  if (jumpSelect) jumpSelect.value = String(index);
  if (progressBar) progressBar.style.width = ((index + 1) / total * 100).toFixed(2) + '%';
  if (window.pageYOffset) window.scrollTo(0, 0);
  syncOverviewActive();
  syncHash();
  if (liveRegion) {
    liveRegion.textContent = '第 ' + (index + 1) + ' 页，共 ' + total + ' 页：'
      + String(pages[index].getAttribute('data-title') || '');
  }
}

function nextSlide() {
  if (index < total - 1) show(index + 1, 'next');
}

function prevSlide() {
  if (index > 0) show(index - 1, 'prev');
}

function firstSlide() {
  if (index !== 0) show(0, 'prev');
}

function lastSlide() {
  if (index !== total - 1) show(total - 1, 'next');
}

/** 按 data-page-id 跳转（button 块的 jump 动作）。 */
function jumpTo(pageId) {
  if (!pageId) return;
  for (var i = 0; i < total; i += 1) {
    if (pages[i].getAttribute('data-page-id') === pageId) {
      if (i !== index) show(i, i < index ? 'prev' : 'next');
      return;
    }
  }
}

/** 进度点 / 总览卡片跳转：按目标相对当前页决定转场方向。 */
function goTo(target) {
  var next = Math.max(0, Math.min(total - 1, Number(target) || 0));
  if (next !== index) show(next, next < index ? 'prev' : 'next');
}

document.addEventListener('click', function (event) {
  var target = event.target;
  if (!target || !target.closest) return;
  // 浮层（总览克隆页、快捷键帮助、黑白屏）内的点击由各自片段处理，避免误触发翻页
  if (overviewEl && target.closest('[data-pub-overview]')) return;
  if (helpEl && !helpEl.hidden) return;
  if (blankEl && !blankEl.hidden) return;
  if (target.closest && target.closest('[data-pub-jump]')) return;
  var el = target.closest('[data-action],[data-pub-prev],[data-pub-next],[data-pub-dot]');
  if (!el) return;
  if (el.hasAttribute('data-pub-prev')) { prevSlide(); blurControl(el); return; }
  if (el.hasAttribute('data-pub-next')) { nextSlide(); blurControl(el); return; }
  if (el.hasAttribute('data-pub-dot')) { goTo(el.getAttribute('data-pub-dot')); blurControl(el); return; }
  var action = el.getAttribute('data-action');
  if (action === 'next') nextSlide();
  else if (action === 'prev') prevSlide();
  else if (action === 'restart') firstSlide();
  else if (action === 'jump' && el.getAttribute('data-target')) jumpTo(el.getAttribute('data-target'));
  blurControl(el);
});

if (jumpSelect) {
  jumpSelect.addEventListener('change', function () {
    goTo(jumpSelect.value);
    blurControl(jumpSelect);
  });
}
`;
