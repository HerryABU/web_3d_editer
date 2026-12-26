// Node.js 命令行加载器：node --import tsx scripts/ggb/import-ggb.mjs <file.ggb> [out.web3d.json]
// 走与桌面壳一致的 Rust(ZIP/脚本扫描) + C++/zlib(解压/CRC) + Node(vm 诊断) 流水线。
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createNativeRuntime } from '../../packages/native-bridge/src/index.ts';
import { importGgbWithRuntime } from '../../packages/desktop-shell/src/main/ggb-loader.ts';

const [input, output] = process.argv.slice(2);
if (!input) {
  console.error('用法：node --import tsx scripts/ggb/import-ggb.mjs <file.ggb> [out.web3d.json]');
  process.exit(2);
}
const bytes = new Uint8Array(readFileSync(resolve(input)));
const result = await importGgbWithRuntime(bytes, createNativeRuntime());
if (output) writeFileSync(resolve(output), JSON.stringify(result.project, null, 2), 'utf-8');
console.log(JSON.stringify({
  name: result.project.name,
  diagnostics: result.diagnostics,
  warnings: result.warnings,
  output: output ? resolve(output) : null,
}, null, 2));
