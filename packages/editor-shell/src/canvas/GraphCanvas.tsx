import { useRef, useState } from 'react';
import type { EditorAction, EditorState } from '../app/editor-state.ts';
import type { PortRef, TemplateLookup } from '@web3d/graph-model';
import { EdgeLayer } from './EdgeLayer.tsx';
import { NodeCard } from './NodeCard.tsx';
import { screenToCanvas, type Point } from './canvas-utils.ts';

export interface GraphCanvasProps {
  state: EditorState;
  templates: TemplateLookup;
  dispatch: React.Dispatch<EditorAction>;
  onRequestGroup: () => void;
}

type Interaction =
  | { kind: 'none' }
  | { kind: 'pan'; start: Point; pan: Point }
  | { kind: 'drag-node'; id: string; offset: Point }
  | { kind: 'box'; start: Point; current: Point };

export function GraphCanvas({ state, templates, dispatch, onRequestGroup }: GraphCanvasProps) {
  const [pan, setPan] = useState<Point>({ x: 20, y: 20 });
  const [zoom, setZoom] = useState(1);
  const [interaction, setInteraction] = useState<Interaction>({ kind: 'none' });
  const [cursor, setCursor] = useState<Point | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const localPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = containerRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handleWheel = (event: React.WheelEvent) => {
    event.preventDefault();
    const next = Math.min(2, Math.max(0.4, zoom * (event.deltaY > 0 ? 0.9 : 1.1)));
    setZoom(next);
  };

  const handleBackgroundDown = (event: React.PointerEvent) => {
    if (event.target !== event.currentTarget) return;
    const point = localPoint(event);
    if (event.shiftKey) {
      setInteraction({ kind: 'box', start: point, current: point });
    } else {
      setInteraction({ kind: 'pan', start: point, pan });
      dispatch({ type: 'select-node', id: null });
    }
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const screen = localPoint(event);
    const canvas = screenToCanvas(screen, pan, zoom);
    if (activeConnecting) setCursor(canvas);
    if (interaction.kind === 'pan') {
      setPan({ x: interaction.pan.x + screen.x - interaction.start.x, y: interaction.pan.y + screen.y - interaction.start.y });
    } else if (interaction.kind === 'drag-node') {
      dispatch({ type: 'move-node', id: interaction.id, position: { x: canvas.x - interaction.offset.x, y: canvas.y - interaction.offset.y } });
    } else if (interaction.kind === 'box') {
      setInteraction({ ...interaction, current: screen });
    }
  };

  const handlePointerUp = () => {
    if (interaction.kind === 'box') {
      const start = screenToCanvas(interaction.start, pan, zoom);
      const end = screenToCanvas(interaction.current, pan, zoom);
      const minX = Math.min(start.x, end.x);
      const maxX = Math.max(start.x, end.x);
      const minY = Math.min(start.y, end.y);
      const maxY = Math.max(start.y, end.y);
      const ids = state.graph.nodes.filter((n) => n.position.x >= minX && n.position.x <= maxX && n.position.y >= minY && n.position.y <= maxY).map((n) => n.id);
      dispatch({ type: 'select-area', ids });
    }
    setInteraction({ kind: 'none' });
    setCursor(null);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const nodeType = event.dataTransfer.getData('application/x-web3d-node');
    if (!nodeType) return;
    const point = screenToCanvas(localPoint(event), pan, zoom);
    dispatch({ type: 'add-node', nodeType, position: { x: Math.round(point.x), y: Math.round(point.y) } });
  };

  const startNodeDrag = (id: string, event: React.PointerEvent) => {
    const canvas = screenToCanvas(localPoint(event), pan, zoom);
    const node = state.graph.nodes.find((n) => n.id === id);
    if (!node) return;
    setInteraction({ kind: 'drag-node', id, offset: { x: canvas.x - node.position.x, y: canvas.y - node.position.y } });
  };

  const startConnect = (port: PortRef) => {
    dispatch({ type: 'set-issue', issue: null });
    setConnecting(port);
  };

  const [connecting, setConnecting] = useState<PortRef | null>(null);
  const activeConnecting = state.connectingFrom || connecting;

  const finishConnect = (port: PortRef) => {
    if (activeConnecting) dispatch({ type: 'connect', from: activeConnecting, to: port });
    setConnecting(null);
    setCursor(null);
  };

  const box = interaction.kind === 'box' ? {
    left: Math.min(interaction.start.x, interaction.current.x),
    top: Math.min(interaction.start.y, interaction.current.y),
    width: Math.abs(interaction.current.x - interaction.start.x),
    height: Math.abs(interaction.current.y - interaction.start.y),
  } : null;

  return (
    <div
      className="graph-canvas"
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handleBackgroundDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onMouseUp={() => { if (activeConnecting && !cursor) setConnecting(null); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <div className="canvas-toolbar">
        <button onClick={() => setZoom((z) => Math.min(2, z * 1.15))}>放大</button>
        <button onClick={() => setZoom((z) => Math.max(0.4, z * 0.85))}>缩小</button>
        <button onClick={() => { setPan({ x: 20, y: 20 }); setZoom(1); }}>复位视图</button>
        <button onClick={onRequestGroup} disabled={state.selectedNodeIds.length < 2}>分组选中 ({state.selectedNodeIds.length})</button>
        <span className="canvas-hint">Shift + 拖拽框选 · 拖拽输出端口到输入端口连线 · 点击连线删除</span>
      </div>
      <div className="canvas-world" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <EdgeLayer
          graph={state.graph}
          templates={templates}
          cursor={cursor}
          connectingFrom={activeConnecting}
          onRemoveEdge={(id) => dispatch({ type: 'remove-edge', id })}
        />
        {state.graph.nodes.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            template={templates[node.type]}
            selected={state.selectedNodeId === node.id || state.selectedNodeIds.includes(node.id)}
            connectingFrom={activeConnecting}
            onSelect={(id) => dispatch({ type: 'select-node', id })}
            onDragStart={startNodeDrag}
            onStartConnect={startConnect}
            onFinishConnect={finishConnect}
            onDelete={(id) => dispatch({ type: 'remove-node', id })}
          />
        ))}
      </div>
      {box && <div className="selection-box" style={box} />}
      {state.graph.groups?.map((group) => (
        <div className="group-badge" key={group.id}>{group.labelKey}: {group.nodeIds.length} 节点</div>
      ))}
    </div>
  );
}
