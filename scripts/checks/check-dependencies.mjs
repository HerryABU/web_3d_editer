import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const packagesDir = join(root, 'packages');

const forbidden = {
  'circuit-module': ['@web3d/editor-shell', '@web3d/codegen-core', '@web3d/codegen-templates', '@web3d/graph-model', '@web3d/preview-runtime', '@web3d/export-runtime', 'render-3d', 'three', '@babylonjs/core', 'playcanvas'],
  'graph-model': ['three', '@babylonjs/core', 'playcanvas', 'react', 'react-dom', 'algebrite', 'prettier'],
  'codegen-core': ['three', '@babylonjs/core', 'playcanvas', 'react', 'react-dom'],
  'export-runtime': ['algebrite', '@cortex-js/compute-engine', 'nerdamer', '@spice-ts/core', 'brownout'],
};

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(path);
  }
  return out;
}

const errors = [];
for (const name of readdirSync(packagesDir)) {
  const pkgDir = join(packagesDir, name);
  const manifestPath = join(pkgDir, 'package.json');
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const banned = forbidden[name] || [];
  const declared = { ...(manifest.dependencies || {}), ...(manifest.devDependencies || {}) };
  for (const dep of banned) {
    if (declared[dep]) errors.push(`${name}/package.json declares forbidden dependency: ${dep}`);
  }
  for (const file of walk(join(pkgDir, 'src'))) {
    const text = readFileSync(file, 'utf8');
    const rel = relative(root, file).replace(/\\/g, '/');
    for (const dep of banned) {
      const pattern = new RegExp(`(from\\s+['"]${dep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\/[^'"]*)?['"]|import\\(\\s*['"]${dep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`);
      if (pattern.test(text)) errors.push(`${rel} imports forbidden module: ${dep}`);
    }
  }
}

if (errors.length) {
  console.error('DEPENDENCY CHECK FAILED:');
  for (const e of errors) console.error('  ' + e);
  process.exit(1);
}
console.log('Dependency direction check passed (circuit isolation, pure core, no symbol runtime in export)');
