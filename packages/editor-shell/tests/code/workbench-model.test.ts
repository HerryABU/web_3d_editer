import test from 'node:test';
import assert from 'node:assert/strict';
import { codeTokenizeFallback } from '@web3d/native-bridge/code';
import { generateHtmlCodeClient, reemitCodeClient, tokenizeCodeClient } from '../../src/app/code-intel-client.ts';
import {
  buildAstBreadcrumbs, buildFoldIndex, buildLineSegments, computeVisibleLines, mappingAtOffset,
  mappingForNodeId, outlineBreadcrumbsAt, truncateBreadcrumbs,
} from '../../src/layout/workbench/highlight-model.ts';
import {
  buildBracketIndex, findTagPairAt, lineOfOffset, offsetToLineCol, tokenAtOffset, trimLineEnd,
} from '../../src/layout/workbench/token-helpers.ts';

test('行高亮切分：保留词元间空白间隙，跨行注释正确裁剪且拼接与原文完全一致', () => {
  const source = 'const a = 1; // 尾注释\n/* 多行\n   注释 */ let b = "<x>";';
  const lex = codeTokenizeFallback(source, 'typescript');
  const l0Start = lex.lineStarts[0], l0End = trimLineEnd(source, l0Start, lex.lineStarts[1]);
  const segs0 = buildLineSegments(source, lex.tokens, l0Start, l0End);
  assert.equal(segs0.map((s) => source.slice(s.start, s.end)).join(''), source.slice(l0Start, l0End));

  const l1Start = lex.lineStarts[1], l2End = trimLineEnd(source, lex.lineStarts[2], source.length);
  const l1Segs = buildLineSegments(source, lex.tokens, l1Start, trimLineEnd(source, l1Start, lex.lineStarts[2]));
  const l2Segs = buildLineSegments(source, lex.tokens, lex.lineStarts[2], l2End);
  assert.equal(l1Segs.map((s) => source.slice(s.start, s.end)).join(''), source.slice(l1Start, trimLineEnd(source, l1Start, lex.lineStarts[2])));
  assert.equal(l2Segs.map((s) => source.slice(s.start, s.end)).join(''), source.slice(lex.lineStarts[2], l2End));
  // 多行块注释在第 1、2 行均应保持 comment 着色
  assert.ok(l1Segs.some((s) => s.classes.includes('tk-comment')));
  assert.ok(l2Segs.some((s) => s.classes.includes('tk-comment')));

  const withExtra = buildLineSegments(source, lex.tokens, l0Start, l0End, [{ start: l0Start, end: l0End, className: 'wb-hl-range' }]);
  assert.ok(withExtra.every((s) => s.classes.includes('wb-hl-range')));
});

test('代码折叠区间：嵌套/重叠折叠合并隐藏行，展开后恢复完整行序', () => {
  // 两个折叠：[1..4] 与 [3..6]，折叠 [1..4] 隐藏 2,3,4；再折叠 [3..6] 不影响已隐藏但重叠合并
  const folds = new Uint32Array([1, 4, 0, 3, 6, 2, 9, 11, 1]);
  const idx = buildFoldIndex(folds);
  assert.equal(idx.get(1)?.length, 1);
  const one = computeVisibleLines(12, folds, new Set([1]));
  assert.deepEqual(one.lines, [0, 1, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(one.hiddenCount, 3);
  const two = computeVisibleLines(12, folds, new Set([1, 3]));
  assert.deepEqual(two.lines, [0, 1, 7, 8, 9, 10, 11]);
  assert.equal(two.hiddenCount, 5);
  const none = computeVisibleLines(12, folds, new Set());
  assert.equal(none.lines.length, 12);
  assert.equal(none.hiddenCount, 0);
});

test('生成代码映射双向定位：offset 反查最深 mapping，节点 id 正查区间', () => {
  const mappings = [
    { id: 'div', start: 0, end: 100 },
    { id: 'p1', start: 5, end: 20 },
    { id: 'span', start: 7, end: 12 },
  ];
  assert.equal(mappingAtOffset(mappings, 9)?.id, 'span');
  assert.equal(mappingAtOffset(mappings, 18)?.id, 'p1');
  assert.equal(mappingAtOffset(mappings, 40)?.id, 'div');
  assert.equal(mappingAtOffset(mappings, 500), null);
  assert.deepEqual(mappingForNodeId(mappings, 'span'), { id: 'span', start: 7, end: 12 });
});

test('面包屑生成：AST 父子链截断省略与符号大纲包含链', () => {
  const nodes = new Map<string, { id: string; parentId: string | null; kind: string; name: string; attrs: Array<{ name: string; value: string }>; range: { start: number; end: number } }>();
  nodes.set('root', { id: 'root', parentId: null, kind: 'root', name: '', attrs: [], range: { start: 0, end: 100 } });
  nodes.set('html', { id: 'html', parentId: 'root', kind: 'element', name: 'html', attrs: [], range: { start: 0, end: 100 } });
  nodes.set('body', { id: 'body', parentId: 'html', kind: 'element', name: 'body', attrs: [{ name: 'id', value: 'app' }], range: { start: 5, end: 95 } });
  nodes.set('p', { id: 'p', parentId: 'body', kind: 'element', name: 'p', attrs: [], range: { start: 10, end: 30 } });
  const chain = buildAstBreadcrumbs(nodes, 'p');
  assert.deepEqual(chain.map((c) => c.label), ['<html>', '<body>#app', '<p>']);
  const truncated = truncateBreadcrumbs(Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, label: `<t${i}>`, start: i * 10, end: i * 10 + 5 })), 6);
  assert.equal(truncated.length, 6);
  assert.equal(truncated[2].label, '…');

  const symCrumbs = outlineBreadcrumbsAt([
    {
      name: 'run', kind: 'function', start: 0, end: 80, selectionStart: 9, selectionEnd: 12,
      children: [{ name: 'inner', kind: 'variable', start: 20, end: 40, selectionStart: 26, selectionEnd: 31, children: [] }],
    },
  ], 25);
  assert.deepEqual(symCrumbs.map((c) => c.label), ['run', 'inner']);
});

