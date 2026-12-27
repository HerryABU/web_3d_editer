import { useEffect, useState } from 'react';
import type { HtmlAstEdit, HtmlAstNode } from '@web3d/web-source-parser';

export function NodeInspector(props: {
  node: HtmlAstNode | null;
  onEdit: (edit: HtmlAstEdit) => void;
}) {
  const { node } = props;
  const [tag, setTag] = useState('');
  const [text, setText] = useState('');
  const [attrName, setAttrName] = useState('');
  const [attrValue, setAttrValue] = useState('');
  const [newTag, setNewTag] = useState('div');

  useEffect(() => {
    setTag(node?.name || '');
    setText(node?.text || '');
    setAttrName('');
    setAttrValue('');
  }, [node?.id, node?.name, node?.text]);

  if (!node) return <div className="ast-inspector empty">选择左侧 AST 节点以编辑标签、属性、文本或结构</div>;

  return (
    <div className="ast-inspector" data-ast-inspector>
      <div className="ast-inspector-head">
        <strong>{node.id} · {node.kind === 'element' ? `<${node.name}>` : node.name}</strong>
        <span>行 {node.range.startLine} · 偏移 {node.range.start}–{node.range.end}</span>
      </div>
      {node.kind === 'element' && (
        <>
          <div className="ast-field-row">
            <label>标签名
              <input data-ast-tag value={tag} onChange={(e) => setTag(e.target.value)} />
            </label>
            <button type="button" data-ast-rename onClick={() => props.onEdit({ type: 'rename-tag', id: node.id, name: tag })}>重命名</button>
          </div>
          <div className="ast-attrs">
            <div className="ast-section-title">属性（{node.attrs.length}）</div>
            {node.attrs.map((attr) => (
              <div className="ast-attr-row" key={attr.name}>
                <span className="ast-attr-name">{attr.name}</span>
                <input
                  data-ast-attr-value={attr.name}
                  value={attr.value}
                  onChange={(e) => props.onEdit({ type: 'set-attr', id: node.id, name: attr.name, value: e.target.value })}
                />
                <button type="button" data-ast-attr-remove={attr.name} onClick={() => props.onEdit({ type: 'remove-attr', id: node.id, name: attr.name })}>×</button>
              </div>
            ))}
            <div className="ast-attr-row">
              <input placeholder="属性名" data-ast-new-attr-name value={attrName} onChange={(e) => setAttrName(e.target.value)} />
              <input placeholder="属性值" data-ast-new-attr-value value={attrValue} onChange={(e) => setAttrValue(e.target.value)} />
              <button type="button" data-ast-add-attr disabled={!attrName.trim()} onClick={() => {
                props.onEdit({ type: 'set-attr', id: node.id, name: attrName.trim(), value: attrValue });
                setAttrName('');
                setAttrValue('');
              }}>+</button>
            </div>
          </div>
        </>
      )}
      {(node.kind === 'text' || node.kind === 'comment' || node.kind === 'element') && (
        <div className="ast-field-row ast-text-row">
          <label>{node.kind === 'element' ? '内部文本（替换子元素）' : '文本内容'}
            <textarea data-ast-text rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" data-ast-set-text onClick={() => props.onEdit({ type: 'set-text', id: node.id, text })}>写入文本</button>
        </div>
      )}
      <div className="ast-actions">
        <div className="ast-section-title">结构操作</div>
        <div className="ast-field-row">
          <input data-ast-new-tag value={newTag} onChange={(e) => setNewTag(e.target.value)} />
          <button type="button" data-ast-append onClick={() => props.onEdit({ type: 'append-child', parentId: node.id, node: { name: newTag, text: '' } })}>追加子节点</button>
          <button type="button" data-ast-before onClick={() => props.onEdit({ type: 'insert-before', siblingId: node.id, node: { name: newTag, text: '' } })}>前插</button>
          <button type="button" data-ast-after onClick={() => props.onEdit({ type: 'insert-after', siblingId: node.id, node: { name: newTag, text: '' } })}>后插</button>
        </div>
        <div className="ast-field-row">
          <button type="button" data-ast-duplicate onClick={() => props.onEdit({ type: 'duplicate-node', id: node.id })}>复制节点</button>
          <button type="button" data-ast-wrap onClick={() => props.onEdit({ type: 'wrap-node', id: node.id, tag: newTag })}>包裹为 &lt;{newTag}&gt;</button>
          <button type="button" data-ast-remove onClick={() => props.onEdit({ type: 'remove-node', id: node.id })}>删除节点</button>
        </div>
      </div>
    </div>
  );
}
