import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_CATALOG } from '@web3d/project-model';
import { INSERT_3D_ACTION, insertRibbonGroups } from '../src/layout/page-editor/ribbon/insert-groups.ts';

test('insert ribbon exposes a prominent 3D demo action separate from content groups', () => {
  assert.equal(INSERT_3D_ACTION.type, 'scene3d');
  assert.match(INSERT_3D_ACTION.label, /插入 3D 演示/);
  const groups = insertRibbonGroups();
  assert.deepEqual(groups.map((group) => group.id), ['text', 'controls', 'formula', 'components']);
  const types = groups.flatMap((group) => group.entries.map((entry) => entry.type));
  assert.ok(!types.includes('scene3d'), 'scene3d is rendered by the big 3D button, not the grid');
  assert.equal(new Set(types).size, types.length);
  const expected = BLOCK_CATALOG.map((entry) => entry.type).filter((type) => type !== 'scene3d');
  assert.deepEqual([...types].sort(), [...expected].sort());
  assert.ok(groups.every((group) => group.entries.length > 0 && group.title.length > 0));
});
