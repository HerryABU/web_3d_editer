import {
  SLIDE_LAYOUT_CATALOG, canApplySlideLayout, slideLayoutOf,
  type PageDocument, type SlideLayoutDescriptor,
} from '@web3d/project-model';

export interface LayoutBarProps {
  page: PageDocument;
  onApply: (layoutId: SlideLayoutDescriptor['id']) => void;
}

/**
 * PowerPoint 式「一键版式」按钮组：封面 / 要点讲解 / 数据亮点 / 目录议程 / 总结行动 / 空白页。
 * 当前页的文本块签名命中哪个版式就高亮哪个；关卡页不参与版式套用。
 */
export function LayoutBar(props: LayoutBarProps) {
  if (!canApplySlideLayout(props.page)) return null;
  const active = slideLayoutOf(props.page);
  return (
    <div className="pe-layout-bar" role="toolbar" aria-label="一键版式">
      <span className="pe-layout-title">一键版式</span>
      {SLIDE_LAYOUT_CATALOG.map((layout) => (
        <button
          key={layout.id}
          className={`chip-button ${active === layout.id ? 'active' : ''}`}
          title={`${layout.summary}（替换本页文本块，可 Ctrl+Z 撤销）`}
          onClick={() => props.onApply(layout.id)}
        >
          {layout.label}
        </button>
      ))}
      <span className="pe-layout-current">{active === 'custom' ? '当前：自定义排版' : '已套用版式'}</span>
    </div>
  );
}
