/** 文本框 / 公式 / 状态机文本 / 3D 演示块在导出项目与预览页共用的样式。 */
export function dynamicBlockCss(prefix = ''): string {
  const s = prefix ? `${prefix} ` : '';
  return `
${s}.blk-wrap { display: flex; flex-direction: column; gap: 10px; width: 100%; }
${s}.blk-vars { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 10px; border-radius: 10px; background: rgba(76, 141, 255, 0.1); border: 1px solid rgba(76, 141, 255, 0.22); font-size: 11px; color: #cfe0ff; }
${s}.blk-vars-title { letter-spacing: 0.08em; text-transform: uppercase; color: #9dc0ff; font-size: 10px; margin-right: 2px; }
${s}.blk-var { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
${s}.blk-var input { width: 68px; padding: 2px 5px; border-radius: 5px; border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(8, 12, 24, 0.55); color: #f1f5ff; font: inherit; }
${s}.blk-textbox { flex: 1 1 100%; padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.05); line-height: 1.65; }
${s}.blk-textbox strong { display: block; font-size: 13px; margin-bottom: 3px; color: #e8eefc; }
${s}.blk-textbox p { margin: 0; font-size: 14px; color: #c9d6ee; white-space: pre-wrap; }
${s}.blk-formula { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 14px; border-radius: 12px; background: rgba(76, 141, 255, 0.1); border: 1px solid rgba(76, 141, 255, 0.26); color: #eef3ff; }
${s}.blk-formula-caption { font-size: 11px; letter-spacing: 0.06em; padding: 2px 8px; border-radius: 999px; background: rgba(76, 141, 255, 0.22); color: #9dc0ff; }
${s}.blk-formula-math { display: inline-block; max-width: 100%; overflow-x: auto; overflow-y: hidden; }
${s}.blk-formula-math math { font-size: 1.12em; }
${s}.blk-formula-math .katex { font-size: 1.16em; }
${s}.blk-formula-value { font-family: 'Cascadia Code', Consolas, monospace; font-weight: 700; font-size: 14px; color: #7fd3ff; background: rgba(8, 16, 34, 0.55); padding: 2px 8px; border-radius: 6px; }
${s}.blk-formula-error { font-size: 11px; color: #fecaca; background: rgba(185, 28, 28, 0.35); border-radius: 5px; padding: 2px 6px; }
${s}.blk-state-text { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 12px; background: rgba(63, 199, 122, 0.1); border: 1px solid rgba(63, 199, 122, 0.28); }
${s}.blk-state-badge { font-size: 11px; padding: 2px 9px; border-radius: 999px; background: rgba(63, 199, 122, 0.22); color: #8ff0b8; }
${s}.blk-state-output { font-size: 15px; font-weight: 600; color: #e9fff2; white-space: pre-wrap; }
${s}.blk-scene3d { flex: 1 1 100%; position: relative; min-height: 160px; border-radius: 14px; overflow: hidden; border: 1px solid rgba(125, 180, 255, 0.28); background: radial-gradient(circle at 50% 38%, #1c2d55 0%, #0a1020 62%, #060912 100%); }
${s}.blk-scene3d-stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; perspective: 700px; }
${s}.blk-cube { position: relative; width: 82px; height: 82px; transform-style: preserve-3d; animation: blk-cube-spin 8s linear infinite; }
${s}.cube-face { position: absolute; inset: 0; border: 1px solid rgba(125, 180, 255, 0.8); background: linear-gradient(135deg, rgba(76, 141, 255, 0.34), rgba(63, 199, 122, 0.16)); box-shadow: inset 0 0 18px rgba(76, 141, 255, 0.28); }
${s}.cube-face.front { transform: translateZ(41px); }
${s}.cube-face.back { transform: rotateY(180deg) translateZ(41px); }
${s}.cube-face.right { transform: rotateY(90deg) translateZ(41px); }
${s}.cube-face.left { transform: rotateY(-90deg) translateZ(41px); }
${s}.cube-face.top { transform: rotateX(90deg) translateZ(41px); }
${s}.cube-face.bottom { transform: rotateX(-90deg) translateZ(41px); }
${s}.blk-scene3d-meta { position: absolute; left: 12px; right: 12px; bottom: 10px; display: flex; flex-direction: column; gap: 2px; pointer-events: none; }
${s}.blk-scene3d-meta strong { font-size: 12px; color: #e8f0ff; letter-spacing: 0.04em; }
${s}.blk-scene3d-meta span { font-size: 10px; color: #9fb0d0; }
${s}.blk-scene3d::after { content: '3D DEMO'; position: absolute; top: 10px; right: 12px; font-size: 9px; letter-spacing: 0.18em; color: rgba(157, 192, 255, 0.7); }
@keyframes blk-cube-spin { from { transform: rotateX(-20deg) rotateY(0deg); } to { transform: rotateX(-20deg) rotateY(360deg); } }
${s}.blk-shape { flex: 1 1 100%; display: flex; width: 100%; }
${s}.blk-shape.align-left { justify-content: flex-start; }
${s}.blk-shape.align-center { justify-content: center; }
${s}.blk-shape.align-right { justify-content: flex-end; }
${s}.blk-shape-piece { display: flex; align-items: center; justify-content: center; max-width: 100%; overflow: hidden; border-radius: 4px; background: #4c8dff; color: #ffffff; font-size: 12px; font-weight: 700; letter-spacing: 0.03em; }
${s}.blk-shape-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 8px; }
${s}.blk-shape-pill .blk-shape-piece { border-radius: 999px; }
${s}.blk-shape-banner .blk-shape-piece { border-radius: 9px; padding: 0 14px; }
${s}.blk-shape-line .blk-shape-piece { border-radius: 999px; min-height: 2px; }
${s}.blk-shape.tone-accent .blk-shape-piece { background: #4c8dff; border-color: #4c8dff; }
${s}.blk-shape.tone-info .blk-shape-piece { background: #38bdf8; border-color: #38bdf8; }
${s}.blk-shape.tone-success .blk-shape-piece { background: #34c77b; border-color: #34c77b; }
${s}.blk-shape.tone-warn .blk-shape-piece { background: #f59e0b; border-color: #f59e0b; color: #3b2500; }
${s}.blk-shape.tone-neutral .blk-shape-piece { background: #94a3b8; border-color: #94a3b8; color: #0f172a; }
${s}.blk-shape.tone-dark .blk-shape-piece { background: #334155; border-color: #334155; }
${s}.blk-shape-outline .blk-shape-piece { background: transparent; border: 2px solid #4c8dff; color: #60a5fa; }
${s}.blk-shape-outline.tone-info .blk-shape-piece { border-color: #38bdf8; color: #38bdf8; }
${s}.blk-shape-outline.tone-success .blk-shape-piece { border-color: #34c77b; color: #34c77b; }
${s}.blk-shape-outline.tone-warn .blk-shape-piece { border-color: #f59e0b; color: #f59e0b; }
${s}.blk-shape-outline.tone-neutral .blk-shape-piece { border-color: #94a3b8; color: #94a3b8; }
${s}.blk-shape-outline.tone-dark .blk-shape-piece { border-color: #334155; color: #94a3b8; }
`;
}

