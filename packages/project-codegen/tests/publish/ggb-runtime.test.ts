import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createBlankProject, type ProjectScript } from '@web3d/project-model';
import { buildGgbRuntimeScript, hasGgbScripts, publishHtml } from '../../src/index.ts';

const scripts: ProjectScript[] = [
  {
    id: 's1', name: 'geogebra_javascript.js', origin: 'geogebra-global', language: 'javascript', event: 'load',
    code: 'function ggbOnInit() { ggbApplet.setValue("a", 7); }',
    executable: 'function ggbOnInit() { ggbApplet.setValue("a", 7); }',
  },
  {
    id: 's2', name: 'btn · 点击', origin: 'geogebra-script', language: 'geogebra-script', event: 'click', label: 'btn',
    code: 'SetValue[a, a + 1]',
    executable: 'ggbApplet.setValue("a", ggbApplet.getValue("a") + 1);',
  },
];

function projectWithScripts() {
  return {
    ...createBlankProject({ name: '脚本页面', mode: 'project', framework: 'react', engine: 'threejs' }),
    variables: { a: 2 },
    scripts,
  };
}

test('HTML 发布：includeGgbScripts 开启时单文件内联运行时与脚本，关闭时不附带', () => {
  const project = projectWithScripts();
  assert.equal(hasGgbScripts(project), 2);
  const withScripts = publishHtml(project, { includeGgbScripts: true });
  assert.equal(withScripts.ggbScripts, 2);
  const html = withScripts.files[0].content;
  assert.ok(html.includes('window.ggbApplet'));
  assert.ok(html.includes('window.web3dGgb.run('));
  assert.ok(html.includes('ggbOnInit'));
  assert.ok(html.includes('window.web3dGgb.on("click", "btn"'));

  const without = publishHtml(project);
  assert.equal(without.ggbScripts, 0);
  assert.ok(!without.files[0].content.includes('window.ggbApplet'));
});

test('HTML 发布：多文件把运行时写成 assets/ggb-runtime.js 并被页面引用', () => {
  const result = publishHtml(projectWithScripts(), { format: 'multi-file', includeGgbScripts: true });
  assert.equal(result.ggbScripts, 2);
  assert.ok(result.files.some((file) => file.path === 'assets/ggb-runtime.js' && file.content.includes('window.ggbApplet')));
  assert.ok(result.files[0].content.includes('assets/ggb-runtime.js'));
});

test('ggbApplet 运行时：变量读写、点击脚本与 ggbOnInit 在沙箱里实际生效', () => {
  const source = buildGgbRuntimeScript(projectWithScripts(), scripts);
  const listeners: Record<string, (event?: unknown) => void> = {};
  const sandbox: Record<string, unknown> = {
    window: {},
    document: { addEventListener: () => {} },
    console,
  };
  (sandbox.window as Record<string, unknown>).addEventListener = (type: string, fn: () => void) => {
    listeners[type] = fn;
  };
  vm.runInNewContext(source, sandbox);
  const win = sandbox.window as Record<string, any>;
  assert.equal(win.ggbApplet.getValue('a'), 2, '应读取项目变量初值');
  listeners['DOMContentLoaded']();
  assert.equal(win.ggbApplet.getValue('a'), 7, 'ggbOnInit 应设置变量 a');
  assert.equal(win.web3dGgb.errors.length, 0);
  win.web3dGgb.runClick('btn');
  assert.equal(win.ggbApplet.getValue('a'), 8, '点击脚本应让 a 自增');
  win.ggbApplet.setCoords('P', 1, 2, 3);
  assert.equal(JSON.stringify(win.ggbApplet.getCoords('P')), '[1,2,3]');
});

test('ggbApplet 运行时：脚本抛错只记录到 errors，不中断其它脚本', () => {
  const broken: ProjectScript[] = [
    { id: 's1', name: 'bad', origin: 'geogebra-global', language: 'javascript', event: 'load', code: 'throw new Error("boom")', executable: 'throw new Error("boom")' },
  ];
  const source = buildGgbRuntimeScript(createBlankProject({ name: 'x', mode: 'project', framework: 'react', engine: 'threejs' }), broken);
  let onLoad: (() => void) | undefined;
  const win: Record<string, any> = { addEventListener: (_type: string, fn: () => void) => { onLoad = fn; } };
  vm.runInNewContext(source, {
    window: win,
    document: { addEventListener: () => {} },
  });
  onLoad?.();
  assert.equal(win.web3dGgb.errors.length, 1);
  assert.ok(String(win.web3dGgb.errors[0]).includes('boom'));
});
