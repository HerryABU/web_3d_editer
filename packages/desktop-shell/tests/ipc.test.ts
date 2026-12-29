import assert from 'node:assert/strict';
import test from 'node:test';
import type { IpcMain } from 'electron';
import {
  DESKTOP_CHANNELS,
  type DesktopInfo,
  type DesktopNativeLayer,
} from '../src/shared/channels.ts';
import { registerDesktopIpc } from '../src/main/ipc.ts';
import type {
  HtmlPdfOptions,
  RenderedThumbnail,
  ThumbnailOptions,
} from '../src/main/page-render.ts';

interface FakeWindow {
  minimized: number;
  maximized: boolean;
  closed: number;
  focused: number;
}

interface SetupInjections {
  compileSource?: (source: string) => Promise<{ js: string; lineCount: number; imports: string[]; exports: string[]; symbols: string[]; diagnostics: string[]; nativeLayers: string[] }>;
  bundleVirtual?: (files: Array<{ path: string; content: string }>, entry: string) => Promise<{ js: string; size: number; inputs: string[]; diagnostics: string[]; nativeLayers: string[] }>;
  renderPdf?: (html: string, options: HtmlPdfOptions) => Promise<Uint8Array>;
  readVendorAsset?: (file: string) => Promise<Uint8Array>;
  renderThumbnail?: (html: string, options: ThumbnailOptions) => Promise<RenderedThumbnail>;
  nativeInfo?: () => DesktopNativeLayer[];
  openSceneEditor?: (scene: unknown, title?: string) => boolean;
}

function setup(injected: SetupInjections = {}) {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const listeners = new Map<string, (event: unknown, ...args: unknown[]) => void>();
  const ipc = {
    handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, listener); },
    on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) => { listeners.set(channel, listener); },
  } as unknown as Pick<IpcMain, 'handle' | 'on'>;
  const state: FakeWindow = { minimized: 0, maximized: false, closed: 0, focused: 0 };
  const opened: string[] = [];
  const window = {
    minimize: () => { state.minimized += 1; },
    isMaximized: () => state.maximized,
    maximize: () => { state.maximized = true; },
    unmaximize: () => { state.maximized = false; },
    close: () => { state.closed += 1; },
  };
  registerDesktopIpc({
    ipc,
    getWindow: () => window as never,
    versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' },
    openExternal: (url) => { opened.push(url); },
    ...injected,
  });
  return { handlers, listeners, state, opened };
}

test('desktop ipc exposes app info and versions', async () => {
  const { handlers } = setup();
  const info = await handlers.get(DESKTOP_CHANNELS.info)?.({}) as DesktopInfo;
  assert.equal(info.versions.electron, '40.8.5');
  assert.equal(info.versions.app, '0.1.0');
  assert.equal(typeof info.platform, 'string');
});

test('desktop ipc only opens http(s) external urls', () => {
  const { handlers, opened } = setup();
  const open = handlers.get(DESKTOP_CHANNELS.openExternal)!;
  assert.equal(open({}, 'https://example.com/docs'), true);
  assert.equal(open({}, 'http://127.0.0.1:5173'), true);
  assert.equal(open({}, 'file:///C:/Windows/System32/cmd.exe'), false);
  assert.equal(open({}, 'javascript:alert(1)'), false);
  assert.equal(open({}, 123), false);
  assert.deepEqual(opened, ['https://example.com/docs', 'http://127.0.0.1:5173']);
});

test('desktop ipc window controls minimize, toggle maximize and close', () => {
  const { listeners, state } = setup();
  listeners.get(DESKTOP_CHANNELS.minimize)?.({});
  assert.equal(state.minimized, 1);
  listeners.get(DESKTOP_CHANNELS.toggleMaximize)?.({});
  assert.equal(state.maximized, true);
  listeners.get(DESKTOP_CHANNELS.toggleMaximize)?.({});
  assert.equal(state.maximized, false);
  listeners.get(DESKTOP_CHANNELS.close)?.({});
  assert.equal(state.closed, 1);
});

test('desktop ipc exposes native compiler channels only when injected', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.compileSource)?.({}, 'const x = 1'), null);
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.bundleVirtual)?.({}, [], 'main.ts'), null);
  const injected = setup({
    compileSource: async (source) => ({ js: source, lineCount: 1, imports: [], exports: [], symbols: [], diagnostics: [], nativeLayers: ['rust-core=0.3.0'] }),
    bundleVirtual: async (_files, entry) => ({ js: '', size: 0, inputs: [entry], diagnostics: [], nativeLayers: ['rust-core=0.3.0'] }),
  });
  assert.equal(((await injected.handlers.get(DESKTOP_CHANNELS.compileSource)?.({}, 'const x = 1')) as { nativeLayers: string[] }).nativeLayers[0], 'rust-core=0.3.0');
  assert.deepEqual(((await injected.handlers.get(DESKTOP_CHANNELS.bundleVirtual)?.({}, [], 'main.ts')) as { inputs: string[] }).inputs, ['main.ts']);
});

