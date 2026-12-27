import { BLOCK_CATALOG, PROJECT_MODE_CATALOG, PROJECT_TEMPLATE_CATALOG, UI_FRAMEWORK_CATALOG } from '@web3d/project-model';
import { HTML_LOGIC_PRESETS, HTML_PPT_TRANSITIONS } from '@web3d/project-codegen';
import { FORMULA_PRESETS } from '../../app/formula-presets.ts';
import { MOTION_COMMAND_CATALOG } from '../../app/motion-commands.ts';
import { PREFABS } from '../AssetsPanel.tsx';
import { SLIDE_LAYOUT_CATALOG } from '@web3d/project-model';
import { getTemplateLookup } from '@web3d/codegen-templates';
import { templatesForEngine } from '@web3d/graph-model';

export type OfficeTabId = 'file' | 'home' | 'insert' | 'formula' | 'motion' | 'blueprint' | 'scene' | 'ai' | 'code' | 'ast' | 'publish';
export type OfficeDrawerId = 'inspector' | 'blueprints' | 'scene' | 'console' | 'ai' | 'code' | 'ast' | 'update' | 'properties';

export interface OfficeTabDescriptor {
  id: OfficeTabId;
  label: string;
  hint: string;
}

export const OFFICE_TABS: readonly OfficeTabDescriptor[] = [
  { id: 'file', label: '文件', hint: '新建 / 模板 / 打开 / 保存 / 项目设置' },
  { id: 'home', label: '开始', hint: '版式 / 常用块 / 撤销重做 / 画布设置' },
  { id: 'insert', label: '插入', hint: '所有文本块、图形条、公式、状态机文本与 3D 演示' },
  { id: 'formula', label: '公式', hint: '自然书写公式模板与动态变量' },
  { id: 'motion', label: '动作命令', hint: '圆周运动、椭圆、抛物线、碰撞翻转等一句话命令' },
  { id: 'blueprint', label: '蓝图', hint: '可视化节点蓝图、连接与应用' },
  { id: 'scene', label: '3D 场景', hint: '预制体、场景树、检查器、投影与 Gizmo' },
  { id: 'ai', label: 'AI 生成', hint: '用户提示词 + 系统提示词 + 系统功能文档 → React/Vue 生成与编译' },
  { id: 'code', label: '源码与编译', hint: '原始代码 ↔ 内嵌 Vite 编译产物双视图与预览' },
  { id: 'ast', label: '第三方 HTML', hint: '任意 HTML / DOM 抓取 → AST 化 → 逐节点编辑与画布映射' },
  { id: 'publish', label: '发布', hint: 'HTML / PDF / ZIP / GGB / 放映' },
];

/** 全部 JS 功能命令目录（选项卡与 AI 系统功能文档共用同一份真实数据）。 */
export interface OfficeCommandCatalog {
  modes: string[];
  frameworks: string[];
  blocks: string[];
  formulas: string[];
  motionCommands: string[];
  blueprints: string[];
  prefabs: string[];
  htmlPresets: string[];
  templates: string[];
  layouts: string[];
  integrations: string[];
}

export function buildOfficeCommandCatalog(): OfficeCommandCatalog {
  return {
    modes: PROJECT_MODE_CATALOG.map((item) => `${item.label}（${item.summary}）`),
    frameworks: UI_FRAMEWORK_CATALOG.map((item) => `${item.label} ${item.version}（${item.summary}）`),
    blocks: BLOCK_CATALOG.map((item) => `${item.label}（${item.summary}）`),
    formulas: FORMULA_PRESETS.map((item) => `${item.label}：${item.source}`),
    motionCommands: MOTION_COMMAND_CATALOG.map((item) => `${item.label}：${item.example}`),
    blueprints: templatesForEngine(getTemplateLookup('threejs'), 'threejs').map((item) => `${item.id}（${item.labelKey}）`),
    prefabs: PREFABS.map((item) => item.name),
    htmlPresets: [
      ...HTML_LOGIC_PRESETS.map((item) => `${item.label}（${item.summary}）`),
      ...HTML_PPT_TRANSITIONS.map((item) => `转场 ${item.label}`),
    ],
    templates: PROJECT_TEMPLATE_CATALOG.map((item) => `${item.label}（${item.summary}）`),
    layouts: SLIDE_LAYOUT_CATALOG.map((item) => item.id),
    integrations: [
      'GeoGebra .ggb 导入 / 导出（geogebra.xml、geogebra_javascript.js、ggbscript、javascript）',
      '导出 HTML 可选附带 ggbApplet 兼容运行时与 GeoGebra 脚本',
      'Rust ZIP 索引 + XML 脚本扫描、C++ RFC1951 解压 + CRC32、Node.js vm 语法诊断',
      '内嵌 Node.js + Vite 运行时，编译 AI 生成的 React 19 / Vue 3 项目',
      'Rust/C++/Node.js 三层 AST 内核：Rust 结构索引、C++ 源码精确补丁、Node/V8 WHATWG 树 + Acorn/PostCSS',
      '任意第三方 HTML / 超大体量外源页面 / 浏览器 DOM outerHTML 导入为可编辑 AST，并映射到 16:9 画布',
      '主进程直连拉取外源 URL DOM（无 CORS 限制）',
      '桌面软件启动自动检查 GitHub Releases，支持一键拉取并安装当前平台最新安装包',
      'Three.js 0.188 / Babylon.js 9.40 / Rapier / Havok 物理引擎',
    ],
  };
}

/** 供系统功能文档使用的换行清单文本。 */
export function catalogToDocsLines(catalog: OfficeCommandCatalog): string {
  const section = (title: string, items: string[]) => [`## ${title}`, ...items.map((item) => `- ${item}`)].join('\n');
  return [
    section('项目模式', catalog.modes),
    section('动态文本框架', catalog.frameworks),
    section('页面块类型（16:9 画布 BlockFrame {x,y,w,h,z}）', catalog.blocks),
    section('公式模板', catalog.formulas),
    section('动作命令', catalog.motionCommands),
    section('蓝图节点', catalog.blueprints),
    section('3D 预制体', catalog.prefabs),
    section('HTML 发布预设', catalog.htmlPresets),
    section('项目模板', catalog.templates),
    section('一键版式', catalog.layouts),
    section('集成能力', catalog.integrations),
  ].join('\n\n');
}
