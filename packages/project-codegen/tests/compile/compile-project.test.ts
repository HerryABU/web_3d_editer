import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { createProject, addTextBlock, updatePage, updateBlock } from '@web3d/project-model';
import {
  ProjectExportBlockedError, buildStyles, compileProject, type GeneratedProject, type LicenseTable, type ProjectFile,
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
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    },
  });
  return (out.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

function vueErrors(path: string, source: string): string[] {
  const { descriptor, errors } = parse(source, { filename: path });
  if (errors.length) return errors.map((e) => String(e));
  try {
    const script = compileScript(descriptor, { id: 'test-id' });
    if (descriptor.template) {
      const template = compileTemplate({
        source: descriptor.template.content,
        filename: path,
        id: 'test-id',
        compilerOptions: { bindingMetadata: script.bindings },
      });
      if (template.errors.length) return template.errors.map((e) => String(e));
    }
  } catch (err) {
    return [String(err)];
  }
  return [];
}

function syntaxTargets(result: GeneratedProject): ProjectFile[] {
  return result.files.filter((f) => /\.tsx?$/.test(f.path) && !f.path.endsWith('.d.ts'));
}

test('document mode + Vue: emits standalone Vite project with App.vue and no 3D scene', async () => {
  const project = createProject({ mode: 'document', framework: 'vue', name: '季度汇报' });
  const result = await compileProject(project, licenseTable);
  const paths = result.files.map((f) => f.path);
  for (const expected of ['package.json', 'licenses.json', 'README.md', 'index.html', 'vite.config.ts', 'tsconfig.json', 'src/main.ts', 'src/App.vue', 'src/blocks/BlockView.vue', 'src/content.ts', 'src/styles.css']) {
    assert.ok(paths.includes(expected), `expected ${expected}`);
  }
  assert.equal(paths.includes('src/scene.ts'), false);
  assert.equal(paths.includes('src/App.tsx'), false);
  assert.match(file(result, 'vite.config.ts').content, /@vitejs\/plugin-vue/);
  assert.match(file(result, 'package.json').content, /"vue": "3\.5\.48"/);
  assert.doesNotMatch(file(result, 'package.json').content, /"@babylonjs\/core"|"three"/);
  assert.doesNotMatch(file(result, 'index.html').content, /render-canvas/);
  assert.match(file(result, 'src/App.vue').content, /幻灯片/);
  assert.match(file(result, 'src/App.vue').content, /文档/);
  assert.match(file(result, 'src/content.ts').content, /季度方案汇报/);
  assert.equal(result.entry, 'src/main.ts');
  assert.match(file(result, 'src/App.vue').content, /from 'vue'/);
});

test('document mode + React: emits App.tsx and validates as TSX', async () => {
  const project = createProject({ mode: 'document', framework: 'react', name: 'deck' });
  const result = await compileProject(project, licenseTable);
  assert.match(file(result, 'vite.config.ts').content, /@vitejs\/plugin-react/);
  assert.match(file(result, 'tsconfig.json').content, /"jsx": "react-jsx"/);
  assert.match(file(result, 'src/App.tsx').content, /useState<ViewMode>/);
  for (const item of syntaxTargets(result)) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `syntax errors in ${item.path}`);
  }
  assert.match(file(result, 'src/env.d.ts').content, /reference types="vite\/client"/);
});

test('document mode Vue files compile as SFC and TS', async () => {
  const project = createProject({ mode: 'document', framework: 'vue', name: 'deck-vue' });
  const result = await compileProject(project, licenseTable);
  for (const item of result.files.filter((f) => f.path.endsWith('.vue'))) {
    assert.deepEqual(vueErrors(item.path, item.content), [], `sfc errors in ${item.path}`);
  }
  for (const item of syntaxTargets(result)) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `ts errors in ${item.path}`);
  }
});

test('project mode includes compiled scene, engine + framework dependencies and overlay app', async () => {
  const project = createProject({ mode: 'project', framework: 'react', name: 'orbit-lab', engine: 'threejs' });
  const result = await compileProject(project, licenseTable);
  const paths = result.files.map((f) => f.path);
  assert.ok(paths.includes('src/scene.ts'));
  assert.match(file(result, 'src/scene.ts').content, /three/);
  assert.match(file(result, 'src/scene.ts').content, /FIXED_DT/);
  assert.match(file(result, 'index.html').content, /render-canvas/);
  assert.match(file(result, 'src/main.tsx').content, /import '\.\/scene'/);
  assert.match(file(result, 'src/App.tsx').content, /PROJECT\.name/);
  assert.equal(result.dependencies.three, '0.188.0');
  assert.equal(result.dependencies['@dimforge/rapier3d-compat'], '0.21.0');
  assert.equal(result.dependencies.react, '19.3.1');
  assert.equal(result.dependencies['react-dom'], '19.3.1');
  assert.equal(result.devDependencies['@types/three'], '0.188.0');
  assert.equal(result.devDependencies['@vitejs/plugin-react'], '5.1.1');
  const parsed = JSON.parse(result.packageJson);
  assert.equal(parsed.dependencies.react, '19.3.1');
  assert.equal(parsed.devDependencies.vite, '7.1.12');
  assert.match(file(result, 'README.md').content, /React 19\.3\.1/);
  assert.match(file(result, 'README.md').content, /Three\.js/);
  for (const item of syntaxTargets(result)) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `syntax errors in ${item.path}`);
  }
});

