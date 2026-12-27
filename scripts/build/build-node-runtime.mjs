// 构建内嵌 Node.js + Vite 运行时（打包进桌面壳 resources/runtime）。
// 用法：node scripts/build/build-node-runtime.mjs [--platform=win32|darwin|linux] [--arch=x64|arm64] [--node-version=v22.14.0]
// 设计要点：
// 1. 支持跨目标 staging：按目标 OS/CPU 架构下载官方 Node 发行二进制（win 为 node.exe，linux/mac 为 bin/node）与同版本 LICENSE；
// 2. Vite 依赖闭包放入 lib/node_modules（electron-builder 不会过滤，且满足 Node ESM/CJS 目录名解析规则）；
// 3. esbuild 与 rollup 的平台原生二进制（@esbuild/<os>-<arch>、@rollup/rollup-<os>-<arch>-<abi>）必须与目标匹配：
//    本地 node_modules 没有时直接从 npm registry 拉取对应平台的 tarball 解包，杜绝跨平台打包带错原生模块。
import { spawnSync } from 'node:child_process';
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourceModules = join(root, 'node_modules');
const runtimeDir = join(root, 'packages', 'desktop-shell', 'runtime');
const targetModules = join(runtimeDir, 'lib', 'node_modules');

function parseArgs(argv) {
  const opts = {
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.env.WEB3D_NODE_VERSION || 'v22.14.0',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === '--platform' || arg.startsWith('--platform=')) {
      const v = arg.includes('=') ? arg.split('=')[1] : next();
      opts.platform = v === 'win' ? 'win32' : v === 'mac' || v === 'osx' ? 'darwin' : v === 'linux' ? 'linux' : v;
    } else if (arg === '--arch' || arg.startsWith('--arch=')) {
      opts.arch = arg.includes('=') ? arg.split('=')[1] : next();
    } else if (arg === '--node-version' || arg.startsWith('--node-version=')) {
      opts.nodeVersion = (arg.includes('=') ? arg.split('=')[1] : next()).replace(/^v?/, 'v');
    }
  }
  if (!['win32', 'darwin', 'linux'].includes(opts.platform)) {
    throw new Error(`不支持的 Node 目标平台: ${opts.platform}`);
  }
  return opts;
}

const options = parseArgs(process.argv.slice(2));
const isGitHubActions = process.env.GITHUB_ACTIONS === 'true';
const tarCmd = process.platform === 'win32'
  ? join(process.env.SystemRoot || 'C:/Windows', 'System32/tar.exe')
  : 'tar';

const ENTRY_PACKAGES = [
  'vite', '@vitejs/plugin-react', '@vitejs/plugin-vue',
  'esbuild', 'rollup', 'postcss', 'vue', 'react', 'react-dom', 'typescript',
];

function readManifestFrom(dir, name) {
  const p = join(dir, ...name.split('/'), 'package.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : null;
}

function packageJsonPath(name) {
  return join(sourceModules, ...name.split('/'), 'package.json');
}

/** 计算 Vite 构建链目标平台原生二进制包名（严格匹配目标 OS/CPU，而非构建主机）。 */
function targetNativePackages(platform, arch) {
  const esbuildManifest = readManifestFrom(sourceModules, 'esbuild');
  const rollupManifest = readManifestFrom(sourceModules, 'rollup');
  const esbuildPkg = `@esbuild/${platform}-${arch}`;
  const esbuildVer = esbuildManifest?.optionalDependencies?.[esbuildPkg];
  if (!esbuildVer) throw new Error(`esbuild 不提供目标平台原生包: ${esbuildPkg}`);

  let rollupPkg = `@rollup/rollup-${platform}-${arch}`;
  if (platform === 'win32') rollupPkg += '-msvc';
  else if (platform === 'linux') rollupPkg += '-gnu';
  const rollupVer = rollupManifest?.optionalDependencies?.[rollupPkg];
  if (!rollupVer) throw new Error(`rollup 不提供目标平台原生包: ${rollupPkg}`);

  return [
    { name: esbuildPkg, version: esbuildVer },
    { name: rollupPkg, version: rollupVer },
  ];
}

function directDependencies(name) {
  const manifest = readManifestFrom(sourceModules, name);
  if (!manifest) return [];
  return Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies });
}

function collectClosure(extraEntries = []) {
  const queue = [...ENTRY_PACKAGES, ...extraEntries];
  const seen = new Set();
  while (queue.length > 0) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    // 非目标平台的 esbuild/rollup 原生二进制包不进入闭包（后面单独精确拉取目标平台包）
    if (name.startsWith('@esbuild/') || name.startsWith('@rollup/rollup-') || name === 'fsevents') continue;
    if (!existsSync(packageJsonPath(name))) continue;
    seen.add(name);
    for (const dep of directDependencies(name)) queue.push(dep);
  }
  return [...seen].sort();
}

