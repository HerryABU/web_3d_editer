import assert from 'node:assert/strict';
import test from 'node:test';
import type { IpcMain } from 'electron';
import { DESKTOP_CHANNELS, type DesktopInfo } from '../src/shared/channels.ts';
import { registerDesktopIpc } from '../src/main/ipc.ts';
import type { HtmlPdfOptions } from '../src/main/page-render.ts';

interface FakeWindow {
  minimized: number;
  maximized: boolean;
  closed: number;
  focused: number;
}

function setup(readVendorWasm?: () => Promise<Uint8Array>, renderPdf?: (html: string, options: HtmlPdfOptions) => Promise<Uint8Array>) {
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
    readVendorWasm,
    renderPdf,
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

test('desktop ipc exposes vendor wasm bytes only when a reader is injected', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.vendorWasm)?.({}), null);
  const bytes = new Uint8Array([0, 97, 115, 109]);
  const withReader = setup(async () => bytes);
  assert.equal(await withReader.handlers.get(DESKTOP_CHANNELS.vendorWasm)?.({}), bytes);
});

test('desktop ipc exposes renderPdf with sanitized options and rejects empty html', async () => {
  const plain = setup();
  assert.equal(await plain.handlers.get(DESKTOP_CHANNELS.renderPdf)?.({}, '<p>x</p>'), null);

  const calls: Array<{ html: string; options: HtmlPdfOptions }> = [];
  const pdf = new Uint8Array([37, 80, 68, 70]);
  const withRenderer = setup(undefined, async (html, options) => {
    calls.push({ html, options });
    return pdf;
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
  const empty = setup(undefined, async () => new Uint8Array());
  await assert.rejects(async () => empty.handlers.get(DESKTOP_CHANNELS.renderPdf)?.({}, '<p>x</p>'), /renderPdf 返回空内容/);
});