test('Token 位置与括号/标签配对索引', () => {
  const source = '<div id="a">(hello)</div>';
  const lex = codeTokenizeFallback(source, 'html');
  assert.equal(lineOfOffset(lex.lineStarts, 5), 0);
  assert.equal(offsetToLineCol(lex.lineStarts, 0).col, 1);
  const pair = findTagPairAt(lex.tagPairs, source.indexOf('id='));
  assert.ok(pair && pair.closeStart > 0 && pair.closeEnd > pair.closeStart);
  // 括号配对在 JS/CSS/属性表达式中扫描（HTML 纯文本中的圆括号属于正文文本，不做代码括号配对）
  const jsSrc = 'const f = (hello);';
  const jsLex = codeTokenizeFallback(jsSrc, 'javascript');
  const bIdx = buildBracketIndex(jsLex.brackets);
  const openPos = jsSrc.indexOf('(');
  assert.ok(bIdx.get(openPos)?.partner === jsSrc.indexOf(')'));
  const tk = tokenAtOffset(jsLex.tokens, openPos);
  assert.ok(tk && jsSrc.slice(tk.start, tk.end) === '(');
});

test('客户端代码智能在无桌面桥接时使用纯 TS 回退（词法/生成/Token 重排闭环）', async () => {
  assert.equal(typeof window, 'undefined');
  const html = '<!DOCTYPE html><html><body><section id="hero"><h1>你好</h1><p>文本</p></section></body></html>';
  const intel = await tokenizeCodeClient(html, 'index.html');
  assert.equal(intel.language, 'html');
  assert.ok(intel.tokenCount > 10);
  const findSym = (list: typeof intel.outline, name: string): boolean =>
    list.some((o) => o.name === name || findSym(o.children, name));
  assert.ok(findSym(intel.outline, 'section'));

  const gen = await generateHtmlCodeClient({ source: html, fragment: false, options: { indent: '  ', minify: false } });
  assert.equal(gen.verification.roundTripOk, true);
  assert.ok(gen.code.includes('<section id="hero">'));
  assert.ok(gen.highlight.tokenCount > 5);
  assert.ok(gen.mappings.length > 3);

  const re = await reemitCodeClient('const a = 1; // 去掉我\nconst b = 2;', 'app.js', 0);
  assert.ok(!re.code.includes('去掉我'));
  assert.ok(re.code.includes('\n'));
});

test('客户端代码智能优先走桌面桥接 IPC，并将普通数组归一化为 Uint32Array', async () => {
  const local = codeTokenizeFallback('<p>x</p>', 'html');
  const plain = {
    ...local,
    tokens: Array.from(local.tokens),
    lineStarts: Array.from(local.lineStarts),
    brackets: Array.from(local.brackets),
    unmatched: Array.from(local.unmatched),
    tagPairs: Array.from(local.tagPairs),
    folds: Array.from(local.folds),
    kindCounts: Array.from(local.kindCounts),
    outline: [{ name: 'p', kind: 'tag', start: 0, end: 8, selectionStart: 1, selectionEnd: 2, children: [] }],
  };
  (globalThis as unknown as { window: unknown }).window = {
    web3dDesktop: {
      isDesktop: true,
      info: async () => ({ platform: 'win32', versions: { app: '0', electron: '0', chrome: '0', node: '0' } }),
      codeTokenize: async () => plain,
    },
  };
  try {
    const intel = await tokenizeCodeClient('<p>x</p>', 'index.html');
    assert.ok(intel.tokens instanceof Uint32Array);
    assert.ok(intel.kindCounts instanceof Uint32Array);
    assert.equal(intel.outline[0].name, 'p');
  } finally {
    delete (globalThis as unknown as { window?: unknown }).window;
  }
});
