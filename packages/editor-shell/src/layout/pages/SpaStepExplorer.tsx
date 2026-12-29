import { useState } from 'react';
import { blockSummary, outputFileName, type ProjectDocument } from '@web3d/project-model';

export interface SpaStepExplorerProps {
  project: ProjectDocument;
  selectedPageId: string | null;
  onSelectPage: (id: string) => void;
  onAddPage: () => void;
}

/** 左侧目录：SPA 模式把页面展开为「一步一步」，多 HTML 模式显示对应的独立 HTML 文件清单。 */
export function SpaStepExplorer(props: SpaStepExplorerProps) {
  const { project } = props;
  const isSpa = project.outputMode === 'spa';
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  const expandAll = () => setExpanded(Object.fromEntries(project.pages.map((page) => [page.id, true])));
  const collapseAll = () => setExpanded({});

  return (
    <section className="spa-explorer" data-spa-explorer={isSpa ? 'spa' : 'multi-html'}>
      <div className="spa-explorer-head">
        <strong>{isSpa ? `SPA 步骤（${project.pages.length}）` : `HTML 文件（${project.pages.length}）`}</strong>
        <button type="button" className="mini" onClick={props.onAddPage}>+ {isSpa ? '步骤' : '页面'}</button>
      </div>
      <p className="spa-explorer-hint">
        {isSpa
          ? 'SPA 单页应用：每个页面是应用内一步一步的状态，可逐条展开查看块与进入编辑；导出为单个 index.html。'
          : '多 HTML 文件：每个页面导出为独立 HTML，文件名如下；页面数即 HTML 文件数。'}
      </p>
      <div className="spa-step-tree-tools">
        <button type="button" className="mini" data-spa-expand-all onClick={expandAll}>全部展开</button>
        <button type="button" className="mini" data-spa-collapse-all onClick={collapseAll}>全部收起</button>
      </div>
      <div className="spa-step-list" data-spa-tree="editor">
        {project.pages.map((page, index) => {
          const open = expanded[page.id] === true;
          const fileName = outputFileName(project.outputMode || 'multi-html', page.title, index, (text, fallback) => {
            const slug = text.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '');
            return slug || fallback;
          });
          return (
            <div key={page.id} className={`spa-step-item ${props.selectedPageId === page.id ? 'active' : ''}`} data-spa-step-index={index}>
              <div className="spa-step-row">
                <button type="button" className="spa-step-expand" data-step-toggle={page.id} onClick={() => toggle(page.id)} title="展开/收起步骤">
                  {open ? '▾' : '▸'}
                </button>
                <button type="button" className="spa-step-title" onClick={() => props.onSelectPage(page.id)}>
                  <span className="spa-step-no">{isSpa ? `步骤 ${String(index + 1).padStart(2, '0')}` : fileName}</span>
                  <span className="spa-step-name">{page.title || '未命名'}</span>
                </button>
              </div>
              {open && (
                <div className="spa-step-detail" data-step-detail={page.id}>
                  <div>块数：{page.blocks.length}</div>
                  {page.blocks.slice(0, 6).map((block) => (
                    <div key={block.id} className="spa-step-block">· {blockSummary(block)}</div>
                  ))}
                  {page.blocks.length > 6 && <div className="spa-step-block">… 其余 {page.blocks.length - 6} 块</div>}
                  <button type="button" className="spa-step-open" onClick={() => props.onSelectPage(page.id)}>进入编辑 →</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
