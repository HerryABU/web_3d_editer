import assert from 'node:assert/strict';
import test from 'node:test';
import { addPage, addTextBlock, createBlankProject, withPages } from '@web3d/project-model';
import { resolveDesktopBridge } from '../src/app/desktop-bridge.ts';
import {
  asBytes, bgraToRgba, clearPageThumbnailCache, loadPageThumbnail,
  peekPageThumbnail, thumbnailCacheKey,
} from '../src/app/page-thumbnail.ts';

test('bgraToRgba swaps red and blue channels and preserves alpha', () => {
  const bgra = new Uint8Array([1, 2, 3, 4, 250, 20, 10, 255]);
  assert.deepEqual(Array.from(bgraToRgba(bgra)), [3, 2, 1, 4, 10, 20, 250, 255]);
  assert.throws(() => bgraToRgba(new Uint8Array(3)), /必须是 4 的倍数/);
});

test('asBytes normalizes structured-clone bitmap payloads', () => {
  assert.deepEqual(Array.from(asBytes(new Uint8Array([1, 2]))), [1, 2]);
  const buffer = new ArrayBuffer(4);
  new Uint8Array(buffer).set([9, 8, 7, 6]);
  assert.deepEqual(Array.from(asBytes(buffer)), [9, 8, 7, 6]);
  assert.deepEqual(Array.from(asBytes(new DataView(buffer, 1, 2))), [8, 7]);
  assert.deepEqual(Array.from(asBytes([5, 4])), [5, 4]);
  assert.throws(() => asBytes('bgra'), /类型无效/);
});

test('thumbnail cache keys change with page content, index and variables', () => {
  const project = createBlankProject({ mode: 'document', name: 'Deck' });
  const base = thumbnailCacheKey(project, project.pages[0], 0);
  const withHeading = withPages(project, addTextBlock(project.pages, project.pages[0].id, 'heading', null, { text: '标题' }).pages);
  assert.notEqual(thumbnailCacheKey(withHeading, withHeading.pages[0], 0), base);
  const withRetitle = { ...withHeading, pages: [{ ...withHeading.pages[0], title: '新标题' }] };
  assert.notEqual(thumbnailCacheKey(withRetitle, withRetitle.pages[0], 0), thumbnailCacheKey(withHeading, withHeading.pages[0], 0));
  const withVar = { ...withHeading, variables: { x: 1 } };
  assert.notEqual(thumbnailCacheKey(withVar, withVar.pages[0], 0), thumbnailCacheKey(withHeading, withHeading.pages[0], 0));
  const twoPages = withPages(project, addPage(project.pages, { kind: 'slide', title: 'Second' }).pages);
  assert.notEqual(thumbnailCacheKey(twoPages, twoPages.pages[0], 1), base);
  clearPageThumbnailCache();
  assert.equal(peekPageThumbnail('missing'), null);
});

test('loadPageThumbnail returns null in browser builds without a thumbnail bridge', async () => {
  const project = createBlankProject({ mode: 'document', name: 'Deck' });
  const bridge = resolveDesktopBridge({
    isDesktop: true,
    info: () => Promise.resolve({ platform: 'win32', versions: { app: '0.1.0', electron: '40.8.5', chrome: '130', node: '22' } }),
  });
  assert.ok(bridge);
  assert.equal(bridge.renderThumbnail, undefined);
  const key = thumbnailCacheKey(project, project.pages[0], 0);
  assert.equal(await loadPageThumbnail(bridge, project, project.pages[0], 0, key), null);
  assert.equal(peekPageThumbnail(key), null);
});
