import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCssAstEdit, applyHtmlAstEdit, importThirdPartyHtml, parseCssAst, parseHtmlAst,
  parseJsAst, serializeHtmlAst, walkNodes,
} from '../src/index.ts';
import type { HtmlAstDocument } from '../src/index.ts';

function find(doc: HtmlAstDocument, name: string) {
  for (const node of doc.index.values()) if (node.name === name && node.kind === 'element') return node;
  return undefined;
}

test('WHATWG AST：SVG/MathML、template、表格修复、DOM outerHTML 片段均保真', () => {
  const source = '<!DOCTYPE html><html><head><title>测试</title></head><body>'
    + '<table><tr><td>单元格</td></tr></table>'
    + '<svg viewBox="0 0 10 10"><path d="M0 0"/></svg>'
    + '<template id="tpl"><li slot="x">模板</li></template>'
    + '<math><mi>x</mi></math></body></html>';
  const doc = parseHtmlAst(source);
  assert.equal(doc.mode, 'html');
  assert.ok(find(doc, 'tbody'), 'parse5 自动补全 tbody');
  assert.equal(find(doc, 'path')?.namespace, 'http://www.w3.org/2000/svg');
  assert.equal(find(doc, 'mi')?.namespace, 'http://www.w3.org/1998/Math/MathML');
  assert.equal(find(doc, 'template')?.templateChildren?.length, 1);
  assert.equal(doc.index.size, doc.stats.nodes);
  const out = serializeHtmlAst(doc.root, doc.source);
  const again = parseHtmlAst(out);
  assert.equal(again.index.size, doc.index.size);
  assert.equal(find(again, 'path')?.namespace, 'http://www.w3.org/2000/svg');

  const fragment = parseHtmlAst('<div id="app" v-if="ok"><p>{{ msg }}</p></div>', { fragment: true });
  assert.equal(fragment.mode, 'fragment');
  assert.equal(fragment.root.children.length, 1);
  assert.equal(find(fragment, 'p')?.attrs.find((a) => a.name === 'v-if'), undefined);
  assert.equal(find(fragment, 'div')?.attrs.find((a) => a.name === 'v-if')?.value, 'ok');
});

test('超深 DOM 与超大节点不递归爆栈（迭代式 AST/序列化）', () => {
  const depth = 1500;
  const source = '<div>' + '<span>'.repeat(depth) + '底部文本' + '</span>'.repeat(depth) + '</div>';
  const doc = parseHtmlAst(source);
  assert.ok(doc.stats.maxDepth >= depth);
  assert.ok(doc.index.size >= depth + 2);
  const out = serializeHtmlAst(doc.root, doc.source);
  assert.ok(out.includes('底部文本'));
  assert.equal(parseHtmlAst(out).stats.maxDepth, doc.stats.maxDepth);
});

test('源码精确补丁：属性/标签/文本编辑保留第三方 HTML 其余字节', () => {
  const source = '<!DOCTYPE html>\r\n<html><body>\r\n  <div class="card" disabled><p>原文</p></div>\r\n  <!-- 保留注释 -->\r\n</body></html>';
  let doc = parseHtmlAst(source);
  const div = find(doc, 'div')!;

  const set = applyHtmlAstEdit(doc, { type: 'set-attr', id: div.id, name: 'class', value: 'panel active' });
  doc = set.ast;
  assert.equal(set.strategy, 'surgical');
  assert.ok(doc.source.includes('class="panel active"'));
  assert.ok(doc.source.includes('disabled'));
  assert.ok(doc.source.includes('<!-- 保留注释 -->'));
  assert.ok(doc.source.includes('\r\n'));

  const added = applyHtmlAstEdit(doc, { type: 'set-attr', id: div.id, name: 'data-id', value: 'A1' });
  doc = added.ast;
  assert.ok(doc.source.includes('data-id="A1"'));
  assert.ok(doc.index.get(div.id)?.attrs.some((a) => a.name === 'data-id' && a.value === 'A1'));

  const renamed = applyHtmlAstEdit(doc, { type: 'rename-tag', id: div.id, name: 'section' });
  doc = renamed.ast;
  assert.ok(doc.source.includes('<section class="panel active"'));
  assert.ok(doc.source.includes('</section>'));
  assert.equal(doc.index.get(div.id)?.name, 'section');

  const removed = applyHtmlAstEdit(doc, { type: 'remove-attr', id: div.id, name: 'disabled' });
  doc = removed.ast;
  assert.ok(!doc.source.includes('disabled'));

  const p = find(doc, 'p')!;
  const text = applyHtmlAstEdit(doc, { type: 'set-text', id: p.id, text: '新文本 <b>' });
  doc = text.ast;
  assert.ok(doc.source.includes('新文本 &lt;b&gt;'));
  assert.equal(doc.index.get(p.id)?.children[0]?.text, '新文本 <b>');
});

