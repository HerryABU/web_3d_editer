import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankProject } from '@web3d/project-model';
import {
  analyzeJsCalls, buildProjectScripts, buildZipArchive, exportGgb, importGgbBytes,
  parseGgbXml, scanGgbScripts, splitArguments, splitStatements, transpileGgbScript,
} from '../src/index.ts';

const SCRIPTED_XML = `<geogebra format="5.0" version="5.0.786.0" app="classic">
  <kernel><uses3D val="true"/></kernel>
  <scripting language="JavaScript" disabled="false" blocked="false"/>
  <construction title="脚本示例" author="Herry" date="2026-12-26">
    <element type="numeric" label="a"><value val="2"/><ggbscript val="SetValue[a, a + 1]" onUpdate="SetValue[b, a * 2]"/></element>
    <element type="numeric" label="b"><value val="4"/></element>
    <element type="point3d" label="P"><coords x="1" y="2" z="3" w="1"/><javascript val="ggbApplet.setCoords('P', 0, 0, 0);"/></element>
    <element type="button" label="btn"><ggbscript val="SetValue[a, 5]&#10;SetVisible[P, true]"/></element>
  </construction>
</geogebra>`;

async function scriptedGgb(globalJs = 'function ggbOnInit() { ggbApplet.setValue("a", 3); }\n'): Promise<Uint8Array> {
  return buildZipArchive([
    { path: 'geogebra.xml', data: SCRIPTED_XML },
    { path: 'geogebra_javascript.js', data: globalJs },
  ]);
}

test('GeoGebra Script 转译：常见命令、表达式、多语句与未知命令降级', () => {
  const labels = new Set(['a', 'b', 'P']);
  const result = transpileGgbScript('SetValue[a, 5]\nSetCoords[P, a + 1, 2, 3]\nSetVisible[P, true]\nUnknownFoo[a]', labels);
  assert.equal(result.js, [
    'ggbApplet.setValue("a", 5);',
    'ggbApplet.setCoords("P", ggbApplet.getValue("a") + 1, 2, 3);',
    'ggbApplet.setVisible("P", true);',
    'ggbApplet.evalCommand("UnknownFoo[a]");',
  ].join('\n'));
  assert.ok(result.calls.includes('ggbApplet.setValue'));
  assert.ok(result.calls.includes('ggbApplet.evalCommand'));
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(splitArguments('P, "a, b", [1, 2]'), ['P', '"a, b"', '[1, 2]']);
  assert.deepEqual(splitStatements('SetValue[a, 1]; // 注释\nSetValue[b, 2]'), ['SetValue[a, 1]', '// 注释', 'SetValue[b, 2]']);
  assert.deepEqual(analyzeJsCalls('ggbApplet.setValue("a", 1); ggb.evalCommand("x=2")'), ['ggbApplet.evalCommand', 'ggbApplet.setValue']);
});

test('扫描：提取全局 JS、对象 ggbscript / onUpdate / javascript 与 scripting 设置', () => {
  const doc = parseGgbXml(SCRIPTED_XML);
  const entries = new Map<string, Uint8Array>([
    ['geogebra.xml', new TextEncoder().encode(SCRIPTED_XML)],
    ['geogebra_javascript.js', new TextEncoder().encode('function ggbOnInit() {}\n')],
  ]);
  const bundle = scanGgbScripts(doc, entries);
  assert.equal(bundle.settings.language, 'JavaScript');
  assert.equal(bundle.globalJavaScript, '', '默认空存根应被忽略');
  assert.equal(bundle.sources.length, 4);
  assert.deepEqual(bundle.sources.map((source) => `${source.kind}:${source.label}:${source.trigger}:${source.language}`), [
    'ggbscript:a:click:geogebra-script',
    'ggbscript:a:update:geogebra-script',
    'javascript:P:click:javascript',
    'ggbscript:btn:click:geogebra-script',
  ]);
  const scripts = buildProjectScripts(bundle, doc);
  assert.equal(scripts[0].code, 'SetValue[a, a + 1]');
  assert.equal(scripts[0].executable, 'ggbApplet.setValue("a", ggbApplet.getValue("a") + 1);');
  assert.equal(scripts[1].event, 'update');
  assert.equal(scripts[2].origin, 'geogebra-javascript');
  assert.equal(scripts[3].code, 'SetValue[a, 5]\nSetVisible[P, true]');
  assert.equal(scripts[3].executable, 'ggbApplet.setValue("a", 5);\nggbApplet.setVisible("P", true);');
});

test('导入 → 导出往返：保留全局 JS 与对象脚本，并写回 geogebra.xml / geogebra_javascript.js', async () => {
  const imported = await importGgbBytes(await scriptedGgb());
  assert.equal(imported.project.scripts?.length, 5);
  const global = imported.project.scripts!.find((script) => script.origin === 'geogebra-global');
  assert.ok(global);
  assert.ok(global.code.includes('ggbOnInit'));

  const exported = await exportGgb(imported.project, { date: '2026-12-26' });
  assert.equal(exported.stats.scripts, 5);
  const xml = exported.xml;
  assert.ok(xml.includes('<scripting language="JavaScript" blocked="false" disabled="false"/>'));
  assert.ok(xml.includes('<ggbscript val="SetValue[a, a + 1]" onUpdate="SetValue[b, a * 2]"/>'));
  assert.ok(xml.includes('<javascript val="ggbApplet.setCoords(\'P\', 0, 0, 0);"/>'));
  assert.ok(xml.includes('<ggbscript val="SetValue[a, 5]&#10;SetVisible[P, true]"/>'));
  assert.ok(exported.globalJavaScript.includes('ggbOnInit'));

  const back = await importGgbBytes(exported.bytes);
  assert.equal(back.project.scripts?.length, 5);
  assert.equal(back.project.scripts!.find((script) => script.origin === 'geogebra-global')?.code, global.code);
  assert.ok(back.project.scripts!.some((script) => script.label === 'a' && script.event === 'update' && script.code === 'SetValue[b, a * 2]'));
});

test('导出：无脚本项目写入默认 ggbOnInit 存根，脚本对象标签冲突时补建隐藏按钮', async () => {
  const empty = createBlankProject({ name: '无脚本', mode: 'project', framework: 'react', engine: 'threejs' });
  const plain = await exportGgb(empty, { date: '2026-12-26' });
  assert.equal(plain.stats.scripts, 0);
  assert.equal(plain.globalJavaScript, 'function ggbOnInit() {}\n');
  assert.ok(!plain.xml.includes('language="JavaScript"'));

  const withScript = {
    ...empty,
    scripts: [{
      id: 's1', name: 'btn · 点击', origin: 'geogebra-script' as const, language: 'geogebra-script' as const,
      event: 'click' as const, label: 'btn', code: 'SetValue[a, 1]', executable: 'ggbApplet.setValue("a", 1);',
    }],
  };
  const out = await exportGgb(withScript, { date: '2026-12-26' });
  assert.equal(out.stats.scripts, 1);
  assert.ok(out.xml.includes('<element type="button" label="btn">'));
  assert.ok(out.warnings.some((line) => line.includes('btn')));
  assert.equal((await importGgbBytes(out.bytes)).project.scripts?.length, 1);
});
