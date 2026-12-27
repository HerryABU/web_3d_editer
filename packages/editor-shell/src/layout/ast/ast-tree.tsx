import type { HtmlAstDocument, HtmlAstNode } from '@web3d/web-source-parser';

const MAX_ROWS = 2500;

export interface AstRow {
  node: HtmlAstNode;
  label: string;
  summary: string;
}

/** 迭代展开 AST 为可滚动行；超深/超大 DOM 只截断显示行数，不影响底层完整 AST。 */
export function flattenAstRows(doc: HtmlAstDocument, limit = MAX_ROWS): { rows: AstRow[]; truncated: boolean } {
  const rows: AstRow[] = [];
  const stack: HtmlAstNode[] = [];
  for (let i = doc.root.children.length - 1; i >= 0; i -= 1) stack.push(doc.root.children[i]);
  while (stack.length > 0 && rows.length < limit) {
    const node = stack.pop()!;
    const attrs = node.attrs.map((a) => `${a.name}${a.value ? `="${a.value.slice(0, 32)}"` : ''}`).join(' ');
    const text = node.kind === 'text' ? node.text.replace(/\s+/g, ' ').slice(0, 60) : '';
    rows.push({
      node,
      label: node.kind === 'element' ? `<${node.name}>` : node.kind === 'text' ? `#text` : node.kind === 'comment' ? `<!-- -->` : `<!DOCTYPE>`,
      summary: (node.kind === 'text' ? text : attrs) || (node.kind === 'comment' ? node.text.slice(0, 48) : ''),
    });
    const children = node.templateChildren || node.children;
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
  return { rows, truncated: stack.length > 0 };
}

export function AstTree(props: {
  doc: HtmlAstDocument;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { rows, truncated } = flattenAstRows(props.doc);
  return (
    <div className="ast-tree" data-ast-tree>
      <div className="ast-tree-head">AST 节点树 · {props.doc.stats.nodes} 节点 / 深度 {props.doc.stats.maxDepth}</div>
      <div className="ast-tree-list">
        {rows.map((row) => (
          <button
            key={row.node.id}
            type="button"
            className={`ast-tree-row ${props.selectedId === row.node.id ? 'active' : ''}`}
            data-ast-node={row.node.id}
            style={{ paddingLeft: `${8 + Math.min(row.node.depth, 16) * 12}px` }}
            onClick={() => props.onSelect(row.node.id)}
            title={`${row.node.id} · 行 ${row.node.range.startLine} · ${row.node.range.start}..${row.node.range.end}`}
          >
            <span className="ast-tree-tag">{row.label}</span>
            <span className="ast-tree-summary">{row.summary}</span>
            <span className="ast-tree-line">L{row.node.range.startLine}</span>
          </button>
        ))}
        {truncated && <div className="ast-tree-more">仅显示前 {rows.length} 行，底层 AST 与编辑仍覆盖全部节点</div>}
      </div>
    </div>
  );
}
