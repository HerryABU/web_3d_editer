import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const desktopDir = resolve(root, 'packages/desktop-shell');
const editorDir = resolve(root, 'packages/editor-shell');
const devMode = process.argv.includes('--dev');
const devUrl = process.env.WEB3D_DEV_SERVER_URL || 'http://127.0.0.1:5173';
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runSync(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

/** 某些 IDE（如 WorkBuddy 自身基于 Electron）会注入 ELECTRON_RUN_AS_NODE，必须剔除后才能真正启动桌面窗口。 */
function desktopEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

async function waitForServer(url, attempts = 80) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url, { method: 'GET' });
      if (response.ok) return true;
    } catch {
      // dev server not ready yet
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
  }
  return false;
}

async function main() {
  // 桌面壳主进程 / preload 体积很小，每次启动前重新打包一次，保证与源码同步。
  runSync(process.execPath, [resolve(root, 'scripts/build/build-desktop.mjs')]);

  if (devMode) {
    if (!existsSync(resolve(editorDir, 'public/vendor/three.mjs'))) runSync(npmBin, ['run', 'build:vendor']);
  } else {
    const builtIndex = resolve(editorDir, 'dist/index.html');
    const builtVendor = resolve(editorDir, 'dist/vendor/three.mjs');
    if (!existsSync(builtIndex) || !existsSync(builtVendor)) {
      console.log('[desktop] editor dist is missing, building vendor + editor-shell ...');
      runSync(npmBin, ['run', 'build:vendor']);
      runSync(npmBin, ['run', 'build', '-w', '@web3d/editor-shell']);
    }
  }

  const requireFromDesktop = createRequire(resolve(desktopDir, 'package.json'));
  let electronBinary;
  try {
    electronBinary = requireFromDesktop('electron');
  } catch {
    console.error('[desktop] electron is not installed for packages/desktop-shell. Run `npm install` first.');
    process.exit(1);
  }
  const mainEntry = resolve(desktopDir, 'dist/main.cjs');
  const env = desktopEnv();
  let devServer = null;

  if (devMode) {
    console.log(`[desktop] starting vite dev server for ${devUrl} ...`);
    devServer = spawn(npmBin, ['run', 'dev', '-w', '@web3d/editor-shell'], {
      cwd: root,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: desktopEnv(),
    });
    const ready = await waitForServer(devUrl);
    if (!ready) {
      console.error('[desktop] dev server did not become ready in time');
      devServer.kill();
      process.exit(1);
    }
    env.WEB3D_DEV_SERVER_URL = devUrl;
  }

  console.log(`[desktop] launching Electron (${devMode ? 'dev server' : 'built editor'}) ...`);
  const child = spawn(electronBinary, [mainEntry], { cwd: desktopDir, stdio: 'inherit', env });
  child.on('exit', (code) => {
    if (devServer && !devServer.killed) devServer.kill();
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
