import test from 'node:test';
import assert from 'node:assert/strict';
import { addEntity, defaultComponent, setComponent } from '@web3d/scene-model';
import {
  buildZipArchive, exportGgb, exportGgbXml, importGgbBytes, importGgbXml, looksLikeZip,
  parseGgbXml, readZipEntries, scanGgbDocument, serializeGgbXml,
} from '../src/index.ts';

const FIXTURE = `<geogebra format="5.0" version="5.0.786.0" app="classic" platform="w">
  <kernel><uses3D val="true"/></kernel>
  <construction title="球与点" author="Herry" date="2026-12-26">
    <element type="numeric" label="a">
      <value val="2"/>
      <slider min="0" max="10" width="3" x="10" y="10" horizontal="true" fixed="false"/>
    </element>
    <element type="point3d" label="P">
      <show object="true" label="false"/>
      <coords x="1" y="2" z="3" w="1"/>
      <pointSize val="3"/>
    </element>
    <command name="Sphere"><input a0="P" a1="a"/><output a0="s"/></command>
    <element type="quadric" label="s">
      <show object="true" label="false"/>
      <objColor r="255" g="0" b="0" alpha="0.5"/>
    </element>
    <element type="quadric" label="Q">
      <show object="true" label="false"/>
      <objColor r="0" g="128" b="255" alpha="0.6"/>
      <matrix A0="1" A1="1" A2="1" A3="-8" A4="0" A5="0" A6="0" A7="0" A8="0" A9="-1"/>
    </element>
    <element type="point" label="A"><coords x="1" y="1"/></element>
    <expression label="f" exp="sin(x) + 1"/>
    <element type="function" label="f"/>
    <expression label="T" exp="&quot;你好，GeoGebra&quot;"/>
    <element type="text" label="T"><startPoint x="10" y="10" z="1"/></element>
  </construction>
</geogebra>`;

async function zipFixture(xml = FIXTURE): Promise<Uint8Array> {
  return buildZipArchive([{ path: 'geogebra.xml', data: xml }]);
}

test('扫描：归类数值 / 函数 / 文本 / 几何并统计球体', () => {
  const doc = parseGgbXml(FIXTURE);
  const scan = scanGgbDocument(doc);
  assert.equal(scan.totalElements, 7);
  assert.deepEqual(scan.numerics, [{ label: 'a', value: 2, slider: true, min: 0, max: 10 }]);
  assert.equal(scan.functions.length, 1);
  assert.equal(scan.functions[0].label, 'f');
  assert.equal(scan.functions[0].expression, 'sin(x) + 1');
  assert.deepEqual(scan.texts, [{ label: 'T', text: '你好，GeoGebra' }]);
  assert.equal(scan.sphereCount, 1, '仅带矩阵的可见 quadric 计入 sphereCount');
  assert.equal(scan.point3dCount, 1);
  assert.ok(scan.geometry.some((item) => item.label === 'Q' && item.type === 'quadric'));
  assert.ok(scan.geometry.some((item) => item.label === 'A' && item.type === 'point'));
  assert.ok(!scan.geometry.some((item) => item.type === 'function'));
});

test('导入：.ggb 解包 → 项目变量 / 页面块 / 场景实体', async () => {
  const res = await importGgbBytes(await zipFixture());
  const { project, scene, scan } = res;
  assert.equal(project.name, '球与点');
  assert.equal(project.mode, 'project');
  assert.equal(project.framework, 'react');
  assert.deepEqual(project.variables, { a: 2 });
  assert.equal(scan.sphereCount, 1);

  // Sphere(P, a) 命令生成的球（P 在 GeoGebra (1,2,3) → 编辑器 (1,3,-2)，半径 2）
  const commandSphere = scene.scene.entities.e_ggb_s;
  assert.ok(commandSphere, 'Sphere 命令生成的球应映射为实体');
  assert.deepEqual(commandSphere.components.transform?.position, [1, 3, -2]);
  assert.equal(commandSphere.components.mesh?.shape, 'sphere');
  assert.equal(commandSphere.components.mesh?.radius, 2);
  assert.equal(commandSphere.components.material?.color, '#ff0000');

  // 矩阵 quadric：球心 (0,0,1)、半径 3 → 编辑器 (0,1,0)
  const matrixSphere = scene.scene.entities.e_ggb_Q;
  assert.deepEqual(matrixSphere.components.transform?.position, [0, 1, 0]);
  assert.equal(matrixSphere.components.mesh?.radius, 3);
  assert.equal(matrixSphere.components.material?.color, '#0080ff');

  // 可见 point3d P → 小尺寸点球
  const pointEntity = scene.scene.entities.e_ggb_P;
  assert.deepEqual(pointEntity.components.transform?.position, [1, 3, -2]);
  assert.ok((pointEntity.components.mesh?.radius ?? 1) <= 0.1);
  assert.equal(scene.spheres, 2);
  assert.equal(scene.points, 1);
  assert.ok(scene.scene.rootIds.includes('e_ggb_camera'));
  assert.ok(scene.scene.rootIds.includes('e_ggb_light'));
  assert.deepEqual(scene.scene.environment.gravity, [0, -9.81, 0]);

  // 页面：空白项目页起步 + 摘要 / 3D 块 / 文本框 / 列表
  assert.equal(project.pages.length, 1);
  const page = project.pages[0];
  assert.equal(page.title, '球与点');
  assert.equal(page.kind, 'doc');
  assert.ok(page.blocks.some((block) => block.type === 'heading' && block.text === '球与点'));
  assert.ok(page.blocks.some((block) => block.type === 'paragraph' && block.text.includes('共 7 个对象')));
  assert.ok(page.blocks.some((block) => block.type === 'callout' && block.tone === 'warn'));
  assert.ok(page.blocks.some((block) => block.type === 'scene3d' && block.height === 420));
  assert.ok(page.blocks.some((block) => block.type === 'textbox' && block.text === '你好，GeoGebra' && block.title === 'T'));
  const bullets = page.blocks.filter((block) => block.type === 'bullets').flatMap((block) => block.type === 'bullets' ? block.items : []);
  assert.ok(bullets.some((line) => line.includes('f：sin(x) + 1')));
  assert.ok(bullets.some((line) => line.includes('a = 2（滑动条 0 ~ 10）')));
  assert.ok(bullets.some((line) => line.includes('A（点）')));
});

