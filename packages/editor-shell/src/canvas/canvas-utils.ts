import type { NodeInstance, PortRef, TemplateDescriptor } from '@web3d/graph-model';

export const NODE_WIDTH = 216;
export const HEADER_HEIGHT = 34;
export const PORT_ROW_HEIGHT = 24;

export interface Point {
  x: number;
  y: number;
}

export function portPosition(
  node: NodeInstance,
  template: TemplateDescriptor,
  direction: 'inputs' | 'outputs',
  portId: string,
): Point {
  const index = Math.max(0, template.ports[direction].findIndex((p) => p.id === portId));
  return {
    x: node.position.x + (direction === 'inputs' ? 0 : NODE_WIDTH),
    y: node.position.y + HEADER_HEIGHT + index * PORT_ROW_HEIGHT + PORT_ROW_HEIGHT / 2,
  };
}

export function edgePath(from: Point, to: Point): string {
  const dx = Math.max(48, Math.abs(to.x - from.x) * 0.5);
  return `M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}`;
}

export function samePort(a: PortRef | null, b: PortRef): boolean {
  return !!a && a.nodeId === b.nodeId && a.portId === b.portId;
}

export function screenToCanvas(point: Point, pan: Point, zoom: number): Point {
  return { x: (point.x - pan.x) / zoom, y: (point.y - pan.y) / zoom };
}
