// 构建内嵌 Node.js + Vite 运行时（打包进桌面壳 resources/runtime）。
// 用法：node scripts/build/build-node-runtime.mjs
// 仅复制 Vite / React / Vue 编译链所需的依赖闭包，避免把整个仓库 node_modules 打进安装包。
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourceModules = join(root, 'node_modules');
const runtimeDir = join(root, 'packages', 'desktop-shell', 'runtime');
// 使用 lib/node_modules 而非根 node_modules 或 modules：
// 1. electron-builder 的 createFilter 硬编码排除 from 根目录下的 node_modules（filter.js line 43）；
// 2. 独立 node.exe 的原生 ESM/CJS 解析器要求父级目录名恰好为 node_modules。
const targetModules = join(runtimeDir, 'lib', 'node_modules');

const ENTRY_PACKAGES = [
  'vite', '@vitejs/plugin-react', '@vitejs/plugin-vue',
  'esbuild', 'rollup', 'postcss', 'vue', 'react', 'react-dom', 'typescript',
];

function packageJsonPath(name) {
  return join(sourceModules, ...name.split('/'), 'package.json');
}

function directDependencies(name) {
  const manifestPath = packageJsonPath(name);
  if (!existsSync(manifestPath)) return [];
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
  return Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies });
}

function collectClosure() {
  const queue = [...ENTRY_PACKAGES];
  const seen = new Set();
  while (queue.length > 0) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    if (!existsSync(packageJsonPath(name))) continue;
    seen.add(name);
    for (const dep of directDependencies(name)) queue.push(dep);
  }
  return [...seen].sort();
}

const names = collectClosure();
// 不删除旧目录（Windows safe-delete 对大目录易超时），直接覆盖同步
mkdirSync(targetModules, { recursive: true });
for (const name of names) {
  const sourceDir = dirname(packageJsonPath(name));
  const targetDir = join(targetModules, ...name.split('/'));
  mkdirSync(dirname(targetDir), { recursive: true });
  cpSync(sourceDir, targetDir, { recursive: true, force: true });
}
writeFileSync(join(runtimeDir, 'package.json'), JSON.stringify({
  name: 'web3d-node-runtime', version: '0.1.0', private: true, type: 'module',
}, null, 2) + '\n', 'utf-8');
copyFileSync(join(root, 'package-lock.json'), join(runtimeDir, 'package-lock.json'));

// 复制 Vite 独立构建子进程脚本（由内置 node.exe 直接执行，不依赖 Electron）
const workerSource = join(root, 'packages/desktop-shell/src/main/vite-worker.cjs');
copyFileSync(workerSource, join(runtimeDir, 'vite-worker.cjs'));

// 内嵌真正的独立 Node.js 可执行程序（node.exe），确保安装包脱离系统环境也能自带运行时
function findStandaloneNodeBinary() {
  const exeName = process.platform === 'win32' ? 'node.exe' : 'node';
  const candidates = [
    process.env.WEB3D_NODE_RUNTIME_SOURCE,
    process.platform === 'win32' ? 'C:/Program Files/nodejs/node.exe' : '/usr/bin/node',
    basename(process.execPath).toLowerCase() === exeName.toLowerCase() ? process.execPath : null,
  ].filter(Boolean);
  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    const probe = spawnSync(candidate, ['-p', 'process.version + "|" + (process.versions.electron || "standalone")'], {
      encoding: 'utf-8',
      env: cleanEnv,
    });
    const out = (probe.stdout || '').trim();
    if (probe.status === 0 && /^v\d+\.\d+\.\d+\|standalone$/.test(out)) {
      return { binary: candidate, version: out.split('|')[0] };
    }
  }
  return null;
}

// 优先从 npmmirror 官方镜像拉取 Node 发行 zip（自带官方 node.exe 与同版本 LICENSE），缓存到系统 Temp
async function fetchOfficialNodeZip(ver) {
  if (process.platform !== 'win32') return null;
  const verClean = ver.replace(/^v/, '');
  const folder = `node-v${verClean}-win-x64`;
  const zipName = `${folder}.zip`;
  const cacheDir = join(tmpdir(), 'web3d-node-dist-cache');
  mkdirSync(cacheDir, { recursive: true });
  const zipPath = join(cacheDir, zipName);
  if (!existsSync(zipPath) || statSync(zipPath).size < 20 * 1024 * 1024) {
    const url = `https://registry.npmmirror.com/-/binary/node/v${verClean}/${zipName}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) return null;
    writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  }
  const extractDir = mkdtempSync(join(tmpdir(), 'web3d-node-extract-'));
  const bsdtar = join(process.env.SystemRoot || 'C:/Windows', 'System32/tar.exe');
  const r = spawnSync(bsdtar, ['-xf', zipPath, '-C', extractDir, `${folder}/node.exe`, `${folder}/LICENSE`], { encoding: 'utf-8' });
  if (r.status !== 0) {
    try { rmSync(extractDir, { recursive: true, force: true }); } catch {}
    return null;
  }
  return {
    folder,
    extractDir,
    binary: join(extractDir, folder, 'node.exe'),
    license: join(extractDir, folder, 'LICENSE'),
  };
}

let nodeBinarySource = null;
let nodeLicenseSource = null;
let stagedVersion = '';
let extractCleanupDir = null;

if (!process.env.WEB3D_NODE_RUNTIME_SOURCE) {
  const official = await fetchOfficialNodeZip(process.env.WEB3D_NODE_VERSION || 'v22.14.0').catch(() => null);
  if (official) {
    nodeBinarySource = official.binary;
    nodeLicenseSource = official.license;
    extractCleanupDir = official.extractDir;
  }
}

if (!nodeBinarySource) {
  const foundNode = findStandaloneNodeBinary();
  if (!foundNode) {
    console.error('[node-runtime] 未找到可用的独立 node 二进制，可设置 WEB3D_NODE_RUNTIME_SOURCE 指定');
    process.exit(1);
  }
  nodeBinarySource = foundNode.binary;
  stagedVersion = foundNode.version;
  const siblingLicense = join(dirname(foundNode.binary), 'LICENSE');
  if (existsSync(siblingLicense)) nodeLicenseSource = siblingLicense;
}

const nodePlatformDir = join(runtimeDir, 'node', `${process.platform}-${process.arch}`);
mkdirSync(nodePlatformDir, { recursive: true });
const nodeTarget = join(nodePlatformDir, process.platform === 'win32' ? 'node.exe' : 'node');
copyFileSync(nodeBinarySource, nodeTarget);
if (nodeLicenseSource && existsSync(nodeLicenseSource)) {
  copyFileSync(nodeLicenseSource, join(nodePlatformDir, 'LICENSE'));
}
if (extractCleanupDir) {
  try { rmSync(extractCleanupDir, { recursive: true, force: true }); } catch {}
}
if (!stagedVersion) {
  const probe = spawnSync(nodeTarget, ['-v'], { encoding: 'utf-8' });
  stagedVersion = (probe.stdout || '').trim();
}

const sizeMb = (readFileSync(nodeTarget).length / 1024 / 1024).toFixed(1);
console.log(`[node-runtime] staged standalone Node.js ${stagedVersion} (${sizeMb} MB) into runtime/node/${process.platform}-${process.arch}`);
console.log(`[node-runtime] staged ${names.length} packages into packages/desktop-shell/runtime/lib/node_modules`);
