import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  OffscreenPageOptions,
  OffscreenPageWindow,
  PageRenderHost,
  PdfPrintRequest,
} from '../src/main/page-render.ts';
import { renderHtmlThumbnail, renderHtmlToPdf } from '../src/main/page-render.ts';

interface FakeOptions {
  pdf?: Uint8Array | Error;
  shot?: { width: number; height: number; bitmap: Uint8Array } | Error;
  loadError?: Error;
  cleanupError?: Error;
}

function fakeHost(options: FakeOptions = {}) {
  const log: string[] = [];
  const created: OffscreenPageOptions[] = [];
  const printRequests: PdfPrintRequest[] = [];
  const resizerCalls: Array<{ width: number; height: number; targetWidth: number; targetHeight: number }> = [];
  const state = { closed: 0, cleaned: 0, loadedPath: '' };

  const host: PageRenderHost = {
    createWindow(windowOptions) {
      created.push(windowOptions);
      const page: OffscreenPageWindow = {
        async loadHtmlFile(filePath) {
          state.loadedPath = filePath;
          log.push(`load:${windowOptions.offscreen ? 'osr' : 'hidden'}`);
          if (options.loadError) throw options.loadError;
        },
        async printToPDF(request) {
          printRequests.push(request);
          log.push('print');
          if (options.pdf instanceof Error) throw options.pdf;
          return options.pdf ?? new TextEncoder().encode('%PDF-1.7 fake');
        },
        async captureBitmap() {
          log.push('capture');
          if (options.shot instanceof Error) throw options.shot;
          return options.shot ?? { width: 2, height: 2, bitmap: new Uint8Array(16).fill(9) };
        },
        close() {
          state.closed += 1;
          log.push('close');
        },
      };
      return page;
    },
    async writeTempHtml(html) {
      log.push(`temp:${html.length}`);
      return {
        filePath: 'C:/temp/web3d-page-render-x/page.html',
        cleanup() {
          state.cleaned += 1;
          log.push('cleanup');
          if (options.cleanupError) throw options.cleanupError;
        },
      };
    },
  };

  const resizer = {
    downsampleRgba(width: number, height: number, pixels: Uint8Array, targetWidth: number, targetHeight: number) {
      resizerCalls.push({ width, height, targetWidth, targetHeight });
      assert.ok(pixels instanceof Uint8Array);
      return new Uint8Array(targetWidth * targetHeight * 4).fill(5);
    },
  };

  return { host, resizer, log, created, printRequests, resizerCalls, state };
}

test('renderHtmlToPdf uses a hidden window, sane defaults, and cleans up', async () => {
  const fake = fakeHost();
  const pdf = await renderHtmlToPdf('<html><body>hi</body></html>', fake.host);
  assert.equal(new TextDecoder().decode(pdf), '%PDF-1.7 fake');
  assert.deepEqual(fake.created, [{ width: 1280, height: 720, offscreen: false }]);
  assert.deepEqual(fake.printRequests, [{ printBackground: true, preferCssPageSize: true }]);
  assert.deepEqual(fake.log, ['temp:28', 'load:hidden', 'print', 'close', 'cleanup']);
  assert.equal(fake.state.closed, 1);
  assert.equal(fake.state.cleaned, 1);
});

test('renderHtmlToPdf forwards explicit print options and rejects bad ones', async () => {
  const fake = fakeHost();
  await renderHtmlToPdf('<p>x</p>', fake.host, {
    landscape: true,
    printBackground: false,
    preferCssPageSize: false,
    pageSize: 'A4',
  });
  assert.deepEqual(fake.printRequests, [
    { printBackground: false, preferCssPageSize: false, landscape: true, pageSize: 'A4' },
  ]);
  await assert.rejects(renderHtmlToPdf('', fake.host), TypeError);
  await assert.rejects(renderHtmlToPdf('<p>x</p>', fake.host, { pageSize: 'B5' as never }), RangeError);
});

