import { useState } from 'react';
import type { PageDocument, ProjectDocument, Scene3dBlock, SlideLayoutDescriptor, TextBlock } from '@web3d/project-model';
import { FormulaRibbon } from './FormulaRibbon.tsx';
import { HomeRibbon } from './HomeRibbon.tsx';
import { InsertRibbon } from './InsertRibbon.tsx';
import { SceneRibbon } from './SceneRibbon.tsx';
import { RIBBON_TABS, type RibbonTabId } from './ribbon-tabs.ts';
import type { RibbonAddBlock } from './types.ts';

export interface PageRibbonProps {
  project: ProjectDocument;
  page: PageDocument;
  selectedBlock: TextBlock | null;
  selectedEntityId: string | null;
  onAddBlock: RibbonAddBlock;
  onSetVariable: (name: string, value: number) => void;
  onApplyLayout: (layoutId: SlideLayoutDescriptor['id']) => void;
  onOpenViewport: () => void;
  onFocusSelectedEntity: (block: Scene3dBlock) => void;
}

/** PowerPoint 式页面功能区：开始 / 插入 / 公式 / 3D 演示 四个选项卡。 */
export function PageRibbon(props: PageRibbonProps) {
  const [tab, setTab] = useState<RibbonTabId>('home');
  const sceneBlock = props.selectedBlock?.type === 'scene3d' ? (props.selectedBlock as Scene3dBlock) : null;
  const active = RIBBON_TABS.find((item) => item.id === tab) || RIBBON_TABS[0];
  return (
    <section className="page-ribbon" aria-label="页面功能区">
      <div className="page-ribbon-tabs" role="tablist">
        {RIBBON_TABS.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            data-ribbon-tab={item.id}
            className={tab === item.id ? 'active' : ''}
            title={item.hint}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
        <span className="page-ribbon-hint">{active.hint}</span>
      </div>
      <div className="page-ribbon-panel" role="tabpanel">
        {tab === 'home' && (
          <HomeRibbon page={props.page} onApplyLayout={props.onApplyLayout} onAddBlock={props.onAddBlock} />
        )}
        {tab === 'insert' && <InsertRibbon onAddBlock={props.onAddBlock} />}
        {tab === 'formula' && (
          <FormulaRibbon project={props.project} onAddBlock={props.onAddBlock} onSetVariable={props.onSetVariable} />
        )}
        {tab === 'scene' && (
          <SceneRibbon
            project={props.project}
            selectedBlock={sceneBlock}
            selectedEntityId={props.selectedEntityId}
            onAddBlock={props.onAddBlock}
            onOpenViewport={props.onOpenViewport}
            onFocusSelectedEntity={props.onFocusSelectedEntity}
          />
        )}
      </div>
    </section>
  );
}
