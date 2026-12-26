import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectUses3D, indexCommandsByOutput, indexElements, indexExpressions, parseGgbXml, serializeGgbXml,
  xmlNode,
} from '../src/index.ts';

const FIXTURE = `<?xml version="1.0" encoding="utf-8"?>
<geogebra format="5.0" version="5.0.786.0" app="classic" platform="w" id="abc-123"
  xsi:noNamespaceSchemaLocation="http://www.geogebra.org/ggb.xsd" xmlns="" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <gui><window width="1280" height="800"/></gui>
  <kernel><uses3D val="true"/><angleUnit val="degree"/></kernel>
  <construction title="测试构造" author="Herry" date="2026-12-26">
    <element type="numeric" label="a">
      <value val="2"/>
      <slider min="0" max="10" width="3" x="10" y="10" horizontal="true" fixed="false"/>
    </element>
    <element type="point3d" label="P">
      <coords x="1" y="2" z="3" w="1"/>
    </element>
    <command name="Sphere">
      <input a0="P" a1="a"/>
      <output a0="s"/>
    </command>
    <element type="quadric" label="s">
      <show object="true" label="false"/>
      <objColor r="122" g="162" b="247" alpha="0.5"/>
    </element>
    <expression label="T" exp="&quot;你好&quot;"/>
    <element type="text" label="T">
      <startPoint x="20" y="20" z="1"/>
    </element>
  </construction>
</geogebra>`;

test('geogebra：解析构造并保留元素 / 命令 / 表达式顺序', () => {
  const doc = parseGgbXml(FIXTURE);
  assert.equal(doc.title, '测试构造');
  assert.equal(doc.author, 'Herry');
  assert.equal(doc.date, '2026-12-26');
  assert.equal(doc.id, 'abc-123');
  assert.equal(doc.format, '5.0');
  assert.equal(doc.uses3D, true);
  assert.deepEqual(doc.items.map((item) => item.kind), [
    'element', 'element', 'command', 'element', 'expression', 'element',
  ]);
  const elements = indexElements(doc);
  assert.equal(elements.get('s')?.type, 'quadric');
  assert.equal(elements.get('a')?.node.children.length, 2);
  const command = indexCommandsByOutput(doc).get('s');
  assert.equal(command?.name, 'Sphere');
  assert.deepEqual(command?.input, { a0: 'P', a1: 'a' });
  assert.equal(indexExpressions(doc).get('T')?.exp, '"你好"');
});

test('geogebra：序列化保留构造内容且可再次解析', () => {
  const doc = parseGgbXml(FIXTURE);
  const xml = serializeGgbXml(doc);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n'));
  assert.ok(xml.includes('xsi:noNamespaceSchemaLocation="http://www.geogebra.org/ggb.xsd"'));
  assert.ok(xml.includes('<gui>'));
  assert.ok(xml.includes('<euclidianView3D>'));
  assert.ok(xml.includes('<uses3D val="true"/>'));
  assert.ok(xml.includes('<command name="Sphere">'));
  assert.ok(xml.includes('<slider min="0" max="10"'));
  // 顶层顺序：gui → euclidianView3D → kernel → scripting → construction
  const order = ['<gui>', '<euclidianView3D>', '<kernel>', '<scripting', '<construction'].map((tag) => xml.indexOf(tag));
  assert.ok(order.every((pos) => pos >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);

  const again = parseGgbXml(xml);
  assert.equal(again.title, '测试构造');
  assert.equal(again.uses3D, true);
  assert.deepEqual(again.items.map((item) => item.kind), doc.items.map((item) => item.kind));
  assert.equal(again.items.length, 6);
});

test('geogebra：仅 2D 对象 uses3D 为 false，且无 3D 视图模板', () => {
  const xml = `<geogebra format="5.0"><construction title="2D">
    <element type="point" label="A"><coords x="1" y="2" z="1"/></element>
    <element type="conic" label="c"><matrix A0="1" A1="1" A2="-1" A3="0" A4="0" A5="0"/></element>
  </construction></geogebra>`;
  const doc = parseGgbXml(xml);
  assert.equal(doc.uses3D, false);
  assert.equal(parseGgbXml(serializeGgbXml(doc)).uses3D, false);
  const kernelNode = xmlNode('kernel', {}, [xmlNode('uses3D', { val: 'true' })]);
  assert.equal(detectUses3D([], kernelNode), true);
});

test('geogebra：缺少根节点或 construction 时报错', () => {
  assert.throws(() => parseGgbXml('<foo/>'), /不是 GeoGebra 构造文件/);
  assert.throws(() => parseGgbXml('<geogebra format="5.0"/>'), /缺少 <construction>/);
});