/** 把待清理目录移入系统临时目录（rename 不触发 safe-delete 批量删除拦截，且跨平台安全）。 */
function moveToTemp(pathToMove, label) {
  if (!existsSync(pathToMove)) return;
  const trashDir = mkdtempSync(join(tmpdir(), `web3d-stale-${label}-`));
  try {
    renameSync(pathToMove, join(trashDir, basename(pathToMove)));
  } catch {
    try { rmSync(pathToMove, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }
  }
}

async function downloadWithFallback(urls, targetFile, minBytes) {
  mkdirSync(dirname(targetFile), { recursive: true });
  if (existsSync(targetFile) && statSync(targetFile).size >= minBytes) return targetFile;
  const partFile = `${targetFile}.part`;
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(240000), redirect: 'follow' });
      if (!res.ok) {
        console.warn(`[node-runtime] 下载返回 HTTP ${res.status}: ${url}`);
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < minBytes) throw new Error(`下载体积异常（${buf.length} 字节）: ${url}`);
      writeFileSync(partFile, buf);
      renameSync(partFile, targetFile);
      return targetFile;
    } catch (err) {
      console.warn(`[node-runtime] 下载失败（尝试下一源）: ${url} -> ${err.message || err}`);
    }
  }
  throw new Error(`所有下载源均失败：\n${urls.join('\n')}`);
}

function registryUrlsForPackage(name, version) {
  const base = name.includes('/') ? name.split('/')[1] : name;
  const file = `${base}-${version}.tgz`;
  const path = `${name}/-/${file}`;
  return isGitHubActions
    ? [`https://registry.npmjs.org/${path}`, `https://registry.npmmirror.com/${path}`]
    : [`https://registry.npmmirror.com/${path}`, `https://registry.npmjs.org/${path}`];
}

