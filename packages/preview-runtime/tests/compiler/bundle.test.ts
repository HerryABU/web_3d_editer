import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleVirtualFiles } from '../../src/index.ts';

const files = [
  {
    path: 'src/main.ts',
    content: `import * as THREE from 'three';
import { add } from './util';
import { label } from './nested';
import type { Config } from './types';
const config: Config = { base: 2 };
console.log(label, add(config.base, 3), THREE);
`,
  },
  { path: 'src/util.ts', content: 'export function add(a: number, b: number): number { return a + b; }\n' },
  { path: 'src/nested/index.ts', content: "export const label = 'nested-index';\n" },
  { path: 'src/types.ts', content: 'export interface Config { base: number; }\n' },
];

test('bundles virtual TypeScript files with relative imports and keeps bare modules external', async () => {
  const result = await bundleVirtualFiles(files, 'src/main.ts');
  assert.match(result.js, /function add\(a, b\)/);
  assert.match(result.js, /nested-index/);
  assert.match(result.js, /from "three"/);
  assert.doesNotMatch(result.js, /from ['"]\.\//);
  assert.doesNotMatch(result.js, /:\s*Config/);
  assert.ok(result.size > 100);
  assert.deepEqual(result.inputs, ['src/main.ts', 'src/util.ts', 'src/nested/index.ts', 'src/types.ts']);
});

test('resolves parent-directory imports from nested runtime files', async () => {
  const result = await bundleVirtualFiles([
    { path: 'src/content.ts', content: "export const PAGES = [{ id: 'p1' }];\n" },
    {
      path: 'src/game/runtime.ts',
      content: "import { PAGES } from '../content';\nexport function count(): number { return PAGES.length; }\nconsole.log(count());\n",
    },
  ], 'src/game/runtime.ts');
  assert.match(result.js, /PAGES = \[/);
  assert.match(result.js, /console\.log\(count\(\)\)/);
  assert.deepEqual(result.inputs, ['src/game/runtime.ts', 'src/content.ts']);
});

test('reports missing relative imports with importer and specifier', async () => {
  await assert.rejects(
    () => bundleVirtualFiles([
      { path: 'src/main.ts', content: "import { x } from './missing';\nconsole.log(x);\n" },
    ], 'src/main.ts'),
    /Cannot resolve '\.\/missing' from 'src\/main\.ts'/,
  );
  await assert.rejects(() => bundleVirtualFiles(files, 'src/absent.ts'), /Bundle entry not found: src\/absent\.ts/);
});
