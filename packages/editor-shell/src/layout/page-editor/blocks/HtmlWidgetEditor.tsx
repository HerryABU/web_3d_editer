import type { BlockTone, TextBlock, WidgetBlock } from '@web3d/project-model';

export interface HtmlWidgetEditorProps {
  block: WidgetBlock;
  onChange: (patch: Partial<TextBlock>) => void;
}

const TONE_LABEL: Record<BlockTone, string> = { info: '信息', success: '成功', warn: '警告' };

/** 内置 HTML/JS/CSS 组件的统一行内属性编辑器（在 PPT 画布上直接修改）。 */
export function HtmlWidgetEditor(props: HtmlWidgetEditorProps) {
  const { block, onChange } = props;
  const itemsText = block.items.join('\n');
  const setItems = (value: string) => onChange({ items: value.split('\n') });

  return (
    <div className="pe-widget-editor" data-widget-editor={block.type}>
      <div className="pe-widget-row">
        <input value={block.label} placeholder="标题 / 标签" aria-label="组件标题" onChange={(e) => onChange({ label: e.target.value })} />
        {block.type === 'dialog' && (
          <input value={block.openLabel || ''} placeholder="打开按钮文案" aria-label="打开按钮文案" onChange={(e) => onChange({ openLabel: e.target.value })} />
        )}
        {(block.type === 'radio' || block.type === 'textarea' || block.type === 'progress') && (
          <input value={block.variable || ''} placeholder="绑定变量名" aria-label="绑定变量名" onChange={(e) => onChange({ variable: e.target.value || undefined })} />
        )}
        {['alert', 'badge', 'card'].includes(block.type) && (
          <select value={block.tone || 'info'} aria-label="色调" onChange={(e) => onChange({ tone: e.target.value as BlockTone })}>
            {(Object.keys(TONE_LABEL) as BlockTone[]).map((tone) => <option key={tone} value={tone}>{TONE_LABEL[tone]}</option>)}
          </select>
        )}
      </div>
      {['alert', 'card', 'dialog', 'tooltip'].includes(block.type) && (
        <textarea
          value={block.type === 'alert' ? block.text : (block.detail || '')}
          rows={2}
          placeholder={block.type === 'alert' ? '提示文字' : '正文 / 气泡说明'}
          aria-label="组件内容"
          onChange={(e) => onChange(block.type === 'alert' ? { text: e.target.value } : { detail: e.target.value })}
        />
      )}
      {block.type === 'textarea' && (
        <textarea value={block.text} rows={2} placeholder="输入框默认内容" aria-label="默认内容" onChange={(e) => onChange({ text: e.target.value })} />
      )}
      {['tabs', 'accordion', 'table', 'radio'].includes(block.type) && (
        <textarea
          value={itemsText}
          rows={Math.max(2, Math.min(5, block.items.length + 1))}
          placeholder={block.type === 'table' ? '每行一条，列之间用 | 分隔' : '每行一条，标签与正文用 | 分隔'}
          aria-label="组件条目"
          onChange={(e) => setItems(e.target.value)}
        />
      )}
      {block.type === 'progress' && (
        <label className="pe-widget-range">初始值
          <input type="number" min={0} max={100} value={block.value ?? 0} onChange={(e) => onChange({ value: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
        </label>
      )}
      {block.type === 'image' && (
        <input value={block.src || ''} placeholder="图片 URL 或 data:image/... 地址" aria-label="图片地址" onChange={(e) => onChange({ src: e.target.value })} />
      )}
    </div>
  );
}
