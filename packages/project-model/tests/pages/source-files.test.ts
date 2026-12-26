import test from 'node:test';
import assert from 'node:assert/strict';
import { coerceProject, createBlankProject, createBlock } from '../../src/index.ts';

test('原始源码与控件块在项目文档中保留并清洗', () => {
  const base = createBlankProject({ name: '源码项目' });
  const raw = {
    ...base,
    sourceFiles: [
      { path: 'src/App.jsx', content: 'export default () => null;' },
      { path: '../evil.js', content: 'bad' },
    ],
    pages: [{
      ...base.pages[0],
      blocks: [{ id: 'b1', type: 'slider', label: '强度', variable: 'x', min: 0, max: 10 }, createBlock('dropdown', 'b2')],
    }],
  };
  const coerced = coerceProject(raw)!;
  assert.deepEqual(coerced.sourceFiles, [{ path: 'src/App.jsx', content: 'export default () => null;' }]);
  assert.equal(coerced.pages[0].blocks[0].type, 'slider');
  assert.equal(coerced.pages[0].blocks[1].type, 'dropdown');
});
