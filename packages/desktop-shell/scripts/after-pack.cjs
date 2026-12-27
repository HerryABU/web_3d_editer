'use strict';

/**
 * electron-builder afterPack 钩子（非 Windows 目标关键）：
 * 确保安装包内嵌的独立 Node 运行时、esbuild 原生可执行文件与原生 .node 插件在 .app / AppDir / unpacked 目录中具备可执行权限（0755），
 * 防止 zip / tar.gz 解包或安装后因权限位丢失导致「内置 Node / Vite 无法启动」。
 */
const fs = require('node:fs');
const path = require('node:path');

async function afterPack(context) {
  const platform = context.electronPlatformName;
  if (platform === 'win32') return;

  const outDir = context.appOutDir;
  let resourcesDir = path.join(outDir, 'resources');
  if (platform === 'darwin') {
    const entries = fs.readdirSync(outDir);
    const appBundle = entries.find((name) => name.endsWith('.app'));
    if (appBundle) resourcesDir = path.join(outDir, appBundle, 'Contents', 'Resources');
  }

  const chmodSafe = (filePath) => {
    try {
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) fs.chmodSync(filePath, 0o755);
    } catch { /* 尽力修正权限，不中断打包 */ }
  };

  const runtimeDir = path.join(resourcesDir, 'runtime');
  const nodeRoot = path.join(runtimeDir, 'node');
  if (fs.existsSync(nodeRoot)) {
    for (const entry of fs.readdirSync(nodeRoot)) {
      chmodSafe(path.join(nodeRoot, entry, 'node'));
      chmodSafe(path.join(nodeRoot, entry, 'node.exe'));
    }
  }
  const esbuildRoot = path.join(runtimeDir, 'lib', 'node_modules', '@esbuild');
  if (fs.existsSync(esbuildRoot)) {
    for (const pkg of fs.readdirSync(esbuildRoot)) {
      chmodSafe(path.join(esbuildRoot, pkg, 'bin', 'esbuild'));
    }
  }
  const nativeDir = path.join(resourcesDir, 'native');
  if (fs.existsSync(nativeDir)) {
    for (const platDir of fs.readdirSync(nativeDir)) {
      const dirPath = path.join(nativeDir, platDir);
      if (!fs.statSync(dirPath).isDirectory()) continue;
      for (const file of fs.readdirSync(dirPath)) {
        if (file.endsWith('.node')) chmodSafe(path.join(dirPath, file));
      }
    }
  }
  console.log(`[after-pack] verified executable permissions under ${runtimeDir}`);
}

module.exports = afterPack;
module.exports.afterPack = afterPack;
module.exports.default = afterPack;
