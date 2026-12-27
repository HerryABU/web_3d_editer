import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractHtmlSteps, parseAttributes, parseCss, parseHtml, parseJs, parseWebSourceBundle,
} from '../src/index.ts';

test('鲁棒 HTML：畸形属性、未闭合标签、错位闭合、注释、BOM、CRLF 均不崩溃', () => {
  const source = '\uFEFF<!doctype html><html><body>\r\n'
    + '<div class="card" data-x=123 disabled><p>中文内容\r\n'
    + '<span title="未闭合>文本</p>\r\n'
    + '<script>const a = "</scr" + "ipt>";</script>\r\n'
    + '<link rel="stylesheet" href="/assets/app.css">\r\n'
    + '<section data-spa-step="0" data-title="步骤一"><h1>一</h1></section>\r\n'
    + '<section data-spa-step="1" data-title="步骤二"><h1>二</h1></section>\r\n'
    + '<!-- 未闭合注释 <div ignore>\r\n'
    + '</body></html>';
  const doc = parseHtml(source);
  assert.ok(doc.diagnostics.length >= 1);
  assert.ok(doc.tags.some((tag) => tag.name === 'div' && tag.attrs['data-x'] === '123' && tag.attrs.disabled === ''));
  assert.equal(doc.scripts.length, 1);
  assert.equal(doc.links.length, 1);
  assert.equal(doc.steps.length, 2);
  assert.deepEqual(extractHtmlSteps(source).map((s) => s.title), ['步骤一', '步骤二']);
  assert.equal(parseAttributes('a="x y" b=\'z\' c=1 d').a, 'x y');
  assert.equal(parseAttributes('a="x y" b=\'z\' c=1 d').b, 'z');
  assert.equal(parseAttributes('a="x y" b=\'z\' c=1 d').c, '1');
  assert.equal(parseAttributes('a="x y" b=\'z\' c=1 d').d, '');
});

test('鲁棒 CSS：未闭合注释、字符串与大括号，提取规则与 url()', () => {
  const css = 'body { color: #fff; background: url("bg.png"); }\n'
    + '@media (min-width: 600px) { .card { width: 50%; } }\n'
    + '.broken { content: "abc; color: red;\n'
    + '/* 未闭合注释 @import url("a.css");';
  const doc = parseCss(css);
  assert.ok(doc.diagnostics.length >= 1);
  assert.ok(doc.rules.some((rule) => rule.selector === 'body' && rule.declarations.some((d) => d.property === 'color')));
  assert.ok(doc.urls.includes('bg.png'));
});

test('鲁棒 JS：畸形引号与括号仍提取 import/export 与诊断', () => {
  const js = 'import * as THREE from "three";\n// 注释 (\n'
    + 'export const radius = 2;\n'
    + 'export function make() { return 1; }\n'
    + 'const broken = "未闭合;\n';
  const doc = parseJs(js);
  assert.ok(doc.imports.includes('three'));
  assert.ok(doc.exports.includes('radius'));
  assert.ok(doc.exports.includes('make'));
  assert.ok(doc.diagnostics.length >= 1);
});

test('联合解析：提取内联脚本 / 样式与外部清单', () => {
  const bundle = parseWebSourceBundle(
    '<html><head><style>.a{color:red}</style><link rel="stylesheet" href="x.css"></head>'
    + '<body><script>console.log(1)</script></body></html>',
    'import { a } from "./a.js";',
    '.b{color:blue}',
  );
  assert.equal(bundle.scriptSources.length, 1);
  assert.equal(bundle.styleSources.length, 1);
  assert.ok(bundle.css.imports.includes('x.css'));
  assert.ok(bundle.js.imports.includes('./a.js'));
  assert.ok(bundle.css.rules.some((rule) => rule.selector === '.a'));
});
