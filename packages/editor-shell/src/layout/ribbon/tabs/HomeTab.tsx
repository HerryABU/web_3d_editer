import { FREE_SLIDE_CANVAS } from '@web3d/project-model';
import { smartAlignFrame, snapFrameToGrid } from '../../page-editor/canvas/canvas-math.ts';
import { LayoutBar } from '../../page-editor/LayoutBar.tsx';
import type { OfficeRibbonActions } from '../types.ts';

export function HomeTab(props: { actions: OfficeRibbonActions }) {
  const { actions: a } = props;
  const free = a.page?.canvas?.mode === 'free';
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group">
        <span className="ribbon-group-title">撤销 / 重做</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" disabled={!a.canUndo} onClick={a.onUndo}>↶ 撤销</button>
          <button className="ribbon-command" disabled={!a.canRedo} onClick={a.onRedo}>↷ 重做</button>
        </div>
      </div>
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">一键版式</span>
        {a.page ? <LayoutBar page={a.page} onApply={a.onApplyLayout} /> : null}
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">常用块</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" data-insert-block="textbox" onClick={() => a.onAddBlock('textbox')}>T 文本框</button>
          <button className="ribbon-command" data-insert-block="shape" onClick={() => a.onAddBlock('shape')}>▬ 图形条</button>
          <button className="ribbon-command" data-insert-block="formula" onClick={() => a.onAddBlock('formula')}>∑ 公式</button>
          <button className="ribbon-command accent" data-insert-block="scene3d" onClick={() => a.onAddBlock('scene3d')}>3D 演示</button>
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">画布与对象</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" data-canvas-mode onClick={() => a.onUpdatePage({ canvas: free ? { ...FREE_SLIDE_CANVAS, mode: 'flow' } : { ...FREE_SLIDE_CANVAS } })}>
            {free ? '切为文档流' : '切为 16:9 自由画布'}
          </button>
          <button className="ribbon-command" disabled={!a.selectedBlock} onClick={() => a.selectedBlock && a.onDuplicateBlock(a.selectedBlock.id)}>⧉ 复制选中块</button>
          <button className="ribbon-command" disabled={!a.selectedBlock} onClick={() => a.selectedBlock && a.onRemoveBlock(a.selectedBlock.id)}>× 删除选中块</button>
          <button className="ribbon-command" data-smart-align disabled={!a.selectedBlock?.frame} onClick={() => {
            if (!a.selectedBlock?.frame || !a.page) return;
            const frame = a.selectedBlock.frame;
            const others = a.page.blocks.filter((b) => b.id !== a.selectedBlock!.id && b.frame).map((b) => b.frame!);
            a.onUpdateBlock(a.selectedBlock.id, { frame: smartAlignFrame(frame, others).frame });
          }}>✦ 智能对齐按钮/控件</button>
          <button className="ribbon-command" data-grid-align disabled={!a.selectedBlock?.frame} onClick={() => {
            if (a.selectedBlock?.frame) a.onUpdateBlock(a.selectedBlock.id, { frame: snapFrameToGrid(a.selectedBlock.frame) });
          }}>贴合网格</button>
          <button className="ribbon-command" onClick={() => a.onOpenDrawer('properties')}>属性 / 页面设置</button>
        </div>
      </div>
    </div>
  );
}
