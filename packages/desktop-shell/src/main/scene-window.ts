import { BrowserWindow, dialog, ipcMain } from 'electron';
import { pathToFileURL } from 'node:url';
import { DESKTOP_CHANNELS } from '../shared/channels.ts';
import type { RendererTarget } from './loader.ts';
import { buildMainWindowOptions } from './window-options.ts';

export interface SceneEditorWindowParams {
  preloadPath: string;
  target: RendererTarget;
  parent: BrowserWindow | null;
  initialScene: unknown;
  title?: string;
  onCommit: (scene: unknown) => void;
}

function sceneEditorUrl(target: RendererTarget): string {
  if (target.kind === 'url') {
    const url = new URL(target.url);
    url.searchParams.set('scene-editor', '1');
    return url.toString();
  }
  const url = pathToFileURL(target.file);
  url.searchParams.set('scene-editor', '1');
  return url.toString();
}

/**
 * 独立 3D 场景编辑窗口：
 * - 复用主渲染器 ?scene-editor=1，打开独立 BrowserWindow；
 * - 关闭时若存在未保存修改，弹原生「保存 / 不保存 / 取消」对话框；
 * - 选「保存」时向渲染器请求最新场景，收到后回传主窗口再销毁。
 */
export function createSceneEditorWindow(params: SceneEditorWindowParams): BrowserWindow {
  const window = new BrowserWindow({
    ...buildMainWindowOptions({
      preloadPath: params.preloadPath,
      title: params.title || '3D 场景编辑 · Web3D Studio',
      width: 1280,
      height: 820,
      backgroundColor: '#0f172a',
    }),
    parent: params.parent || undefined,
    modal: false,
  });
  let dirty = false;
  let closingAfterSave = false;
  let settleCommit: (() => void) | null = null;

  const onDirty = (_event: unknown, value: unknown) => { dirty = Boolean(value); };
  const onCommit = (_event: unknown, scene: unknown) => {
    params.onCommit(scene);
    dirty = false;
    if (settleCommit) {
      const done = settleCommit;
      settleCommit = null;
      done();
    }
  };
  ipcMain.on(DESKTOP_CHANNELS.sceneEditorDirty, onDirty);
  ipcMain.on(DESKTOP_CHANNELS.sceneEditorCommit, onCommit);

  window.webContents.on('did-finish-load', () => {
    window.webContents.send(DESKTOP_CHANNELS.sceneEditorInit, params.initialScene, params.title || '');
  });

  window.on('close', (event) => {
    if (closingAfterSave || !dirty) return;
    event.preventDefault();
    const result = dialog.showMessageBoxSync(window, {
      type: 'question',
      buttons: ['保存', '不保存', '取消'],
      cancelId: 2,
      defaultId: 0,
      title: '3D 场景尚未保存',
      message: '3D 场景有未保存的修改，是否保存后关闭窗口？',
      detail: '选择「保存」会把最新场景同步回主编辑器；「不保存」将丢弃本次独立窗口中的修改。',
    });
    if (result === 2) return;
    if (result === 1) {
      dirty = false;
      window.destroy();
      return;
    }
    closingAfterSave = true;
    window.webContents.send(DESKTOP_CHANNELS.sceneEditorSaveRequest);
    const timer = setTimeout(() => {
      if (settleCommit) { settleCommit = null; window.destroy(); }
    }, 5000);
    settleCommit = () => { clearTimeout(timer); window.destroy(); };
  });

  window.on('closed', () => {
    ipcMain.removeListener(DESKTOP_CHANNELS.sceneEditorDirty, onDirty);
    ipcMain.removeListener(DESKTOP_CHANNELS.sceneEditorCommit, onCommit);
    settleCommit = null;
  });

  void window.loadURL(sceneEditorUrl(params.target));
  return window;
}
