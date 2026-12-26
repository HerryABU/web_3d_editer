import test from 'node:test';
import assert from 'node:assert/strict';
import { formatXmlNode, parseXml, withXmlDeclaration, xmlAttr, xmlChild, xmlNode, xmlNumberAttr } from '../src/index.ts';

test('xml：解析声明 / 注释 / 实体 / CDATA 与属性中的 >', () => {
  const root = parseXml(`\uFEFF<?xml version="1.0" encoding="utf-8"?>
<!-- 注释 -->
<geogebra format="5.0" note="a > b &amp; &lt;c&gt;" label="x&#10;y">
  <construction title="测试 &amp; 构造">
    <expression label="t" exp="&quot;你好&quot;" />
    <element type="text" label="t"><value><![CDATA[<raw & text>]]></value></element>
  </construction>
</geogebra>`);
  assert.equal(root.name, 'geogebra');
  assert.equal(xmlAttr(root, 'format'), '5.0');
  assert.equal(xmlAttr(root, 'note'), 'a > b & <c>');
  assert.equal(xmlAttr(root, 'label'), 'x\ny');
  const construction = xmlChild(root, 'construction');
  assert.equal(xmlAttr(construction!, 'title'), '测试 & 构造');
  const expression = xmlChild(construction!, 'expression');
  assert.equal(xmlAttr(expression!, 'exp'), '"你好"');
  const value = xmlChild(xmlChild(construction!, 'element')!, 'value');
  assert.equal(value!.text, '<raw & text>');
});

test('xml：序列化转义后可以原样解析回来', () => {
  const node = xmlNode('element', { type: 'text', note: '引号" 换行\n 与 & < >' }, [
    xmlNode('value', { val: '1' }, ['正文 <a & b>']),
  ]);
  const text = withXmlDeclaration(node);
  assert.ok(text.startsWith('<?xml version="1.0" encoding="utf-8"?>\n'));
  const parsed = parseXml(text);
  assert.equal(xmlAttr(parsed, 'note'), '引号" 换行\n 与 & < >');
  assert.equal(parsed.children[0].text, '正文 <a & b>');
  assert.equal(xmlNumberAttr(parsed.children[0], 'val'), 1);
  assert.equal(formatXmlNode(xmlNode('a', {}, [xmlNode('b', { val: '2' })])), '<a>\n  <b val="2"/>\n</a>');
});

test('xml：损坏输入给出明确错误', () => {
  assert.throws(() => parseXml('<a><b></a>'), /不匹配/);
  assert.throws(() => parseXml('<a/><b/>'), /多个根/);
  assert.throws(() => parseXml('<a x="1></a>'), /未闭合/);
  assert.throws(() => parseXml('<a x="1" y></a>'), /缺少 =/);
  assert.throws(() => parseXml('<!-- 未闭合'), /注释未闭合/);
});
