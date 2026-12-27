import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildAiPromptBundle, DEFAULT_SYSTEM_PROMPT, generateOfflineProject } from '../../ai-generation/src/index.ts';
import { compileGeneratedProject, resolveNodeRuntimeRoot } from '../src/main/vite-runtime.ts';

const root = resolveNodeRuntimeRoot();
const hasVite = existsSync(join(root, 'lib', 'node_modules', 'vite', 'package.json'));

test(
  '内嵌 Node.js + Vite 运行时编译 React 与 Vue AI 生成项目',
  { skip: hasVite ? false : '内嵌运行时尚未构建（npm run build:node-runtime）' },
  async () => {
    const bundle = buildAiPromptBundle('生成一个太阳系演示', DEFAULT_SYSTEM_PROMPT, '- 圆周运动\n- 3D 演示');
    for (const framework of ['react', 'vue'] as const) {
      const generated = generateOfflineProject(bundle, framework);
      const result = await compileGeneratedProject(generated.files, framework, { runtimeRoot: root });
      assert.equal(result.ok, true, result.logs.join('\n'));
      assert.ok(result.files.some((file) => file.path === 'index.html'));
      assert.ok(result.files.some((file) => file.path.startsWith('assets/') && file.path.endsWith('.js')));
      assert.ok(result.durationMs >= 0);
      // 安装包自带独立 node.exe 时，Vite 编译必须由独立 Node 子进程完成（非 Electron 主进程）
      const bundledNode = join(root, 'node', `${process.platform}-${process.arch}`, process.platform === 'win32' ? 'node.exe' : 'node');
      if (existsSync(bundledNode)) {
        assert.ok(result.nodeRuntime, '应返回 nodeRuntime 信息');
        assert.equal(result.nodeRuntime.standalone, true, '应使用非 Electron 的独立 Node.js 运行时');
        assert.equal(result.nodeRuntime.binary, bundledNode);
        assert.match(result.nodeRuntime.version, /^v\d+\.\d+\.\d+$/);
        assert.ok(result.nodeRuntime.viteVersion, '应返回 Vite 版本');
      }
    }
  },
);
