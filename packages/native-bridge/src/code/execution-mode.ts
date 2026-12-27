/**
 * 代码内核三执行模式（同一安装包内全部支持，运行时可切换）：
 * - desktop-native：桌面模式，走桌面进程非 WASM 原生 .node（Rust/C++ Node-API）。
 * - server-client-wasm：服务器模式 · 用户处理模式，在客户端浏览器本地用 Rust/C++ WASM 计算。
 * - server-server-native：服务器模式 · 服务器处理模式，客户端通过 HTTP 请求服务器，服务器用非 WASM 原生 .node 计算。
 */

export type KernelExecutionMode = 'desktop-native' | 'server-client-wasm' | 'server-server-native';

export const KERNEL_EXECUTION_MODES: readonly KernelExecutionMode[] = [
  'desktop-native',
  'server-client-wasm',
  'server-server-native',
];

export interface KernelModeDescriptor {
  id: KernelExecutionMode;
  label: string;
  shortLabel: string;
  /** 实际执行计算的位置：桌面本机进程 / 用户浏览器 / 服务器进程 */
  computeLocation: 'desktop' | 'browser' | 'server';
  /** 是否使用 WASM 内核 */
  usesWasm: boolean;
  description: string;
}

export const KERNEL_MODE_DESCRIPTORS: Record<KernelExecutionMode, KernelModeDescriptor> = {
  'desktop-native': {
    id: 'desktop-native',
    label: '桌面模式（本地原生 · 非 WASM）',
    shortLabel: '桌面原生',
    computeLocation: 'desktop',
    usesWasm: false,
    description: '在桌面本机通过 IPC 调用 Rust/C++ 原生 .node 扩展计算，不经过 WASM 也不上传源码',
  },
  'server-client-wasm': {
    id: 'server-client-wasm',
    label: '服务器模式 · 用户处理（浏览器 WASM）',
    shortLabel: '用户处理 WASM',
    computeLocation: 'browser',
    usesWasm: true,
    description: '在用户浏览器本地加载 Rust WASM 词法器与 C++ WASM 代码生成器计算，源码不发送到服务器',
  },
  'server-server-native': {
    id: 'server-server-native',
    label: '服务器模式 · 服务器处理（服务器原生 · 非 WASM）',
    shortLabel: '服务器处理',
    computeLocation: 'server',
    usesWasm: false,
    description: '将源码通过 HTTP 发送给服务器，由服务器上的非 WASM 原生 Rust/C++ .node 内核计算后返回结果',
  },
};

export function isKernelExecutionMode(value: unknown): value is KernelExecutionMode {
  return value === 'desktop-native' || value === 'server-client-wasm' || value === 'server-server-native';
}

export function normalizeKernelExecutionMode(value: unknown, fallback: KernelExecutionMode = 'desktop-native'): KernelExecutionMode {
  return isKernelExecutionMode(value) ? value : fallback;
}
