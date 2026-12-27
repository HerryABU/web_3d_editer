// 构建原生扩展（Rust / C++），产物放到 packages/native-bridge/native/<platform>-<arch>/。
// 用法：node scripts/native/build-native.mjs [--only rust|cpp] [--debug]
// 设计约定：工具链缺失（例如 rustc 仍在安装）时该层标记为 skipped 并继续，不阻塞其他层；
// 编译命令真正失败时返回退出码 1。
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const nativeRoot = join(root, 'native');
const targetPlatform = process.platform;
const targetArch = process.arch;
const outDir = join(root, 'packages', 'native-bridge', 'native', `${targetPlatform}-${targetArch}`);

function parseArgs(argv) {
  let only = 'all';
  let debug = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--only' && argv[i + 1]) {
      only = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--only=')) {
      only = arg.slice('--only='.length);
    } else if (arg === '--debug') {
      debug = true;
    }
  }
  if (!['all', 'rust', 'cpp'].includes(only)) {
    console.error(`[native] 未知的 --only 值：${only}（可选 rust / cpp）`);
    process.exit(2);
  }
  return { only, debug };
}

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    shell: false,
    ...options,
  });
}

function tail(text, lines = 12) {
  return (text || '').trim().split(/\r?\n/).slice(-lines).join('\n');
}

function findCargoBin(name) {
  const exe = targetPlatform === 'win32' ? `${name}.exe` : name;
  const candidate = join(homedir(), '.cargo', 'bin', exe);
  return existsSync(candidate) ? candidate : name;
}

function rustArtifact(profile) {
  const dir = join(nativeRoot, 'rust-core', 'target', profile);
  const name = {
    win32: 'web3d_rust_core.dll',
    darwin: 'libweb3d_rust_core.dylib',
    linux: 'libweb3d_rust_core.so',
  }[targetPlatform];
  return name ? join(dir, name) : null;
}

function buildRust(debug) {
  const cargo = findCargoBin('cargo');
  const rustc = findCargoBin('rustc');
  const probe = run(rustc, ['--version']);
  if (probe.error || probe.status !== 0) {
    const detail = probe.error ? probe.error.message : tail(probe.stderr || probe.stdout, 3);
    return { status: 'skipped', detail: `Rust 工具链未就绪（rustc 不可用）：${detail}` };
  }
  console.log(`[native] rustc: ${(probe.stdout || '').trim()}`);
  const args = ['build', '--manifest-path', join(nativeRoot, 'rust-core', 'Cargo.toml')];
  if (!debug) args.push('--release');
  const result = run(cargo, args, { cwd: join(nativeRoot, 'rust-core') });
  if (result.error || result.status !== 0) {
    return { status: 'failed', detail: `cargo build 失败：\n${tail(result.stderr || result.stdout || (result.error && result.error.message))}` };
  }
  const artifact = rustArtifact(debug ? 'debug' : 'release');
  if (!artifact || !existsSync(artifact)) {
    return { status: 'failed', detail: `cargo 构建完成但未找到产物：${artifact}` };
  }
  mkdirSync(outDir, { recursive: true });
  const output = join(outDir, 'rust-core.node');
  copyFileSync(artifact, output);
  return { status: 'built', detail: output };
}

function findPython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  for (const candidate of ['python', 'python3']) {
    const probe = run(candidate, ['--version']);
    if (!probe.error && probe.status === 0) return candidate;
  }
  return null;
}

function findNodeHeaders() {
  if (process.env.npm_config_nodedir && existsSync(join(process.env.npm_config_nodedir, 'include', 'node', 'node_api.h'))) {
    return process.env.npm_config_nodedir;
  }
  const cacheRoots = targetPlatform === 'win32'
    ? [join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'node-gyp', 'Cache')]
    : [join(homedir(), '.cache', 'node-gyp'), join(homedir(), '.node-gyp')];
  const currentMajor = process.versions.node.split('.')[0];
  const fallback = [];
  for (const cacheRoot of cacheRoots) {
    if (!existsSync(cacheRoot)) continue;
    for (const entry of readdirSync(cacheRoot)) {
      const dir = join(cacheRoot, entry);
      if (!existsSync(join(dir, 'include', 'node', 'node_api.h'))) continue;
      if (entry.split('.')[0] === currentMajor) return dir;
      fallback.push(dir);
    }
  }
  return fallback[0] || null;
}