test('demo mode + Vue emits scene overlay app with Vue SFC compiling', async () => {
  const project = createProject({ mode: 'demo', framework: 'vue', name: 'mini-show', engine: 'babylonjs' });
  const result = await compileProject(project, licenseTable);
  assert.match(file(result, 'src/scene.ts').content, /@babylonjs\/core/);
  assert.match(file(result, 'src/main.ts').content, /import '\.\/scene'/);
  assert.match(file(result, 'src/App.vue').content, /demo-hero/);
  assert.match(file(result, 'src/styles.css').content, /demo-shell/);
  assert.ok(result.dependencies['@babylonjs/core']);
  assert.equal(result.files.some((f) => f.path === 'src/App.tsx'), false);
  for (const item of result.files.filter((f) => f.path.endsWith('.vue'))) {
    assert.deepEqual(vueErrors(item.path, item.content), [], `sfc errors in ${item.path}`);
  }
  for (const item of syntaxTargets(result)) {
    assert.deepEqual(tsErrors(item.path, item.content), [], `ts errors in ${item.path}`);
  }
});

test('licenses.json lists every runtime and dev dependency with versions', async () => {
  const project = createProject({ mode: 'project', framework: 'vue', name: 'license-check', engine: 'threejs' });
  const result = await compileProject(project, licenseTable);
  const parsed = JSON.parse(result.licensesJson);
  assert.equal(parsed.generatedBy, '@web3d/project-codegen');
  for (const name of [...Object.keys(result.dependencies), ...Object.keys(result.devDependencies)]) {
    assert.ok(parsed.dependencies[name], `license missing for ${name}`);
    assert.ok(['MIT', 'Apache-2.0'].includes(parsed.dependencies[name].license));
  }
  assert.equal(parsed.dependencies.vue.license, 'MIT');
  assert.equal(parsed.dependencies.three.license, 'MIT');
});

test('compileProject blocks export when a dependency license is outside the whitelist', async () => {
  const project = createProject({ mode: 'demo', framework: 'react', name: 'blocked', engine: 'threejs' });
  const tampered: LicenseTable = {
    whitelist: licenseTable.whitelist,
    dependencies: licenseTable.dependencies.map((dep) => (
      dep.name === 'three' ? { ...dep, license: 'GPL-3.0' } : dep
    )),
  };
  await assert.rejects(
    () => compileProject(project, tampered),
    (error: unknown) => {
      assert.ok(error instanceof ProjectExportBlockedError);
      assert.match((error as Error).message, /EXPORT BLOCKED/);
      assert.match((error as Error).message, /three \(GPL-3\.0\) -> node_modules\/three/);
      return true;
    },
  );
});

test('compileProject is deterministic for identical input', async () => {
  const project = createProject({ mode: 'project', framework: 'react', name: 'stable' });
  const first = await compileProject(project, licenseTable);
  const second = await compileProject(project, licenseTable);
  assert.deepEqual(first.files, second.files);
  assert.equal(first.totalBytes, second.totalBytes);
});

test('user text is safely embedded and structured editing flows into generated content', async () => {
  let project = createProject({ mode: 'document', framework: 'vue', name: 'esc "quote"\nline' });
  project = { ...project, pages: updatePage(project.pages, project.pages[0].id, { title: '<script>alert(1)</script> & 标题' }) };
  const added = addTextBlock(project.pages, project.pages[0].id, 'paragraph');
  project = { ...project, pages: updateBlock(added.pages, project.pages[0].id, added.block!.id, { text: '含 \\` 反引号与 ${template} 的文本' }) };
  const result = await compileProject(project, licenseTable);
  const content = file(result, 'src/content.ts').content;
  assert.match(content, /<script>alert\(1\)<\/script>/);
  assert.deepEqual(tsErrors('src/content.ts', content), []);
  assert.doesNotThrow(() => JSON.parse(result.packageJson));
  const html = file(result, 'index.html').content;
  assert.match(html, /<title>esc &quot;quote&quot;[\s\S]*line<\/title>/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
});

test('buildStyles covers every supported mode with distinct selectors', () => {
  assert.match(buildStyles('document'), /\.slide-sheet/);
  assert.match(buildStyles('project'), /\.project-shell/);
  assert.match(buildStyles('demo'), /\.demo-hero/);
  assert.match(buildStyles('game'), /\.game-hud/);
});