test('desktop ipc exposes renderPdf with sanitized options and rejects empty html', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.renderPdf)?.({}, '<p>x</p>'), null);

  const calls: Array<{ html: string; options: HtmlPdfOptions }> = [];
  const pdf = new Uint8Array([37, 80, 68, 70]);
  const withRenderer = setup({
    renderPdf: async (html, options) => {
      calls.push({ html, options });
      return pdf;
    },
  });
  const handler = withRenderer.handlers.get(DESKTOP_CHANNELS.renderPdf)!;
  assert.equal(
    await handler({}, '<h1>hi</h1>', { pageSize: 'A4', landscape: true, printBackground: 'yes', preferCssPageSize: false, evil: 1 }),
    pdf,
  );
  assert.deepEqual(calls, [{ html: '<h1>hi</h1>', options: { landscape: true, preferCssPageSize: false, pageSize: 'A4' } }]);
  assert.deepEqual(await (async () => { calls.length = 0; await handler({}, '<p>y</p>', { pageSize: 'B7' }); return calls[0].options; })(), {});
  await assert.rejects(async () => handler({}, ''), /renderPdf 需要非空 HTML/);
  await assert.rejects(async () => handler({}, 123), /renderPdf 需要非空 HTML/);
  const empty = setup({ renderPdf: async () => new Uint8Array() });
  await assert.rejects(async () => empty.handlers.get(DESKTOP_CHANNELS.renderPdf)?.({}, '<p>x</p>'), /renderPdf 返回空内容/);
});

test('desktop ipc reads whitelisted vendor assets and hides missing readers', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.vendorAsset)?.({}, 'three.mjs'), null);
  const requested: string[] = [];
  const bytes = new TextEncoder().encode('export const x = 1;');
  const withAssets = setup({
    readVendorAsset: async (file) => { requested.push(file); return bytes; },
  });
  const handler = withAssets.handlers.get(DESKTOP_CHANNELS.vendorAsset)!;
  assert.equal(await handler({}, 'three.mjs'), bytes);
  assert.equal(await handler({}, ''), null);
  assert.equal(await handler({}, 42), null);
  assert.deepEqual(requested, ['three.mjs']);
});

test('desktop ipc renders thumbnails with defaulted and clamped options', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.renderThumbnail)?.({}, '<p>x</p>'), null);

  const calls: Array<{ html: string; options: ThumbnailOptions }> = [];
  const bgra = new Uint8Array(4 * 3 * 4).fill(7);
  const withRenderer = setup({
    renderThumbnail: async (html, options) => {
      calls.push({ html, options });
      return { width: 4, height: 3, bitmap: bgra, source: { width: 80, height: 60 } };
    },
  });
  const handler = withRenderer.handlers.get(DESKTOP_CHANNELS.renderThumbnail)!;
  const result = await handler({}, '<h1>页</h1>', { viewportWidth: 99999, viewportHeight: 10, targetWidth: 'x', targetHeight: 100.6, evil: true });
  assert.deepEqual(result, { width: 4, height: 3, bgra });
  assert.deepEqual(calls, [{
    html: '<h1>页</h1>',
    options: { viewportWidth: 1920, viewportHeight: 200, targetWidth: 160, targetHeight: 101 },
  }]);
  await handler({}, '<p>y</p>', null);
  assert.deepEqual(calls[1].options, { viewportWidth: 800, viewportHeight: 500, targetWidth: 160, targetHeight: 100 });
  await assert.rejects(async () => handler({}, ''), /renderThumbnail 需要非空 HTML/);
  await assert.rejects(async () => handler({}, 5), /renderThumbnail 需要非空 HTML/);

  const bad = setup({
    renderThumbnail: async () => ({ width: 4, height: 3, bitmap: new Uint8Array(3), source: { width: 4, height: 3 } }),
  });
  await assert.rejects(async () => bad.handlers.get(DESKTOP_CHANNELS.renderThumbnail)?.({}, '<p>x</p>'), /renderThumbnail 返回无效位图/);
});

test('desktop ipc reports native layer status when injected', async () => {
  const plain = setup();
  assert.deepEqual(await plain.handlers.get(DESKTOP_CHANNELS.nativeInfo)?.({}), []);
  const layers: DesktopNativeLayer[] = [
    { name: 'rust-core', language: 'rust', binary: 'rust-core.node', path: 'C:/native/win32-x64/rust-core.node', loaded: true, version: '0.1.0', error: null },
    { name: 'cpp-render', language: 'cpp', binary: 'cpp-render.node', path: 'C:/native/win32-x64/cpp-render.node', loaded: false, version: null, error: 'missing' },
  ];
  const withLayers = setup({ nativeInfo: () => layers });
  assert.deepEqual(await withLayers.handlers.get(DESKTOP_CHANNELS.nativeInfo)?.({}), layers);
});

test('desktop ipc opens dedicated 3D scene editor window only when injected', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.openSceneEditor)?.({}, {}), false);
  const calls: Array<{ scene: unknown; title?: string }> = [];
  const injected = setup({
    openSceneEditor: (scene, title) => { calls.push({ scene, title }); return true; },
  });
  const scene = { schemaVersion: 2, engine: 'threejs', entities: {}, rootIds: [] };
  assert.equal(await injected.handlers.get(DESKTOP_CHANNELS.openSceneEditor)?.({}, scene, '3D 场景'), true);
  assert.deepEqual(calls, [{ scene, title: '3D 场景' }]);
});
