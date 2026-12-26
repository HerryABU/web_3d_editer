import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildZipArchive, exportGgb, importGgbBytes } from '../../ggb-format/src/index.ts';
import { createNativeRuntime } from '../../native-bridge/src/index.ts';
import { importGgbWithRuntime } from '../src/main/ggb-loader.ts';

const SAMPLE = resolve('fixtures/ggb-cube-and-sphere.ggb');

test('Node.js + Rust/C++ 流水线：解析官方 .ggb 并校验 CRC 与脚本', async () => {
  if (!existsSync(SAMPLE)) return;
  const bytes = new Uint8Array(readFileSync(SAMPLE));
  const runtime = createNativeRuntime();
  const result = await importGgbWithRuntime(bytes, runtime);
  const direct = await importGgbBytes(bytes);
  assert.equal((result.project as any).name, direct.project.name);
  assert.equal(result.diagnostics.decompressor, 'cpp-render');
  assert.ok(result.diagnostics.entries >= 3);
  assert.equal(result.diagnostics.nativeLayers.length, 2);
  assert.deepEqual(result.diagnostics.syntaxErrors, []);
});

test('Node.js 流水线：GeoGebra 脚本保留，vm 语法错误给出诊断', async () => {
  const xml = `<geogebra format="5.0" version="5.0.786.0" app="classic">
    <scripting language="JavaScript" disabled="false" blocked="false"/>
    <construction title="原生脚本" author="" date="2026-12-26">
      <element type="numeric" label="a"><value val="2"/><ggbscript val="SetValue[a, 5]"/></element>
    </construction>
  </geogebra>`;
  const bytes = await buildZipArchive([
    { path: 'geogebra.xml', data: xml },
    { path: 'geogebra_javascript.js', data: 'function ggbOnInit() { ggbApplet.setValue("a", 1); }\n' },
  ]);
  const runtime = createNativeRuntime();
  const result = await importGgbWithRuntime(bytes, runtime);
  const project = result.project as any;
  assert.equal(project.name, '原生脚本');
  assert.equal(project.scripts.length, 2);
  assert.equal(result.diagnostics.scriptHits, 1);
  assert.deepEqual(result.diagnostics.syntaxErrors, []);

  const broken = {
    ...project,
    scripts: [{ ...project.scripts[0], code: 'ggbApplet.setValue(', executable: 'ggbApplet.setValue(' }],
  };
  const exported = await exportGgb(broken, { date: '2026-12-26' });
  const diagnostics = await importGgbWithRuntime(exported.bytes, runtime);
  assert.equal(diagnostics.diagnostics.syntaxErrors.length, 1);
  assert.ok(diagnostics.warnings.some((line) => line.includes('脚本语法提示')));
});