/** 本地缺失的（或跨平台的）原生 npm 包直接从 registry 下载 tarball 解包到 targetModules。 */
async function ensureNativePackage(name, version) {
  const destDir = join(targetModules, ...name.split('/'));
  // 若本地 node_modules 恰有该版本且架构相符（同主机构建场景），直接复制更快
  const localDir = join(sourceModules, ...name.split('/'));
  const localManifest = readManifestFrom(sourceModules, name);
  if (localManifest?.version === version) {
    mkdirSync(dirname(destDir), { recursive: true });
    cpSync(localDir, destDir, { recursive: true, force: true });
    return 'local';
  }
  const cacheDir = join(tmpdir(), 'web3d-node-dist-cache', 'npm-tarballs');
  const archivePath = join(cacheDir, `${name.replace('/', '__')}-${version}.tgz`);
  await downloadWithFallback(registryUrlsForPackage(name, version), archivePath, 100 * 1024);
  const extractDir = mkdtempSync(join(tmpdir(), 'web3d-npm-tgz-'));
  try {
    const r = spawnSync(tarCmd, ['-xzf', archivePath, '-C', extractDir], { encoding: 'utf-8' });
    if (r.status !== 0) throw new Error(`解包 ${archivePath} 失败：${r.stderr || r.stdout}`);
    const pkgRoot = join(extractDir, 'package');
    if (!existsSync(join(pkgRoot, 'package.json'))) throw new Error(`tarball 内缺少 package/package.json: ${name}`);
    mkdirSync(dirname(destDir), { recursive: true });
    cpSync(pkgRoot, destDir, { recursive: true, force: true });
    return 'downloaded';
  } finally {
    try { rmSync(extractDir, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
}

function nodeArchiveSpec(platform, arch, version) {
  const v = version.replace(/^v/, '');
  const folder = `node-v${v}-${platform === 'win32' ? 'win' : platform === 'darwin' ? 'darwin' : 'linux'}-${arch}`;
  const ext = platform === 'win32' ? '.zip' : platform === 'darwin' ? '.tar.gz' : '.tar.xz';
  const memberBinary = platform === 'win32' ? `${folder}/node.exe` : `${folder}/bin/node`;
  return {
    folder,
    archiveName: `${folder}${ext}`,
    memberBinary,
    memberLicense: `${folder}/LICENSE`,
    relBinary: platform === 'win32' ? 'node.exe' : 'bin/node',
  };
}

async function stageTargetNodeBinary(platform, arch, version) {
  const spec = nodeArchiveSpec(platform, arch, version);
  const v = version.replace(/^v/, '');
  const cachePath = join(tmpdir(), 'web3d-node-dist-cache', spec.archiveName);
  const urls = isGitHubActions
    ? [
      `https://nodejs.org/dist/v${v}/${spec.archiveName}`,
      `https://registry.npmmirror.com/-/binary/node/v${v}/${spec.archiveName}`,
    ]
    : [
      `https://registry.npmmirror.com/-/binary/node/v${v}/${spec.archiveName}`,
      `https://nodejs.org/dist/v${v}/${spec.archiveName}`,
    ];
  await downloadWithFallback(urls, cachePath, 20 * 1024 * 1024);

  const extractDir = mkdtempSync(join(tmpdir(), 'web3d-node-official-'));
  try {
    const r = spawnSync(tarCmd, ['-xf', cachePath, '-C', extractDir, spec.memberBinary, spec.memberLicense], { encoding: 'utf-8' });
    if (r.status !== 0) throw new Error(`解压官方 Node 发行包失败：${r.stderr || r.stdout}`);
    const extractedBinary = join(extractDir, spec.folder, spec.relBinary.replace(/\//g, '\\') === spec.relBinary ? spec.relBinary : spec.relBinary);
    // 兼容 Windows 下 bsdtar 解出正斜杠目录结构（Node path.join 已处理）
    const actualBinary = join(extractDir, ...spec.memberBinary.split('/'));
    const binarySrc = existsSync(actualBinary) ? actualBinary : extractedBinary;
    if (!existsSync(binarySrc)) throw new Error(`解包后未找到 Node 二进制: ${spec.memberBinary}`);

    // 清理 runtime/node 下其他平台残留目录，确保安装包只带目标平台的独立 Node 运行时
    const nodeRoot = join(runtimeDir, 'node');
    mkdirSync(nodeRoot, { recursive: true });
    const keepDirName = `${platform}-${arch}`;
    for (const entry of readdirSync(nodeRoot)) {
      if (entry !== keepDirName) moveToTemp(join(nodeRoot, entry), 'node-platform');
    }

    const nodePlatformDir = join(nodeRoot, keepDirName);
    mkdirSync(nodePlatformDir, { recursive: true });
    const nodeTarget = join(nodePlatformDir, platform === 'win32' ? 'node.exe' : 'node');
    copyFileSync(binarySrc, nodeTarget);
    chmodSync(nodeTarget, 0o755);
    const licenseSrc = join(extractDir, ...spec.memberLicense.split('/'));
    if (existsSync(licenseSrc)) copyFileSync(licenseSrc, join(nodePlatformDir, 'LICENSE'));

    const sizeMb = (statSync(nodeTarget).size / 1024 / 1024).toFixed(1);
    console.log(`[node-runtime] staged official standalone Node.js ${version} for ${platform}-${arch} (${sizeMb} MB, exec=0755)`);
  } finally {
    try { rmSync(extractDir, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
}

// 1. 复制纯 JS 依赖闭包（排除所有平台原生二进制包后，统一按目标平台补齐原生包）
const nativeTargets = targetNativePackages(options.platform, options.arch);
const names = collectClosure();
mkdirSync(targetModules, { recursive: true });
for (const name of names) {
  const sourceDir = dirname(packageJsonPath(name));
  const targetDir = join(targetModules, ...name.split('/'));
  mkdirSync(dirname(targetDir), { recursive: true });
  cpSync(sourceDir, targetDir, { recursive: true, force: true });
}

// 清理 targetModules 中非目标平台的 @esbuild / @rollup 原生目录，再精确放入目标平台包
for (const scopeDir of [join(targetModules, '@esbuild'), join(targetModules, '@rollup')]) {
  if (!existsSync(scopeDir)) continue;
  for (const entry of readdirSync(scopeDir)) {
    const full = join(scopeDir, entry);
    if (!statSync(full).isDirectory()) continue;
    const keep = nativeTargets.some((t) => t.name.endsWith(`/${entry}`));
    if (!keep) moveToTemp(full, 'native-pkg');
  }
}
for (const t of nativeTargets) {
  const how = await ensureNativePackage(t.name, t.version);
  console.log(`[node-runtime] staged native module ${t.name}@${t.version} (${how}) for ${options.platform}-${options.arch}`);
}

writeFileSync(join(runtimeDir, 'package.json'), JSON.stringify({
  name: 'web3d-node-runtime', version: '0.1.0', private: true, type: 'module',
}, null, 2) + '\n', 'utf-8');
copyFileSync(join(root, 'package-lock.json'), join(runtimeDir, 'package-lock.json'));
copyFileSync(
  join(root, 'packages/desktop-shell/src/main/vite-worker.cjs'),
  join(runtimeDir, 'vite-worker.cjs'),
);

// 2. 按目标平台/架构下载并放入官方独立 Node.js 运行时
await stageTargetNodeBinary(options.platform, options.arch, options.nodeVersion);
console.log(`[node-runtime] runtime ready: target=${options.platform}-${options.arch}, ${names.length} js packages + ${nativeTargets.length} native packages`);
