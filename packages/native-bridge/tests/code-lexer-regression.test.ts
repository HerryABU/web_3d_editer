import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { codeTokenizeFallback } from '../src/code/fallback-lexer.ts';
import { buildAstEmitDto, emitHtmlAstFallback } from '../src/code/fallback-codegen.ts';
import { parseHtmlAst } from '../../web-source-parser/src/index.ts';
import type { CodeTokenizeResult } from '../src/code/types.ts';

const require = createRequire(import.meta.url);
const nativePlatformDir = `${process.platform}-${process.arch}`;
const rust = require(resolve(`packages/native-bridge/native/${nativePlatformDir}/rust-core.node`)) as {
  codeTokenize: (source: string, language: string, maxTokens?: number) => CodeTokenizeResult;
};
const cpp = require(resolve(`packages/native-bridge/native/${nativePlatformDir}/cpp-render.node`)) as {
  emitHtmlAst: (dtoJson: string, optionsJson: string) => string;
};

function assertArraysEqual(a: Uint32Array, b: Uint32Array, label: string) {
  assert.equal(a.length, b.length, `${label} 长度不一致`);
  for (let i = 0; i < a.length; i += 1) assert.equal(a[i], b[i], `${label}[${i}] 不一致: native=${a[i]} ts=${b[i]}`);
}

test('HTML 裸 & 不再死循环且原生与 TS 词法完全一致、无空 token', () => {
  const samples = [
    '&',
    '& ',
    '<p>AT&T 版权 & 许可 &copy 无分号 &amp; 正规实体</p>',
    'x & "引号" &<> <div title="a&b">尾&</div>&',
    '&&&a&',
    '<div>a & b</div>&未闭合实体 &nbsp 缺少分号 &#123 缺分号',
  ];
  for (const src of samples) {
    const nat = rust.codeTokenize(src, 'html');
    const ts = codeTokenizeFallback(src, 'html');
    for (let i = 0; i < nat.tokens.length; i += 4) {
      assert.ok(nat.tokens[i + 1] > nat.tokens[i], `空 token: ${src}`);
    }
    for (const key of ['tokens', 'lineStarts', 'brackets', 'unmatched', 'tagPairs', 'folds', 'kindCounts'] as const) {
      assertArraysEqual(nat[key], ts[key], `${src} :: ${key}`);
    }
  }
});

test('<template> 子内容进入 C++ 与 TS AST 发射且 parse5 往返元素指纹一致', () => {
  const src = '<!doctype html><html><body><template id="row"><style>.a{color:red}</style><div class="a"><span data-testid="x">你好</span></div><template><b>嵌套</b></template></template><main>正文</main></body></html>';
  const doc = parseHtmlAst(src);
  const tpl = [...doc.index.values()].find((n) => n.kind === 'element' && n.name === 'template')!;
  assert.ok(tpl.templateChildren && tpl.templateChildren.length >= 3, 'parse5 AST 模板子节点存在');
  const dto = buildAstEmitDto(doc.root, src);
  const dtoArr = JSON.parse(dto) as Array<{ parentId: string | null; name: string }>;
  assert.ok(dtoArr.some((n) => n.parentId === tpl.id && n.name === 'style'), 'DTO 包含 template 的 <style> 子节点');

  const nOut = JSON.parse(cpp.emitHtmlAst(dto, JSON.stringify({ indent: '  ' }))) as { code: string };
  const tOut = emitHtmlAstFallback(dto, JSON.stringify({ indent: '  ' })).code;
  assert.equal(nOut.code, tOut, 'C++ 与 TS 对 template 的发射结果一致');

  const re = parseHtmlAst(nOut.code);
  const countTags = (s: string) => (s.match(/<(style|div|span|b)\b/g) || []).length;
  assert.equal(countTags(nOut.code), 4, '重发射 HTML 完整保留 template 内部标签');
  assert.equal(re.stats.elements, doc.stats.elements, '重解析元素总数与原文一致');
});
