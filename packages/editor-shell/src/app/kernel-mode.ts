import {
  KERNEL_MODE_DESCRIPTORS,
  isKernelExecutionMode,
  type KernelExecutionMode,
} from '@web3d/native-bridge/code';
import { currentDesktopBridge } from './desktop-bridge.ts';

/**
 * 三执行模式状态管理（桌面原生 / 服务器·用户处理 WASM / 服务器·服务器处理原生）。
 * 纯前端模块，使用 useSyncExternalStore 订阅；localStorage 持久化用户选择。
 */

const MODE_STORAGE_KEY = 'web3d.kernelExecutionMode';
const SERVER_URL_STORAGE_KEY = 'web3d.kernelServerUrl';

export interface KernelModeState {
  mode: KernelExecutionMode;
  /** 用户自定义服务器地址（空字符串表示自动：桌面内嵌服务器或当前页面源） */
  serverUrl: string;
}

type Listener = () => void;
const listeners = new Set<Listener>();

function safeReadStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch { /* 隐私模式或受限存储时忽略 */ }
}

function defaultMode(): KernelExecutionMode {
  const explicit = safeReadStorage(MODE_STORAGE_KEY);
  if (isKernelExecutionMode(explicit)) return explicit;
  // 桌面环境默认桌面原生（非 WASM）；纯浏览器访问服务器时默认「用户处理模式（WASM）」
  return currentDesktopBridge()?.codeTokenize ? 'desktop-native' : 'server-client-wasm';
}

let state: KernelModeState = {
  mode: defaultMode(),
  serverUrl: (safeReadStorage(SERVER_URL_STORAGE_KEY) || '').trim(),
};

let cachedSnapshot: KernelModeState = { ...state };

function emit(): void {
  cachedSnapshot = { ...state };
  for (const l of listeners) l();
}

export function getKernelModeState(): KernelModeState {
  return cachedSnapshot;
}

export function subscribeKernelMode(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setKernelExecutionMode(mode: KernelExecutionMode): void {
  if (!isKernelExecutionMode(mode) || state.mode === mode) return;
  state.mode = mode;
  safeWriteStorage(MODE_STORAGE_KEY, mode);
  emit();
}

export function setKernelServerUrl(url: string): void {
  const next = (url || '').trim().replace(/\/+$/, '');
  if (state.serverUrl === next) return;
  state.serverUrl = next;
  safeWriteStorage(SERVER_URL_STORAGE_KEY, next);
  emit();
}

/** 解析服务器处理模式实际请求的 baseUrl（不带末尾斜杠）。 */
export function resolveServerBaseUrl(): string {
  if (state.serverUrl) return state.serverUrl.replace(/\/+$/, '');
  const bridge = currentDesktopBridge() as unknown as { kernelServerUrl?: unknown } | null;
  if (bridge && typeof bridge.kernelServerUrl === 'string' && bridge.kernelServerUrl.trim()) {
    return bridge.kernelServerUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location && /^https?:$/.test(window.location.protocol)) {
    return window.location.origin;
  }
  return 'http://127.0.0.1:8787';
}

export function describeKernelMode(mode: KernelExecutionMode = state.mode) {
  return KERNEL_MODE_DESCRIPTORS[mode];
}
