/**
 * 放映（PPT 预设）专属样式：进度条、放映控件自动隐藏、翻页转场、黑/白屏、幻灯片总览、快捷键帮助与打印。
 * 追加在 publish-html.ts 的 PUBLISH_CSS 之后；滚动 / 静态预设不会输出这些 DOM，规则不会生效。
 */
export const PRESENTATION_CSS = `/* ===== presentation (ppt preset) ===== */
.pub-progress { position: fixed; top: 0; left: 0; right: 0; height: 4px; z-index: 20; background: rgba(37, 99, 235, 0.12); pointer-events: none; }
.pub-progress i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #2563eb, #22c1c3); transition: width 280ms ease; }
.pub-controls { max-width: calc(100vw - 24px); flex-wrap: wrap; justify-content: center; border-radius: 22px; transition: opacity 220ms ease, transform 220ms ease; }
.pub-controls-sep { width: 1px; height: 18px; background: #d9e1ee; }
button.pub-btn { font: inherit; cursor: pointer; }
body.pub-presenting.pub-idle { cursor: none; }
body.pub-presenting.pub-idle .pub-controls { opacity: 0; pointer-events: none; transform: translate(-50%, 8px); }
.pub-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }

/* 翻页转场：方向感知滑入 / 淡入 / 缩放；尊重系统「减少动态效果」 */
.pub-page[data-pub-enter="next"] .pub-sheet { animation: pub-in-next 340ms cubic-bezier(0.22, 0.8, 0.3, 1); }
.pub-page[data-pub-enter="prev"] .pub-sheet { animation: pub-in-prev 340ms cubic-bezier(0.22, 0.8, 0.3, 1); }
.pub-page[data-pub-enter="fade"] .pub-sheet { animation: pub-in-fade 280ms ease-out; }
.pub-page[data-pub-enter="zoom"] .pub-sheet { animation: pub-in-zoom 320ms cubic-bezier(0.22, 0.8, 0.3, 1); }
@keyframes pub-in-next { from { opacity: 0; transform: translateX(44px) scale(0.985); } to { opacity: 1; transform: none; } }
@keyframes pub-in-prev { from { opacity: 0; transform: translateX(-44px) scale(0.985); } to { opacity: 1; transform: none; } }
@keyframes pub-in-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes pub-in-zoom { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .pub-page[data-pub-enter] .pub-sheet { animation: none; } }

/* 黑屏 / 白屏（B / W，任意键或点击恢复） */
.pub-blank { position: fixed; inset: 0; z-index: 40; cursor: pointer; }
.pub-blank[hidden] { display: none; }
.pub-blank[data-pub-blank="black"] { background: #000; }
.pub-blank[data-pub-blank="white"] { background: #fff; }

/* 幻灯片总览：克隆每页 .pub-sheet 以 0.25 比例缩略（240×160），3D 舞台替换为占位 */
.pub-overview { position: fixed; inset: 0; z-index: 30; overflow-y: auto; padding: 36px 24px 56px; background: rgba(12, 18, 32, 0.9); }
.pub-overview[hidden] { display: none; }
.pub-overview-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; max-width: 1128px; margin: 0 auto 22px; color: #e8eefb; }
.pub-overview-heading { font-size: 14px; letter-spacing: 0.08em; }
.pub-overview-close { border: 1px solid rgba(232, 238, 251, 0.32); background: transparent; color: #e8eefb; border-radius: 999px; padding: 6px 14px; cursor: pointer; font: inherit; font-size: 12px; }
.pub-overview-grid { display: grid; grid-template-columns: repeat(auto-fill, 240px); gap: 22px 20px; justify-content: center; max-width: 1128px; margin: 0 auto; }
.pub-overview-card { display: flex; flex-direction: column; gap: 8px; width: 240px; padding: 0; border: none; background: none; color: #e8eefb; font: inherit; text-align: left; cursor: pointer; }
.pub-overview-frame { position: relative; display: block; width: 240px; height: 160px; overflow: hidden; border-radius: 10px; background: #fff; border: 2px solid transparent; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35); }
.pub-overview-card:hover .pub-overview-frame { border-color: rgba(96, 165, 250, 0.65); }
.pub-overview-card.active .pub-overview-frame { border-color: #60a5fa; box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.32), 0 10px 26px rgba(0, 0, 0, 0.35); }
.pub-overview-frame .pub-sheet { position: absolute; top: 0; left: 0; width: 960px; min-width: 960px; height: 640px; min-height: 0; padding: 48px 56px; border-radius: 16px; box-shadow: none; overflow: hidden; transform: scale(0.25); transform-origin: top left; pointer-events: none; }
.pub-overview-scene { display: flex; align-items: center; justify-content: center; height: 280px; border-radius: 12px; background: #0a1020; color: #9fb4d9; font-size: 13px; letter-spacing: 0.08em; }
.pub-overview-caption { display: flex; align-items: baseline; gap: 8px; font-size: 13px; min-width: 0; }
.pub-overview-num { color: #7dd3fc; font-size: 11px; letter-spacing: 0.14em; }
.pub-overview-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 快捷键帮助浮层 */
.pub-help { position: fixed; inset: 0; z-index: 35; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(12, 18, 32, 0.78); }
.pub-help[hidden] { display: none; }
.pub-help-card { width: min(520px, 100%); padding: 28px 30px 24px; border-radius: 16px; background: #fff; color: #1c2433; box-shadow: 0 28px 70px rgba(8, 14, 28, 0.4); }
.pub-help-eyebrow { margin: 0 0 4px; font-size: 11px; letter-spacing: 0.2em; color: #2563eb; }
.pub-help-card h2 { margin: 0 0 16px; font-size: 22px; }
.pub-help-keys { display: grid; gap: 10px; margin: 0 0 20px; }
.pub-help-keys > div { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding-bottom: 8px; border-bottom: 1px solid #e6ecf6; }
.pub-help-keys dt { font-size: 13px; white-space: nowrap; }
.pub-help-keys dd { margin: 0; font-size: 13px; color: #55627a; text-align: right; }
.pub-help-keys kbd { display: inline-block; min-width: 18px; padding: 1px 6px; border: 1px solid #cfd9e8; border-bottom-width: 2px; border-radius: 6px; background: #f7f9fd; font: inherit; font-size: 12px; text-align: center; }
.pub-help-close { display: block; margin-left: auto; border: none; border-radius: 999px; padding: 8px 20px; background: #2563eb; color: #fff; font: inherit; font-size: 13px; cursor: pointer; }

/* 打印：即使在 PPT 预设下页面被 hidden，打印 / 另存 PDF 时也逐页输出全部幻灯片 */
@media print {
  body.pub-export { background: #fff; }
  body.pub-export .pub-page[hidden] { display: flex !important; }
  body.pub-export .pub-page { min-height: 0; padding: 0 0 18px; align-items: flex-start; break-after: page; page-break-after: always; }
  body.pub-export .pub-page:last-of-type { break-after: auto; page-break-after: auto; padding-bottom: 0; }
  .pub-controls, .pub-progress, .pub-overview, .pub-help, .pub-blank, .pub-sr { display: none !important; }
  body.pub-export .pub-sheet { width: 100%; min-height: 0; padding: 28px 32px; border: 1px solid #d9e1ee; border-radius: 10px; box-shadow: none; }
}
`;
