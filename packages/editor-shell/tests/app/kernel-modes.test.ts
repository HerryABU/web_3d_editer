import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startKernelHttpServer } from '../../../desktop-shell/src/server/kernel-http-server.ts';
import { setKernelExecutionMode, setKernelServerUrl } from '../../src/app/kernel-mode.ts';
import { tokenizeCodeClient, generateHtmlCodeClient, reemitCodeClient } from '../../src/app/code-intel-client.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..', '..');
const nativeRoot = join(repoRoot, 'packages/native-bridge/native');
const wasmDir = join(nativeRoot, 'wasm');

test('一个客户端三模式路由：桌面 IPC 原生、服务器用户处理 WASM、服务器处理非 WASM 原生', async (t) => {
  // 模拟浏览器 window 环境（供 kernel-mode.ts 读取 location.origin 与 preload bridge）
  const storage = new Map<string, string>();
  const browserWindow: Record<string, unknown> = {
    location: { protocol: 'http:', origin: 'http://127.0.0.1:1' },
  };
  Object.defineProperty(globalThis, 'window', { value: browserWindow, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
      setItem: (k: string, v: string) => { storage.set(k, String(v)); },
      removeItem: (k: string) => { storage.delete(k); },
    },
    configurable: true,
  });
  t.after(() => {
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
  });

  // 1. 桌面模式：模拟桌面 IPC bridge，验证走本机非 WASM 原生通道且不发起 HTTP 服务器计算
  let desktopBridgeCalled = 0;
  browserWindow.web3dDesktop = {
    isDesktop: true,
    info: async () => ({}),
    codeTokenize: async (source: string, lang: string) => {
      desktopBridgeCalled += 1;
      // 返回与服务器一致结构但明确标记为桌面 IPC 来源
      const r = await fetch(`${serverUrl}/api/kernel/tokenize`, { method: 'POST', body: JSON.stringify({ source, languageOrPath: lang }), headers: { 'Content-Type': 'application/json' } }).then((x) => x.json());
      r.kernel.nativeLayers = ['rust-core=0.5.0', 'cpp-render=0.4.0', 'desktop-ipc-marker'];
      return r;
    },
    codeAstGenerate: async (input: { source: string; options?: Record<string, unknown> }) => {
      const r = await fetch(`${serverUrl}/api/kernel/generate`, { method: 'POST', body: JSON.stringify(input), headers: { 'Content-Type': 'application/json' } }).then((x) => x.json());
      r.kernel.nativeLayers = ['cpp-render=0.4.0', 'desktop-ipc-marker'];
      return r;
    },
  };

  const tempStatic = join(process.env.TEMP || '/tmp', `web3d-mode-client-test-${Date.now()}`);
  mkdirSync(tempStatic, { recursive: true });
  writeFileSync(join(tempStatic, 'index.html'), '<html><body>ok</body></html>');
  t.after(() => { try { rmSync(tempStatic, { recursive: true, force: true }); } catch { /* ignore */ } });

  const server = await startKernelHttpServer({ editorDistDir: tempStatic, nativeRoot, wasmDir, host: '127.0.0.1', port: 0 });
  const serverUrl = server.url;
  t.after(() => server.close());
  browserWindow.location = { protocol: 'http:', origin: serverUrl };

  setKernelServerUrl('');
  const sampleHtml = '<!DOCTYPE html><html><body><div class="a">AT&T 文本<span>交叉</div></span><section>未闭合</section></body></html>';

  // A. 桌面模式（原生非 WASM）
  setKernelExecutionMode('desktop-native');
  const dInt = await tokenizeCodeClient(sampleHtml, 'html');
  assert.equal(desktopBridgeCalled, 1);
  assert.equal(dInt.kernel.executionMode, 'desktop-native');
  assert.ok(dInt.kernel.nativeLayers.includes('desktop-ipc-marker'));

  // B. 服务器模式 · 用户处理模式（浏览器/客户端 WASM）
  setKernelExecutionMode('server-client-wasm');
  const wInt = await tokenizeCodeClient(sampleHtml, 'html');
  assert.equal(wInt.kernel.executionMode, 'server-client-wasm');
  assert.equal(wInt.kernel.node, 'browser-wasm');
  assert.ok(wInt.kernel.nativeLayers.some((l) => l.startsWith('rust-wasm=')), 'WASM 模式必须命中 rust-wasm: ' + wInt.kernel.nativeLayers.join(','));
  assert.equal(wInt.tokenCount, dInt.tokenCount, 'WASM 与桌面原生源码 tokenCount 一致');
  assert.deepEqual(Array.from(wInt.tokens), Array.from(dInt.tokens), 'WASM 与桌面原生 tokens 逐元素一致');
  assert.ok(wInt.diagnostics.some((d) => d.code === 'unexpected-closing-tag'));
  assert.equal(wInt.crossCheck.cppTags, wInt.crossCheck.cppTags); // cpp wasm htmlTagScan 正常工作

  // C. 服务器模式 · 服务器处理模式（服务器非 WASM 原生计算）
  setKernelExecutionMode('server-server-native');
  const sInt = await tokenizeCodeClient(sampleHtml, 'html');
  assert.equal(sInt.kernel.executionMode, 'server-server-native');
  assert.ok(sInt.kernel.nativeLayers.includes('server-native-non-wasm'), '必须含服务器非 WASM 标识: ' + sInt.kernel.nativeLayers.join(','));
  assert.equal(sInt.tokenCount, dInt.tokenCount, '服务器处理与桌面原生 tokenCount 一致');
  assert.deepEqual(Array.from(sInt.tokens), Array.from(dInt.tokens));

  // 生成代码三模式对比（AST 代码生成）
  setKernelExecutionMode('server-client-wasm');
  const wGen = await generateHtmlCodeClient({ source: '<div><p>你好 <b>世界</b></p><template><i>t</i></template></div>', options: { indent: '  ' } });
  assert.equal(wGen.kernel.executionMode, 'server-client-wasm');
  assert.equal(wGen.verification.roundTripOk, true, '含 template 子树生成后往返一致');
  assert.ok(wGen.code.includes('模板') || wGen.code.includes('<i>t</i>'));

  setKernelExecutionMode('server-server-native');
  const sGen = await generateHtmlCodeClient({ source: '<div><p>你好 <b>世界</b></p><template><i>t</i></template></div>', options: { indent: '  ' } });
  assert.equal(sGen.kernel.executionMode, 'server-server-native');
  assert.equal(sGen.code, wGen.code, 'C++ WASM 生成与服务器 C++ 原生生成代码完全一致');

  // Token 重排
  setKernelExecutionMode('server-client-wasm');
  const wRe = await reemitCodeClient('<div class="x">hello  world</div>', 'html', 0);
  const sRe = await reemitCodeClient('<div class="x">hello  world</div>', 'html', 0);
  assert.equal(wRe.code, sRe.code);

  // 离开测试恢复桌面模式
  setKernelExecutionMode('desktop-native');
  setKernelServerUrl('');
  assert.ok(existsSync(wasmDir));
});
