import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_CATALOG, createBlankProject, defaultBlockFrame, type BlockType, type TextBlock } from '@web3d/project-model';
import { publishHtml } from '../../src/index.ts';

test('控件块：下拉 / 输入 / 复选 / 滑块出现在目录，发布为真实可交互 HTML 并注入变量绑定脚本', () => {
  const types = BLOCK_CATALOG.map((item) => item.type);
  for (const type of ['button', 'dropdown', 'input', 'checkbox', 'slider'] as BlockType[]) assert.ok(types.includes(type));
  const base = createBlankProject({ name: '控件页' });
  const blocks: TextBlock[] = [
    { id: 'c1', type: 'dropdown', label: '方案', options: ['0', '1'], variable: 'option', frame: defaultBlockFrame('dropdown', 0) },
    { id: 'c2', type: 'input', label: '备注', placeholder: '输入', variable: 'note', frame: defaultBlockFrame('input', 1) },
    { id: 'c3', type: 'checkbox', label: '开关', variable: 'enabled', frame: defaultBlockFrame('checkbox', 2) },
    { id: 'c4', type: 'slider', label: '强度', variable: 'strength', min: 0, max: 10, step: 2, frame: defaultBlockFrame('slider', 3) },
  ];
  const project = { ...base, variables: { option: 1, enabled: 1, strength: 6 }, pages: [{ ...base.pages[0], blocks }] };
  const html = publishHtml(project).files[0].content;
  assert.ok(html.includes('<select data-control-var="option"'));
  assert.ok(html.includes('<option value="1" selected>1</option>'));
  assert.ok(html.includes('<input type="text" data-control-var="note"'));
  assert.ok(html.includes('<input type="checkbox" data-control-var="enabled" checked'));
  assert.ok(html.includes('<input type="range" data-control-var="strength" min="0" max="10" step="2" value="6"'));
  assert.ok(html.includes('web3d:variable-change'));
  assert.ok(html.includes('data-canvas="free"'));
});
