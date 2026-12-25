import type { NodeInstance, PortRef, TemplateDescriptor } from '@web3d/graph-model';
import { t } from '../app/localization.ts';
import { HEADER_HEIGHT, NODE_WIDTH, PORT_ROW_HEIGHT, samePort } from './canvas-utils.ts';

export interface NodeCardProps {
  node: NodeInstance;
  template: TemplateDescriptor;
  selected: boolean;
  connectingFrom: PortRef | null;
  onSelect: (id: string) => void;
  onDragStart: (id: string, event: React.PointerEvent) => void;
  onStartConnect: (port: PortRef) => void;
  onFinishConnect: (port: PortRef) => void;
  onDelete: (id: string) => void;
}

export function NodeCard({
  node, template, selected, connectingFrom, onSelect, onDragStart, onStartConnect, onFinishConnect, onDelete,
}: NodeCardProps) {
  const rows = Math.max(template.ports.inputs.length, template.ports.outputs.length);
  return (
    <div
      className={`node-card ${selected ? 'selected' : ''}`}
      style={{ left: node.position.x, top: node.position.y, width: NODE_WIDTH }}
      onPointerDown={() => onSelect(node.id)}
    >
      <div
        className="node-header"
        style={{ height: HEADER_HEIGHT }}
        onPointerDown={(e) => onDragStart(node.id, e)}
      >
        <span className="node-category">{t(`ui.category.${template.category}`)}</span>
        <span className="node-title">{t(template.labelKey)}</span>
        <button className="node-delete" title="删除节点" onPointerDown={(e) => e.stopPropagation()} onClick={() => onDelete(node.id)}>×</button>
      </div>
      <div className="node-ports" style={{ minHeight: rows * PORT_ROW_HEIGHT }}>
        {Array.from({ length: rows }, (_, index) => {
          const input = template.ports.inputs[index];
          const output = template.ports.outputs[index];
          return (
            <div className="node-port-row" style={{ height: PORT_ROW_HEIGHT }} key={index}>
              <div className="port-side input-side">
                {input && (
                  <>
                    <span
                      className={`port-dot ${samePort(connectingFrom, { nodeId: node.id, portId: input.id }) ? 'active' : ''}`}
                      onMouseUp={(e) => { e.stopPropagation(); onFinishConnect({ nodeId: node.id, portId: input.id }); }}
                    />
                    <span className="port-label">{t(input.labelKey)}</span>
                    <span className="port-type">{input.type}</span>
                  </>
                )}
              </div>
              <div className="port-side output-side">
                {output && (
                  <>
                    <span className="port-type">{output.type}</span>
                    <span className="port-label">{t(output.labelKey)}</span>
                    <span
                      className="port-dot output"
                      onMouseDown={(e) => { e.stopPropagation(); onStartConnect({ nodeId: node.id, portId: output.id }); }}
                    />
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="node-id">{node.id}</div>
    </div>
  );
}
