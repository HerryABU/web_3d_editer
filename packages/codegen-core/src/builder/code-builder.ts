import { estimateBundleBytes, formatTypeScript } from '../format/index.ts';
import { ConstantRegistry, literalOf } from './constant-registry.ts';
import { ImportRegistry } from './import-registry.ts';
import { extractSourceMap, NODE_MARKER_PREFIX, type SourceMapEntry } from './source-map.ts';

export interface BuildResult {
  code: string;
  sourceMap: SourceMapEntry[];
  imports: string[];
  constants: Record<string, string>;
  lineCount: number;
  estimatedBundleBytes: number;
}

interface Line {
  text: string;
}

export interface BuildOptions {
  stripNodeMarkers?: boolean;
}

export class CodeBuilder {
  private imports = new ImportRegistry();
  private constants = new ConstantRegistry();
  private lines: Line[] = [];

  addImport(statement: string): void {
    this.imports.add(statement);
  }

  defineConstant(name: string, value: string): string {
    return this.constants.define(name, value);
  }

  constantFromConfig(nodeId: string, key: string, value: string | number | boolean): string {
    return this.constants.fromConfig(nodeId, key, value);
  }

  literal(value: string | number | boolean): string {
    return literalOf(value);
  }

  addLine(text: string): void {
    for (const part of text.split('\n')) this.lines.push({ text: part });
  }

  addNodeBlock(nodeId: string, statements: string[]): void {
    this.addLine(`${NODE_MARKER_PREFIX}${nodeId}`);
    for (const statement of statements) this.addLine(statement);
  }

  async build(options: BuildOptions = {}): Promise<BuildResult> {
    const importList = this.imports.list();
    const constants = this.constants.entriesSorted();
    const header = [
      ...importList,
      ...(importList.length ? [''] : []),
      ...Object.entries(constants).map(([name, value]) => `const ${name} = ${value};`),
      ...(Object.keys(constants).length ? [''] : []),
    ];
    const raw = [...header, ...this.lines.map((l) => l.text)].join('\n') + '\n';
    const formatted = await formatTypeScript(raw);
    const { lines, sourceMap } = extractSourceMap(formatted.split('\n'));
    const output = options.stripNodeMarkers ? lines.filter((l) => !l.trimStart().startsWith(NODE_MARKER_PREFIX)) : lines;
    const code = output.join('\n').trimEnd() + '\n';
    return {
      code,
      sourceMap,
      imports: importList,
      constants,
      lineCount: code.split('\n').length - 1,
      estimatedBundleBytes: estimateBundleBytes(code, importList),
    };
  }
}
