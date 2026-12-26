import { checkBrowserExportLicenses } from '@web3d/export-runtime';
import { UI_FRAMEWORK_CATALOG, type ProjectDocument, resolveEntryPageId } from '@web3d/project-model';
import { compileScene, createSceneExportManifest } from '@web3d/scene-codegen';
import type { ManifestContext } from '../emit/common/project-files.ts';
import {
  envDtsText, indexHtmlText, licensesJsonText, packageJsonText, readmeText, tsconfigJsonText, viteConfigText,
} from '../emit/common/project-files.ts';
import { contentFile } from '../emit/common/content-file.ts';
import { slugify } from '../emit/common/text.ts';
import { emitFrameworkFiles } from '../emit/frameworks/index.ts';
import { emitGameEntry, emitGameRuntime } from '../emit/game/index.ts';
import {
  ProjectExportBlockedError,
  type GeneratedProject, type LicenseTable, type ProjectFile,
} from '../types.ts';

const FALLBACK_VERSIONS: Record<string, string> = {
  vite: '7.1.12',
  typescript: '5.9.3',
  '@vitejs/plugin-react': '5.1.1',
  '@vitejs/plugin-vue': '6.1.2',
  '@types/react': '19.2.7',
  '@types/react-dom': '19.2.3',
  '@types/three': '0.188.0',
  three: '0.188.0',
  '@dimforge/rapier3d-compat': '0.21.0',
  '@babylonjs/core': '9.40.0',
  '@babylonjs/havok': '1.3.14',
  katex: '0.19.2',
};

function licenseManifest(table: LicenseTable) {
  return {
    whitelist: table.whitelist || ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'zlib', 'ISC'],
    dependencies: table.dependencies.map((dep) => ({
      name: dep.name,
      version: dep.version,
      license: dep.license,
      path: (dep.path || `node_modules/${dep.name}`).replace(/\\/g, '/'),
    })),
  };
}

function versionOf(table: LicenseTable, name: string): string {
  const entry = table.dependencies.find((dep) => dep.name === name);
  const framework = UI_FRAMEWORK_CATALOG.find((item) => item.id === name);
  return entry?.version || framework?.version || FALLBACK_VERSIONS[name] || '0.0.0';
}

function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * 将项目文档编译为可独立运行的 Vite 项目文件集合。
 * - 动态文本与交互界面使用项目选择的框架（React 19 / Vue 3）
 * - 3D 场景复用既有场景代码生成（具名常量 / FIXED_DT / 无符号库运行时 import）
 * - 导出前按许可证白名单校验全部依赖，违规时抛出 ProjectExportBlockedError
 */
export async function compileProject(project: ProjectDocument, licenseTable: LicenseTable): Promise<GeneratedProject> {
  const { mode, framework } = project;
  const engine = project.scene.engine;
  const slug = slugify(project.name, 'web3d-project');
  if (mode === 'game' && !resolveEntryPageId(project)) {
    throw new Error('游戏模式需要先定义入口关卡：请在页面设计里把某一关设为「游戏入口」，再生成或预览多文件项目。');
  }
  const manifest = licenseManifest(licenseTable);

  const useScene = mode === 'project' || mode === 'demo';

  const runtimeDeps: Record<string, string> = {};
  if (framework === 'react') {
    runtimeDeps.react = versionOf(licenseTable, 'react');
    runtimeDeps['react-dom'] = versionOf(licenseTable, 'react-dom');
  } else {
    runtimeDeps.vue = versionOf(licenseTable, 'vue');
  }
  if (mode !== 'game') runtimeDeps.katex = versionOf(licenseTable, 'katex');
  if (useScene) {
    const sceneDeps = createSceneExportManifest(project.scene, manifest).dependencies;
    Object.assign(runtimeDeps, sceneDeps);
  } else if (mode === 'game') {
    const enginePackage = engine === 'threejs' ? 'three' : '@babylonjs/core';
    runtimeDeps[enginePackage] = versionOf(licenseTable, enginePackage);
  }

  const devDeps: Record<string, string> = {
    typescript: versionOf(licenseTable, 'typescript'),
    vite: versionOf(licenseTable, 'vite'),
    [framework === 'react' ? '@vitejs/plugin-react' : '@vitejs/plugin-vue']: versionOf(
      licenseTable,
      framework === 'react' ? '@vitejs/plugin-react' : '@vitejs/plugin-vue',
    ),
  };
  if (engine === 'threejs') devDeps['@types/three'] = versionOf(licenseTable, '@types/three');
  if (framework === 'react') {
    devDeps['@types/react'] = versionOf(licenseTable, '@types/react');
    devDeps['@types/react-dom'] = versionOf(licenseTable, '@types/react-dom');
  }

  const allNames = [...Object.keys(runtimeDeps), ...Object.keys(devDeps)];
  const licenses: Record<string, { version: string; license: string }> = {};
  for (const name of allNames.sort()) {
    const entry = manifest.dependencies.find((dep) => dep.name === name);
    licenses[name] = {
      version: entry?.version || runtimeDeps[name] || devDeps[name],
      license: entry?.license || 'UNKNOWN',
    };
  }

  const allDeps: Record<string, string> = { ...runtimeDeps, ...devDeps };
  const licenseResult = checkBrowserExportLicenses(allDeps, manifest);
  if (!licenseResult.ok) throw new ProjectExportBlockedError(licenseResult.violations);

  const entry = framework === 'react' ? 'src/main.tsx' : 'src/main.ts';
  const ctx: ManifestContext = {
    name: project.name,
    slug,
    mode,
    framework,
    engine,
    useScene,
    dependencies: runtimeDeps,
    devDependencies: devDeps,
    licenses,
    whitelist: manifest.whitelist,
  };

  const files: ProjectFile[] = [
    { path: 'package.json', content: packageJsonText(ctx) },
    { path: 'licenses.json', content: licensesJsonText(ctx) },
    { path: 'README.md', content: readmeText(ctx) },
    { path: 'index.html', content: indexHtmlText(ctx) },
    { path: 'vite.config.ts', content: viteConfigText(framework) },
    { path: 'tsconfig.json', content: tsconfigJsonText(framework) },
    { path: 'src/env.d.ts', content: envDtsText(framework) },
    contentFile(project, slug),
  ];

  if (useScene) {
    const scene = await compileScene(project.scene);
    files.push({ path: 'src/scene.ts', content: scene.code });
  }
  if (mode === 'game') {
    files.push(...emitGameRuntime(engine));
    files.push(...emitGameEntry(project));
  }

  files.push(...emitFrameworkFiles({
    name: project.name,
    slug,
    mode,
    framework,
    engine,
    useScene,
    entry,
  }));

  const totalBytes = files.reduce((sum, file) => sum + utf8Length(file.content), 0);
  const packageJson = files.find((file) => file.path === 'package.json')!.content;
  const licensesJson = files.find((file) => file.path === 'licenses.json')!.content;

  return {
    name: project.name,
    slug,
    mode,
    framework,
    engine,
    entry,
    ...(mode === 'game' ? { entryPageId: resolveEntryPageId(project) || undefined } : {}),
    files,
    dependencies: runtimeDeps,
    devDependencies: devDeps,
    licenses,
    packageJson,
    licensesJson,
    totalBytes,
  };
}
