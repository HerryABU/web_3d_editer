import { xmlAttr, xmlChild } from '../xml/xml-node.ts';
import { elementsOf, type GgbDocument, type GgbScriptSettings } from '../geogebra/model.ts';
import { isDefaultGgbInitJs, type GgbScriptBundle, type GgbScriptSource } from './script-model.ts';

const DEFAULT_DECODER = new TextDecoder('utf-8');

/** 从 ZIP 条目里定位 geogebra_javascript.js（兼容子目录）。 */
export function findGlobalJavaScriptPath(entries: Map<string, Uint8Array>): string | null {
  for (const path of entries.keys()) {
    const normalized = path.replace(/\\/g, '/');
    if (normalized === 'geogebra_javascript.js' || normalized.endsWith('/geogebra_javascript.js')) return path;
  }
  return null;
}

/** 从 geogebra.xml 的对象子节点提取 `<ggbscript>` 与 `<javascript>`。 */
export function scanElementScripts(doc: GgbDocument): GgbScriptSource[] {
  const sources: GgbScriptSource[] = [];
  let index = 0;
  for (const element of elementsOf(doc)) {
    const label = element.label;
    if (!label) continue;
    const ggbscript = xmlChild(element.node, 'ggbscript');
    const click = ggbscript ? xmlAttr(ggbscript, 'val') : undefined;
    const update = ggbscript ? xmlAttr(ggbscript, 'onUpdate') : undefined;
    const javascript = xmlAttr(xmlChild(element.node, 'javascript'), 'val');
    if (click && click.trim()) {
      sources.push({ id: `ggb_obj_${++index}`, kind: 'ggbscript', label, trigger: 'click', language: 'geogebra-script', code: click });
    }
    if (update && update.trim()) {
      sources.push({ id: `ggb_upd_${++index}`, kind: 'ggbscript', label, trigger: 'update', language: 'geogebra-script', code: update });
    }
    if (javascript && javascript.trim()) {
      sources.push({ id: `ggb_js_${++index}`, kind: 'javascript', label, trigger: 'click', language: 'javascript', code: javascript });
    }
  }
  return sources;
}

/** 扫描文档与 ZIP 条目中的全部 GeoGebra 脚本（全局 JS + 对象脚本 + scripting 设置）。 */
export function scanGgbScripts(doc: GgbDocument, entries?: Map<string, Uint8Array>): GgbScriptBundle {
  const path = entries ? findGlobalJavaScriptPath(entries) : null;
  const raw = path ? DEFAULT_DECODER.decode(entries!.get(path)) : '';
  const globalJavaScript = raw && !isDefaultGgbInitJs(raw) ? raw : '';
  const sources: GgbScriptSource[] = [];
  if (globalJavaScript.trim()) {
    sources.push({ id: 'ggb_global_1', kind: 'global', trigger: 'load', language: 'javascript', code: globalJavaScript });
  }
  sources.push(...scanElementScripts(doc));
  const settings: GgbScriptSettings = doc.scripting ?? {};
  return { settings, globalJavaScript, sources };
}

/** 供原生层 / 诊断快速读取脚本统计。 */
export function scriptBundleStats(bundle: GgbScriptBundle): {
  total: number;
  global: number;
  click: number;
  update: number;
  geogebraScript: number;
  javascript: number;
} {
  return {
    total: bundle.sources.length,
    global: bundle.sources.filter((source) => source.kind === 'global').length,
    click: bundle.sources.filter((source) => source.trigger === 'click').length,
    update: bundle.sources.filter((source) => source.trigger === 'update').length,
    geogebraScript: bundle.sources.filter((source) => source.language === 'geogebra-script').length,
    javascript: bundle.sources.filter((source) => source.language === 'javascript').length,
  };
}

/** 收集文档里全部对象标签，供 GeoGebra Script 转译时识别变量引用。 */
export function collectGgbLabels(doc: GgbDocument): Set<string> {
  const labels = new Set<string>();
  for (const element of elementsOf(doc)) if (element.label) labels.add(element.label);
  return labels;
}
