import { useState, useSyncExternalStore } from 'react';
import { KERNEL_MODE_DESCRIPTORS, type KernelExecutionMode } from '@web3d/native-bridge/code';
import {
  getKernelModeState, resolveServerBaseUrl, setKernelExecutionMode, setKernelServerUrl,
  subscribeKernelMode,
} from './kernel-mode.ts';
import { currentDesktopBridge } from './desktop-bridge.ts';

/**
 * 三执行模式切换器（同一安装包内全部可用）：
 * - desktop-native：桌面模式（本地非 WASM 原生 .node）
 * - server-client-wasm：服务器模式 · 用户处理模式（浏览器本地 WASM）
 * - server-server-native：服务器模式 · 服务器处理模式（HTTP 到服务器非 WASM 原生 .node 计算）
 */
export function KernelModeBar({ compact = false }: { compact?: boolean }) {
  const state = useSyncExternalStore(subscribeKernelMode, getKernelModeState, getKernelModeState);
  const isDesktop = Boolean(currentDesktopBridge());
  const [urlDraft, setUrlDraft] = useState(state.serverUrl || resolveServerBaseUrl());
  const [testing, setTesting] = useState(false);
  const [serverStatus, setServerStatus] = useState('');

  async function testConnection(applyUrl: string) {
    setTesting(true);
    setServerStatus('测试中…');
    try {
      const cleaned = applyUrl.trim().replace(/\/+$/, '');
      setKernelServerUrl(cleaned);
      const target = (cleaned || resolveServerBaseUrl()).replace(/\/+$/, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`${target}/api/kernel/health`, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const info = await res.json() as { ok?: boolean; nativeLayers?: string[]; engine?: string; wasmAvailable?: boolean };
        setServerStatus(`已连接（服务器非 WASM 原生：${(info.nativeLayers || []).join(' + ') || info.engine || 'ok'}；WASM 资源：${info.wasmAvailable ? '可用' : '缺失'}）`);
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      setServerStatus(`连接失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTesting(false);
    }
  }

  const desc = KERNEL_MODE_DESCRIPTORS[state.mode];

  return (
    <div className={`wb-kernel-mode-bar${compact ? ' compact' : ''}`} data-kernel-mode-bar>
      <label className="wb-kernel-mode-label" title={desc.description}>
        <span>计算模式</span>
        <select
          data-kernel-mode-select
          value={state.mode}
          onChange={(e) => {
            const next = e.target.value as KernelExecutionMode;
            setKernelExecutionMode(next);
            setServerStatus('');
          }}
        >
          <option value="desktop-native" disabled={!isDesktop} title={isDesktop ? undefined : '桌面模式仅在桌面安装包（Electron）中可用'}>
            桌面模式（原生 · 非 WASM）
          </option>
          <option value="server-client-wasm">服务器模式 · 用户处理（WASM）</option>
          <option value="server-server-native">服务器模式 · 服务器处理（原生非 WASM）</option>
        </select>
      </label>
      <span
        className="wb-kernel-engine-pill"
        data-kernel-mode-badge
        data-mode-engine={desc.usesWasm ? 'wasm' : 'native'}
        data-compute-location={desc.computeLocation}
      >
        {desc.shortLabel} · {desc.usesWasm ? 'WASM' : '非 WASM'}
      </span>
      {state.mode !== 'desktop-native' && (
        <div className="wb-kernel-server-row">
          <input
            data-kernel-server-url-input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder={resolveServerBaseUrl()}
            title="服务器处理模式接口地址 / WASM 二进制下载源（留空恢复默认：桌面内嵌服务器或当前页面源）"
          />
          <button type="button" data-kernel-server-test disabled={testing} onClick={() => void testConnection(urlDraft)}>
            {testing ? '测试中…' : '应用并测试服务器'}
          </button>
          {serverStatus && <span className="wb-kernel-server-status" data-kernel-server-status>{serverStatus}</span>}
        </div>
      )}
    </div>
  );
}
