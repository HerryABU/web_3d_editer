import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

export const DEFAULT_REPO = { owner: 'HerryABU', repo: 'web_3d_editer' };
const MAX_ASSET_BYTES = 600 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

export interface GithubReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface GithubReleaseInfo {
  version: string;
  tag: string;
  name: string;
  notes: string;
  url: string;
  publishedAt: string;
  prerelease: boolean;
  currentVersion: string;
  updateAvailable: boolean;
  asset: GithubReleaseAsset | null;
}

export interface GithubFetcher {
  (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }): Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    body: ReadableStream<Uint8Array> | null;
    headers: { get(name: string): string | null };
  }>;
}

export interface GithubUpdaterOptions {
  owner?: string;
  repo?: string;
  currentVersion?: string;
  platform?: NodeJS.Platform;
  fetcher?: GithubFetcher;
  apiBase?: string;
  downloadDir?: string;
}

/** 比较语义化版本号（忽略 v 前缀与预发布后缀），返回 >0 表示 candidate 更新。 */
export function compareVersions(candidate: string, current: string): number {
  const parse = (value: string) => value.replace(/^v/i, '').split(/[-+]/)[0].split('.').map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function pickAsset(assets: GithubReleaseAsset[], platform: NodeJS.Platform): GithubReleaseAsset | null {
  if (platform === 'win32') {
    return assets.find((a) => /\.exe$/i.test(a.name) && /setup|installer/i.test(a.name))
      || assets.find((a) => /\.exe$/i.test(a.name)) || null;
  }
  if (platform === 'darwin') {
    return assets.find((a) => /\.dmg$/i.test(a.name)) || assets.find((a) => /\.zip$/i.test(a.name)) || null;
  }
  return assets.find((a) => /\.AppImage$/i.test(a.name)) || assets.find((a) => /\.deb$/i.test(a.name)) || null;
}

/** 从 GitHub Releases latest 解析最新版本与当前平台安装包（主进程直连，无 CORS）。 */
export async function checkGithubRelease(options: GithubUpdaterOptions = {}): Promise<GithubReleaseInfo> {
  const owner = options.owner || DEFAULT_REPO.owner;
  const repo = options.repo || DEFAULT_REPO.repo;
  const currentVersion = options.currentVersion || '0.1.0';
  const platform = options.platform || process.platform;
  const apiBase = options.apiBase || 'https://api.github.com';
  const fetcher: GithubFetcher = options.fetcher || ((url, init) => fetch(url, init as RequestInit) as unknown as ReturnType<GithubFetcher>);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetcher(`${apiBase}/repos/${owner}/${repo}/releases/latest`, {
      headers: {
        'accept': 'application/vnd.github+json',
        'user-agent': 'Web3D-Studio-Updater/0.1 (+AGPL-3.0)',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`GitHub Releases 请求失败：HTTP ${response.status}`);
    const raw = await response.json() as Record<string, unknown>;
    const tag = String(raw.tag_name || '');
    const version = tag.replace(/^v/i, '');
    if (!version) throw new Error('GitHub Release 缺少版本号');
    const assets: GithubReleaseAsset[] = Array.isArray(raw.assets)
      ? (raw.assets as Array<Record<string, unknown>>)
        .filter((a) => typeof a.name === 'string' && typeof a.browser_download_url === 'string')
        .map((a) => ({
          name: String(a.name),
          url: String(a.browser_download_url),
          size: Number(a.size || 0),
        }))
      : [];
    return {
      version,
      tag,
      name: String(raw.name || tag),
      notes: String(raw.body || ''),
      url: String(raw.html_url || `https://github.com/${owner}/${repo}/releases/latest`),
      publishedAt: String(raw.published_at || ''),
      prerelease: raw.prerelease === true,
      currentVersion,
      updateAvailable: compareVersions(version, currentVersion) > 0,
      asset: pickAsset(assets, platform),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** 下载最新 Release 安装包到本地缓存并返回路径与 SHA-256。 */
export async function downloadGithubRelease(
  info: GithubReleaseInfo,
  options: GithubUpdaterOptions = {},
  onProgress?: (received: number, total: number) => void,
): Promise<{ filePath: string; size: number; sha256: string }> {
  if (!info.asset) throw new Error('当前平台没有可用的 Release 安装包');
  const fetcher: GithubFetcher = options.fetcher || ((url, init) => fetch(url, init as RequestInit) as unknown as ReturnType<GithubFetcher>);
  const dir = options.downloadDir || join(tmpdir(), 'web3d-studio-updates');
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, `${info.tag}-${info.asset.name.replace(/[^A-Za-z0-9._-]/g, '_')}`);
  const response = await fetcher(info.asset.url, {
    headers: { 'user-agent': 'Web3D-Studio-Updater/0.1 (+AGPL-3.0)' },
  });
  if (!response.ok || !response.body) throw new Error(`下载安装包失败：HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || info.asset.size || 0;
  if (total > MAX_ASSET_BYTES) throw new Error('安装包超过 600 MB 安全上限');
  const hash = createHash('sha256');
  let received = 0;
  const source = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
  source.on('data', (chunk: Buffer) => {
    received += chunk.length;
    hash.update(chunk);
    if (received > MAX_ASSET_BYTES) source.destroy(new Error('安装包超过 600 MB 安全上限'));
    onProgress?.(received, total);
  });
  await pipeline(source, createWriteStream(filePath));
  return { filePath, size: received, sha256: hash.digest('hex') };
}

export interface InstallHooks {
  quit: () => void;
  openFile?: (filePath: string) => Promise<string>;
  launchInstaller?: (filePath: string, args: string[]) => void;
  delayQuitMs?: number;
}

/** 启动安装包并退出当前实例；NSIS 安装器负责替换正在运行的程序。 */
export function installGithubRelease(filePath: string, platform: NodeJS.Platform, hooks: InstallHooks): void {
  if (platform === 'win32') {
    const launch = hooks.launchInstaller || ((path: string, args: string[]) => {
      const child = spawn(path, args, { detached: true, stdio: 'ignore' });
      child.unref();
    });
    launch(filePath, ['/SILENT', '/NORESTART']);
  } else if (hooks.openFile) {
    void hooks.openFile(filePath);
  }
  setTimeout(hooks.quit, hooks.delayQuitMs ?? 600);
}
