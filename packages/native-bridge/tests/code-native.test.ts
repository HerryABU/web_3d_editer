import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createNativeRuntime, nativeBinaryPath } from '../src/index.ts';
import {
  buildAstEmitDto, buildHtmlSymbolOutline, codeTokenizeFallback, emitHtmlAstFallback, emitTokensFallback,
} from '../src/code/index.ts';
import { parseHtmlAst } from '@web3d/web-source-parser';

const hasNative = existsSync(nativeBinaryPath('rust-core')) && existsSync(nativeBinaryPath('cpp-render'));

const CORPUS: Array<[string, string]> = [
  [
    '<!DOCTYPE html>\n<div id="app" class="a b" data-x=1>中文😀 &amp; 文本</div>\n<script>\nconst re = /a[b\\/]c/gi; // 注释\nfunction hi(v: string) { return `模板${v}`; }\n</script>\n<style>\n.cls, #id { color: #1f6feb; margin: 10px 0 !important; background: url("a.png"); }\n</style>',
    'html',
  ],
  [
    '// #region 依赖\nimport { a } from "./x";\nexport class Box extends Base {\n  private name: string = "x(y]";\n  run(n: number = 2): number { if (n > 1) { return n + 1; } return 0; }\n}\n// #endregion\nconst bad = [1, 2;',
    'typescript',
  ],
  ['{ "name": "测试😀", "items": [1, true, null], "obj": { "k": "v" } }', 'json'],
  ['@media screen { .card:hover { --c: #ffaa00; font-size: 1.2rem; } }', 'css'],
  ['const s = "未闭合\nlet x = (1 + 2];', 'javascript'],
];

function assertSameTypedArrays(a: Record<string, unknown>, b: Record<string, unknown>) {
  for (const key of ['tokens', 'lineStarts', 'brackets', 'unmatched', 'tagPairs', 'folds', 'kindCounts']) {
    assert.deepEqual(Array.from(a[key] as Uint32Array), Array.from(b[key] as Uint32Array), `字段 ${key} 不一致`);
  }
}

test('代码内核：Rust codeTokenize 与 TS 回退在全部 Token/括号/标签/折叠字段上完全一致', { skip: hasNative ? false : '原生未构建' }, () => {
  const rt = createNativeRuntime();
  for (const [source, lang] of CORPUS) {
    const native = rt.codeTokenize(source, lang);
    const fallback = codeTokenizeFallback(source, lang);
    assertSameTypedArrays(native as unknown as Record<string, unknown>, fallback as unknown as Record<string, unknown>);
    assert.equal(native.lineStarts.length, native.lineCount);
    assert.equal(native.truncated, false);
    // 所有 token UTF-16 区间合法且非空、落在源码范围内
    for (let i = 0; i < native.tokens.length; i += 4) {
      const s = native.tokens[i], e = native.tokens[i + 1];
      assert.ok(s < e && e <= source.length);
      assert.ok((s - source.slice(0, s).length) === 0 || s >= 0);
    }
    // 行首二分定位正确：第一个 token 起始一定在某行内
    for (let i = 0; i < native.tokens.length; i += 4) {
      const p = native.tokens[i];
      let foundLine = -1;
      for (let l = 0; l < native.lineStarts.length; l += 1) {
        const s = native.lineStarts[l];
        const e = l + 1 < native.lineStarts.length ? native.lineStarts[l + 1] : source.length;
        if (p >= s && p <= e) { foundLine = l; break; }
      }
      assert.ok(foundLine >= 0);
    }
  }
});

test('代码内核：maxTokens 截断标志与浏览器回退一致', () => {
  const rt = createNativeRuntime({ forceFallback: true });
  const source = 'const a = 1;\n'.repeat(500);
  const out = rt.codeTokenize(source, 'javascript', 1000);
  assert.equal(out.truncated, true);
  assert.equal(out.tokenCount, 1000);
  assert.equal(out.lineCount, 501);
});

