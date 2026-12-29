import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankProject, createBlock, defaultBlockFrame, WIDGET_CATALOG, type TextBlock, type WidgetBlock } from '@web3d/project-model';
import { publishHtml, renderBlockHtml } from '../../src/index.ts';

test('内置 HTML/JS/CSS 组件目录完整，创建块自带画布坐标与默认值', () => {
  assert.equal(WIDGET_CATALOG.length, 12);
  for (const entry of WIDGET_CATALOG) {
    const block = createBlock(entry.type, 'b_test') as TextBlock;
    assert.equal(block.type, entry.type);
    const frame = defaultBlockFrame(entry.type);
    assert.ok(frame.w > 0 && frame.h > 0 && frame.x >= 0 && frame.y >= 0, `${entry.type} 缺少默认坐标`);
    assert.equal(typeof (block as WidgetBlock).label, 'string');
    assert.equal(Array.isArray((block as WidgetBlock).items), true);
    const html = renderBlockHtml(block, { mode: 1, progress: 75 });
    assert.ok(html.includes('blk-widget'), `${entry.type} 未渲染组件样式`);
    assert.ok(html.includes(`data-widget="${entry.type}"`), `${entry.type} 缺少 data-widget 标记`);
  }
});

test('发布 HTML 内置组件带完整语义标记、CSS 与交互 JS 且变量可联动', () => {
  const base = createBlankProject({ name: '组件演示' });
  const widgets: TextBlock[] = WIDGET_CATALOG.map((entry, index) => ({
    ...(createBlock(entry.type, `b_${index}`) as WidgetBlock),
    src: entry.type === 'image' ? 'data:image/png;base64,iVBORw0KGgo=' : undefined,
  }));
  const project = {
    ...base,
    variables: { mode: 1, progress: 80 },
    pages: [{ ...base.pages[0], blocks: widgets }],
  };
  const html = publishHtml(project, { includeGgbScripts: false }).files[0].content;
  assert.ok(html.includes('data-widget-action="dialog-open"'));
  assert.ok(html.includes('data-tab-index="0"'));
  assert.ok(html.includes('<details class="blk-acc-item">'));
  assert.ok(html.includes('<table class="blk-widget blk-table"'));
  assert.ok(html.includes('data-control-var="mode"'));
  assert.ok(html.includes('data-control-var="note"'));
  assert.ok(html.includes('data-widget-progress="progress"'));
  assert.ok(html.includes('checked'), '单选组按变量值回显选中状态');
  assert.ok(html.includes('src="data:image/png;base64,iVBORw0KGgo="'));
  assert.ok(html.includes('/* ===== built-in html widgets ===== */'));
  assert.ok(html.includes('dialog-open'));
  assert.ok(html.includes('data-tab-panel'));
  assert.ok(html.includes('web3d:variable-change'));
});

test('图片地址仅允许安全协议，阻止 javascript: 注入', () => {
  const widget = { ...(createBlock('image', 'b_img') as WidgetBlock), src: 'javascript:alert(1)' };
  assert.ok(!renderBlockHtml(widget).includes('javascript:'));
  assert.ok(renderBlockHtml(widget).includes('is-empty'));
});
