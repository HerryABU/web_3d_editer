export interface SourceMapEntry {
  generatedLine: number;
  nodeId: string;
}

export const NODE_MARKER_PREFIX = '// @node:';

export function extractSourceMap(formattedLines: string[]): {
  lines: string[];
  sourceMap: SourceMapEntry[];
} {
  const lines: string[] = [];
  const sourceMap: SourceMapEntry[] = [];
  let currentNode: string | undefined;
  for (const line of formattedLines) {
    const marker = line.match(/^\s*\/\/\s*@node:(\S+)\s*$/);
    if (marker) {
      currentNode = marker[1];
      lines.push(line);
      continue;
    }
    if (currentNode) sourceMap.push({ generatedLine: lines.length + 1, nodeId: currentNode });
    lines.push(line);
  }
  return { lines, sourceMap };
}
