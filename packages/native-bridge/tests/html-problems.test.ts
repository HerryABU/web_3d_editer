import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeRuntime } from '../src/runtime.ts';
import { buildHtmlProblems, codeTokenizeFallback } from '../src/code/index.ts';
import { parseHtmlAst } from '@web3d/web-source-parser';
import { createCodeIntelKernel } from '../../desktop-shell/src/main/code-intel-kernel.ts';

function problemsOf(source: string) {
  const lex = codeTokenizeFallback(source, 'html');
  const doc = parseHtmlAst(source, { fragment: !/<\s*(!doctype|html\b)/i.test(source) });
  return buildHtmlProblems({
    source,
    tagPairs: lex.tagPairs,
    unmatched: lex.unmatched,
    lineStarts: lex.lineStarts,
    parse5Diagnostics: doc.diagnostics,
  });
}

test('HTML 错误诊断：未闭合/交叉嵌套/多余闭合报错，合法隐式闭合与 void/script 内伪标签不误报', () => {
  // 未闭合 + 交叉嵌套：<span> 未闭合
  const a = problemsOf('<div>\n  <span>hello</div>');
  const unclosedA = a.items.filter((i) => i.code === 'unclosed-tag');
  assert.equal(unclosedA.length, 1);
  assert.ok(unclosedA[0].message.includes('<span>'));
  assert.equal(unclosedA[0].severity, 'error');
  assert.equal(unclosedA[0].line, 2);
  assert.equal('<div>\n  <span>hello</div>'.slice(unclosedA[0].start, unclosedA[0].end), '<span>');

  // 多标签未闭合：<div>、<section> 未闭合，可选闭合 <p> 不报
  const b = problemsOf('<div><section><p>hello');
  assert.deepEqual(b.items.filter((i) => i.code === 'unclosed-tag').map((i) => i.message.match(/<([^>]+)>/)?.[1]), ['div', 'section']);

  // 交叉 b/i：产生 <i> 未闭合与 </i> 多余闭合
  const c = problemsOf('<b><i>text</b></i>');
  assert.ok(c.items.some((i) => i.code === 'unclosed-tag' && i.message.includes('<i>')));
  assert.ok(c.items.some((i) => i.code === 'unexpected-closing-tag' && i.message.includes('</i>')));

  // 纯多余闭合标签
  const d = problemsOf('<div>ok</div></section>');
  assert.equal(d.errorCount, 1);
  assert.equal(d.items[0].code, 'unexpected-closing-tag');
  assert.equal(d.items[0].line, 1);
  assert.equal(d.items[0].col, 14);

  // 合法隐式闭合（li/p）与 void 标签、script 内伪闭合标签全部不误报
  assert.equal(problemsOf('<ul><li>a<li>b</ul><p>x<p>y').errorCount, 0);
  assert.equal(problemsOf('<!doctype html><div><br><img src=x><input><hr><meta charset=utf-8><link rel=stylesheet href=a></div>').errorCount, 0);
  assert.equal(problemsOf('<!doctype html><script>const s = "</div>";</script><div>ok</div>').errorCount, 0);

  // 未闭合属性引号：parse5 eof-in-tag 输出中文解释且带偏移区间
  const q = problemsOf('<div><a href="https://x.test/unclosed>link</a>');
  assert.ok(q.errorCount >= 1);
  assert.ok(q.items.some((i) => i.message.includes('标签尚未闭合')));
  for (const it of q.items) assert.ok(it.end >= it.start && it.end <= '<div><a href="https://x.test/unclosed>link</a>'.length);
});

test('Node 三层代码内核集成 HTML 错误诊断：parseHtmlAst 容错树可用且错误条目带中文说明', () => {
  const kernel = createCodeIntelKernel(createNativeRuntime());
  const bad = '<!DOCTYPE html>\n<html><body>\n<div id="ok"><p>正常段落</p><span class="x>断掉\n</body></html>';
  const intel = kernel.tokenize(bad, 'page.html');
  assert.ok(intel.crossCheck.astElements && intel.crossCheck.astElements >= 4, '错误 HTML 依然解析出 AST 元素');
  assert.ok(intel.diagnostics.some((d) => d.severity === 'error' && d.message.length > 8));
  assert.ok(intel.diagnostics.some((d) => d.code === 'unclosed-tag' || d.code === 'eof-in-tag'));
  const doc = parseHtmlAst(bad);
  assert.ok(doc.index.size > 4);
  assert.ok(doc.stats.nodes > 0);
});
