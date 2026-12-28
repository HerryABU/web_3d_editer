import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (relative: string) => readFileSync(resolve(import.meta.dirname, '../../src', relative), 'utf8');

test('编辑器统一为 PPT 式 16:9 幻灯片画布，没有 Word 文档流入口', () => {
  const panel = src('layout/page-editor/PageEditorPanel.tsx');
  const canvas = src('layout/page-editor/canvas/SlideCanvas.tsx');
  const home = src('layout/ribbon/tabs/HomeTab.tsx');
  const app = src('app/App.tsx');

  assert.ok(panel.includes('data-editor-paradigm="ppt-slide"'));
  assert.ok(panel.includes('<SlideCanvas'));
  assert.ok(!panel.includes('<BlockEditor'));
  assert.ok(!panel.includes('pe-sheet'));
  assert.ok(!panel.includes('mode: \'flow\''));
  assert.ok(!panel.includes('切为文档流'));
  assert.ok(!canvas.includes('mode: \'flow\''));
  assert.ok(!canvas.includes('切为文档流'));
  assert.ok(!home.includes('mode: \'flow\''));
  assert.ok(!home.includes('切为文档流'));
  assert.ok(!app.includes('mode: \'flow\''));
  assert.ok(app.includes('PPT 16:9 幻灯片画布'));
});
