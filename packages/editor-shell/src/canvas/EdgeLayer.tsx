import type { GraphDocument, PortRef, TemplateLookup } from '@web3d/graph-model';
import { edgePath, portPosition, type Point } from './canvas-utils.ts';

export interface EdgeLayerProps {
  graph: GraphDocument;
  templates: TemplateLookup;
  cursor: Point | null;
  connectingFrom: PortRef | null;
  onRemoveEdge: (id: string) => void;
}

export function EdgeLayer({ graph, templates, cursor, connectingFrom, onRemoveEdge }: EdgeLayerProps) {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const paths = graph.edges.map((edge) => {
    const fromNode = nodeMap.get(edge.from.nodeId);
    const toNode = nodeMap.get(edge.to.nodeId);
    if (!fromNode || !toNode) return null;
    const from = portPosition(fromNode, templates[fromNode.type], 'outputs', edge.from.portId);
    const to = portPosition(toNode, templates[toNode.type], 'inputs', edge.to.portId);
    return { id: edge.id, d: edgePath(from, to) };
  }).filter((p): p is { id: string; d: string } => p !== null);

  let pending: string | null = null;
  if (connectingFrom && cursor) {
    const node = nodeMap.get(connectingFrom.nodeId);
    if (node) {
      const from = portPosition(node, templates[node.type], 'outputs', connectingFrom.portId);
      pending = edgePath(from, cursor);
    }
  }

  return (
    <svg className="edge-layer" width="4000" height="3000">
      {paths.map((p) => (
        <g key={p.id} onClick={() => onRemoveEdge(p.id)} className="edge-group">
          <path d={p.d} className="edge-hit" />
          <path d={p.d} className="edge-line" />
        </g>
      ))}
      {pending && <path d={pending} className="edge-pending" />}
    </svg>
  );
}