test('导入：损坏 / 非 .ggb 文件给出明确错误', async () => {
  await assert.rejects(() => importGgbBytes(new Uint8Array([1, 2, 3, 4])), /不是有效的 \.ggb/);
  const missing = await buildZipArchive([{ path: 'other.txt', data: 'x' }]);
  await assert.rejects(() => importGgbBytes(missing), /缺少 geogebra\.xml/);
  assert.throws(() => importGgbXml('<geogebra/>'), /缺少 <construction>/);
});

test('导出：球体 / 盒体 / 点 / 变量 / 文本打包为 .ggb 并可再次导入', async () => {
  const imported = await importGgbBytes(await zipFixture());
  let scene = imported.project.scene;
  const box = addEntity(scene, { id: 'e_box', name: '测试盒体', components: ['mesh', 'material'] });
  scene = setComponent(box.scene, box.id, 'transform', { position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1] });
  scene = setComponent(scene, box.id, 'mesh', { ...defaultComponent('mesh'), shape: 'box', width: 2, height: 1, depth: 4 });
  scene = setComponent(scene, box.id, 'material', { ...defaultComponent('material'), color: '#ff8800' });
  const project = { ...imported.project, scene };
  const thumbnailPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const result = await exportGgb(project, { date: '2026-12-26', thumbnailPng });
  assert.equal(looksLikeZip(result.bytes), true);
  assert.equal(result.stats.variables, 1);
  assert.equal(result.stats.spheres, 2);
  assert.equal(result.stats.points, 1);
  assert.equal(result.stats.boxes, 1);
  assert.ok(result.stats.texts > 0);
  assert.equal(result.warnings.length, 0);

  const entries = await readZipEntries(result.bytes);
  assert.deepEqual([...entries.keys()], ['geogebra.xml', 'geogebra_javascript.js', 'geogebra_thumbnail.png']);
  assert.deepEqual([...entries.get('geogebra_thumbnail.png')!], [...thumbnailPng]);
  const xml = new TextDecoder().decode(entries.get('geogebra.xml'));
  assert.equal(xml, result.xml);

  const doc = parseGgbXml(xml);
  assert.equal(doc.title, '球与点');
  assert.equal(doc.date, '2026-12-26');
  assert.equal(doc.uses3D, true);
  assert.ok(xml.includes('<command name="Sphere">'));
  assert.ok(xml.includes('<command name="Prism">'));
  assert.ok(xml.includes('<slider min="0" max="5"'));
  // 球 s：GeoGebra 中心 (1,2,3)、半径 2 → 常数项 1+4+9-4=10，一次项 -1 / -2 / -3
  assert.ok(xml.includes('A3="10"'));
  assert.ok(xml.includes('A7="-1" A8="-2" A9="-3"'));
  // 盒体底面基准点 B1：(x0=0, y0=1.5, z1=5) → GeoGebra (0, -5, 1.5)
  assert.ok(xml.includes('<coords x="0" y="-5" z="1.5" w="1"/>'));
  assert.equal(serializeGgbXml(doc), result.xml);

  // 再导入：球与点还原，盒体以 Prism 多面体保留（当前仅统计，不近似进场景）
  const back = await importGgbBytes(result.bytes);
  assert.equal(back.project.variables?.a, 2);
  assert.equal(back.scene.spheres, 2);
  assert.equal(back.scene.points, 1);
  assert.equal(back.scan.countsByType.quadric, 2);
  assert.equal(back.scan.countsByType.polyhedron, 1);
  assert.ok(back.scan.texts.some((item) => item.text.includes('你好，GeoGebra')));

  // 相同输入 + 固定日期 → 字节完全一致
  const second = await exportGgb(project, { date: '2026-12-26', thumbnailPng });
  assert.deepEqual([...second.bytes], [...result.bytes]);
});

test('导出：非法变量名跳过、无 3D 实体时 uses3D=false', async () => {
  const imported = await importGgbBytes(await zipFixture());
  const empty = {
    ...imported.project,
    scene: { ...imported.project.scene, entities: {}, rootIds: [] },
    variables: { 'bad name': 1, x: 2 },
  };
  const result = await exportGgb(empty, { date: '2026-12-26' });
  assert.equal(result.stats.variables, 0);
  assert.equal(result.stats.spheres + result.stats.points + result.stats.boxes, 0);
  assert.equal(result.doc.uses3D, false);
  assert.equal(result.warnings.length, 2);
  assert.ok(result.warnings.some((line) => line.includes('bad name')));
  assert.ok(!result.xml.includes('<euclidianView3D>'));
  const reimported = await importGgbBytes(result.bytes);
  assert.equal(reimported.doc.uses3D, false);
  assert.equal(reimported.project.mode, 'project');

  const xmlOnly = exportGgbXml(empty, { date: '2026-12-26' });
  assert.equal(xmlOnly.stats.variables, 0);
  assert.ok(xmlOnly.xml.startsWith('<?xml'));
});
