'use strict';

/**
 * 由安装包内置的独立 node.exe 执行的 Vite 构建子进程脚本（非 Electron、非 WASM）。
 * 用法：node.exe vite-worker.cjs <payload.json>
 * payload: { runtimeRoot, root, distDir, framework, pluginName, alias, resultPath }
 */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function resolveModuleEntry(runtimeRoot, name) {
  const packageDir = path.join(runtimeRoot, 'lib', 'node_modules', name);
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf-8'));
  const dot = manifest.exports && typeof manifest.exports === 'object' ? manifest.exports['.'] : undefined;
  const entry = typeof dot === 'string' ? dot
    : (dot && typeof dot === 'object' ? (dot.import || dot.default || dot.require) : undefined)
      || manifest.module || manifest.main || 'index.js';
  return path.join(packageDir, String(entry));
}

async function main() {
  const payloadPath = process.argv[2];
  if (!payloadPath) throw new Error('缺少 payload 文件路径参数');
  const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf-8'));
  const { runtimeRoot, root, distDir, pluginName, alias, resultPath } = payload;

  const nodeInfo = {
    execPath: process.execPath,
    version: process.version,
    standalone: !process.versions.electron,
    pid: process.pid,
  };

  try {
    const viteEntry = resolveModuleEntry(runtimeRoot, 'vite');
    const vite = await import(pathToFileURL(viteEntry).href);
    const pluginMod = await import(pathToFileURL(resolveModuleEntry(runtimeRoot, pluginName)).href);
    const pluginFactory = pluginMod.default || pluginMod;
    if (typeof pluginFactory !== 'function') throw new Error(`插件导出不是函数: ${pluginName}`);
    nodeInfo.viteVersion = vite.version || '';

    await vite.build({
      root,
      configFile: false,
      logLevel: 'error',
      plugins: [pluginFactory()],
      resolve: { alias: alias || {} },
      build: {
        outDir: distDir,
        emptyOutDir: true,
        minify: false,
        commonjsOptions: { include: [/lib\/node_modules/, /node_modules/] },
        rollupOptions: { input: path.join(root, 'index.html') },
      },
    });
    fs.writeFileSync(resultPath, JSON.stringify({ ok: true, nodeInfo }), 'utf-8');
  } catch (error) {
    const message = error && error.stack ? String(error.stack) : String(error);
    fs.writeFileSync(resultPath, JSON.stringify({ ok: false, error: message, nodeInfo }), 'utf-8');
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
