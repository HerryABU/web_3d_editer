import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createNativeRuntime, nativeBinaryPath } from '@web3d/native-bridge';
import { createCodeIntelKernel } from '../src/main/code-intel-kernel.ts';
import { registerDesktopIpc } from '../src/main/ipc.ts';
import { DESKTOP_CHANNELS } from '../src/shared/channels.ts';
import { parseHtmlAst } from '@web3d/web-source-parser';

const nativeReady = existsSync(nativeBinaryPath('rust-core')) && existsSync(nativeBinaryPath('cpp-render'));

test('Node 代码智能内核：三层协同产出 Token、大纲、交叉校验与诊断', { skip: nativeReady ? false : '原生二进制未构建' }, () => {
  const kernel = createCodeIntelKernel(createNativeRuntime());
  const html = '<!DOCTYPE html>\n<html><body>\n<section id="hero" class="banner"><h1>标题😀</h1></section>\n<script>\nconst x = 1;\nfunction run(a) { return a + x; }\n</script>\n<style>\n.banner { color: red; }\n</style>\n</body></html>';
  const r = kernel.tokenize(html, 'index.html');
  assert.equal(r.language, 'html');
  assert.ok(r.tokenCount > 20);
  assert.ok(r.crossCheck.cppTags && r.crossCheck.cppTags >= 6);
  assert.ok(r.crossCheck.astNodes && r.crossCheck.astNodes > 6);
  assert.ok((r.crossCheck.astElements ?? 0) >= 5);
  assert.ok(r.outline.length >= 1 && r.outline[0].name === 'html');
  assert.ok(r.kernel.nativeLayers.some((l) => l.startsWith('rust-core=')));
  assert.ok(r.kernel.nativeLayers.some((l) => l.startsWith('cpp-render=')));
  assert.equal(r.kernel.utf8Valid, true);

  const ts = kernel.tokenize('export function load(url: string) { return fetch(url); }\nconst app = new Map<string, number>();', 'src/main.ts');
  assert.equal(ts.language, 'typescript');
  assert.ok(ts.outline.some((o) => o.kind === 'function' && o.name === 'load'));
  assert.ok(ts.outline.some((o) => o.kind === 'variable' && o.name === 'app'));

  const css = kernel.tokenize('.a { color: blue; }\n@media (min-width: 600px) { .b { margin: 0; } }', 'style.css');
  assert.equal(css.language, 'css');
  assert.ok(css.outline.some((o) => o.kind === 'rule'));
});

test('Node 代码智能内核：C++ AST 生成代码经 parse5 往返验证且生成码可被 Rust 重新高亮', { skip: nativeReady ? false : '原生二进制未构建' }, () => {
  const kernel = createCodeIntelKernel(createNativeRuntime());
  const html = '<div id="box"><p>甲</p><p>乙</p><span>丙</span></div>';
  const parsed = kernel.tokenize(html, 'html');
  const doc = parseHtmlAst(html, { fragment: true });
  const boxId = doc.root.children[0].id;
  // 直接对编辑后的 root 生成（模拟渲染层传入已编辑 AST）
  const editedRoot = structuredClone(doc.root);
  (editedRoot.children[0] as { attrs: Array<{ name: string; value: string }> }).attrs.push({ name: 'data-gen', value: 'cpp' });

  const result = kernel.generateHtml({
    source: html,
    root: editedRoot,
    fragment: true,
    options: { indent: '  ', minify: false },
  });
  assert.ok(result.code.includes('data-gen="cpp"'));
  assert.equal(result.kernel.engine, 'cpp-codegen');
  assert.equal(result.verification.roundTripOk, true);
  assert.equal(result.verification.sourceElements, result.verification.generatedElements);
  assert.ok(result.mappings.some((m) => m.id === boxId));
  assert.ok(result.highlight.tokenCount > 10);
  // 用生成代码的 Rust 词法高亮区间在生成源码中切片应能取到标签名
  const tagToken = Array.from({ length: result.highlight.tokenCount }, (_, i) => i)
    .find((i) => (result.highlight.tokens[i * 4 + 2] & 0xffff) === 1);
  assert.ok(tagToken !== undefined);
  const s = result.highlight.tokens[tagToken! * 4], e = result.highlight.tokens[tagToken! * 4 + 1];
  assert.equal(result.code.slice(s, e), 'div');

  const re = kernel.reemit('const a = 1; /* 注释 */ const b = 2;', 'app.js', 0);
  assert.ok(!re.code.includes('注释'));
  assert.ok(re.code.includes('const'));
  void parsed;
});

test('代码智能 IPC 通道：校验参数并调用注入内核', async () => {
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  const fakeIpc = { handle: (ch: string, fn: (...args: unknown[]) => unknown) => handlers.set(ch, fn as never), on: () => undefined };
  const kernel = createCodeIntelKernel(createNativeRuntime({ forceFallback: true }));
  registerDesktopIpc({
    ipc: fakeIpc as never,
    getWindow: () => null,
    versions: { app: '0', electron: '0', chrome: '0', node: '0' },
    openExternal: () => undefined,
    codeIntel: { tokenize: kernel.tokenize, generateHtml: kernel.generateHtml, reemit: kernel.reemit },
  });
  const r = await handlers.get(DESKTOP_CHANNELS.codeTokenize)!({}, 'const a = 1;', 'a.js') as { tokenCount: number; language: string };
  assert.equal(r.language, 'javascript');
  assert.ok(r.tokenCount > 3);
  await assert.rejects(() => handlers.get(DESKTOP_CHANNELS.codeTokenize)!({}, 123), /字符串/);
  const gen = await handlers.get(DESKTOP_CHANNELS.codeAstGenerate)!({}, { source: '<p>hi</p>', fragment: true }) as { verification: { roundTripOk: boolean } };
  assert.equal(gen.verification.roundTripOk, true);
  await assert.rejects(() => handlers.get(DESKTOP_CHANNELS.codeAstGenerate)!({}, {}), /source 或 AST root/);
});
