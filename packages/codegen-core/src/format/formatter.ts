import { format as prettierFormat } from 'prettier';

export async function formatTypeScript(source: string): Promise<string> {
  return prettierFormat(source, {
    parser: 'typescript',
    printWidth: 100,
    singleQuote: true,
    trailingComma: 'none',
    semi: true,
    endOfLine: 'lf',
  });
}
