import * as prettier from 'prettier/standalone';
import * as prettierPluginEstree from 'prettier/plugins/estree';
import * as prettierPluginTypescript from 'prettier/plugins/typescript';

/**
 * 统一的 TypeScript 格式化入口。
 * 使用 prettier/standalone + 显式插件，保证浏览器（Vite 打包）与 Node 测试环境结果一致，
 * 不依赖运行时按解析器名称动态加载插件。
 */
export async function formatTypeScript(source: string): Promise<string> {
  return prettier.format(source, {
    parser: 'typescript',
    plugins: [prettierPluginTypescript, prettierPluginEstree],
    printWidth: 100,
    singleQuote: true,
    trailingComma: 'none',
    semi: true,
    endOfLine: 'lf',
  });
}
