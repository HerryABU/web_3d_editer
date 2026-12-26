import { GAME_GOAL_LABELS, describeLevelGoal, type PageDocument, type ProjectDocument } from '@web3d/project-model';
import { escapeHtml } from '../emit/common/text.ts';

/** 编辑器预览专用入口：由编辑器与生成的项目文件一起交给 preview-runtime 打包。 */
export const GAME_PREVIEW_ENTRY = 'src/__preview.ts';

const GAME_OVERLAY_CSS = `#studio-overlay { position: fixed; inset: 0; z-index: 2; pointer-events: none; font-family: 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; color: #eef3ff; }
#studio-overlay [hidden] { display: none !important; }
#studio-overlay .gv-screen { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; overflow-y: auto; pointer-events: auto; background: radial-gradient(circle at 50% 30%, rgba(30, 58, 138, 0.42), rgba(4, 6, 12, 0.9)); }
#studio-overlay .gv-panel { width: min(840px, 100%); padding: 26px 30px; border-radius: 22px; background: rgba(11, 16, 32, 0.9); border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 30px 90px rgba(0, 0, 0, 0.55); backdrop-filter: blur(14px); }
#studio-overlay .gv-kicker { margin: 0 0 8px; color: #7aa2f7; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; }
#studio-overlay .gv-panel h1 { margin: 0 0 6px; font-size: clamp(26px, 3.6vw, 36px); }
#studio-overlay .gv-lead { margin: 0 0 18px; color: #a8b8d8; line-height: 1.7; font-size: 13px; }
#studio-overlay .gv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin: 16px 0 4px; }
#studio-overlay .gv-card { text-align: left; cursor: pointer; padding: 14px 16px; border-radius: 16px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); color: #eef3ff; font: inherit; transition: transform 0.15s ease, border-color 0.15s ease, background 0.15s ease; }
#studio-overlay .gv-card:hover { transform: translateY(-2px); border-color: #4c8dff; background: rgba(76, 141, 255, 0.14); }
#studio-overlay .gv-index { font-size: 11px; letter-spacing: 0.14em; color: #7aa2f7; }
#studio-overlay .gv-card-title { margin: 6px 0 4px; font-size: 16px; font-weight: 600; }
#studio-overlay .gv-card-meta { font-size: 12px; color: #9fb0d0; line-height: 1.6; }
#studio-overlay .gv-goal { display: inline-block; margin-top: 8px; padding: 3px 10px; border-radius: 999px; font-size: 11px; background: rgba(127, 224, 168, 0.14); color: #7fe0a8; }
#studio-overlay .gv-tip { margin: 16px 0 0; padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.1); color: #8fa1c2; font-size: 12px; }
#studio-overlay .gv-hud { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; padding: 18px 22px; pointer-events: none; }
#studio-overlay .gv-hud-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
#studio-overlay .gv-badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(76, 141, 255, 0.2); border: 1px solid rgba(76, 141, 255, 0.5); color: #9dc0ff; font-size: 12px; letter-spacing: 0.12em; }
#studio-overlay .gv-title { margin: 8px 0 2px; font-size: 22px; }
#studio-overlay .gv-goal-text { margin: 0; color: #a8b8d8; font-size: 13px; }
#studio-overlay .gv-stats { display: flex; gap: 10px; }
#studio-overlay .gv-stat { min-width: 88px; padding: 9px 13px; border-radius: 12px; background: rgba(9, 13, 26, 0.75); border: 1px solid rgba(255, 255, 255, 0.12); }
#studio-overlay .gv-stat span { display: block; font-size: 10px; letter-spacing: 0.12em; color: #8fa1c2; text-transform: uppercase; }
#studio-overlay .gv-stat strong { font-size: 19px; }
#studio-overlay .gv-meter { height: 8px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden; width: min(420px, 60vw); margin-top: 10px; }
#studio-overlay .gv-meter i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #4c8dff, #7fe0a8); border-radius: inherit; transition: width 0.15s linear; }
#studio-overlay .gv-controls { margin-top: 10px; color: #c7d4ee; font-size: 12px; background: rgba(9, 13, 26, 0.65); padding: 7px 13px; border-radius: 999px; width: fit-content; border: 1px solid rgba(255, 255, 255, 0.1); }
#studio-overlay .gv-result { text-align: center; pointer-events: auto; }
#studio-overlay .gv-result h2 { margin: 0 0 8px; font-size: 28px; }
#studio-overlay .gv-result p { margin: 0 0 18px; color: #a8b8d8; }
#studio-overlay .gv-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
#studio-overlay .gv-actions button { cursor: pointer; border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.06); color: #eef3ff; border-radius: 999px; padding: 9px 19px; font: inherit; font-weight: 600; }
#studio-overlay .gv-actions button.gv-primary { background: #2f6fe4; border-color: #2f6fe4; color: #fff; }
#studio-overlay .gv-start { display: inline-flex; align-items: center; gap: 6px; margin: 12px 0 2px; cursor: pointer; border: 1px solid #2f6fe4; background: #2f6fe4; color: #fff; border-radius: 999px; padding: 9px 20px; font: inherit; font-weight: 700; }
#studio-overlay .gv-entry { display: inline-block; margin-left: 4px; padding: 1px 7px; border-radius: 999px; background: #f59e0b; color: #1f2937; font-size: 10px; font-weight: 700; letter-spacing: 0; }
#studio-overlay .gv-card.is-entry { border-color: #f59e0b; }`;

