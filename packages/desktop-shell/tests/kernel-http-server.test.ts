import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startKernelHttpServer } from '../src/server/kernel-http-server.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const nativeRoot = join(repoRoot, 'packages/native-bridge/native');
const wasmDir = join(nativeRoot, 'wasm');

test('非 WASM 服务器处理模式 HTTP 内核服务：原生计算 API、WASM 分发与静态托管/安全边界', async (t) => {
  const staticDir = join(process.env.TEMP || '/tmp', `web3d-kernel-http-test-${Date.now()}`);
  mkdirSync(staticDir, { recursive: true });
  writeFileSync(join(staticDir, 'index.html'), '<!DOCTYPE html><html><body>web3d server index ok</body></html>');
  t.after(() => { try { rmSync(staticDir, { recursive: true, force: true }); } catch { /* ignore */ } });

  const server = await startKernelHttpServer({
    editorDistDir: staticDir,
    nativeRoot,
    wasmDir,
    host: '127.0.0.1',
    port: 0,
  });
  t.after(() => server.close());

  // 1. 健康检查：非 WASM 原生层加载 + WASM 二进制可用性
  const healthRes = await fetch(`${server.url}/api/kernel/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json() as { ok: boolean; engine: string; wasmAvailable: boolean; nativeLayers: string[]; describe: Array<{ name: string; loaded: boolean }> };
  assert.equal(health.ok, true);
  assert.equal(health.engine, 'server-native-non-wasm');
  assert.equal(health.wasmAvailable, true);

  // 2. tokenize：服务器原生 Rust/C++ .node 计算（非 WASM）+ 错误 HTML 诊断
  const badHtml = '<div><span>交叉</div></span><section>未闭合 & AT&T</section></div>';
  const tokRes = await fetch(`${server.url}/api/kernel/tokenize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: badHtml, languageOrPath: 'html' }),
  });
  assert.equal(tokRes.status, 200);
  assert.equal(tokRes.headers.get('x-web3d-compute-target'), 'server-native-non-wasm');
  const tok = await tokRes.json() as { tokenCount: number; tokens: number[]; lineStarts: number[]; kernel: { nativeLayers: string[] }; diagnostics: Array<{ code?: string; message: string }> };
  assert.ok(Array.isArray(tok.tokens) && tok.tokens.length === tok.tokenCount * 4, 'tokens 必须是普通数组且长度 = tokenCount*4');
  assert.ok(Array.isArray(tok.lineStarts));
  assert.ok(tok.tokenCount > 5);
  assert.ok(tok.kernel.nativeLayers.some((l) => l === 'server-native-non-wasm'));
  assert.ok(tok.kernel.nativeLayers.some((l) => l.startsWith('rust-core=') || l === 'rust-wasm'), 'layers: ' + tok.kernel.nativeLayers.join(','));
  // 若本机原生扩展已加载，必须确认加载的是原生层而非纯 TS 回退
  if (health.describe.find((d) => d.name === 'rust-core')?.loaded) {
    assert.ok(tok.kernel.nativeLayers.some((l) => l.startsWith('rust-core=')), '非 WASM 原生 rust-core 必须参与服务器处理模式');
  }
  assert.ok(tok.diagnostics.some((d) => d.code === 'unexpected-closing-tag'));

  // 3. generate 与 reemit
  const genRes = await fetch(`${server.url}/api/kernel/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: '<div class="a">hi</div>', options: { indent: '  ' } }),
  });
  const gen = await genRes.json() as { code: string; mappings: unknown[]; verification: { roundTripOk: boolean }; kernel: { nativeLayers: string[] } };
  assert.ok(gen.code.includes('<div'));
  assert.equal(gen.verification.roundTripOk, true);
  assert.ok(gen.kernel.nativeLayers.includes('server-native-non-wasm'));

  const reemitRes = await fetch(`${server.url}/api/kernel/reemit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: '<div class="a">hello  world</div>', languageOrPath: 'html', mode: 0 }),
  });
  const reemit = await reemitRes.json() as { code: string; executionMode: string };
  assert.equal(reemit.executionMode, 'server-server-native');
  assert.ok(reemit.code.includes('div'));

  // 4. /wasm/*.wasm 分发：Content-Type 正确且字节与磁盘完全一致
  const wasmRes = await fetch(`${server.url}/wasm/rust-core.wasm`);
  assert.equal(wasmRes.status, 200);
  assert.equal(wasmRes.headers.get('content-type'), 'application/wasm');
  const diskWasm = readFileSync(join(wasmDir, 'rust-core.wasm'));
  const buf = Buffer.from(await wasmRes.arrayBuffer());
  assert.ok(buf.equals(diskWasm));

  // 5. 静态前端托管与路径穿越防护
  const home = await (await fetch(`${server.url}/`)).text();
  assert.ok(home.includes('web3d server index ok'));
  const traversal = await fetch(`${server.url}/%2e%2e/%2e%2e/package.json`);
  assert.notEqual(traversal.status, 200);

  // 6. 非法 JSON 返回 400
  const badReq = await fetch(`${server.url}/api/kernel/tokenize`, { method: 'POST', body: '{broken json' });
  assert.equal(badReq.status, 400);
});
