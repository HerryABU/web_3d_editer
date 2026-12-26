import type { ShapeAlign, ShapeBlock, ShapeKind, ShapeTone } from '@web3d/project-model';

const SHAPE_LABEL: Record<ShapeKind, string> = {
  bar: '色条（直角）',
  pill: '圆角条',
  outline: '描边条',
  line: '分隔线',
  banner: '横幅（可带文字）',
};

const TONE_LABEL: Record<ShapeTone, string> = {
  accent: '主题蓝',
  info: '天蓝',
  success: '成功绿',
  warn: '警示橙',
  neutral: '中性灰',
  dark: '深色',
};

const ALIGN_LABEL: Record<ShapeAlign, string> = { left: '靠左', center: '居中', right: '靠右' };

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export interface ShapeBarEditorProps {
  block: ShapeBlock;
  onChange: (patch: Partial<ShapeBlock>) => void;
}

/** 图形条编辑器：像 PPT 形状一样设置形状、颜色、宽高、对齐与条内文字，实时预览纸张上的效果。 */
export function ShapeBarEditor(props: ShapeBarEditorProps) {
  const { block } = props;
  const width = clamp(block.width, 5, 100, 100);
  const height = clamp(block.height, 2, 180, block.shape === 'line' ? 3 : 8);
  const isLine = block.shape === 'line';

  return (
    <div className="pe-shape-editor">
      <div className="pe-shape-toolbar">
        <select
          aria-label="图形条形状"
          value={block.shape}
          onChange={(event) => {
            const shape = event.target.value as ShapeKind;
            props.onChange({
              shape,
              ...(shape === 'line' ? { height: Math.min(height, 8), label: '' } : {}),
            });
          }}
        >
          {(Object.keys(SHAPE_LABEL) as ShapeKind[]).map((shape) => (
            <option key={shape} value={shape}>{SHAPE_LABEL[shape]}</option>
          ))}
        </select>
        <select
          aria-label="图形条颜色"
          value={block.tone}
          onChange={(event) => props.onChange({ tone: event.target.value as ShapeTone })}
        >
          {(Object.keys(TONE_LABEL) as ShapeTone[]).map((tone) => (
            <option key={tone} value={tone}>{TONE_LABEL[tone]}</option>
          ))}
        </select>
        <select
          aria-label="图形条对齐"
          value={block.align}
          onChange={(event) => props.onChange({ align: event.target.value as ShapeAlign })}
        >
          {(Object.keys(ALIGN_LABEL) as ShapeAlign[]).map((align) => (
            <option key={align} value={align}>{ALIGN_LABEL[align]}</option>
          ))}
        </select>
        <label className="pe-inline-number" title="条宽占页面宽度的百分比（5–100）">
          宽%
          <input
            type="number"
            aria-label="图形条宽度（百分比）"
            min={5}
            max={100}
            step={5}
            value={width}
            onChange={(event) => props.onChange({ width: clamp(Number(event.target.value), 5, 100, width) })}
          />
        </label>
        <label className="pe-inline-number" title="条高像素（2–180）">
          高px
          <input
            type="number"
            aria-label="图形条高度（像素）"
            min={2}
            max={180}
            step={1}
            value={height}
            onChange={(event) => props.onChange({ height: clamp(Number(event.target.value), 2, 180, height) })}
          />
        </label>
        <input
          className="pe-shape-label-input"
          aria-label="图形条文字"
          placeholder={isLine ? '分隔线不需要文字' : '条内文字（可选）'}
          disabled={isLine}
          value={isLine ? '' : block.label}
          onChange={(event) => props.onChange({ label: event.target.value })}
        />
      </div>
      <div
        className={`pe-shape-preview blk-shape blk-shape-${block.shape} tone-${block.tone} align-${block.align}`}
        data-shape-preview={block.shape}
      >
        <div className="blk-shape-piece" style={{ width: `${width}%`, height: `${height}px` }}>
          {!isLine && block.label ? <span className="blk-shape-label">{block.label}</span> : null}
        </div>
      </div>
      <div className="pe-shape-hint">图形条占一个块位置，可像 PPT 形状一样放在文本框上方、下方或之间作色带、强调条或分隔线；可拖拽「⋮⋮」调整位置。</div>
    </div>
  );
}
