import type { GgbScriptSettings } from '../geogebra/model.ts';

export type GgbScriptKind = 'global' | 'ggbscript' | 'javascript';
export type GgbScriptTrigger = 'load' | 'click' | 'update';

/** 从 `.ggb` 中提取的一段脚本原文（尚未转译）。 */
export interface GgbScriptSource {
  id: string;
  kind: GgbScriptKind;
  /** 对象标签；global 脚本没有标签 */
  label?: string;
  trigger: GgbScriptTrigger;
  /** geogebra-script 表示 GeoGebra 命令语法；javascript 表示 JS 源码 */
  language: 'geogebra-script' | 'javascript';
  code: string;
}

export interface GgbScriptBundle {
  settings: GgbScriptSettings;
  /** `geogebra_javascript.js` 原文；空串表示没有自定义全局脚本 */
  globalJavaScript: string;
  sources: GgbScriptSource[];
}

export const DEFAULT_GGB_INIT_JS = 'function ggbOnInit() {}\n';

/** 官方样例普遍写入的空全局脚本存根，导入时可忽略。 */
export function isDefaultGgbInitJs(code: string): boolean {
  return code.replace(/\s+/g, '').replace(/;\s*$/, '') === 'functionggbOnInit(){}';
}