test('结构编辑：追加/前后插入/复制/移动/包裹/删除，AST 与源码同步', () => {
  const source = '<main><h1>标题</h1><p>段落</p></main>';
  let doc = parseHtmlAst(source, { fragment: true });
  const main = find(doc, 'main')!;
  const h1 = find(doc, 'h1')!;
  const p = find(doc, 'p')!;

  doc = applyHtmlAstEdit(doc, { type: 'append-child', parentId: main.id, node: { name: 'button', attrs: { id: 'go' }, text: '开始' } }).ast;
  assert.ok(doc.source.includes('<button id="go">开始</button>'));
  assert.ok(doc.index.get(main.id)?.children.some((c) => c.name === 'button'));

  doc = applyHtmlAstEdit(doc, { type: 'insert-before', siblingId: p.id, node: { name: 'hr' } }).ast;
  assert.ok(doc.source.indexOf('<hr>') < doc.source.indexOf('<p>'));

  doc = applyHtmlAstEdit(doc, { type: 'duplicate-node', id: h1.id }).ast;
  assert.equal([...doc.index.values()].filter((n) => n.name === 'h1').length, 2);

  const firstH1 = find(doc, 'h1')!;
  doc = applyHtmlAstEdit(doc, { type: 'wrap-node', id: firstH1.id, tag: 'header' }).ast;
  assert.ok(doc.source.includes('<header><h1>标题</h1></header>'));
  assert.equal(find(doc, 'header')?.children[0]?.name, 'h1');

  const btn = find(doc, 'button')!;
  doc = applyHtmlAstEdit(doc, { type: 'move-node', id: btn.id, targetParentId: firstH1.id }).ast;
  assert.ok(doc.source.includes('<h1>标题<button id="go">开始</button></h1>'));

  doc = applyHtmlAstEdit(doc, { type: 'remove-node', id: find(doc, 'hr')!.id }).ast;
  assert.ok(!doc.source.includes('<hr>'));
  assert.ok(doc.index.size > 0);
  const reparsed = parseHtmlAst(doc.source, { fragment: true });
  assert.equal(reparsed.index.size, doc.index.size);
});

test('CSS AST 与 JS AST：可编辑规则/声明与 Acorn 符号调用', () => {
  const css = parseCssAst('.card { color: red; }\n@media (min-width: 600px) { .box { width: 50%; } }');
  assert.equal(css.rules.length, 2);
  const edited = applyCssAstEdit(css, { type: 'set-declaration', ruleId: css.rules[0].id, property: 'color', value: '#165DFF' });
  assert.ok(edited.source.includes('color: #165DFF'));
  assert.equal(parseCssAst(edited.source).rules[0].declarations[0].value, '#165DFF');
  const selected = applyCssAstEdit(edited.ast, { type: 'set-selector', ruleId: css.rules[0].id, selector: '.panel' });
  assert.ok(selected.source.includes('.panel { color: #165DFF;'));

  const js = parseJsAst('import Vue from "vue"; export function boot() { render(App); }');
  assert.equal(js.strictAst, true);
  assert.ok(js.imports.includes('vue'));
  assert.ok(js.exports.includes('boot'));
  assert.ok(js.calls.includes('render'));
  const broken = parseJsAst('const x = "未闭合;\nfunction broken( {');
  assert.equal(broken.strictAst, false);
  assert.ok(broken.diagnostics.length > 0);
});

test('实体文本与原始字符串往返保真（含 HTML 实体转义的尖括号）', () => {
  const source = '<pre>Copyright &lt;wes@softweyr.com&gt; &amp; others</pre>';
  const doc = parseHtmlAst(source);
  assert.ok(doc.source.includes('&lt;'));
  const out = serializeHtmlAst(doc.root, doc.source);
  assert.ok(out.includes('&lt;wes@softweyr.com&gt;'));
  const again = parseHtmlAst(out);
  assert.equal(find(again, 'pre')?.children[0]?.text, 'Copyright <wes@softweyr.com> & others');
  assert.equal(again.index.size, doc.index.size);
});

test('第三方 HTML 整体导入：DOM 结构、块抽取、资源与容错统计', () => {
  const imported = importThirdPartyHtml([
    { path: 'index.html', content: '<!DOCTYPE html><html><head><title>工具箱</title><link rel="stylesheet" href="app.css"></head><body><div id="app"><h1>标题</h1><button @click="go">运行</button><script src="app.js"></script></div></body></html>' },
    { path: 'app.css', content: '.btn { color: #333; }' },
    { path: 'app.js', content: 'function go() { console.log(1); }' },
  ]);
  assert.equal(imported.title, '工具箱');
  assert.ok(imported.editableBlocks.some((b) => b.tag === 'h1' && b.text === '标题'));
  assert.ok(imported.editableBlocks.some((b) => b.tag === 'button' && b.attrs['@click'] === 'go'));
  assert.ok(imported.css.rules.some((r) => r.selector === '.btn'));
  assert.ok(imported.js.symbols.some((s) => s.name === 'go'));
  assert.equal(imported.files.length, 3);
  let count = 0;
  walkNodes(imported.ast.root, () => { count += 1; });
  assert.equal(count, imported.ast.stats.nodes);
});
