import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMenuTemplate, type MenuSpec } from '../src/main/menu.ts';

function flatten(items: MenuSpec[]): MenuSpec[] {
  return items.flatMap((item) => [item, ...(item.submenu ? flatten(item.submenu) : [])]);
}

test('Windows/Linux menu has File, Edit, View and Help menus with Chinese labels and native roles', () => {
  const template = buildMenuTemplate({ platform: 'win32', onAction: () => {} });
  assert.deepEqual(template.map((menu) => menu.label), ['文件(&F)', '编辑(&E)', '视图(&V)', '帮助(&H)']);
  const roles = flatten(template).map((item) => item.role).filter(Boolean);
  for (const role of ['quit', 'undo', 'redo', 'copy', 'paste', 'reload', 'forceReload', 'toggleDevTools', 'togglefullscreen', 'zoomIn', 'zoomOut']) {
    assert.ok(roles.includes(role), `missing role ${role}`);
  }
});

test('macOS menu adds the application menu first', () => {
  const template = buildMenuTemplate({ platform: 'darwin', appName: 'Web3D Studio', onAction: () => {} });
  assert.equal(template[0].label, 'Web3D Studio');
  assert.ok(flatten(template[0].submenu || []).some((item) => item.role === 'about'));
  assert.equal(template.length, 5);
});

test('menu action callbacks report about from the help menu', () => {
  const actions: string[] = [];
  const template = buildMenuTemplate({
    platform: 'win32',
    onAction: (action) => actions.push(action),
  });
  const help = template.find((menu) => menu.label === '帮助(&H)');
  assert.ok(help && help.submenu && help.submenu[0].click);
  help?.submenu?.[0].click?.();
  assert.deepEqual(actions, ['about']);
});
