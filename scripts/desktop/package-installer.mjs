import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 跨平台安装包 / 绿色版打包入口（Windows / Linux / macOS）：
 * - Windows：nsis（Setup exe 安装版）+ zip（绿色版解压即用）；
 * - Linux：deb + rpm（安装包）+ AppImage + tar.gz（绿色版）；
 * - macOS：dmg（安装镜像）+ zip（绿色版 .app 压缩包）。
 *
 * 用法：
 *   node scripts/desktop/package-installer.mjs
 *   node scripts/desktop/package-installer.mjs --platform=linux --arch=x64 --targets=deb,rpm,tar.gz
 *   node scripts/desktop/package-installer.mjs --platform=win32 --arch=x64 --targets=nsis,zip --reuse-editor-dist
 *
 * 环境变量：
 *   WEB3D_PACKAGE_OUTPUT_DIR：指定输出目录（相对 packages/desktop-shell 或绝对路径），避开旧目录句柄/权限占用。
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const desktopDir = resolve(root, 'packages/desktop-shell');
const editorDir = resolve(root, 'packages/editor-shell');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const DEFAULT_TARGETS = {
  win32: ['nsis', 'zip'],
  linux: ['deb', 'rpm', 'AppImage', 'tar.gz'],
  darwin: ['dmg', 'zip'],
};
const EXT_BY_TARGET = {
  nsis: '.exe',
  zip: '.zip',
  deb: '.deb',
  rpm: '.rpm',
  AppImage: '.AppImage',
  'tar.gz': '.tar.gz',
  dmg: '.dmg',
};

function normalizePlatform(value) {
  if (value === 'win') return 'win32';
  if (value === 'mac' || value === 'osx') return 'darwin';
  return value;
}

function parseArgs(argv) {
  const opts = {
    platform: process.platform,
    arch: process.arch,
    targets: null,
    reuseEditorDist: argv.includes('--reuse-editor-dist'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--platform=')) opts.platform = normalizePlatform(arg.split('=')[1]);
    else if (arg === '--platform') opts.platform = normalizePlatform(argv[++i]);
    else if (arg.startsWith('--arch=')) opts.arch = arg.split('=')[1];
    else if (arg === '--arch') opts.arch = argv[++i];
    else if (arg.startsWith('--targets=')) opts.targets = arg.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg === '--targets') opts.targets = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (!DEFAULT_TARGETS[opts.platform]) throw new Error(`不支持的目标平台：${opts.platform}`);
  if (!opts.targets) opts.targets = DEFAULT_TARGETS[opts.platform];
  for (const t of opts.targets) {
    if (!EXT_BY_TARGET[t]) throw new Error(`未知打包目标格式：${t}`);
  }
  return opts;
}

const options = parseArgs(process.argv.slice(2));
const nodePlatform = options.platform;
const electronPlatformFlag = nodePlatform === 'win32' ? '--win' : nodePlatform === 'darwin' ? '--mac' : '--linux';
const archFlag = options.arch === 'arm64' ? '--arm64' : '--x64';

// GitHub Actions（Azure 海外节点）直连官方 GitHub Releases / electronjs 源最快最稳；本地开发默认走 npmmirror 镜像加速。
const isGHA = process.env.GITHUB_ACTIONS === 'true';
const mirrors = { CSC_IDENTITY_AUTO_DISCOVERY: 'false' };
if (process.env.ELECTRON_MIRROR) mirrors.ELECTRON_MIRROR = process.env.ELECTRON_MIRROR;
else if (!isGHA) mirrors.ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/';
if (process.env.ELECTRON_BUILDER_BINARIES_MIRROR) mirrors.ELECTRON_BUILDER_BINARIES_MIRROR = process.env.ELECTRON_BUILDER_BINARIES_MIRROR;
else if (!isGHA) mirrors.ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/';

function run(label, command, args, options = {}) {
  console.log(`[package] ${label}`);
  const result = spawnSync(command, args, {
    cwd: options.cwd || root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...options.env },
  });
  if (result.status !== 0) {
    console.error(`[package] step failed: ${label} (exit ${result.status ?? 1})`);
    process.exit(result.status ?? 1);
  }
}

// 1. 确保 WASM 内核（三模式中的「服务器·用户处理 WASM」在浏览器端使用）
const wasmDir = resolve(root, 'packages/native-bridge/native/wasm');
if (!existsSync(resolve(wasmDir, 'rust-core.wasm')) || !existsSync(resolve(wasmDir, 'cpp-render.wasm'))) {
  run('build wasm kernel binaries', process.execPath, [resolve(root, 'scripts/native/build-wasm.mjs')]);
} else {
  console.log('[package] wasm kernel binaries ready (reusing native/wasm/*.wasm)');
}

// 2. 确保目标平台的非 WASM 原生 .node 扩展已编译（跨平台 CI 各自在本平台 runner 原生编译）
const nativeOutDir = resolve(root, `packages/native-bridge/native/${nodePlatform}-${options.arch}`);
if (!existsSync(join(nativeOutDir, 'rust-core.node')) || !existsSync(join(nativeOutDir, 'cpp-render.node'))) {
  if (nodePlatform === process.platform && options.arch === process.arch) {
    run('build native kernel (Rust + C++)', process.execPath, [resolve(root, 'scripts/native/build-native.mjs')]);
  } else {
    throw new Error(`缺少目标平台原生扩展：${nativeOutDir}（请在 ${nodePlatform}-${options.arch} 原生 runner 上执行 build-native.mjs）`);
  }
}

