import type { ProjectMode } from '@web3d/project-model';
import { DYNAMIC_BLOCK_LIGHT_CSS, dynamicBlockCss } from './block-styles.ts';

const BASE_CSS = `* { box-sizing: border-box; }
:root {
  --bg: #0b1020;
  --panel: rgba(13, 18, 34, 0.78);
  --text: #e8eefc;
  --muted: #9fb0d0;
  --accent: #4c8dff;
  --border: rgba(255, 255, 255, 0.1);
}
html, body { margin: 0; min-height: 100%; }
body { font-family: 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; background: var(--bg); color: var(--text); }
#app { min-height: 100vh; }
button { font: inherit; }

/* 共享文本块渲染 */
.blocks { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 16px; width: 100%; }
.blk-heading { flex: 1 1 100%; margin: 4px 0 0; line-height: 1.25; letter-spacing: -0.01em; }
.blk-heading.level-1 { font-size: 38px; }
.blk-heading.level-2 { font-size: 28px; }
.blk-heading.level-3 { font-size: 20px; }
.blk-paragraph { flex: 1 1 100%; margin: 0; line-height: 1.75; font-size: 15px; color: #c9d6ee; }
.blk-bullets { flex: 1 1 100%; margin: 0; padding-left: 20px; line-height: 1.85; font-size: 15px; color: #c9d6ee; }
.blk-bullets li::marker { color: var(--accent); }
.blk-callout { flex: 1 1 100%; padding: 11px 14px; border-radius: 10px; border-left: 4px solid var(--accent); background: rgba(76, 141, 255, 0.12); line-height: 1.65; font-size: 14px; }
.blk-callout.tone-success { border-left-color: #3fc77a; background: rgba(63, 199, 122, 0.14); }
.blk-callout.tone-warn { border-left-color: #f59e0b; background: rgba(245, 158, 11, 0.14); }
.blk-stat { flex: 0 1 auto; min-width: 118px; display: flex; flex-direction: column; gap: 4px; padding: 10px 14px; border-radius: 10px; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); }
.blk-stat span { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.blk-stat strong { font-size: 22px; line-height: 1.2; }
.blk-control { display: flex; flex: 0 0 auto; align-items: center; gap: 8px; margin: 4px 0; font-size: 13px; }
.blk-control > span { font-weight: 600; }
.blk-control select, .blk-control input[type="text"] { border: 1px solid var(--line); border-radius: 6px; padding: 6px 9px; font: inherit; background: #fff; color: var(--ink); }
.blk-control input[type="range"] { flex: 1; accent-color: #2563eb; }
.blk-control output { min-width: 36px; text-align: right; font-variant-numeric: tabular-nums; color: #2563eb; }
.blk-button { flex: 0 0 auto; cursor: pointer; border: none; border-radius: 999px; padding: 10px 22px; font-weight: 600; background: var(--accent); color: #fff; transition: transform 0.15s ease, filter 0.15s ease; }
.blk-button:hover { filter: brightness(1.1); transform: translateY(-1px); }
${dynamicBlockCss()}
`;

const PROJECT_CSS = `#render-canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; }
body { background: #0b1020; color: #e8eefc; overflow-x: hidden; }
.project-shell { position: relative; z-index: 1; min-height: 100vh; display: flex; flex-direction: column; background: linear-gradient(120deg, rgba(8, 12, 24, 0.88), rgba(8, 12, 24, 0.42)); }
.project-nav { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; padding: 16px 28px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); backdrop-filter: blur(10px); }
.project-brand { font-weight: 800; letter-spacing: 0.08em; color: #7aa2f7; }
.project-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.project-tabs button { border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.04); color: #c7d4ee; border-radius: 999px; padding: 6px 14px; cursor: pointer; }
.project-tabs button.active { background: #2f6fe4; border-color: #2f6fe4; color: #fff; }
.project-stage { flex: 1; display: flex; align-items: center; justify-content: center; padding: 44px 24px; }
.project-card { width: min(780px, 100%); padding: 36px 40px; border-radius: 22px; background: rgba(13, 18, 34, 0.8); border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45); backdrop-filter: blur(12px); animation: card-in 0.35s ease both; }
.eyebrow { margin: 0 0 8px; font-size: 12px; letter-spacing: 0.18em; color: #7aa2f7; }
.project-card h1 { margin: 0 0 6px; font-size: 34px; line-height: 1.2; }
.project-card .subtitle { margin: 0 0 20px; color: #9fb0d0; font-size: 15px; }
.project-pager { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 28px; border-top: 1px solid rgba(255, 255, 255, 0.08); color: #9fb0d0; font-size: 13px; backdrop-filter: blur(8px); }
.project-pager button { border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.06); color: #e8eefc; border-radius: 999px; padding: 6px 16px; cursor: pointer; }
.project-pager button:disabled { opacity: 0.35; cursor: not-allowed; }
@keyframes card-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
`;

