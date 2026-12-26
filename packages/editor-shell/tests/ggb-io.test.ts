import assert from 'node:assert/strict';
import test from 'node:test';
import { buildZipArchive, exportGgb, readZipEntries } from '@web3d/ggb-format';
import { addTextBlock, createBlankProject, withPages, type ProjectDocument } from '@web3d/project-model';
import { addEntity, defaultComponent, setComponent } from '@web3d/scene-model';
import { ggbExportFilename, isGgbBytes, isGgbFileName, loadGgbProject, planGgbExport } from '../src/app/ggb-io.ts';

function sphereProject(): ProjectDocument {
  const base = createBlankProject({ mode: 'project', name: '球体往返' });
  const withText = withPages(base, addTextBlock(base.pages, base.pages[0].id, 'textbox', null, { title: '说明', text: '来自编辑器' }).pages);
  const emptyScene = { ...withText.scene, rootIds: [], entities: {} };
  const added = addEntity(emptyScene, { id: 'e_ball', name: '小球', components: ['mesh', 'material'] });
  let scene = setComponent(added.scene, added.id, 'transform', { position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1] });
  scene = setComponent(scene, added.id, 'mesh', { ...defaultComponent('mesh'), shape: 'sphere', radius: 1.5 });
  return { ...withText, scene, variables: { speed: 4 } };
}

test('ggb-io：文件类型与导出文件名', () => {
  assert.equal(isGgbFileName('cube.ggb'), true);
  assert.equal(isGgbFileName('CUBE.GGB'), true);
  assert.equal(isGgbFileName('project.web3d.json'), false);
  assert.equal(isGgbBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04])), true);
  assert.equal(isGgbBytes(new Uint8Array([0x7b])), false);
  assert.equal(ggbExportFilename({ ...sphereProject(), name: 'a/b:c*?' }), 'a_b_c_.ggb');
  assert.equal(ggbExportFilename({ ...sphereProject(), name: '   ' }), 'web3d-scene.ggb');
});

test('ggb-io：导出 .ggb 字节并重新导入为项目', async () => {
  const project = sphereProject();
  const saved = await planGgbExport(project, { date: '2026-12-26' });
  assert.equal(saved.filename, '球体往返.ggb');
  assert.equal(isGgbBytes(saved.bytes), true);
  assert.match(saved.message, /已导出 GeoGebra 文件 球体往返\.ggb/);
  assert.match(saved.message, /球体 1/);
  assert.match(saved.message, /变量 1/);
  assert.equal(saved.warnings.length, 0);

  const entries = await readZipEntries(saved.bytes);
  assert.ok(entries.has('geogebra.xml'));
  const xml = new TextDecoder().decode(entries.get('geogebra.xml'));
  assert.ok(xml.includes('<command name="Sphere">'));
  assert.ok(xml.includes('label="speed"'));

  const loaded = await loadGgbProject(saved.bytes);
  assert.equal(loaded.project.name, '球体往返');
  assert.match(loaded.message, /已导入 GeoGebra 构造「球体往返」/);
  assert.match(loaded.message, /共 \d+ 个对象/);
  assert.equal(loaded.project.variables?.speed, 4);
  const spheres = Object.values(loaded.project.scene.entities).filter((entity) => entity.components.mesh?.shape === 'sphere' && (entity.components.mesh?.radius ?? 0) > 0.1);
  assert.equal(spheres.length, 1);
  assert.deepEqual(spheres[0].components.transform?.position, [1, 2, 3]);
  assert.equal(spheres[0].components.mesh?.radius, 1.5);
  assert.ok(loaded.project.pages[0].blocks.some((block) => block.type === 'textbox' && block.text.includes('来自编辑器')));
});

test('ggb-io：导入尊重当前引擎 / 框架，非法字节抛出错误', async () => {
  const saved = await planGgbExport(sphereProject(), { date: '2026-12-26' });
  const loaded = await loadGgbProject(saved.bytes, { engine: 'babylonjs', framework: 'vue' });
  assert.equal(loaded.project.scene.engine, 'babylonjs');
  assert.equal(loaded.project.framework, 'vue');
  await assert.rejects(() => loadGgbProject(new Uint8Array([1, 2, 3, 4])), /不是有效的 \.ggb/);
  const zipWithoutXml = await buildZipArchive([{ path: 'readme.txt', data: 'x' }]);
  await assert.rejects(() => loadGgbProject(zipWithoutXml), /缺少 geogebra\.xml/);
  // 导出工具本身也能被外部直接调用（与 planGgbExport 使用同一条打包管线）
  const direct = await exportGgb(sphereProject(), { date: '2026-12-26' });
  assert.equal(direct.stats.spheres, 1);
});

test('桌面桥：走原生流水线并保留 scripts 与诊断信息', async () => {
  const bytes = new TextEncoder().encode('PK\x03\x04fake');
  const project = {
    ...createBlankProject({ name: '原生导入', mode: 'project', framework: 'react', engine: 'threejs' }),
    scripts: [{
      id: 's1', name: 'btn · 点击', origin: 'geogebra-script' as const, language: 'geogebra-script' as const,
      event: 'click' as const, label: 'btn', code: 'SetValue[a, 1]', executable: 'ggbApplet.setValue("a", 1);',
    }],
  };
  const bridge = {
    isDesktop: true as const,
    info: async () => ({ platform: 'win32', versions: { app: '0.1.0', electron: '40', chrome: '140', node: '22' } }),
    importGgb: async () => ({
      project,
      warnings: ['提示'],
      diagnostics: {
        nativeLayers: ['rust-core=0.2.0', 'cpp-render=0.2.0'],
        decompressor: 'cpp-render' as const,
        entries: 3, scriptHits: 1, syntaxErrors: [], elapsedMs: 1.2,
      },
    }),
  };
  const outcome = await loadGgbProject(bytes, {}, bridge);
  assert.equal(outcome.project.name, '原生导入');
  assert.equal(outcome.project.scripts?.length, 1);
  assert.equal(outcome.diagnostics?.decompressor, 'cpp-render');
  assert.ok(outcome.message.includes('rust-core=0.2.0'));
});
