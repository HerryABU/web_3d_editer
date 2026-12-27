import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_CATALOG, PROJECT_MODE_CATALOG, UI_FRAMEWORK_CATALOG } from '@web3d/project-model';
import { HTML_LOGIC_PRESETS } from '@web3d/project-codegen';
import { FORMULA_PRESETS } from '../../src/app/formula-presets.ts';
import { MOTION_COMMAND_CATALOG } from '../../src/app/motion-commands.ts';
import { PREFABS } from '../../src/layout/AssetsPanel.tsx';
import { buildOfficeCommandCatalog, catalogToDocsLines, OFFICE_TABS } from '../../src/layout/ribbon/catalog.ts';

test('Office 选项卡覆盖全部 JS 功能目录（无遗漏）', () => {
  assert.deepEqual(OFFICE_TABS.map((tab) => tab.id), [
    'file', 'home', 'insert', 'formula', 'motion', 'blueprint', 'scene', 'ai', 'code', 'ast', 'publish',
  ]);
  const catalog = buildOfficeCommandCatalog();
  for (const block of BLOCK_CATALOG) assert.ok(catalog.blocks.some((line) => line.startsWith(`${block.label}（`)), `缺少块 ${block.type}`);
  for (const command of MOTION_COMMAND_CATALOG) assert.ok(catalog.motionCommands.some((line) => line.startsWith(`${command.label}：`)), `缺少动作 ${command.kind}`);
  for (const preset of FORMULA_PRESETS) assert.ok(catalog.formulas.some((line) => line.startsWith(`${preset.label}：`)), `缺少公式 ${preset.id}`);
  for (const prefab of PREFABS) assert.ok(catalog.prefabs.includes(prefab.name), `缺少预制体 ${prefab.name}`);
  for (const preset of HTML_LOGIC_PRESETS) assert.ok(catalog.htmlPresets.some((line) => line.startsWith(`${preset.label}（`)), `缺少预设 ${preset.id}`);
  for (const mode of PROJECT_MODE_CATALOG) assert.ok(catalog.modes.some((line) => line.startsWith(`${mode.label}（`)));
  for (const framework of UI_FRAMEWORK_CATALOG) assert.ok(catalog.frameworks.some((line) => line.startsWith(`${framework.label} `)));
  assert.ok(catalog.blueprints.length > 0);
  assert.ok(catalog.integrations.some((line) => line.includes('内嵌 Node.js + Vite')));
  const docs = catalogToDocsLines(catalog);
  assert.ok(docs.includes('## 动作命令'));
  assert.ok(docs.includes('## 集成能力'));
});
