import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkgDir = resolve(root, 'packages/desktop-shell');
const distDir = resolve(pkgDir, 'dist');

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  logLevel: 'info',
  sourcemap: false,
};

await build({
  ...common,
  entryPoints: [resolve(pkgDir, 'src/main/main.ts')],
  outfile: resolve(distDir, 'main.cjs'),
});

await build({
  ...common,
  entryPoints: [resolve(pkgDir, 'src/preload/preload.ts')],
  outfile: resolve(distDir, 'preload.cjs'),
});

for (const name of ['main.cjs', 'preload.cjs']) {
  const file = resolve(distDir, name);
  if (!existsSync(file)) {
    console.error(`desktop build missing output: ${file}`);
    process.exit(1);
  }
}
console.log('desktop shell built: dist/main.cjs + dist/preload.cjs');
