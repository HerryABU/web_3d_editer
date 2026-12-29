/** 内置 HTML/JS/CSS 组件的发布样式（自包含、离线可用，按 16:9 画布等比缩放）。 */
export const WIDGET_CSS = `
/* ===== built-in html widgets ===== */
.blk-widget { font: inherit; color: #1c2433; box-sizing: border-box; }
.blk-widget-label { font-size: 12px; font-weight: 600; color: #55627a; margin-bottom: 4px; }
.blk-dialog-open, .blk-dialog-box button { border: 1px solid #2563eb; background: #2563eb; color: #fff; border-radius: 6px; padding: 7px 14px; font: 600 12px/1.4 inherit; cursor: pointer; }
.blk-dialog-open:hover { filter: brightness(1.06); }
.blk-dialog-backdrop { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center; background: rgba(12, 20, 36, 0.56); }
.blk-dialog-backdrop[hidden] { display: none; }
.blk-dialog-box { width: min(420px, 90vw); background: #fff; border-radius: 10px; padding: 20px 22px; box-shadow: 0 24px 64px rgba(8, 14, 28, 0.35); }
.blk-dialog-box h3 { margin: 0 0 8px; font-size: 17px; }
.blk-dialog-box p { margin: 0 0 16px; font-size: 13px; line-height: 1.6; color: #44516a; }
.blk-tabs-head { display: flex; gap: 4px; border-bottom: 1px solid #d9e1ee; margin-bottom: 8px; }
.blk-tab-btn { border: 0; border-bottom: 2px solid transparent; background: transparent; color: #55627a; padding: 6px 12px; font: 600 12px/1.4 inherit; cursor: pointer; }
.blk-tab-btn.active { color: #2563eb; border-bottom-color: #2563eb; }
.blk-tab-panel { font-size: 12px; line-height: 1.6; color: #334155; padding: 6px 2px; }
.blk-accordion { display: flex; flex-direction: column; gap: 5px; }
.blk-acc-item { border: 1px solid #d9e1ee; border-radius: 6px; padding: 6px 10px; background: #fff; }
.blk-acc-item summary { font-size: 12px; font-weight: 600; cursor: pointer; }
.blk-acc-item p { margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: #55627a; }
.blk-table { border-collapse: collapse; width: 100%; font-size: 12px; }
.blk-table caption { text-align: left; font-weight: 600; margin-bottom: 5px; }
.blk-table th, .blk-table td { border: 1px solid #d9e1ee; padding: 5px 8px; text-align: left; }
.blk-table th { background: #f1f5fb; font-weight: 600; }
.blk-radio { display: flex; flex-direction: column; gap: 5px; font-size: 12px; }
.blk-radio-item { display: flex; align-items: center; gap: 6px; cursor: pointer; }
.blk-textarea { display: flex; flex-direction: column; }
.blk-textarea textarea { width: 100%; min-height: 60px; resize: vertical; border: 1px solid #d9e1ee; border-radius: 6px; padding: 6px 8px; font: inherit; font-size: 12px; }
.blk-progress { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.blk-progress progress { flex: 1; height: 10px; accent-color: #2563eb; }
.blk-progress output { min-width: 34px; text-align: right; color: #55627a; }
.blk-alert { display: flex; flex-direction: column; gap: 3px; border-radius: 6px; padding: 8px 12px; font-size: 12px; line-height: 1.5; border: 1px solid #bfdbfe; background: #eff6ff; color: #1e40af; }
.blk-alert.tone-success { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
.blk-alert.tone-warn { border-color: #fde68a; background: #fffbeb; color: #92400e; }
.blk-card { border: 1px solid #d9e1ee; border-top: 3px solid #2563eb; border-radius: 8px; padding: 10px 14px; background: #fff; box-shadow: 0 4px 14px rgba(18, 32, 58, 0.06); }
.blk-card.tone-success { border-top-color: #16a34a; }
.blk-card.tone-warn { border-top-color: #d97706; }
.blk-card h3 { margin: 0 0 6px; font-size: 14px; }
.blk-card p { margin: 0; font-size: 12px; line-height: 1.6; color: #55627a; }
.blk-badge { display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #dbeafe; color: #1d4ed8; }
.blk-badge.tone-success { background: #dcfce7; color: #15803d; }
.blk-badge.tone-warn { background: #fef3c7; color: #b45309; }
.blk-tooltip { position: relative; display: inline-flex; align-items: center; border-bottom: 1px dashed #2563eb; cursor: help; font-size: 12px; }
.blk-tooltip-body { position: absolute; left: 0; bottom: calc(100% + 6px); z-index: 20; min-width: 140px; max-width: 260px; padding: 7px 10px; border-radius: 6px; background: #1c2433; color: #fff; font-size: 11px; line-height: 1.5; opacity: 0; pointer-events: none; transition: opacity 0.15s; }
.blk-tooltip:hover .blk-tooltip-body, .blk-tooltip:focus .blk-tooltip-body { opacity: 1; }
.blk-image { margin: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; width: 100%; height: 100%; }
.blk-image img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; }
.blk-image figcaption { font-size: 11px; color: #55627a; margin-top: 4px; }
.blk-image.is-empty { border: 1px dashed #c3cee0; border-radius: 6px; font-size: 12px; color: #94a3b8; }
`;
