/**
 * PPT 放映脚本 · 幻灯片总览片段：首次打开时按页克隆 .pub-sheet 生成 240×160 缩略卡片
 * （3D 真实舞台替换为占位，避免总览里重复挂载 WebGL 场景）；点击卡片跳转并关闭。
 * 依赖核心片段：pages / total / index / pad2 / show / overviewEl / overviewBtn / body / blurControl。
 */
export const PPT_OVERVIEW_SNIPPET = String.raw`
var overviewOpen = false;

function syncOverviewActive() {
  if (!overviewEl) return;
  var cards = overviewEl.querySelectorAll('[data-pub-overview-card]');
  for (var i = 0; i < cards.length; i += 1) {
    var active = i === index;
    cards[i].classList.toggle('active', active);
    if (active) cards[i].setAttribute('aria-current', 'true');
    else cards[i].removeAttribute('aria-current');
  }
}

/** 克隆单页纸张为总览缩略图：去掉隐藏标记，真实 3D 舞台换成静态占位。 */
function buildOverviewFrame(page) {
  var frame = document.createElement('span');
  frame.className = 'pub-overview-frame';
  var sheet = page.querySelector('.pub-sheet');
  if (!sheet) return frame;
  var clone = sheet.cloneNode(true);
  var liveScenes = clone.querySelectorAll('.blk-scene3d-live');
  for (var s = 0; s < liveScenes.length; s += 1) {
    var placeholder = document.createElement('div');
    placeholder.className = 'pub-overview-scene';
    placeholder.textContent = '3D 演示 · 放映时渲染';
    if (liveScenes[s].parentNode) liveScenes[s].parentNode.replaceChild(placeholder, liveScenes[s]);
  }
  clone.removeAttribute('hidden');
  frame.appendChild(clone);
  return frame;
}

function buildOverview() {
  if (overviewEl) return;
  overviewEl = document.createElement('div');
  overviewEl.className = 'pub-overview';
  overviewEl.setAttribute('data-pub-overview', '');
  overviewEl.setAttribute('role', 'dialog');
  overviewEl.setAttribute('aria-modal', 'true');
  overviewEl.setAttribute('aria-label', '幻灯片总览');
  overviewEl.hidden = true;

  var bar = document.createElement('div');
  bar.className = 'pub-overview-bar';
  var heading = document.createElement('span');
  heading.className = 'pub-overview-heading';
  heading.textContent = '幻灯片总览 · 共 ' + total + ' 页（点击跳转，方向键切换，Esc 关闭）';
  var close = document.createElement('button');
  close.type = 'button';
  close.className = 'pub-overview-close';
  close.setAttribute('data-pub-overview-close', '');
  close.textContent = '关闭';
  bar.appendChild(heading);
  bar.appendChild(close);

  var grid = document.createElement('div');
  grid.className = 'pub-overview-grid';
  for (var i = 0; i < total; i += 1) {
    var titleText = String(pages[i].getAttribute('data-title') || '');
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'pub-overview-card';
    card.setAttribute('data-pub-overview-card', String(i));
    card.setAttribute('aria-label', '第 ' + (i + 1) + ' 页：' + titleText);
    if (i === index) { card.classList.add('active'); card.setAttribute('aria-current', 'true'); }

    var caption = document.createElement('span');
    caption.className = 'pub-overview-caption';
    var num = document.createElement('span');
    num.className = 'pub-overview-num';
    num.textContent = pad2(i + 1);
    var title = document.createElement('span');
    title.className = 'pub-overview-title';
    title.textContent = titleText;
    caption.appendChild(num);
    caption.appendChild(title);

    card.appendChild(buildOverviewFrame(pages[i]));
    card.appendChild(caption);
    grid.appendChild(card);
  }
  overviewEl.appendChild(bar);
  overviewEl.appendChild(grid);
  document.body.appendChild(overviewEl);

  overviewEl.addEventListener('click', function (event) {
    var target = event.target;
    if (!target) return;
    if (target === overviewEl || (target.closest && target.closest('[data-pub-overview-close]'))) {
      closeOverview();
      return;
    }
    var card = target.closest ? target.closest('[data-pub-overview-card]') : null;
    if (!card) return;
    goTo(card.getAttribute('data-pub-overview-card'));
    closeOverview();
  });
}

function openOverview() {
  buildOverview();
  if (!overviewEl || overviewOpen) return;
  overviewOpen = true;
  overviewEl.hidden = false;
  body.classList.add('pub-overview-open');
  if (overviewBtn) overviewBtn.setAttribute('aria-expanded', 'true');
  syncOverviewActive();
  var active = overviewEl.querySelector('.pub-overview-card.active');
  if (active && active.focus) {
    try { active.focus(); } catch (error) { /* 旧内核忽略 focus 选项 */ }
  }
  wakeControls();
}

function closeOverview() {
  if (!overviewEl || !overviewOpen) return;
  overviewOpen = false;
  overviewEl.hidden = true;
  body.classList.remove('pub-overview-open');
  if (overviewBtn) overviewBtn.setAttribute('aria-expanded', 'false');
  if (document.activeElement && overviewEl.contains(document.activeElement)) blurControl(document.activeElement);
}

function toggleOverview() {
  if (overviewOpen) closeOverview(); else openOverview();
}
`;