function levelCard(page: PageDocument, index: number, isEntry: boolean): string {
  const level = page.level;
  if (!level) return '';
  const timeText = level.timeLimit > 0 ? `限时 ${level.timeLimit}s` : '不限时';
  return `<button class="gv-card${isEntry ? ' is-entry' : ''}" data-level="${index}">
  <span class="gv-index">LEVEL ${String(index + 1).padStart(2, '0')}${isEntry ? ' <span class="gv-entry">入口</span>' : ''}</span>
  <div class="gv-card-title">${escapeHtml(page.title)}</div>
  ${page.subtitle ? `<div class="gv-card-meta">${escapeHtml(page.subtitle)}</div>` : ''}
  <span class="gv-goal">${escapeHtml(GAME_GOAL_LABELS[level.goal])} · ${escapeHtml(describeLevelGoal(level))}</span>
  <div class="gv-card-meta">${escapeHtml(timeText)} · 奖励：${escapeHtml(level.reward)}</div>
</button>`;
}

/**
 * 游戏模式编辑器预览的叠加层：关卡选择面板、HUD 与结算面板。
 * 实际数值由 `gamePreviewEntrySource()` 生成的入口驱动（直接运行生成的 core/runtime）。
 */
export function renderGamePreviewOverlayHtml(project: ProjectDocument): string {
  const levels = project.pages.filter((page) => page.kind === 'level' && page.level);
  const total = levels.length;
  const entryIndex = levels.findIndex((page) => page.id === project.entryPageId);
  const entryStart = entryIndex >= 0
    ? `<button class="gv-start" data-level="${entryIndex}">▶ 从入口关卡开始</button>` : '';
  return `<div id="studio-overlay">
<style>
${GAME_OVERLAY_CSS}
</style>
<div class="gv-screen" id="gv-levels">
  <section class="gv-panel">
    <p class="gv-kicker">GAME MODE · ${escapeHtml(project.framework.toUpperCase())} · ${total} LEVELS${entryIndex >= 0 ? ' · 入口 LEVEL ' + String(entryIndex + 1).padStart(2, '0') : ''}</p>
    <h1>${escapeHtml(project.name)}</h1>
    <p class="gv-lead">游戏从「游戏入口」关卡开始（入口在页面设计里定义）：也可任选一关挑战，WASD / 方向键移动，完成每关目标即可通关。</p>
    ${entryStart}
    <div class="gv-grid">
      ${levels.map((page, index) => levelCard(page, index, index === entryIndex)).join('\n')}
    </div>
    <p class="gv-tip">编辑器预览：直接运行生成的游戏核心逻辑（collect / reach / survive）与 ${escapeHtml(project.scene.engine === 'threejs' ? 'Three.js' : 'Babylon.js')} 运行时。</p>
  </section>
</div>
<div class="gv-hud" id="gv-hud" hidden>
  <div class="gv-hud-top">
    <div>
      <span class="gv-badge" id="gv-badge"></span>
      <h1 class="gv-title" id="gv-title"></h1>
      <p class="gv-goal-text" id="gv-goal-text"></p>
    </div>
    <div class="gv-stats">
      <div class="gv-stat"><span>进度</span><strong id="gv-progress"></strong></div>
      <div class="gv-stat"><span>剩余时间</span><strong id="gv-time"></strong></div>
    </div>
  </div>
  <div>
    <div class="gv-meter"><i id="gv-meter-fill"></i></div>
    <div class="gv-controls">W / A / S / D 或方向键移动</div>
  </div>
</div>
<div class="gv-screen" id="gv-result" hidden>
  <section class="gv-panel gv-result">
    <h2 id="gv-result-title"></h2>
    <p id="gv-result-text"></p>
    <div class="gv-actions">
      <button class="gv-primary" data-action="next" id="gv-next" hidden>下一关</button>
      <button class="gv-primary" data-action="retry" id="gv-retry" hidden>重试</button>
      <button data-action="exit">返回关卡选择</button>
    </div>
  </section>
</div>
</div>`;
}

