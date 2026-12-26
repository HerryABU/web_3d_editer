/**
 * PPT 放映脚本 · 黑白屏片段：B 黑屏 / W 白屏，任意键或点击恢复（由 keys 片段调用）。
 * 依赖核心片段：blankEl / body / wakeControls；静态元素由 presentation-markup.ts 的 buildPresentationOverlays 输出。
 */
export const PPT_BLANK_SNIPPET = String.raw`
var blankTone = '';

function setBlank(tone) {
  if (!blankEl) return;
  blankTone = tone;
  blankEl.setAttribute('data-pub-blank', tone);
  blankEl.hidden = false;
  body.classList.add('pub-blank-on');
  wakeControls();
}

function clearBlank() {
  if (!blankEl || blankEl.hidden) return;
  blankTone = '';
  blankEl.hidden = true;
  blankEl.removeAttribute('data-pub-blank');
  body.classList.remove('pub-blank-on');
}

if (blankEl) blankEl.addEventListener('click', clearBlank);
`;
