/**
 * PPT 放映脚本 · 全屏放映片段：requestFullscreen / exitFullscreen 与 fullscreenchange 同步，
 * 全屏时给 body 加 pub-presenting；2.4 秒无操作后加 pub-idle 自动隐藏控制条并隐藏鼠标指针；
 * 浏览器不支持或拒绝全屏时退化为页面内放映（同样隐藏控制条）。
 * 依赖核心片段：body / presentBtn / overviewEl / helpEl / blankEl；其它片段可调用 wakeControls / setPresenting。
 */
export const PPT_FULLSCREEN_SNIPPET = String.raw`
var presenting = false;
var idleTimer = null;
var IDLE_DELAY = 2400;

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

/** 唤醒控制条并重新计时：放映中且没有浮层遮挡时，IDLE_DELAY 后进入 pub-idle。 */
function wakeControls() {
  body.classList.remove('pub-idle');
  if (idleTimer) { window.clearTimeout(idleTimer); idleTimer = null; }
  if (!presenting) return;
  idleTimer = window.setTimeout(function () {
    idleTimer = null;
    var covered = (overviewEl && !overviewEl.hidden) || (helpEl && !helpEl.hidden) || (blankEl && !blankEl.hidden);
    if (presenting && !covered) body.classList.add('pub-idle');
  }, IDLE_DELAY);
}

function setPresenting(active) {
  var next = Boolean(active);
  if (presenting === next) return;
  presenting = next;
  body.classList.toggle('pub-presenting', presenting);
  if (presentBtn) {
    presentBtn.textContent = presenting ? '退出放映' : '放映';
    presentBtn.setAttribute('aria-pressed', presenting ? 'true' : 'false');
  }
  if (!presenting) body.classList.remove('pub-idle');
  wakeControls();
}

function requestPresent() {
  var root = document.documentElement;
  var request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (request) {
    try {
      var pending = request.call(root);
      if (pending && typeof pending.then === 'function') {
        pending.then(function () { setPresenting(true); }, function () { setPresenting(true); });
      } else {
        setPresenting(true);
      }
      return;
    } catch (error) {
      /* 退化到页面内放映 */
    }
  }
  setPresenting(true);
}

function exitPresent() {
  var exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (fullscreenElement() && exit) {
    try {
      var pending = exit.call(document);
      if (pending && typeof pending.then === 'function') {
        pending.then(function () { setPresenting(false); }, function () { setPresenting(false); });
        return;
      }
    } catch (error) {
      /* 忽略并强制复位 UI 状态 */
    }
  }
  setPresenting(false);
}

function togglePresent() {
  if (presenting || fullscreenElement()) exitPresent(); else requestPresent();
}

function onFullscreenChange() {
  setPresenting(Boolean(fullscreenElement()));
}
`;
