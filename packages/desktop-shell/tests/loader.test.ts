import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { describeRendererTarget, normalizeDevServerUrl, resolveRendererTarget } from '../src/main/loader.ts';

test('normalizeDevServerUrl accepts only loopback http(s) dev servers and trims trailing slashes', () => {
  assert.equal(normalizeDevServerUrl('http://127.0.0.1:5173/'), 'http://127.0.0.1:5173');
  assert.equal(normalizeDevServerUrl('http://localhost:5173'), 'http://localhost:5173');
  assert.equal(normalizeDevServerUrl(' http://[::1]:5173/ '), 'http://[::1]:5173');
  assert.equal(normalizeDevServerUrl('https://127.0.0.1:5173/'), 'https://127.0.0.1:5173');

  assert.equal(normalizeDevServerUrl('http://evil.example.com:5173'), null);
  assert.equal(normalizeDevServerUrl('file:///C:/Windows/System32/cmd.exe'), null);
  assert.equal(normalizeDevServerUrl('javascript:alert(1)'), null);
  assert.equal(normalizeDevServerUrl('not a url'), null);
  assert.equal(normalizeDevServerUrl(''), null);
  assert.equal(normalizeDevServerUrl(undefined), null);
});

test('resolveRendererTarget prefers the dev server url and falls back to editor dist index.html', () => {
  const editorDistDir = join('C:', 'repo', 'packages', 'editor-shell', 'dist');
  const dev = resolveRendererTarget({ devServerUrl: 'http://127.0.0.1:5173/', editorDistDir });
  assert.deepEqual(dev, { kind: 'url', url: 'http://127.0.0.1:5173' });
  assert.equal(describeRendererTarget(dev), 'http://127.0.0.1:5173');

  const file = resolveRendererTarget({ devServerUrl: 'http://10.0.0.5:5173', editorDistDir });
  assert.deepEqual(file, { kind: 'file', file: join(editorDistDir, 'index.html') });
  assert.equal(describeRendererTarget(file), join(editorDistDir, 'index.html'));
});