const DEMO_CSS = `#render-canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; z-index: 0; }
body { background: #05070d; color: #eef3ff; overflow: hidden; }
.demo-shell { position: relative; z-index: 1; min-height: 100vh; display: flex; align-items: center; padding: 6vw; pointer-events: none; }
.demo-hero { pointer-events: auto; width: min(640px, 100%); padding: 32px 36px; border-radius: 24px; background: rgba(8, 12, 24, 0.74); border: 1px solid rgba(255, 255, 255, 0.12); backdrop-filter: blur(14px); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5); animation: demo-in 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.demo-brand { margin: 0 0 10px; color: #7aa2f7; font-weight: 700; letter-spacing: 0.16em; font-size: 12px; text-transform: uppercase; }
.demo-hero h1 { margin: 0 0 6px; font-size: clamp(28px, 4vw, 44px); line-height: 1.15; }
.demo-hero .subtitle { margin: 0 0 18px; color: #a8b8d8; font-size: 16px; }
.demo-hint { margin: 14px 0 0; color: #7fe0a8; font-size: 13px; }
.demo-corner { position: fixed; right: 22px; bottom: 18px; font-size: 11px; letter-spacing: 0.16em; color: rgba(255, 255, 255, 0.45); }
@keyframes demo-in { from { opacity: 0; transform: translateY(18px) scale(0.98); } to { opacity: 1; transform: none; } }
`;