/**
 * node-gyp 在显式 --nodedir 时期待 <nodedir>/Release/node.lib，而本机下载缓存放在 <nodedir>/<arch>/node.lib。
 * 在 native/.cache 里生成一个只读组装目录（include 用 junction 链接，Release/node.lib 拷贝一份）。
 */
function stageNodeHeaders(headers) {
  if (existsSync(join(headers, 'Release', 'node.lib'))) return headers;
  const archLib = join(headers, targetArch, 'node.lib');
  if (!existsSync(archLib)) return null;
  const staging = join(nativeRoot, '.cache', 'nodedir');
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(join(staging, 'Release'), { recursive: true });
  symlinkSync(join(headers, 'include'), join(staging, 'include'), targetPlatform === 'win32' ? 'junction' : 'dir');
  copyFileSync(archLib, join(staging, 'Release', 'node.lib'));
  return staging;
}

function buildCpp(debug) {
  const nodeGyp = join(root, 'node_modules', 'node-gyp', 'bin', 'node-gyp.js');
  if (!existsSync(nodeGyp)) {
    return { status: 'skipped', detail: `未找到 node-gyp：${nodeGyp}（先在该平台执行 npm install）` };
  }
  const cachedHeaders = findNodeHeaders();
  const headers = cachedHeaders ? stageNodeHeaders(cachedHeaders) : null;
  const python = findPython();
  if (!python) {
    return { status: 'skipped', detail: '未找到 Python（node-gyp 需要 Python 3）' };
  }
  const projectDir = join(nativeRoot, 'cpp-render');
  const args = [nodeGyp, 'rebuild', debug ? '--debug' : '--release'];
  if (headers) {
    args.push(`--nodedir=${headers}`);
    console.log(`[native] node-gyp rebuild (${debug ? 'debug' : 'release'}, local headers: ${headers})`);
  } else {
    // 干净 CI runner 或新机器没有本地 node-gyp 头文件缓存时，交给 node-gyp 自动下载匹配当前 Node 版本的头文件与 node.lib
    console.log(`[native] node-gyp rebuild (${debug ? 'debug' : 'release'}, auto-download Node ${process.versions.node} headers)`);
  }
  const result = run(process.execPath, args, {
    cwd: projectDir,
    env: { ...process.env, PYTHON: python },
  });
  if (result.error || result.status !== 0) {
    return { status: 'failed', detail: `node-gyp 构建失败：\n${tail(result.stderr || result.stdout || (result.error && result.error.message), 20)}` };
  }
  const artifact = join(projectDir, 'build', debug ? 'Debug' : 'Release', 'cpp_render.node');
  if (!existsSync(artifact)) {
    return { status: 'failed', detail: `node-gyp 构建完成但未找到产物：${artifact}` };
  }
  mkdirSync(outDir, { recursive: true });
  const output = join(outDir, 'cpp-render.node');
  copyFileSync(artifact, output);
  return { status: 'built', detail: output };
}

const { only, debug } = parseArgs(process.argv.slice(2));
if (process.argv.includes('--clean')) {
  rmSync(join(nativeRoot, 'cpp-render', 'build'), { recursive: true, force: true });
  rmSync(join(nativeRoot, 'rust-core', 'target'), { recursive: true, force: true });
  console.log('[native] 已清理构建目录');
  process.exit(0);
}

const jobs = [];
if (only === 'all' || only === 'rust') jobs.push(['rust', buildRust]);
if (only === 'all' || only === 'cpp') jobs.push(['cpp', buildCpp]);

const results = jobs.map(([name, fn]) => [name, fn(debug)]);
const isCI = Boolean(process.env.CI && process.env.CI !== 'false' && process.env.CI !== '0');
let failed = false;
for (const [name, result] of results) {
  // CI 环境下单元测试强依赖原生内核，任何一层被 skipped 都必须在构建阶段立即报错，不能拖到测试阶段才失败
  if (result.status === 'failed' || (isCI && result.status === 'skipped')) failed = true;
  console.log(`[native] ${name}: ${result.status} — ${result.detail}`);
}
process.exit(failed ? 1 : 0);