test('代码内核：JS 进制/BigInt 字面量与小于 1000 的 maxTokens 原生与回退精确一致', { skip: hasNative ? false : '原生未构建' }, () => {
  const rt = createNativeRuntime();
  const radixSource = 'const m = 0o777, b = 0B1010, h = 0xFFn, f = 1_000.5e-2;';
  assertSameTypedArrays(
    rt.codeTokenize(radixSource, 'javascript') as unknown as Record<string, unknown>,
    codeTokenizeFallback(radixSource, 'javascript') as unknown as Record<string, unknown>,
  );
  const longSource = 'const m = 0o777, x = [1, 2, 3];\n'.repeat(200);
  for (const limit of [37, 500, 1500]) {
    const native = rt.codeTokenize(longSource, 'javascript', limit);
    const fallback = codeTokenizeFallback(longSource, 'javascript', limit);
    assertSameTypedArrays(native as unknown as Record<string, unknown>, fallback as unknown as Record<string, unknown>);
    assert.equal(native.tokenCount, fallback.tokenCount);
    assert.equal(native.truncated, fallback.truncated);
    assert.ok(native.tokenCount <= limit);
  }
});

test('代码生成内核：C++ emitHtmlAst 与 TS 回退一致，且生成代码可被 parse5 往返解析', { skip: hasNative ? false : '原生未构建' }, () => {
  const rt = createNativeRuntime();
  const html = CORPUS[0][0];
  const doc = parseHtmlAst(html);
  const dto = buildAstEmitDto(doc.root, doc.source);
  for (const opt of [{}, { indent: '\t', preserveComments: false }, { minify: true }, { minify: true, preserveComments: true }]) {
    const c = rt.emitHtmlAst(dto, JSON.stringify(opt));
    const f = emitHtmlAstFallback(dto, JSON.stringify(opt));
    assert.equal(c.code, f.code);
    assert.equal(c.mappings.length, f.mappings.length);
    for (let i = 0; i < c.mappings.length; i += 1) {
      assert.deepEqual(c.mappings[i], f.mappings[i]);
      const m = c.mappings[i];
      assert.ok(m.start < m.end && m.end <= c.code.length);
    }
    const roundTrip = parseHtmlAst(c.code);
    assert.equal(roundTrip.stats.elements, doc.stats.elements);
    assert.ok(rt.htmlTagScan(c.code).tags >= 6);
  }
  // <pre> 空白保留 + 生成代码 Token 重压缩安全
  const preDoc = parseHtmlAst('<div><pre>  a  b\n  c</pre></div>');
  const minified = rt.emitHtmlAst(buildAstEmitDto(preDoc.root), JSON.stringify({ minify: true }));
  assert.ok(minified.code.includes('<pre>  a  b\n  c</pre>'));
});

test('代码生成内核：C++ emitTokens 与回退一致且保留 ASI 换行', { skip: hasNative ? false : '原生未构建' }, () => {
  const rt = createNativeRuntime();
  for (const mode of [0, 1, 2]) {
    for (const [src, lang] of CORPUS) {
      const tokens = rt.codeTokenize(src, lang).tokens;
      assert.equal(rt.emitTokens(src, tokens, mode), emitTokensFallback(src, tokens, mode));
    }
  }
  const js = 'return\na + b;';
  const min = rt.emitTokens(js, rt.codeTokenize(js, 'javascript').tokens, 0);
  assert.ok(min.includes('return\n'), 'ASI 换行必须保留');
});

test('代码大纲：从 tagPairs 与 Token 构建 VS Code 风格符号树', () => {
  const html = '<section id="root" class="wrap main"><div class="item">文本</div><div><span></span></div><br><p></section>';
  const t = codeTokenizeFallback(html, 'html');
  const outline = buildHtmlSymbolOutline(html, t.tokens, t.tagPairs);
  assert.equal(outline.length, 1);
  assert.equal(outline[0].name, 'section');
  assert.equal(outline[0].detail, '#root.wrap.main');
  assert.equal(outline[0].children.length, 4);
  assert.equal(outline[0].children[1].children[0].name, 'span');
});
