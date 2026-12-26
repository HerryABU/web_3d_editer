import { xmlNode, type XmlNode } from '../xml/xml-node.ts';
import { formatXmlNode } from '../xml/xml-write.ts';
import { commandNode, expressionNode } from './nodes.ts';
import type { GgbDocument } from './model.ts';

function buildGuiNode(uses3D: boolean): XmlNode {
  const views: XmlNode[] = [
    xmlNode('view', {
      id: '1', visible: 'true', inframe: 'false', stylebar: 'false',
      location: '3,1', size: '420', window: '100,100,600,400',
    }),
  ];
  if (uses3D) {
    views.push(xmlNode('view', {
      id: '512', visible: 'true', inframe: 'false', stylebar: 'false',
      location: '1', size: '420', window: '100,100,600,600',
    }));
  }
  return xmlNode('gui', {}, [
    xmlNode('window', { width: '1280', height: '800' }),
    xmlNode('perspectives', {}, [
      xmlNode('perspective', { id: 'tmp' }, [
        xmlNode('panes', {}, [xmlNode('pane', { location: '', divider: '0.72', orientation: '1' })]),
        xmlNode('views', {}, views),
        xmlNode('toolbar', { show: 'false', items: '', position: '1', help: 'false' }),
        xmlNode('show', { axes: 'true', grid: 'true' }),
        xmlNode('input', { show: 'false', cmd: 'false', top: 'algebra' }),
        xmlNode('dockBar', { show: 'false', east: 'true' }),
      ]),
    ]),
  ]);
}

function buildView3DNode(): XmlNode {
  return xmlNode('euclidianView3D', {}, [
    xmlNode('coordSystem', { xZero: '0', yZero: '0', zZero: '0', scale: '50', xAngle: '20', zAngle: '30' }),
    xmlNode('evSettings', { axes: 'true', grid: 'true', gridIsBold: 'false', pointCapturing: '3', rightAngleStyle: '1', gridType: '0' }),
    xmlNode('axis', { id: '0', show: 'true', label: '', unitLabel: '', tickStyle: '1', showNumbers: 'true' }),
    xmlNode('axis', { id: '1', show: 'true', label: '', unitLabel: '', tickStyle: '1', showNumbers: 'true' }),
    xmlNode('axis', { id: '2', show: 'true', label: '', unitLabel: '', tickStyle: '1', showNumbers: 'true' }),
    xmlNode('plate', { show: 'true' }),
    xmlNode('bgColor', { r: '249', g: '250', b: '255' }),
    xmlNode('clipping', { use: 'false', show: 'false', size: '1' }),
    xmlNode('projection', { type: '0' }),
  ]);
}

function buildKernelNode(uses3D: boolean): XmlNode {
  return xmlNode('kernel', {}, [
    xmlNode('uses3D', { val: String(uses3D) }),
    xmlNode('continuous', { val: 'false' }),
    xmlNode('usePathAndRegionParameters', { val: 'true' }),
    xmlNode('decimals', { val: '2' }),
    xmlNode('angleUnit', { val: 'degree' }),
    xmlNode('algebraStyle', { val: '3', spreadsheet: '0' }),
    xmlNode('coordStyle', { val: '0' }),
  ]);
}

/**
 * 把 GgbDocument 序列化为 geogebra.xml 文本（GeoGebra Classic 5/6 可打开的格式）。
 * 顶层顺序遵循 GeoGebra 惯例：gui → euclidianView3D → kernel → scripting → construction。
 */
export function serializeGgbXml(doc: GgbDocument): string {
  const itemNodes: XmlNode[] = doc.items.map((item) => {
    if (item.kind === 'element') return item.element.node;
    if (item.kind === 'command') return commandNode(item.command.name, item.command.input, item.command.output);
    return expressionNode(item.expression.label, item.expression.exp, item.expression.type);
  });
  const rootAttrs: Record<string, string> = {
    format: doc.format || '5.0',
    version: doc.version || '5.0.786.0',
    app: doc.app || 'classic',
    platform: 'w',
  };
  if (doc.id) rootAttrs.id = doc.id;
  rootAttrs['xsi:noNamespaceSchemaLocation'] = 'http://www.geogebra.org/ggb.xsd';
  rootAttrs.xmlns = '';
  rootAttrs['xmlns:xsi'] = 'http://www.w3.org/2001/XMLSchema-instance';

  const rootChildren: XmlNode[] = [buildGuiNode(doc.uses3D)];
  if (doc.uses3D) rootChildren.push(buildView3DNode());
  rootChildren.push(buildKernelNode(doc.uses3D));
  rootChildren.push(xmlNode('scripting', {
    ...(doc.scripting?.language ? { language: doc.scripting.language } : {}),
    blocked: doc.scripting?.blocked === true ? 'true' : 'false',
    disabled: doc.scripting?.disabled === true ? 'true' : 'false',
  }));
  rootChildren.push(xmlNode('construction', {
    title: doc.title || '',
    author: doc.author || '',
    date: doc.date || '',
  }, itemNodes));

  const root = xmlNode('geogebra', rootAttrs, rootChildren);
  return `<?xml version="1.0" encoding="utf-8"?>\n${formatXmlNode(root)}`;
}
