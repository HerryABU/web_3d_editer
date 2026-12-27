import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { Readable } from 'node:stream';
import { compareVersions, checkGithubRelease, downloadGithubRelease, installGithubRelease, type GithubFetcher } from '../src/main/github-updater.ts';

test('版本号比较：v 前缀、补丁位与预发布后缀', () => {
  assert.ok(compareVersions('v0.2.0', '0.1.0') > 0);
  assert.ok(compareVersions('0.1.1', '0.1.0') > 0);
  assert.equal(compareVersions('v0.1.0', '0.1.0'), 0);
  assert.ok(compareVersions('0.1.0', '0.2.0') < 0);
  assert.equal(compareVersions('0.2.0-beta.1', '0.2.0'), 0);
});

test('检查 GitHub Releases：解析最新版本并挑选当前平台安装包', async () => {
  const calls: string[] = [];
  const fetcher: GithubFetcher = async (url) => {
    calls.push(url);
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: null,
      json: async () => ({
        tag_name: 'v0.2.0',
        name: 'Web3D Studio 0.2.0',
        html_url: 'https://github.com/HerryABU/web_3d_editer/releases/tag/v0.2.0',
        published_at: '2026-12-27T00:00:00Z',
        body: 'AST 内核与自动更新',
        prerelease: false,
        assets: [
          { name: 'Web3D-Studio-Setup-0.2.0.exe', browser_download_url: 'https://example.com/setup.exe', size: 1024 },
          { name: 'Web3D-Studio-0.2.0.dmg', browser_download_url: 'https://example.com/app.dmg', size: 2048 },
        ],
      }),
    };
  };
  const info = await checkGithubRelease({ currentVersion: '0.1.0', platform: 'win32', fetcher, apiBase: 'https://api.test' });
  assert.equal(calls[0], 'https://api.test/repos/HerryABU/web_3d_editer/releases/latest');
  assert.equal(info.version, '0.2.0');
  assert.equal(info.updateAvailable, true);
  assert.equal(info.asset?.name, 'Web3D-Studio-Setup-0.2.0.exe');
  assert.ok(info.notes.includes('AST'));

  const mac = await checkGithubRelease({ currentVersion: '0.2.0', platform: 'darwin', fetcher });
  assert.equal(mac.updateAvailable, false);
  assert.equal(mac.asset?.name, 'Web3D-Studio-0.2.0.dmg');
});

test('下载安装包并校验字节流与安装钩子', async () => {
  const info = await checkGithubRelease({
    currentVersion: '0.1.0',
    platform: 'win32',
    fetcher: async () => ({
      ok: true, status: 200, headers: { get: () => null }, body: null,
      json: async () => ({
        tag_name: 'v0.2.0', name: 'v0.2.0', body: '', html_url: 'https://example.com', published_at: '',
        assets: [{ name: 'Web3D-Studio-Setup-0.2.0.exe', browser_download_url: 'https://example.com/setup.exe', size: 4 }],
      }),
    }),
  });
  const payload = Buffer.from('setup');
  let progress = 0;
  const result = await downloadGithubRelease(info, {
    downloadDir: 'C:/Users/QBZ95/Desktop/tools/codes/web_3d_editer/.tmp-updater-test',
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: { get: (name) => name.toLowerCase() === 'content-length' ? '5' : null },
      json: async () => ({}),
      body: Readable.toWeb(Readable.from([payload])) as ReadableStream<Uint8Array>,
    }),
  }, (received) => { progress = received; });
  assert.equal(result.size, 5);
  assert.equal(progress, 5);
  assert.equal(result.sha256.length, 64);

  const launches: Array<[string, string[]]> = [];
  let quit = false;
  installGithubRelease(result.filePath, 'win32', {
    quit: () => { quit = true; },
    launchInstaller: (path, args) => launches.push([path, args]),
    delayQuitMs: 1,
  });
  assert.equal(launches.length, 1);
  assert.ok(launches[0][1].includes('/SILENT'));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(quit, true);
  rmSync('C:/Users/QBZ95/Desktop/tools/codes/web_3d_editer/.tmp-updater-test', { recursive: true, force: true });
});
