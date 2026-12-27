import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 从内嵌 Node.js 运行时（resources/runtime/lib/node_modules）解析模块入口，不依赖仓库 node_modules。 */
export function resolveEmbeddedModule(runtimeRoot: string, name: string): string {
  const packageDir = join(runtimeRoot, 'lib', 'node_modules', name);
  const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf-8')) as {
    main?: string;
    exports?: Record<string, unknown> | string;
  };
  const dot = typeof manifest.exports === 'object' && manifest.exports ? manifest.exports['.'] : undefined;
  const entry = typeof dot === 'string' ? dot
    : (dot && typeof dot === 'object' ? ((dot as Record<string, unknown>).require || (dot as Record<string, unknown>).default) : undefined)
    || manifest.main || 'index.js';
  return join(packageDir, String(entry));
}

export function loadEmbeddedModule<T = unknown>(runtimeRoot: string, name: string): T {
  const req = createRequire(join(runtimeRoot, 'package.json'));
  return req(resolveEmbeddedModule(runtimeRoot, name)) as T;
}
