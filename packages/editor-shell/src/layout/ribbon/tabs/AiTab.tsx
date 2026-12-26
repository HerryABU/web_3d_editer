import { catalogToDocsLines, type OfficeCommandCatalog } from '../catalog.ts';
import type { OfficeRibbonActions } from '../types.ts';

export function AiTab(props: { actions: OfficeRibbonActions; catalog: OfficeCommandCatalog }) {
  const { actions: a, catalog } = props;
  const docs = catalogToDocsLines(catalog);
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">AI 生成：用户提示词 + 系统提示词 + 系统功能文档三部分转发</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command accent" data-open-ai onClick={() => a.onOpenDrawer('ai')}>打开 AI 生成面板 →</button>
          <button className="ribbon-command" onClick={() => a.onOpenDrawer('console')}>查看生成日志</button>
          <span className="ribbon-tip">已内置 {docs.length} 字符真实系统功能文档（覆盖全部块 / 动作命令 / 蓝图 / 预制体 / 集成能力）；支持 OpenAI 兼容端点与离线生成器，生成 React / Vue 项目后可由内嵌 Node.js + Vite 编译。</span>
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">运行时</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" onClick={() => a.onOpenDrawer('ai')}>内嵌 Node.js + Vite 编译</button>
        </div>
      </div>
    </div>
  );
}
