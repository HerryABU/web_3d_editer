import type { ProjectDocument, ProjectScript } from '@web3d/project-model';
import { xmlNode, type XmlNode } from '../xml/xml-node.ts';
import { DEFAULT_GGB_INIT_JS } from './script-model.ts';
import type { GgbItem } from '../geogebra/model.ts';

export interface AttachedScripts {
  /** 写入 ZIP 的 geogebra_javascript.js 文本 */
  globalJavaScript: string;
  /** 附加到已有元素或新建按钮元素上的对象脚本数 */
  objectScripts: number;
  warnings: string[];
}

function scriptChildren(scripts: ProjectScript[]): XmlNode[] {
  const clickScript = scripts.find((script) => script.language === 'geogebra-script' && script.event === 'click');
  const updateScript = scripts.find((script) => script.language === 'geogebra-script' && script.event === 'update');
  const javascript = scripts.find((script) => script.language === 'javascript' && script.event === 'click');
  const children: XmlNode[] = [];
  if (clickScript || updateScript) {
    children.push(xmlNode('ggbscript', {
      ...(clickScript ? { val: clickScript.code } : {}),
      ...(updateScript ? { onUpdate: updateScript.code } : {}),
    }));
  }
  if (javascript) children.push(xmlNode('javascript', { val: javascript.code }));
  return children;
}

/** 收集项目脚本要占用的 GeoGebra 标签，避免导出对象时分配重名标签。 */
export function reservedScriptLabels(project: ProjectDocument): string[] {
  return [...new Set((project.scripts || []).map((script) => script.label).filter((label): label is string => Boolean(label)))];
}

/**
 * 把 `ProjectDocument.scripts` 回写到 GeoGebra 构造：
 * 全局 JS → `geogebra_javascript.js`；对象脚本 → 对应元素的 `<ggbscript>` / `<javascript>`；
 * 若标签在构造中不存在，则补一个隐藏 button 元素承载脚本（保留 `ggbApplet` 对象名）。
 */
export function attachProjectScripts(items: GgbItem[], project: ProjectDocument): AttachedScripts {
  const scripts = (project.scripts || []).filter((script) => script.code.trim());
  const warnings: string[] = [];
  const globalParts = scripts
    .filter((script) => script.origin === 'geogebra-global')
    .map((script) => script.code);
  const globalJavaScript = globalParts.length ? `${globalParts.join('\n').trim()}\n` : DEFAULT_GGB_INIT_JS;

  const byLabel = new Map<string, ProjectScript[]>();
  for (const script of scripts) {
    if (script.origin === 'geogebra-global' || !script.label) continue;
    const list = byLabel.get(script.label) ?? [];
    list.push(script);
    byLabel.set(script.label, list);
  }

  let objectScripts = 0;
  for (const [label, list] of byLabel) {
    const children = scriptChildren(list);
    if (children.length === 0) continue;
    const existing = items.find((item) => item.kind === 'element' && item.element.label === label);
    if (existing && existing.kind === 'element') {
      existing.element.node.children = existing.element.node.children.filter((child) => child.name !== 'ggbscript' && child.name !== 'javascript');
      existing.element.node.children.push(...children);
      objectScripts += 1;
      continue;
    }
    items.push({
      kind: 'element',
      element: {
        type: 'button',
        label,
        node: xmlNode('element', { type: 'button', label }, [
          xmlNode('show', { object: 'false', label: 'false' }),
          xmlNode('caption', { val: label }),
          xmlNode('layer', { val: '0' }),
          ...children,
        ]),
      },
    });
    objectScripts += 1;
    warnings.push(`脚本对象「${label}」在构造中不存在，已补建隐藏 button 元素承载脚本`);
  }

  return { globalJavaScript, objectScripts, warnings };
}
