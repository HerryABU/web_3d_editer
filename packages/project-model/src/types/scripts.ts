/** 导入的脚本来源：GeoGebra 全局 JS、对象 ggbscript、对象 javascript 或编辑器自定义。 */
export type ScriptOrigin = 'geogebra-global' | 'geogebra-script' | 'geogebra-javascript' | 'custom';

/** 脚本触发时机：加载 / 对象点击 / 对象更新。 */
export type ScriptEvent = 'load' | 'click' | 'update';

/** 脚本语言：geogebra-script 需转译为 JS 后才能在导出 HTML 中运行。 */
export type ScriptLanguage = 'geogebra-script' | 'javascript';

/**
 * 项目附带的脚本（例如 GeoGebra `.ggb` 中的 `geogebra_javascript.js` 与 `<ggbscript>`）。
 * `code` 保留原文以便回写 `.ggb`；`executable` 是可在浏览器 `ggbApplet` 运行时中执行的代码。
 */
export interface ProjectScript {
  id: string;
  /** 显示名（全局脚本为 geogebra_javascript.js，对象脚本为「标签·事件」） */
  name: string;
  origin: ScriptOrigin;
  language: ScriptLanguage;
  event: ScriptEvent;
  /** 对象脚本对应的 GeoGebra 标签；全局脚本省略 */
  label?: string;
  /** 原始脚本文本（GeoGebra Script 语法或 JavaScript 语法） */
  code: string;
  /** 可直接执行的 JavaScript 文本 */
  executable: string;
  /** 静态分析出的 ggbApplet 方法 / GeoGebra 命令名 */
  calls?: string[];
  /** 转译或分析时的提示 */
  warnings?: string[];
}

export const SCRIPT_ORIGINS: readonly ScriptOrigin[] = [
  'geogebra-global', 'geogebra-script', 'geogebra-javascript', 'custom',
];
export const SCRIPT_EVENTS: readonly ScriptEvent[] = ['load', 'click', 'update'];
export const SCRIPT_LANGUAGES: readonly ScriptLanguage[] = ['geogebra-script', 'javascript'];
