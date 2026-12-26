import { PPT_BLANK_SNIPPET } from './ppt-blank.ts';
import { PPT_CORE_SNIPPET } from './ppt-core.ts';
import { PPT_FULLSCREEN_SNIPPET } from './ppt-fullscreen.ts';
import { PPT_KEYS_SNIPPET } from './ppt-keys.ts';
import { PPT_OVERVIEW_SNIPPET } from './ppt-overview.ts';

/**
 * 单文件 PPT 放映脚本（原生 JS，无依赖）。
 * 五个片段按「核心 → 总览 → 全屏 → 黑白屏 → 按键/初始化」拼进同一个 IIFE 共享闭包；
 * 共享变量见各片段头部注释，跨片段调用依赖函数声明提升。最后调用 initPresentation()。
 */
export const PPT_SCRIPT = [
  '(function () {',
  PPT_CORE_SNIPPET,
  PPT_OVERVIEW_SNIPPET,
  PPT_FULLSCREEN_SNIPPET,
  PPT_BLANK_SNIPPET,
  PPT_KEYS_SNIPPET,
  'initPresentation();',
  '})();',
].join('\n');
