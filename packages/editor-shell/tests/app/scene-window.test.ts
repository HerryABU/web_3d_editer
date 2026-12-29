import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (relative: string) => readFileSync(resolve(import.meta.dirname, '../../src', relative), 'utf8');

test('独立 3D 场景编辑窗口：关闭保存提示、脏标记与提交通道齐全', () => {
  const windowSrc = src('app/SceneEditorWindow.tsx');
  const appSrc = src('app/App.tsx');
  const preloadSrc = resolve(import.meta.dirname, '../../../desktop-shell/src/preload/preload.ts');
  const preload = readFileSync(preloadSrc, 'utf8');

  assert.ok(windowSrc.includes("get('scene-editor') === '1'"));
  assert.ok(windowSrc.includes('setSceneEditorDirty'));
  assert.ok(windowSrc.includes('onSceneEditorSaveRequest'));
  assert.ok(windowSrc.includes('3D 场景有未保存的修改，是否保存后关闭窗口？'));
  assert.ok(windowSrc.includes('<ViewportPanel'));
  assert.ok(windowSrc.includes('<HierarchyPanel'));
  assert.ok(windowSrc.includes('<InspectorPanel'));
  assert.ok(appSrc.includes('onOpenSceneWindow: openSceneWindow'));
  assert.ok(appSrc.includes('if (blockType === \'scene3d\') openSceneWindow()'));
  assert.ok(appSrc.includes('beforeunload'));
  assert.ok(preload.includes('openSceneEditor'));
  assert.ok(preload.includes('onSceneEditorCommit'));
});

test('独立窗口主进程在关闭时提供保存 / 不保存 / 取消三选一', () => {
  const sceneWindow = readFileSync(resolve(import.meta.dirname, '../../../desktop-shell/src/main/scene-window.ts'), 'utf8');
  assert.ok(sceneWindow.includes("buttons: ['保存', '不保存', '取消']"));
  assert.ok(sceneWindow.includes('sceneEditorSaveRequest'));
  assert.ok(sceneWindow.includes('sceneEditorCommit'));
});