test('renderHtmlToPdf closes window and cleans temp file when printing fails', async () => {
  const fake = fakeHost({ pdf: new Error('print failed') });
  await assert.rejects(renderHtmlToPdf('<p>x</p>', fake.host), /print failed/);
  assert.equal(fake.state.closed, 1);
  assert.equal(fake.state.cleaned, 1);
  assert.deepEqual(fake.log.slice(-2), ['close', 'cleanup']);

  const empty = fakeHost({ pdf: new Uint8Array(0) });
  await assert.rejects(renderHtmlToPdf('<p>x</p>', empty.host), /printToPDF 返回空内容/);
  assert.equal(empty.state.closed, 1);
  assert.equal(empty.state.cleaned, 1);

  const badLoad = fakeHost({ loadError: new Error('load failed') });
  await assert.rejects(renderHtmlToPdf('<p>x</p>', badLoad.host), /load failed/);
  assert.equal(badLoad.state.closed, 1);
  assert.equal(badLoad.state.cleaned, 1);
});

test('renderHtmlThumbnail uses offscreen window, captures bitmap and resizes', async () => {
  const fake = fakeHost({ shot: { width: 2, height: 2, bitmap: new Uint8Array(16).fill(3) } });
  const thumb = await renderHtmlThumbnail('<p>x</p>', fake.host, fake.resizer, {
    viewportWidth: 1280,
    viewportHeight: 720,
    targetWidth: 4,
    targetHeight: 3,
  });
  assert.deepEqual(fake.created, [{ width: 1280, height: 720, offscreen: true }]);
  assert.deepEqual(fake.resizerCalls, [{ width: 2, height: 2, targetWidth: 4, targetHeight: 3 }]);
  assert.equal(thumb.width, 4);
  assert.equal(thumb.height, 3);
  assert.equal(thumb.bitmap.length, 48);
  assert.deepEqual(thumb.source, { width: 2, height: 2 });
  assert.deepEqual(fake.log, ['temp:8', 'load:osr', 'capture', 'close', 'cleanup']);
});

test('renderHtmlThumbnail validates options and cleans up on every failure', async () => {
  const fake = fakeHost();
  await assert.rejects(
    renderHtmlThumbnail('<p>x</p>', fake.host, fake.resizer, { viewportWidth: 1280, viewportHeight: 720, targetWidth: 0, targetHeight: 4 }),
    RangeError,
  );
  assert.equal(fake.state.closed, 0);
  assert.equal(fake.state.cleaned, 0);

  const shortShot = fakeHost({ shot: { width: 2, height: 2, bitmap: new Uint8Array(8) } });
  await assert.rejects(
    renderHtmlThumbnail('<p>x</p>', shortShot.host, shortShot.resizer, { viewportWidth: 800, viewportHeight: 600, targetWidth: 4, targetHeight: 3 }),
    /capturePage 位图长度不足/,
  );
  assert.equal(shortShot.state.closed, 1);
  assert.equal(shortShot.state.cleaned, 1);

  const badCapture = fakeHost({ shot: new Error('capture failed') });
  await assert.rejects(
    renderHtmlThumbnail('<p>x</p>', badCapture.host, badCapture.resizer, { viewportWidth: 800, viewportHeight: 600, targetWidth: 4, targetHeight: 3 }),
    /capture failed/,
  );
  assert.equal(badCapture.state.closed, 1);
  assert.equal(badCapture.state.cleaned, 1);

  const wrongSize = {
    ...fake.resizer,
    downsampleRgba: () => new Uint8Array(4),
  };
  const badResize = fakeHost();
  await assert.rejects(
    renderHtmlThumbnail('<p>x</p>', badResize.host, wrongSize, { viewportWidth: 800, viewportHeight: 600, targetWidth: 4, targetHeight: 3 }),
    /重采样结果长度与目标尺寸不符/,
  );
  assert.equal(badResize.state.closed, 1);
  assert.equal(badResize.state.cleaned, 1);
});
