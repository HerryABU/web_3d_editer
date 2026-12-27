#!/usr/bin/env node
/**
 * 可复现构建 Rust 与 C++ 的 WASM 内核二进制（供「服务器模式 · 用户处理模式」使用）：
 * - Rust: cargo build --release --target wasm32-unknown-unknown（纯 C ABI，无 wasm-bindgen）
 * - C++:  emcc -O3 -std=c++17 -fno-exceptions -s STANDALONE_WASM（codegen.cc + ast_patch.cc + wasm_exports.cc）
 * 输出目录：packages/native-bridge/native/wasm/{rust-core.wasm, cpp-render.wasm}
 * 安装包通过 electron-builder extraResources 的 native 目录自动携带这两个文件，实现「一个安装包三种模式」。
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rustDir = join(root, 'native', 'rust-core');
const outDir = join(root, 'packages', 'native-bridge', 'native', 'wasm');
mkdirSync(outDir, { recursive: true });

function run(label, cmd, args, env = {}) {
  console.log(`[wasm-build] ${label}`);
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (res.status !== 0) {
    console.error(`[wasm-build] failed: ${label} (exit ${res.status})`);
    process.exit(res.status || 1);
  }
}

// ---------- 1. Rust wasm32 target 与编译 ----------
const cargoBin = process.env.CARGO || (existsSync(join(homedir(), '.cargo/bin/cargo.exe')) ? join(homedir(), '.cargo/bin/cargo.exe') : 'cargo');
const rustupBin = process.env.RUSTUP || (existsSync(join(homedir(), '.cargo/bin/rustup.exe')) ? join(homedir(), '.cargo/bin/rustup.exe') : 'rustup');

const targetCheck = spawnSync(rustupBin, ['target', 'list', '--installed'], { encoding: 'utf8' });
if (!(targetCheck.stdout || '').includes('wasm32-unknown-unknown')) {
  // 默认官方源较慢时可用 RUSTUP_DIST_SERVER=https://rsproxy.cn 覆盖
  run('install rustup target wasm32-unknown-unknown', rustupBin, ['target', 'add', 'wasm32-unknown-unknown'], {
    RUSTUP_DIST_SERVER: process.env.RUSTUP_DIST_SERVER || 'https://rsproxy.cn',
  });
}
run('cargo build rust-core (wasm32)', cargoBin, ['build', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', join(rustDir, 'Cargo.toml')], {
  CARGO_PROFILE_RELEASE_STRIP: 'symbols',
  CARGO_PROFILE_RELEASE_LTO: 'true',
});
const rustWasmSrc = join(rustDir, 'target/wasm32-unknown-unknown/release/web3d_rust_core.wasm');
if (!existsSync(rustWasmSrc)) throw new Error(`未找到编译产物 ${rustWasmSrc}`);
copyFileSync(rustWasmSrc, join(outDir, 'rust-core.wasm'));

// ---------- 2. Emscripten 编译 C++ WASM ----------
function findEmsdkRoot() {
  const candidates = [
    process.env.EMSDK_DIR,
    process.env.EMSDK,
    join(process.env.TEMP || '/tmp', 'emsdk-web3d'),
    join(homedir(), 'emsdk'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(join(dir, 'upstream/emscripten/emcc.py')) && existsSync(join(dir, '.emscripten'))) return resolve(dir);
  }
  return null;
}

const emsdkRoot = findEmsdkRoot();
if (!emsdkRoot) {
  console.error('[wasm-build] 未找到已安装并 activate 的 emsdk。请执行：git clone --depth 1 https://github.com/emscripten-core/emsdk.git 后运行 emsdk install 3.1.74 && emsdk activate 3.1.74，并设置 EMSDK_DIR 环境变量。');
  process.exit(2);
}
const pythonExe = process.platform === 'win32'
  ? (existsSync(join(emsdkRoot, 'python/3.13.3_64bit/python.exe')) ? join(emsdkRoot, 'python/3.13.3_64bit/python.exe') : 'python')
  : 'python3';
const emccPy = join(emsdkRoot, 'upstream/emscripten/emcc.py');
const pathPrefix = [join(emsdkRoot, 'upstream/bin'), join(emsdkRoot, 'upstream/emscripten')].join(delimiter);

run('emcc build cpp-render (STANDALONE_WASM)', pythonExe, [
  emccPy, '-O3', '-std=c++17', '-fno-exceptions', '-fno-rtti',
  join(root, 'native/cpp-render/src/codegen.cc'),
  join(root, 'native/cpp-render/src/ast_patch.cc'),
  join(root, 'native/cpp-render/src/wasm_exports.cc'),
  '--no-entry', '-s', 'STANDALONE_WASM', '-s', 'ALLOW_MEMORY_GROWTH=1',
  '-s', 'INITIAL_MEMORY=33554432', '-s', 'MAXIMUM_MEMORY=1073741824',
  '-s', `EXPORTED_FUNCTIONS=['_cpp_wasm_abi','_cpp_alloc','_cpp_free','_cpp_out_ptr','_cpp_emit_html_ast','_cpp_emit_tokens','_cpp_apply_patches','_cpp_html_tag_scan']`,
  '-o', join(outDir, 'cpp-render.wasm'),
], {
  EM_CONFIG: join(emsdkRoot, '.emscripten'),
  PATH: `${pathPrefix}${delimiter}${process.env.PATH || ''}`,
});

console.log(`[wasm-build] OK -> ${join(outDir, 'rust-core.wasm')} and cpp-render.wasm`);
