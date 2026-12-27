import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pickDirectoryEntryPath, readSourceDirectory } from '../src/main/directory-importer.ts';
import { registerDesktopIpc } from '../src/main/ipc.ts';
import { DESKTOP_CHANNELS } from '../src/shared/channels.ts';

function write(root: string, rel: string, data: string | Buffer) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
}

function makeFixture(t: test.TestContext): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web3d-dir-imp-'));
  t.after(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } });

  write(dir, 'index.html', '<!DOCTYPE html><link rel="stylesheet" href="page_files/style.css"><div>ok</div>');
  write(dir, 'page_files/style.css', '.a { color: red; }');
  write(dir, 'page_files/app.js', 'const a = 1;');
  // .git：文本配置/钩子/refs 应导入，压缩对象与 pack 应跳过
  write(dir, '.git/config', '[core]\n\tbare = false\n');
  write(dir, '.git/HEAD', 'ref: refs/heads/main\n');
  write(dir, '.git/refs/heads/main', '0123456789abcdef0123456789abcdef01234567\n');
  write(dir, '.git/hooks/pre-commit.sample', '#!/bin/sh\necho ok\n');
  write(dir, '.git/objects/pack/test.pack', Buffer.from([0x50, 0x41, 0x43, 0x4b, 0x00, 0x01, 0x02, 0x00]));
  write(dir, '.git/objects/aa/blob1', Buffer.from([0x78, 0x9c, 0x00, 0x00, 0x00, 0x1b, 0x00]));
  // node_modules
  write(dir, 'node_modules/demo/package.json', '{"name":"demo","version":"1.0.0"}');
  write(dir, 'node_modules/demo/index.js', 'module.exports = 42;');
  // 其他点开头条目
  write(dir, '.github/workflows/ci.yml', 'name: ci\non: [push]\n');
  write(dir, '.vscode/settings.json', '{"editor.fontSize": 14}');
  write(dir, '.env', 'API_URL=http://localhost:8080\n');
  write(dir, '.gitignore', 'node_modules/\ndist/\n');
  // 二进制图片、无扩展名文本、.下载 文本与 .下载 二进制
  write(dir, 'logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]));
  write(dir, 'LICENSE', 'MIT License text without extension\n');
  write(dir, 'saved-download.下载', '<html><body>已下载片段</body></html>');
  write(dir, 'partial-video.下载', Buffer.alloc(64, 0));
  return dir;
}

test('目录导入内核：默认完整识别并包含 .git / node_modules / 点开头条目与无扩展名文本', (t) => {
  const root = makeFixture(t);
  const res = readSourceDirectory(root);
  const paths = new Set(res.files.map((f) => f.path));

  assert.ok(paths.has('index.html'));
  assert.ok(paths.has('page_files/style.css'));
  assert.ok(paths.has('.git/config') && paths.has('.git/HEAD') && paths.has('.git/hooks/pre-commit.sample') && paths.has('.git/refs/heads/main'));
  assert.ok(paths.has('node_modules/demo/package.json') && paths.has('node_modules/demo/index.js'));
  assert.ok(paths.has('.github/workflows/ci.yml') && paths.has('.vscode/settings.json') && paths.has('.env') && paths.has('.gitignore'));
  assert.ok(paths.has('LICENSE') && paths.has('saved-download.下载'), '无扩展名文本与文本型 .下载 文件应被识别导入');

  assert.ok(!paths.has('.git/objects/pack/test.pack') && !paths.has('.git/objects/aa/blob1'), '二进制 pack/objects 不导入');
  assert.ok(!paths.has('logo.png') && !paths.has('partial-video.下载'));

  assert.equal(res.stats.gitFiles, 4);
  assert.equal(res.stats.nodeModulesFiles, 2);
  assert.equal(res.stats.dotFiles, 4); // .github + .vscode + .env + .gitignore（.git 独立计入 gitFiles）
  assert.equal(res.stats.skippedBinary, 4); // pack + NUL blob + png + NUL 下载文件
  assert.equal(res.stats.truncated, false);
  assert.equal(res.categories['.git/config'], 'git');
  assert.equal(res.categories['node_modules/demo/index.js'], 'node_modules');
  assert.equal(res.categories['.env'], 'dot');
  assert.equal(res.categories['index.html'], 'html');
  assert.equal(pickDirectoryEntryPath(res.files.map((f) => f.path)), 'index.html');
});

test('目录导入内核：开关关闭时剪枝不读取对应子树，预算上限生效且计数清晰', (t) => {
  const root = makeFixture(t);
  const filtered = readSourceDirectory(root, { includeGit: false, includeNodeModules: false, includeDotFiles: false });
  assert.equal(filtered.stats.gitFiles, 0);
  assert.equal(filtered.stats.nodeModulesFiles, 0);
  assert.equal(filtered.stats.dotFiles, 0);
  assert.ok(filtered.stats.prunedByFilter >= 5, '被剪枝的子目录计入 prunedByFilter');
  assert.ok(filtered.files.some((f) => f.path === 'index.html'));

  const budget = readSourceDirectory(root, { maxFiles: 3, maxFileBytes: 64 });
  assert.equal(budget.files.length, 3);
  assert.equal(budget.stats.truncated, true);
  assert.ok(budget.stats.skippedBudget > 0);
  assert.ok(budget.stats.skippedTooLarge >= 0);

  assert.throws(() => readSourceDirectory(path.join(root, 'not-exist-dir')), /ENOENT|not-exist|不存在/i);
});

test('目录导入入口选择策略与 IPC 白名单参数校验', async (t) => {
  assert.equal(pickDirectoryEntryPath(['a/b/index.html', 'c/page.html']), 'a/b/index.html');
  assert.equal(pickDirectoryEntryPath(['about.html', 'index.html']), 'index.html');
  assert.equal(pickDirectoryEntryPath(['a.html', 'b/c.html']), 'a.html');
  assert.equal(pickDirectoryEntryPath(['readme.md']), null);

  const root = makeFixture(t);
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  const fakeIpc = { handle: (ch: string, fn: (...args: unknown[]) => Promise<unknown>) => handlers.set(ch, fn), on: () => undefined };
  let receivedOpts: Record<string, unknown> | undefined;
  registerDesktopIpc({
    ipc: fakeIpc as never,
    getWindow: () => null,
    versions: { app: '0.0.0', electron: '0', chrome: '0', node: '22' },
    openExternal: () => undefined,
    readSourceDirectory: (dirPath, opts) => {
      assert.equal(dirPath, root);
      receivedOpts = opts;
      return readSourceDirectory(dirPath, opts);
    },
  });

  const handler = handlers.get(DESKTOP_CHANNELS.readSourceDirectory)!;
  assert.ok(handler);
  await assert.rejects(() => handler({ sender: null }, '', {}), /合法的文件夹路径/);
  const raw = await handler({ sender: null }, root, { includeGit: false, includeNodeModules: 'bad', maxFileBytes: 1024 * 1024, evil: 'x' }) as { stats: { gitFiles: number } };
  assert.equal(raw.stats.gitFiles, 0);
  assert.deepEqual(receivedOpts, { includeGit: false, maxFileBytes: 1024 * 1024 }, '非白名单字段与错误类型被过滤');
});