const DOCUMENT_CSS = `:root {
  --paper: #ffffff;
  --ink: #1c2433;
  --ink-soft: #55627a;
  --line: #d9e1ee;
  --slide-bg: #eef2f8;
  --accent: #2563eb;
  --muted: #55627a;
}
body { background: var(--slide-bg); color: var(--ink); }
.doc-header { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 14px; padding: 12px 24px; background: rgba(255, 255, 255, 0.88); border-bottom: 1px solid var(--line); backdrop-filter: blur(10px); }
.doc-brand { font-weight: 700; letter-spacing: 0.04em; }
.doc-switch { display: flex; gap: 6px; margin-left: auto; }
.doc-switch button { border: 1px solid var(--line); background: #fff; color: var(--ink-soft); border-radius: 999px; padding: 5px 14px; cursor: pointer; }
.doc-switch button.active { background: #2563eb; border-color: #2563eb; color: #fff; }
.doc-counter { font-size: 12px; color: var(--ink-soft); min-width: 52px; text-align: right; }
.slide-stage { min-height: calc(100vh - 54px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 36px 24px; }
.slide-sheet { width: min(900px, 100%); aspect-ratio: 16 / 9; background: var(--paper); border-radius: 14px; box-shadow: 0 24px 60px rgba(31, 45, 77, 0.16); padding: 48px 56px; overflow: auto; animation: slide-in 0.3s ease both; }
.slide-sheet h1 { margin: 8px 0 6px; font-size: clamp(26px, 3.4vw, 40px); line-height: 1.2; }
.slide-sheet .subtitle { color: var(--ink-soft); margin: 0 0 22px; font-size: 16px; }
.slide-sheet .eyebrow { color: #2563eb; }
.slide-controls { display: flex; align-items: center; gap: 14px; }
.slide-controls button { border: 1px solid var(--line); background: #fff; color: var(--ink); border-radius: 999px; padding: 7px 18px; cursor: pointer; }
.slide-controls button:disabled { opacity: 0.4; cursor: not-allowed; }
.slide-dots { display: flex; gap: 6px; }
.slide-dots i { width: 8px; height: 8px; border-radius: 50%; background: #c3cee0; display: block; }
.slide-dots i.active { background: #2563eb; }
.doc-layout { display: flex; gap: 24px; max-width: 1180px; margin: 0 auto; padding: 28px 24px 80px; align-items: flex-start; }
.doc-outline { position: sticky; top: 78px; width: 200px; flex: 0 0 200px; display: flex; flex-direction: column; gap: 4px; }
.doc-outline a { color: var(--ink-soft); text-decoration: none; padding: 6px 10px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.doc-outline a:hover { background: #e3ebf9; color: #1d4ed8; }
.doc-paper { flex: 1; min-width: 0; background: var(--paper); border-radius: 12px; box-shadow: 0 20px 50px rgba(31, 45, 77, 0.12); padding: 48px 56px; }
.doc-section + .doc-section { margin-top: 40px; padding-top: 32px; border-top: 1px dashed var(--line); }
.doc-section h1 { margin: 0 0 6px; font-size: 30px; line-height: 1.25; }
.doc-section .subtitle { margin: 0 0 18px; color: var(--ink-soft); font-size: 15px; }
.doc-section .eyebrow { color: #2563eb; }
/* 浅色主题下的文本块 */
${DYNAMIC_BLOCK_LIGHT_CSS}
body .blk-heading { color: var(--ink); }
body .blk-paragraph, body .blk-bullets { color: #2c3a52; }
body .blk-bullets li::marker { color: #2563eb; }
body .blk-callout { background: #eef4ff; border-left-color: #2563eb; color: #1e3a8a; }
body .blk-callout.tone-success { background: #ecfdf3; border-left-color: #16a34a; color: #166534; }
body .blk-callout.tone-warn { background: #fff7ed; border-left-color: #f59e0b; color: #92400e; }
body .blk-stat { background: #f3f6fb; border-color: var(--line); }
body .blk-stat span { color: var(--ink-soft); }
body .blk-stat strong { color: #1d4ed8; }
body .blk-button { background: #2563eb; }
@keyframes slide-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (max-width: 860px) {
  .slide-sheet { aspect-ratio: auto; padding: 30px 24px; }
  .doc-layout { flex-direction: column; }
  .doc-outline { position: static; width: 100%; flex: none; flex-direction: row; flex-wrap: wrap; }
  .doc-paper { padding: 28px 22px; }
}
`;

