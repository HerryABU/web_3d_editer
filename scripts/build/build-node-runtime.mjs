// 构建内嵌 Node.js + Vite 运行时（打包进桌面壳 resources/runtime）。
// 用法：node scripts/build/build-node-runtime.mjs
// 仅复制 Vite / React / Vue 编译链所需的依赖闭包，避免把整个仓库 node_modules 打进安装包。
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sourceModules = join(root, 'node_modules');
const runtimeDir = join(root, 'packages', 'desktop-shell', 'runtime');
const targetModules = join(runtimeDir, 'modules');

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
rmSync(targetModules, { recursive: true, force: true });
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
console.log(`[node-runtime] staged ${names.length} packages into packages/desktop-shell/runtime/modules`);
