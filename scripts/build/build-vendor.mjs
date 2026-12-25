import { build } from 'esbuild';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'packages', 'editor-shell', 'public', 'vendor');
mkdirSync(outDir, { recursive: true });

const entries = {
  'three.mjs': "export * from 'three';\nexport { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';\n",
  'babylon.mjs': "export * from '@babylonjs/core';\n",
  'havok.mjs': "import HavokPhysics from '@babylonjs/havok';\nexport default HavokPhysics;\n",
  'rapier.mjs': "import RAPIER from '@dimforge/rapier3d-compat';\nexport default RAPIER;\n",
  'playcanvas.mjs': "export * from 'playcanvas';\n",
};

for (const [name, contents] of Object.entries(entries)) {
  await build({
    stdin: { contents, resolveDir: root, sourcefile: name, loader: 'js' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    outfile: join(outDir, name),
    logLevel: 'warning',
  });
  console.log(`vendor: ${name} (${(statSync(join(outDir, name)).size / 1024 / 1024).toFixed(2)} MB)`);
}

const copies = [
  [join(root, 'node_modules', 'esbuild-wasm', 'esbuild.wasm'), join(outDir, 'esbuild.wasm')],
  [join(root, 'node_modules', '@babylonjs', 'havok', 'lib', 'esm', 'HavokPhysics.wasm'), join(outDir, 'havok.wasm')],
];
for (const [from, to] of copies) {
  copyFileSync(from, to);
  console.log(`vendor: ${to.split(/[\\/]/).pop()}`);
}
