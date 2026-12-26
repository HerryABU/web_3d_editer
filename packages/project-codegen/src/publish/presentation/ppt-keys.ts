/**
 * PPT 放映脚本 · 按键 / 滚轮 / 触屏片段与初始化入口：
 * - 键盘：方向键 / 空格 / PageUp/PageDown / Home/End 翻页；F、F5（Shift+F5 从当前页）放映；
 *   O 总览；? / H 快捷键帮助；B / W 黑屏白屏；Esc 逐层关闭浮层。
 * - 滚轮：一屏一页时按阈值 + 锁定时间翻页（页面有纵向溢出时让位给正常滚动）。
 * - 触屏：左右或上下滑动超过阈值翻页。
 * 依赖其它片段：show / nextSlide / prevSlide / firstSlide / lastSlide / wakeControls /
 *   togglePresent / requestPresent / presenting / openOverview / closeOverview / overviewOpen /
 *   toggleHelp / openHelp / closeHelp / helpOpen / setBlank / clearBlank / blankTone。
 */
export const PPT_KEYS_SNIPPET = String.raw`
var touchX = null;
var touchY = null;
var wheelAcc = 0;
var wheelLast = 0;
var wheelLockedUntil = 0;

function helpOpen() {
  return Boolean(helpEl && !helpEl.hidden);
}

function openHelp() {
  if (!helpEl) return;
  clearBlank();
  helpEl.hidden = false;
  if (helpBtn) helpBtn.setAttribute('aria-expanded', 'true');
  wakeControls();
}

function closeHelp() {
  if (!helpEl) return;
  helpEl.hidden = true;
  if (helpBtn) helpBtn.setAttribute('aria-expanded', 'false');
}

function toggleHelp() {
  if (helpOpen()) closeHelp(); else openHelp();
}

if (helpEl) {
  helpEl.addEventListener('click', function (event) {
    var target = event.target;
    if (!target) return;
    if (target === helpEl || (target.closest && target.closest('[data-pub-help-close]'))) closeHelp();
  });
}

function isTypingTarget(target) {
  if (!target || !target.tagName) return false;
  var tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable === true;
}

function isNativeControl(target) {
  return Boolean(target && target.closest && target.closest('button, a[href], [role="button"]'));
}

/** Esc：依次关闭帮助、总览；都没有则交给浏览器退出全屏。 */
function closeTopOverlay() {
  if (helpOpen()) { closeHelp(); return true; }
  if (overviewOpen) { closeOverview(); return true; }
  return false;
}

function onKeyDown(event) {
  if (isTypingTarget(event.target)) return;
  wakeControls();
  var key = event.key;

  // 黑白屏中：任意键恢复；重复按 B / W 关闭，B↔W 互换
  if (blankEl && !blankEl.hidden) {
    if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta') return;
    event.preventDefault();
    var tone = blankTone;
    clearBlank();
    if ((key === 'b' || key === 'B') && tone !== 'black') setBlank('black');
    else if ((key === 'w' || key === 'W') && tone !== 'white') setBlank('white');
    return;
  }

  if (key === 'Escape') {
    if (closeTopOverlay()) event.preventDefault();
    return;
  }

  if (helpOpen()) {
    if (key === '?' || key === 'h' || key === 'H' || key === ' ' || key === 'Enter') { event.preventDefault(); closeHelp(); }
    return;
  }

  // F5：关闭浮层并开始放映（Shift+F5 从当前页开始，与 PPT 一致）
  if (key === 'F5') {
    event.preventDefault();
    closeTopOverlay();
    if (!presenting) requestPresent();
    if (!event.shiftKey) firstSlide();
    return;
  }

  if (overviewOpen) {
    if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown') { event.preventDefault(); nextSlide(); return; }
    if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') { event.preventDefault(); prevSlide(); return; }
    if (key === 'Home') { event.preventDefault(); firstSlide(); return; }
    if (key === 'End') { event.preventDefault(); lastSlide(); return; }
    if (key === 'Enter' || key === ' ' || key === 'o' || key === 'O') { event.preventDefault(); closeOverview(); return; }
    return;
  }

  if (key === 'f' || key === 'F') { event.preventDefault(); togglePresent(); return; }
  if (key === 'o' || key === 'O') { event.preventDefault(); openOverview(); return; }
  if (key === '?' || key === 'h' || key === 'H') { event.preventDefault(); toggleHelp(); return; }
  if (key === 'b' || key === 'B') { event.preventDefault(); setBlank('black'); return; }
  if (key === 'w' || key === 'W') { event.preventDefault(); setBlank('white'); return; }

  // 焦点在按钮 / 链接上时，空格与回车交给浏览器原生激活（点击委托会处理 data-action）
  if ((key === ' ' || key === 'Enter') && isNativeControl(event.target)) return;

  if (key === 'ArrowRight' || key === 'ArrowDown' || key === ' ' || key === 'PageDown' || key === 'Enter') { event.preventDefault(); nextSlide(); return; }
  if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp' || key === 'Backspace') { event.preventDefault(); prevSlide(); return; }
  if (key === 'Home') { event.preventDefault(); firstSlide(); return; }
  if (key === 'End') { event.preventDefault(); lastSlide(); return; }
}

function onWheel(event) {
  if ((blankEl && !blankEl.hidden) || helpOpen() || overviewOpen) return;
  if (document.documentElement.scrollHeight > window.innerHeight + 8) return;
  var now = Date.now();
  if (now < wheelLockedUntil) {
    if (event.cancelable) event.preventDefault();
    return;
  }
  var unit = event.deltaMode === 1 ? 36 : 1;
  if (now - wheelLast > 220) wheelAcc = 0;
  wheelLast = now;
  wheelAcc += event.deltaY * unit;
  if (Math.abs(wheelAcc) < 48) return;
  if (event.cancelable) event.preventDefault();
  if (wheelAcc > 0) nextSlide(); else prevSlide();
  wheelAcc = 0;
  wheelLockedUntil = now + 480;
}

function onTouchStart(event) {
  wakeControls();
  if (event.touches.length !== 1) { touchX = null; touchY = null; return; }
  touchX = event.touches[0].clientX;
  touchY = event.touches[0].clientY;
}

function onTouchEnd(event) {
  if (touchX === null || !event.changedTouches.length) return;
  var dx = event.changedTouches[0].clientX - touchX;
  var dy = event.changedTouches[0].clientY - touchY;
  touchX = null;
  touchY = null;
  if (helpOpen() || overviewOpen || (blankEl && !blankEl.hidden)) return;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
    if (dx < 0) nextSlide(); else prevSlide();
  } else if (Math.abs(dy) > 56 && Math.abs(dy) > Math.abs(dx)) {
    if (dy < 0) nextSlide(); else prevSlide();
  }
}

function initPresentation() {
  buildOverview();
  if (overviewBtn) overviewBtn.addEventListener('click', function () { toggleOverview(); blurControl(overviewBtn); });
  if (presentBtn) presentBtn.addEventListener('click', function () { togglePresent(); blurControl(presentBtn); });
  if (helpBtn) helpBtn.addEventListener('click', function () { toggleHelp(); blurControl(helpBtn); });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('mousemove', wakeControls, { passive: true });
  document.addEventListener('mousedown', wakeControls, { passive: true });
  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  window.addEventListener('hashchange', function () {
    var target = readHash();
    if (target !== index) show(target, target < index ? 'prev' : 'next');
  });
  show(readHash(), 'init');
}
`;
