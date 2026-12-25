import { join } from 'node:path';

export type RendererTarget =
  | { kind: 'url'; url: string }
  | { kind: 'file'; file: string };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * 规范化开发服务器地址：只允许 http(s) 且必须是本机回环地址，
 * 防止通过环境变量把桌面壳指向任意外部站点。
 */
export function normalizeDevServerUrl(raw?: string | null): string | null {
  const text = (raw || '').trim();
  if (!text) return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) return null;
  return parsed.toString().replace(/\/+$/, '');
}

/** 决定主窗口加载开发服务器还是本地构建产物 index.html。 */
export function resolveRendererTarget(options: {
  devServerUrl?: string | null;
  editorDistDir: string;
}): RendererTarget {
  const url = normalizeDevServerUrl(options.devServerUrl);
  if (url) return { kind: 'url', url };
  return { kind: 'file', file: join(options.editorDistDir, 'index.html') };
}

export function describeRendererTarget(target: RendererTarget): string {
  return target.kind === 'url' ? target.url : target.file;
}
