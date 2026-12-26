import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { compileTemplate, compileScript, parse } from 'vue/compiler-sfc';
import {
  addTextBlock, createProject, updateBlock, updatePage, withVariable,
  type FormulaBlock, type Scene3dBlock, type ShapeBlock, type StateTextBlock, type TextboxBlock,
} from '@web3d/project-model';
import {
  compileProject, renderDocumentPreviewHtml, renderPagesOverlayHtml,
  type GeneratedProject, type LicenseTable, type ProjectFile,
} from '../../src/index.ts';
import licenseData from '../../../../licenses.json' with { type: 'json' };

const licenseTable = licenseData as unknown as LicenseTable;

function file(project: GeneratedProject, path: string): ProjectFile {
  const found = project.files.find((item) => item.path === path);
  assert.ok(found, `missing generated file ${path}`);
  return found!;
}

function tsErrors(path: string, source: string): string[] {
  const out = ts.transpileModule(source, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  });
  return (out.diagnostics || [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

async function loadDynamicModule(project: GeneratedProject): Promise<Record<string, any>> {
  const content = file(project, 'src/content.ts').content;
  const varsMatch = /export const VARIABLES: Record<string, number> = (\{[\s\S]*?\});/.exec(content);
  const varsJson = varsMatch ? varsMatch[1] : '{}';
  const dynamic = file(project, 'src/dynamic.ts').content.replace(
    "import { VARIABLES } from './content';",
    `const VARIABLES: Record<string, number> = ${varsJson};`,
  );
  const js = ts.transpileModule(dynamic, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const url = `data:text/javascript;base64,${Buffer.from(js, 'utf8').toString('base64')}`;
  return import(url);
}

function projectWithDynamicBlocks(framework: 'react' | 'vue') {
  let project = createProject({ mode: 'document', framework, name: '动态公式课件' });
  const page = { ...project.pages[0], title: '空白页起步' };
  project = { ...project, pages: updatePage(project.pages, page.id, { title: page.title }) };
  project = { ...project, pages: [{ ...project.pages[0], blocks: [] }, ...project.pages.slice(1)] };
  const pageId = project.pages[0].id;
  project = { ...project, pages: updatePage(project.pages, pageId, { title: '公式与动态文本' }) };
  const formula = addTextBlock(project.pages, pageId, 'formula', null, {
    source: '√(x^2 + y^2)', caption: '勾股定理', precision: 4, showValue: true,
  } as Partial<FormulaBlock>);
  const state = addTextBlock(formula.pages, pageId, 'stateText', null, {
    states: [
      { id: 'st_pass', label: '达标', when: 'score >= 60', text: '达标：{score} 分' },
      { id: 'st_low', label: '待提升', when: '', text: '继续加油：{score} 分' },
    ],
  } as Partial<StateTextBlock>);
  const textbox = addTextBlock(state.pages, pageId, 'textbox', null, {
    title: '动态提示', text: '总分 {score}，翻倍 {score * 2}', dynamic: true,
  } as Partial<TextboxBlock>);
  const shape = addTextBlock(textbox.pages, pageId, 'shape', null, {
    shape: 'pill', tone: 'success', label: '重点结论', width: 80, height: 36, align: 'center',
  } as Partial<ShapeBlock>);
  const scene = addTextBlock(shape.pages, pageId, 'scene3d', null, {
    title: '球体演示', caption: '拖拽旋转', height: 300,
  } as Partial<Scene3dBlock>);
  project = withVariable(withVariable(withVariable({ ...project, pages: scene.pages }, 'x', 3), 'y', 4), 'score', 75);
  return { project, pageId };
}

test('generated projects embed formula LaTeX, dynamic runtime, katex and preview-friendly markup', async () => {
  const { project, pageId } = projectWithDynamicBlocks('react');
  const result = await compileProject(project, licenseTable);
  const paths = result.files.map((f) => f.path);
  assert.ok(paths.includes('src/dynamic.ts'));
  assert.equal(result.dependencies.katex, '0.19.2');
  assert.match(file(result, 'src/blocks/BlockView.tsx').content, /evaluateFormula/);
  assert.match(file(result, 'src/blocks/BlockView.tsx').content, /blk-scene3d/);
  assert.match(file(result, 'src/blocks/BlockView.tsx').content, /ShapeView/);
  assert.match(file(result, 'src/blocks/BlockView.tsx').content, /blk-shape-piece/);
  assert.match(file(result, 'src/styles.css').content, /blk-cube-spin/);
  assert.match(file(result, 'src/styles.css').content, /\.blk-shape\.tone-success/);
  const content = file(result, 'src/content.ts').content;
  assert.match(content, /export const VARIABLES: Record<string, number> = \{\s*"x": 3,\s*"y": 4,\s*"score": 75\s*\}/);
  assert.match(content, /"latex": "\\\\sqrt/);
  assert.deepEqual(tsErrors('src/dynamic.ts', file(result, 'src/dynamic.ts').content), []);
  for (const item of result.files.filter((f) => /\.tsx?$/.test(f.path) && !f.path.endsWith('.d.ts'))) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `syntax errors in ${item.path}`);
  }

  const dynamic = await loadDynamicModule(result);
  assert.equal(dynamic.evaluateFormula('√(x^2 + y^2)', 4).display, '5');
  assert.equal(dynamic.evaluateFormula('x / 0').error, '除数不能为 0');
  assert.equal(dynamic.renderTemplate('得分 {score}，双倍 {score * 2}').text, '得分 75，双倍 150');
  const blocks = project.pages.find((p) => p.id === pageId)!.blocks;
  assert.deepEqual(dynamic.usedVariables(blocks as unknown as Array<Record<string, unknown>>), ['x', 'y', 'score']);
  const stateBlock = blocks.find((b) => b.type === 'stateText') as StateTextBlock;
  assert.equal(dynamic.evaluateStateText(stateBlock.states).text, '达标：75 分');
  dynamic.setVariable('score', 40);
  assert.equal(dynamic.evaluateStateText(stateBlock.states).text, '继续加油：40 分');
  dynamic.setVariable('x', 6);
  dynamic.setVariable('y', 8);
  assert.equal(dynamic.evaluateFormula('√(x^2 + y^2)', 4).display, '10');

  const preview = renderDocumentPreviewHtml(project);
  assert.match(preview, /<math /);
  assert.match(preview, /class="blk-formula-value">= 5</);
  assert.match(preview, /达标：75 分/);
  assert.match(preview, /总分 75，翻倍 150/);
  assert.match(preview, /blk-cube/);
  assert.match(preview, /blk-scene3d-meta/);
  assert.match(preview, /球体演示/);
  assert.match(preview, /拖拽旋转/);
  assert.match(preview, /class="blk-shape blk-shape-pill tone-success align-center"/);
  assert.match(preview, /style="width:80%;height:36px"/);
  assert.match(preview, /class="blk-shape-label">重点结论/);

  const projectHtml = renderPagesOverlayHtml({ ...project, mode: 'project' });
  assert.match(projectHtml, /<math /);
  assert.match(projectHtml, /达标：75 分/);
  assert.match(projectHtml, /blk-shape-label">重点结论/);
  assert.match(projectHtml, /blk-shape\.tone-success/);
  assert.match(projectHtml, /blk-shape-pill \.blk-shape-piece/);
});

test('vue generated project renders new dynamic blocks and SFC compiles', async () => {
  const { project } = projectWithDynamicBlocks('vue');
  const result = await compileProject(project, licenseTable);
  assert.equal(result.entry, 'src/main.ts');
  assert.match(file(result, 'src/blocks/BlockView.vue').content, /formulaHtml/);
  assert.match(file(result, 'src/blocks/BlockView.vue').content, /evaluateStateText/);
  assert.match(file(result, 'src/blocks/BlockView.vue').content, /shapeWidth\(block\)/);
  assert.match(file(result, 'src/blocks/BlockView.vue').content, /blk-shape-piece/);
  assert.deepEqual(tsErrors('src/dynamic.ts', file(result, 'src/dynamic.ts').content), []);
  for (const item of result.files.filter((f) => f.path.endsWith('.vue'))) {
    const { descriptor, errors } = parse(item.content, { filename: item.path });
    assert.deepEqual(errors.map(String), [], `parse errors in ${item.path}`);
    const script = compileScript(descriptor, { id: 'test-id' });
    if (descriptor.template) {
      const template = compileTemplate({
        source: descriptor.template.content,
        filename: item.path,
        id: 'test-id',
        compilerOptions: { bindingMetadata: script.bindings },
      });
      assert.deepEqual(template.errors.map(String), [], `template errors in ${item.path}`);
    }
  }
});

test('formula and state text errors stay readable in generated content and previews', async () => {
  const { project, pageId } = projectWithDynamicBlocks('react');
  const pages = project.pages.map((page) => (
    page.id !== pageId ? page : {
      ...page,
      blocks: page.blocks.map((block) => {
        if (block.type === 'formula') return updateBlock([page], pageId, block.id, { source: '√(x) +' })[0].blocks.find((b) => b.id === block.id)!;
        if (block.type === 'stateText') return updateBlock([page], pageId, block.id, { states: [{ id: 'a', label: '缺失', when: 'missing > 1', text: '值 {missing}' }] })[0].blocks.find((b) => b.id === block.id)!;
        return block;
      }),
    }
  ));
  const html = renderDocumentPreviewHtml({ ...project, pages });
  assert.match(html, /公式语法错误/);
  assert.match(html, /缺少变量「missing」/);
  assert.match(html, /值 \{missing\}/);
});
