import type { ProjectScript } from '@web3d/project-model';
import type { GgbDocument } from '../geogebra/model.ts';
import { analyzeJsCalls, transpileGgbScript } from './ggb-script-to-js.ts';
import { collectGgbLabels } from './scan-scripts.ts';
import type { GgbScriptBundle } from './script-model.ts';

function scriptName(source: GgbScriptBundle['sources'][number]): string {
  if (source.kind === 'global') return 'geogebra_javascript.js';
  const trigger = source.trigger === 'update' ? '更新' : '点击';
  return `${source.label} · ${trigger}`;
}

/**
 * 把 `.ggb` 提取出的脚本转换为编辑器项目脚本：
 * GeoGebra Script 转译为 `ggbApplet` JS 以便导出 HTML 执行，同时保留原文以便回写 `.ggb`。
 */
export function buildProjectScripts(bundle: GgbScriptBundle, doc?: GgbDocument): ProjectScript[] {
  const labels = doc ? collectGgbLabels(doc) : new Set<string>();
  return bundle.sources.map((source, index) => {
    const transpiled = source.language === 'geogebra-script'
      ? transpileGgbScript(source.code, labels)
      : { js: source.code, calls: analyzeJsCalls(source.code), warnings: [] as string[] };
    return {
      id: `ggb_script_${index + 1}`,
      name: scriptName(source),
      origin: source.kind === 'global' ? 'geogebra-global'
        : source.kind === 'javascript' ? 'geogebra-javascript' : 'geogebra-script',
      language: source.language,
      event: source.trigger,
      ...(source.label ? { label: source.label } : {}),
      code: source.code,
      executable: transpiled.js,
      calls: transpiled.calls,
      ...(transpiled.warnings.length ? { warnings: transpiled.warnings } : {}),
    };
  });
}
