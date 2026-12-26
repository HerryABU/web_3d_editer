import type { PageDocument, SlideLayoutDescriptor } from '@web3d/project-model';
import { LayoutBar } from '../LayoutBar.tsx';
import type { RibbonAddBlock } from './types.ts';

export interface HomeRibbonProps {
  page: PageDocument;
  onApplyLayout: (layoutId: SlideLayoutDescriptor['id']) => void;
  onAddBlock: RibbonAddBlock;
}

/** 「开始」选项卡：一键版式 + 常用块（文本框 / 图形条 / 公式 / 3D 演示）。 */
export function HomeRibbon(props: HomeRibbonProps) {
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <LayoutBar page={props.page} onApply={props.onApplyLayout} />
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">常用块</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" onClick={() => props.onAddBlock('textbox')}>
            <span className="ribbon-command-icon">T</span>
            <span>文本框</span>
          </button>
          <button className="ribbon-command" onClick={() => props.onAddBlock('shape')}>
            <span className="ribbon-command-icon">▬</span>
            <span>图形条</span>
          </button>
          <button className="ribbon-command" onClick={() => props.onAddBlock('formula')}>
            <span className="ribbon-command-icon">∑</span>
            <span>公式</span>
          </button>
          <button className="ribbon-command accent" onClick={() => props.onAddBlock('scene3d')}>
            <span className="ribbon-command-icon">3D</span>
            <span>3D 演示</span>
          </button>
        </div>
      </div>
    </div>
  );
}