// 3. 始终按目标平台/架构刷新内嵌独立 Node.js 与 Vite 工具链（含目标平台对应的 @esbuild / @rollup 原生二进制）
run(`stage embedded Node.js + Vite runtime for ${nodePlatform}-${options.arch}`, process.execPath, [
  resolve(root, 'scripts/build/build-node-runtime.mjs'),
  `--platform=${nodePlatform}`,
  `--arch=${options.arch}`,
]);
const stagedNodeBin = resolve(desktopDir, `runtime/node/${nodePlatform}-${options.arch}/${nodePlatform === 'win32' ? 'node.exe' : 'node'}`);
if (!existsSync(stagedNodeBin)) {
  throw new Error(`内嵌独立 Node 二进制缺失: ${stagedNodeBin}`);
}
console.log(`[package] embedded standalone Node runtime verified for ${nodePlatform}-${options.arch}: ${stagedNodeBin}`);

// 4. 离线 vendor、前端与桌面壳、图标
if (!existsSync(resolve(editorDir, 'public/vendor/three.mjs'))) {
  run('build offline vendor', npmCmd, ['run', 'build:vendor']);
}
if (!options.reuseEditorDist || !existsSync(resolve(editorDir, 'dist/index.html'))) {
  run('build editor-shell', npmCmd, ['run', 'build', '-w', '@web3d/editor-shell']);
} else {
  console.log('[package] reusing existing editor-shell/dist (--reuse-editor-dist)');
}
run('bundle desktop shell', process.execPath, [resolve(root, 'scripts/build/build-desktop.mjs')]);
run('generate app icon (512px png + 256px ico)', process.execPath, [resolve(root, 'scripts/build/generate-app-icon.mjs')]);

// 5. 调用 electron-builder 生成指定平台与格式
const requireFromDesktop = createRequire(resolve(desktopDir, 'package.json'));
const builderPkgPath = requireFromDesktop.resolve('electron-builder/package.json');
const builderPkg = JSON.parse(readFileSync(builderPkgPath, 'utf8'));
const binField = builderPkg.bin;
const binRelative = typeof binField === 'string' ? binField : binField['electron-builder'];
const cliPath = resolve(dirname(builderPkgPath), binRelative);

const rawOutDir = (process.env.WEB3D_PACKAGE_OUTPUT_DIR || 'release').trim() || 'release';
const outDirAbs = isAbsolute(rawOutDir) ? rawOutDir : resolve(desktopDir, rawOutDir);
mkdirSync(outDirAbs, { recursive: true });

const afterPackPath = resolve(desktopDir, 'scripts/after-pack.cjs');
const builderArgs = [
  cliPath,
  electronPlatformFlag,
  ...options.targets,
  archFlag,
  '--publish', 'never',
  '--config', resolve(desktopDir, 'electron-builder.yml'),
  `--config.afterPack=${afterPackPath}`,
];
if (outDirAbs !== resolve(desktopDir, 'release')) builderArgs.push('--config.directories.output=' + outDirAbs);

run(`electron-builder (${electronPlatformFlag} ${options.targets.join(' ')} ${archFlag})`, process.execPath, builderArgs, {
  cwd: desktopDir,
  env: { ...mirrors },
});

// 6. 逐目标格式核对产物并输出大小与 SHA-256 清单
const allFiles = readdirSync(outDirAbs).filter((name) => !name.endsWith('.blockmap') && !name.endsWith('.yml'));
const produced = [];
const missingExts = [];
for (const target of options.targets) {
  const ext = EXT_BY_TARGET[target];
  const matches = allFiles.filter((name) => name.startsWith('Web3D-Studio') && name.endsWith(ext)
    && !produced.some((p) => p.name === name));
  if (matches.length === 0) missingExts.push(`${target}(${ext})`);
  for (const name of matches) {
    const full = join(outDirAbs, name);
    if (statSync(full).size < 10 * 1024 * 1024) throw new Error(`产物体积异常（过小）：${full}`);
    produced.push({ name, path: full, target, ext });
  }
}
if (missingExts.length > 0) {
  throw new Error(`以下目标格式未找到对应产物：${missingExts.join(', ')}；目录现有文件：${allFiles.join(', ')}`);
}

const unique = [...new Map(produced.map((p) => [p.name, p])).values()].sort((a, b) => a.name.localeCompare(b.name));
const shaLines = [];
for (const item of unique) {
  const sha256 = createHash('sha256').update(readFileSync(item.path)).digest('hex');
  const sizeMb = (statSync(item.path).size / 1024 / 1024).toFixed(1);
  item.sha256 = sha256;
  item.sizeMb = sizeMb;
  shaLines.push(`${sha256}  ${item.name}`);
  console.log(`[package] artifact ready: ${item.name} (${sizeMb} MB, ${item.target}) sha256=${sha256}`);
}
const sumsName = `SHA256SUMS-${nodePlatform}-${options.arch}.txt`;
writeFileSync(join(outDirAbs, sumsName), shaLines.join('\n') + '\n', 'utf-8');
console.log(`[package] checksum manifest: ${join(outDirAbs, sumsName)}`);