const GAME_CSS = `body { background: #06080f; color: #eef3ff; overflow: hidden; }
.game-root { position: relative; width: 100vw; height: 100vh; overflow: hidden; }
.game-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
.game-hud { position: absolute; inset: 0; pointer-events: none; display: flex; flex-direction: column; justify-content: space-between; padding: 20px 24px; }
.game-hud-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.game-badge { display: inline-block; padding: 5px 12px; border-radius: 999px; background: rgba(76, 141, 255, 0.18); border: 1px solid rgba(76, 141, 255, 0.5); color: #9dc0ff; font-size: 12px; letter-spacing: 0.12em; }
.game-title { margin: 8px 0 2px; font-size: 24px; }
.game-subtitle { margin: 0; color: #a8b8d8; font-size: 13px; }
.game-stats { display: flex; gap: 10px; }
.game-stat { min-width: 92px; padding: 10px 14px; border-radius: 12px; background: rgba(9, 13, 26, 0.72); border: 1px solid rgba(255, 255, 255, 0.12); backdrop-filter: blur(8px); }
.game-stat span { display: block; font-size: 10px; letter-spacing: 0.12em; color: #8fa1c2; text-transform: uppercase; }
.game-stat strong { font-size: 20px; }
.game-meter { height: 8px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); overflow: hidden; margin-top: 12px; width: min(420px, 60vw); }
.game-meter i { display: block; height: 100%; background: linear-gradient(90deg, #4c8dff, #7fe0a8); border-radius: inherit; transition: width 0.15s linear; }
.game-controls { display: flex; align-items: center; gap: 12px; color: #9fb0d0; font-size: 12px; background: rgba(9, 13, 26, 0.6); padding: 8px 14px; border-radius: 999px; width: fit-content; border: 1px solid rgba(255, 255, 255, 0.08); }
.game-controls kbd { display: inline-block; padding: 2px 6px; border-radius: 4px; background: rgba(255, 255, 255, 0.12); border: 1px solid rgba(255, 255, 255, 0.2); font-family: inherit; font-size: 11px; color: #e8eefc; }
.game-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; background: radial-gradient(circle at 50% 30%, rgba(30, 58, 138, 0.4), rgba(4, 6, 12, 0.92)); overflow-y: auto; }
.game-panel { width: min(860px, 100%); padding: 28px 32px; border-radius: 22px; background: rgba(11, 16, 32, 0.9); border: 1px solid rgba(255, 255, 255, 0.12); box-shadow: 0 30px 90px rgba(0, 0, 0, 0.55); backdrop-filter: blur(14px); }
.game-kicker { margin: 0 0 8px; color: #7aa2f7; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; }
.game-panel h1 { margin: 0 0 6px; font-size: clamp(26px, 3.6vw, 38px); }
.game-panel .game-lead { margin: 0 0 20px; color: #a8b8d8; line-height: 1.7; }
.level-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin: 18px 0 4px; }
.level-card { text-align: left; cursor: pointer; padding: 16px 18px; border-radius: 16px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); color: #eef3ff; transition: transform 0.15s ease, border-color 0.15s ease, background 0.15s ease; }
.level-card:hover { transform: translateY(-2px); border-color: #4c8dff; background: rgba(76, 141, 255, 0.12); }
.level-index { font-size: 11px; letter-spacing: 0.14em; color: #7aa2f7; }
.level-title { margin: 6px 0 4px; font-size: 17px; }
.level-meta { font-size: 12px; color: #9fb0d0; line-height: 1.6; }
.level-goal { display: inline-block; margin-top: 8px; padding: 3px 10px; border-radius: 999px; font-size: 11px; background: rgba(127, 224, 168, 0.14); color: #7fe0a8; }
.game-result { text-align: center; }
.game-result h2 { margin: 0 0 8px; font-size: 30px; }
.game-result p { margin: 0 0 20px; color: #a8b8d8; }
.game-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
.game-actions button, .level-launch { cursor: pointer; border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.06); color: #eef3ff; border-radius: 999px; padding: 9px 20px; font-weight: 600; }
.game-actions button.primary, .level-launch.primary { background: #2f6fe4; border-color: #2f6fe4; color: #fff; }
.game-actions button:hover, .level-launch:hover { filter: brightness(1.1); }
.game-tip { margin-top: 20px; padding-top: 16px; border-top: 1px solid rgba(255, 255, 255, 0.1); display: grid; gap: 8px; }
.brief-blocks .blk-paragraph, .brief-blocks .blk-bullets { font-size: 13px; }
.game-start-entry { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 6px; font-size: 14px; }
.level-entry { display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #f59e0b; color: #1f2937; font-size: 10px; font-weight: 700; letter-spacing: 0; }
`;

/** 按模式拼装独立项目样式表（Vue / React 共用）。 */
export function buildStyles(mode: ProjectMode): string {
  const modeCss = mode === 'project' ? PROJECT_CSS
    : mode === 'demo' ? DEMO_CSS
      : mode === 'document' ? DOCUMENT_CSS
        : GAME_CSS;
  return `${BASE_CSS}\n/* ===== ${mode} mode ===== */\n${modeCss}`;
}
