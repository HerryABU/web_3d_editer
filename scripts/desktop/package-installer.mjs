import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 生成 Windows 安装包（NSIS Setup.exe）：
 * 1. 确保离线 vendor 与编辑器前端 dist 最新；
 * 2. 打包桌面壳主进程 / preload；
 * 3. 生成应用图标与安装包（electron-builder，复用本地 electron 与镜像缓存）。
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const desktopDir = resolve(root, 'packages/desktop-shell');
const editorDir = resolve(root, 'packages/editor-shell');
const reuseEditorDist = process.argv.includes('--reuse-editor-dist');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const mirrors = {
  ELECTRON_BUILDER_BINARIES_MIRROR: process.env.ELECTRON_BUILDER_BINARIES_MIRROR || 'https://npmmirror.com/mirrors/electron-builder-binaries/',
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
};

function run(label, command, args, options = {}) {
  console.log(`[package] ${label}`);
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...mirrors, ...(options.env || {}) },
  });
  if (result.status !== 0) {
    console.error(`[package] step failed: ${label} (exit ${result.status ?? 1})`);
    process.exit(result.status ?? 1);
  }
}

// ensure wasm kernel binaries（安装包内置浏览器用户处理模式 WASM 内核）
const wasmDir = resolve(root, 'packages/native-bridge/native/wasm');
if (!existsSync(resolve(wasmDir, 'rust-core.wasm')) || !existsSync(resolve(wasmDir, 'cpp-render.wasm'))) {
  run('build wasm kernel binaries', process.execPath, [resolve(root, 'scripts/native/build-wasm.mjs')]);
} else {
  console.log('[package] wasm kernel binaries ready (reusing native/wasm/*.wasm)');
}

// 确保安装包自带独立 Node.js 运行时（node.exe）与 Vite 构建链
const runtimeDir = resolve(desktopDir, 'runtime');
const stagedNodeExe = resolve(runtimeDir, `node/${process.platform}-${process.arch}/${process.platform === 'win32' ? 'node.exe' : 'node'}`);
const runtimeReady = existsSync(stagedNodeExe)
  && existsSync(resolve(runtimeDir, 'lib/node_modules/vite/package.json'))
  && existsSync(resolve(runtimeDir, 'lib/node_modules/esbuild/package.json'))
  && existsSync(resolve(runtimeDir, 'vite-worker.cjs'));
if (!runtimeReady) {
  run('build embedded Node.js + Vite runtime', process.execPath, [resolve(root, 'scripts/build/build-node-runtime.mjs')]);
}
if (!existsSync(stagedNodeExe)) {
  console.error(`[package] embedded node binary missing: ${stagedNodeExe}`);
  process.exit(1);
}
console.log(`[package] embedded standalone Node.js runtime ready: ${stagedNodeExe}`);

if (!existsSync(resolve(editorDir, 'public/vendor/three.mjs'))) {
  run('build offline vendor', npmCmd, ['run', 'build:vendor']);
}
const editorDistIndex = resolve(editorDir, 'dist/index.html');
if (!reuseEditorDist || !existsSync(editorDistIndex)) {
  run('build editor-shell', npmCmd, ['run', 'build', '-w', '@web3d/editor-shell']);
} else {
  console.log('[package] reusing existing editor-shell/dist (--reuse-editor-dist)');
}
run('bundle desktop shell', process.execPath, [resolve(root, 'scripts/build/build-desktop.mjs')]);
run('generate app icon', process.execPath, [resolve(root, 'scripts/build/generate-app-icon.mjs')]);

const requireFromDesktop = createRequire(resolve(desktopDir, 'package.json'));
const builderPkgPath = requireFromDesktop.resolve('electron-builder/package.json');
const builderPkg = JSON.parse(readFileSync(builderPkgPath, 'utf8'));
const binField = builderPkg.bin;
const binRelative = typeof binField === 'string' ? binField : binField['electron-builder'];
if (!binRelative) {
  console.error('[package] electron-builder CLI entry not found');
  process.exit(1);
}
const cliPath = resolve(dirname(builderPkgPath), binRelative);
// 可通过 WEB3D_PACKAGE_OUTPUT_DIR 指定全新输出目录（避免旧 win-unpacked 被句柄/权限锁定无法清空）
const outputDir = (process.env.WEB3D_PACKAGE_OUTPUT_DIR || 'release').trim() || 'release';
const builderArgs = [cliPath, '--win', 'nsis', '--x64', '--config', 'electron-builder.yml'];
if (outputDir !== 'release') builderArgs.push('--config.directories.output=' + outputDir);
run('electron-builder (nsis x64)', process.execPath, builderArgs, {
  cwd: desktopDir,
  env: mirrors,
});

const desktopPkg = JSON.parse(readFileSync(resolve(desktopDir, 'package.json'), 'utf8'));
const artifact = resolve(desktopDir, outputDir, `Web3D-Studio-Setup-${desktopPkg.version}.exe`);
if (!existsSync(artifact)) {
  console.error(`[package] expected installer not found: ${artifact}`);
  process.exit(1);
}
const bytes = readFileSync(artifact);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const sizeMb = (statSync(artifact).size / 1024 / 1024).toFixed(1);
console.log(`[package] installer ready: ${artifact}`);
console.log(`[package] size: ${sizeMb} MB · sha256: ${sha256}`);