/**
 * 生成 `src/__preview.ts` 源码（TypeScript）：
 * 导入生成项目的 content 与 game/runtime，直接驱动关卡选择、HUD 与结算面板。
 */
export function gamePreviewEntrySource(): string {
  return `// 编辑器预览入口（不参与导出）：直接运行生成的游戏运行时与核心逻辑。
import { GOAL_LABEL, PAGES, goalText } from './content';
import { ENTRY_LEVEL_INDEX } from './game/entry';
import { createGame } from './game/runtime';
import type { GameSnapshot } from './game/core';

const LEVELS = PAGES.filter((page) => page.kind === 'level' && page.level);

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing game preview element: #' + id);
  return node as unknown as T;
}

function setText(id: string, text: string): void {
  const node = document.getElementById(id);
  if (node) node.textContent = text;
}

const screens = { levels: el('gv-levels'), hud: el('gv-hud'), result: el('gv-result') };

function show(screen: 'levels' | 'hud' | 'result'): void {
  screens.levels.hidden = screen !== 'levels';
  screens.hud.hidden = screen !== 'hud';
  screens.result.hidden = screen !== 'result';
}

let active = ENTRY_LEVEL_INDEX;
const canvas = el<HTMLCanvasElement>('render-canvas');

function renderHud(snapshot: GameSnapshot): void {
  const page = LEVELS[snapshot.levelIndex] || LEVELS[0];
  const level = page.level!;
  const percent = Math.max(0, Math.min(100, Math.round((snapshot.progress / Math.max(1, snapshot.target)) * 100)));
  const progressText = level.goal === 'survive'
    ? Math.floor(snapshot.progress) + ' / ' + snapshot.target + 's'
    : snapshot.progress + ' / ' + snapshot.target;
  setText('gv-badge', 'LEVEL ' + String(snapshot.levelIndex + 1).padStart(2, '0') + ' / ' + String(LEVELS.length).padStart(2, '0') + ' · ' + GOAL_LABEL[level.goal]);
  setText('gv-title', page.title);
  setText('gv-goal-text', page.subtitle ? page.subtitle + ' · ' + goalText(level) : goalText(level));
  setText('gv-progress', progressText);
  setText('gv-time', level.timeLimit > 0 ? Math.max(0, snapshot.timeLeft).toFixed(1) + 's' : '不限时');
  el('gv-meter-fill').style.width = percent + '%';
}

const game = createGame(canvas, {
  onUpdate: (snapshot: GameSnapshot) => {
    if (snapshot.status === 'idle') return;
    if (snapshot.status === 'won' || snapshot.status === 'lost') {
      const won = snapshot.status === 'won';
      setText('gv-result-title', won ? '关卡完成' : '挑战失败');
      setText('gv-result-text', snapshot.message);
      el<HTMLButtonElement>('gv-next').hidden = !(won && active + 1 < LEVELS.length);
      el<HTMLButtonElement>('gv-retry').hidden = won;
      el('gv-meter-fill').style.width = '100%';
      show('result');
      return;
    }
    renderHud(snapshot);
    show('hud');
  },
});

function start(index: number): void {
  const page = LEVELS[index];
  if (!page || !page.level) return;
  active = index;
  setText('gv-result-title', '');
  setText('gv-result-text', '');
  show('hud');
  game.startLevel(index);
}

screens.levels.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  const card = target && target.closest ? target.closest('[data-level]') as HTMLElement | null : null;
  if (card && card.dataset.level !== undefined) start(Number(card.dataset.level));
});

screens.result.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  const button = target && target.closest ? target.closest('[data-action]') as HTMLElement | null : null;
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'retry') start(active);
  else if (action === 'next' && active + 1 < LEVELS.length) start(active + 1);
  else if (action === 'exit') {
    game.stop();
    show('levels');
  }
});
`;
}