/** 文档 / 幻灯片浅色主题下的动态块配色覆盖。 */
export const DYNAMIC_BLOCK_LIGHT_CSS = `body .blk-vars { background: #eef4ff; border-color: #cfdcf5; color: #1e3a8a; }
body .blk-vars-title { color: #2563eb; }
body .blk-var input { background: #ffffff; border-color: #c7d5ee; color: #0f172a; }
body .blk-textbox { background: #f8fafc; border-color: var(--line); }
body .blk-textbox strong { color: var(--ink); }
body .blk-textbox p { color: #2c3a52; }
body .blk-formula { background: #f5f8ff; border-color: #d4e0f7; color: #0f172a; }
body .blk-formula-caption { background: #dbe8ff; color: #1d4ed8; }
body .blk-formula-value { background: #e8f0ff; color: #1d4ed8; }
body .blk-formula-error { background: #fef2f2; color: #b91c1c; }
body .blk-state-text { background: #ecfdf3; border-color: #bbf7d0; }
body .blk-state-badge { background: #d1fae5; color: #166534; }
body .blk-state-output { color: #14532d; }
body .blk-shape-outline.tone-accent .blk-shape-piece { border-color: #2563eb; color: #2563eb; }
body .blk-shape-outline.tone-info .blk-shape-piece { border-color: #0284c7; color: #0284c7; }
body .blk-shape-outline.tone-success .blk-shape-piece { border-color: #16a34a; color: #16a34a; }
body .blk-shape-outline.tone-warn .blk-shape-piece { border-color: #d97706; color: #b45309; }
body .blk-shape-outline.tone-neutral .blk-shape-piece { border-color: #64748b; color: #475569; }
body .blk-shape-outline.tone-dark .blk-shape-piece { border-color: #1e293b; color: #1e293b; }
`;
