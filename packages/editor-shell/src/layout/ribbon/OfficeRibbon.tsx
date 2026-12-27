import { useState } from 'react';
import { DEFAULT_HTML_EXPORT_CHOICE, type HtmlExportChoice } from '../../app/html-export.ts';
import { buildOfficeCommandCatalog, OFFICE_TABS, type OfficeTabId } from './catalog.ts';
import type { OfficeRibbonActions } from './types.ts';
import { AiTab } from './tabs/AiTab.tsx';
import { AstTab } from './tabs/AstTab.tsx';
import { CodeTab } from './tabs/CodeTab.tsx';
import { BlueprintTab } from './tabs/BlueprintTab.tsx';
import { FileTab } from './tabs/FileTab.tsx';
import { FormulaTab } from './tabs/FormulaTab.tsx';
import { HomeTab } from './tabs/HomeTab.tsx';
import { InsertTab } from './tabs/InsertTab.tsx';
import { MotionTab } from './tabs/MotionTab.tsx';
import { PublishTab } from './tabs/PublishTab.tsx';
import { SceneTab } from './tabs/SceneTab.tsx';

/** Office / PowerPoint 式统一功能区：全部功能按选项卡组织，画布主页保持干净。 */
export function OfficeRibbon(props: { actions: OfficeRibbonActions }) {
  const [tab, setTab] = useState<OfficeTabId>('home');
  const [choice, setChoice] = useState<HtmlExportChoice>(DEFAULT_HTML_EXPORT_CHOICE);
  const catalog = buildOfficeCommandCatalog();
  const active = OFFICE_TABS.find((item) => item.id === tab) || OFFICE_TABS[0];
  const a = props.actions;

  return (
    <section className="office-ribbon" aria-label="Office 功能区">
      <div className="office-ribbon-tabs" role="tablist">
        {OFFICE_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            data-office-tab={item.id}
            className={tab === item.id ? 'active' : ''}
            title={item.hint}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
        <span className="office-ribbon-hint">{active.hint}</span>
      </div>
      <div className="office-ribbon-panel" role="tabpanel" data-office-panel={tab}>
        {tab === 'file' && <FileTab actions={a} />}
        {tab === 'home' && <HomeTab actions={a} />}
        {tab === 'insert' && <InsertTab actions={a} />}
        {tab === 'formula' && <FormulaTab actions={a} />}
        {tab === 'motion' && <MotionTab actions={a} />}
        {tab === 'blueprint' && <BlueprintTab actions={a} />}
        {tab === 'scene' && <SceneTab actions={a} />}
        {tab === 'ai' && <AiTab actions={a} catalog={catalog} />}
        {tab === 'code' && <CodeTab actions={a} />}
        {tab === 'ast' && <AstTab actions={a} />}
        {tab === 'publish' && <PublishTab actions={a} choice={choice} onChangeChoice={setChoice} />}
      </div>
    </section>
  );
}
