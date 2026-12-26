import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import {
  BLOCK_CATALOG, FREE_SLIDE_CANVAS, SLIDE_HEIGHT, SLIDE_WIDTH,
  defaultBlockFrame, type BlockFrame, type BlockType, type PageDocument, type ProjectDocument, type TextBlock,
} from '@web3d/project-model';
import { BlockBody } from '../blocks/BlockBody.tsx';
import {
  alignFrame, clampFrame, fitCanvasScale, frameToCss, smartAlignFrame, snapFrameToGrid,
  type AlignKind, type ResizeHandle,
} from './canvas-math.ts';
import { useCanvasInteraction } from './useCanvasInteraction.ts';

const HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export interface SlideCanvasProps {
  page: PageDocument;
  project: ProjectDocument;
  selectedBlockId: string | null;
  onSelectBlock: (id: string | null) => void;
  onUpdateBlock: (blockId: string, patch: Partial<TextBlock>) => void;
  onRemoveBlock: (blockId: string) => void;
  onDuplicateBlock: (blockId: string) => void;
  onAddBlock: (type: BlockType, patch?: Partial<TextBlock>) => void;
  onUpdatePage: (patch: Partial<Pick<PageDocument, 'title' | 'subtitle' | 'kind' | 'canvas'>>) => void;
}

/** PPT 式 16:9 固定画布：文本框与图形条可自由拖动、8 向缩放、对齐吸附、方向键微调。 */
export function SlideCanvas(props: SlideCanvasProps) {
  const { page, project, selectedBlockId } = props;
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.75);
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [gridSnapEnabled, setGridSnapEnabled] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const scale = zoom === 'fit' ? fitScale : zoom;

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth || Math.max(320, window.innerWidth - 460);
      const height = element.clientHeight || Math.max(240, window.innerHeight - 280);
      setFitScale(fitCanvasScale(width, height, 24));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener('resize', update);
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);

  const interaction = useCanvasInteraction({
    blocks: page.blocks,
    scale,
    snapEnabled,
    gridSnapEnabled,
    onSelect: (id) => { props.onSelectBlock(id); if (id !== editingId) setEditingId(null); },
    onUpdateFrame: (id, frame) => props.onUpdateBlock(id, { frame }),
  });

  const selected = page.blocks.find((block) => block.id === selectedBlockId) || null;
  const selectedFrame = selected ? (interaction.preview[selected.id] || selected.frame) : null;

  const commitFrame = (frame: BlockFrame | null) => {
    if (selected && frame) props.onUpdateBlock(selected.id, { frame: clampFrame(frame) });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
    if (!selected || !selected.frame) return;
    const step = event.shiftKey ? 20 : 2;
    if (event.key === 'ArrowLeft') { event.preventDefault(); commitFrame({ ...selected.frame, x: selected.frame.x - step }); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); commitFrame({ ...selected.frame, x: selected.frame.x + step }); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); commitFrame({ ...selected.frame, y: selected.frame.y - step }); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); commitFrame({ ...selected.frame, y: selected.frame.y + step }); }
    else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); props.onRemoveBlock(selected.id); }
    else if (event.key === 'Escape') { setEditingId(null); props.onSelectBlock(null); }
  };

  const onCanvasDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target !== canvasRef.current && !(event.target as HTMLElement).classList.contains('pe-canvas-surface')) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (event.clientX - rect.left) / scale;
    const y = (event.clientY - rect.top) / scale;
    const frame = clampFrame({ ...defaultBlockFrame('textbox', page.blocks.length, page.blocks.length + 1), x: Math.max(0, x - 180), y: Math.max(0, y - 40) });
    props.onAddBlock('textbox', { frame });
  };

  const maxZ = page.blocks.reduce((max, block) => Math.max(max, block.frame?.z ?? 0), 0);

  return (
    <div className="slide-canvas">
      <div className="slide-canvas-toolbar">
        <span className="slide-canvas-badge">16:9 固定画布 · {SLIDE_WIDTH} × {SLIDE_HEIGHT}</span>
        <button type="button" className="canvas-add-text" data-canvas-add-text onClick={() => props.onAddBlock('textbox', { frame: defaultBlockFrame('textbox', page.blocks.length, maxZ + 1) })}>+ 文本框</button>
        <label className="canvas-zoom">
          缩放
          <select data-canvas-zoom value={String(zoom)} onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}>
            <option value="fit">适应窗口 ({Math.round(fitScale * 100)}%)</option>
            {[0.5, 0.75, 1, 1.25].map((value) => <option key={value} value={value}>{Math.round(value * 100)}%</option>)}
          </select>
        </label>
        <label className="canvas-snap" title="拖动时对齐画布中心 / 边缘 / 其它对象（按住 Alt 临时关闭）">
          <input type="checkbox" data-canvas-snap checked={snapEnabled} onChange={(e) => setSnapEnabled(e.target.checked)} />
          吸附
        </label>
        <label className="canvas-snap" title="拖动时贴合 20px 网格">
          <input type="checkbox" data-canvas-grid checked={gridSnapEnabled} onChange={(e) => setGridSnapEnabled(e.target.checked)} />
          网格
        </label>
        <span className="canvas-sep" />
        <button type="button" className="canvas-mini" data-canvas-smart-align disabled={!selectedFrame} title="智能吸附到最近的画布 / 其它控件边缘或中心线，否则贴合网格" onClick={() => {
          if (!selectedFrame) return;
          const others = page.blocks.filter((block) => block.id !== selectedBlockId && block.frame).map((block) => block.frame!);
          commitFrame(smartAlignFrame(selectedFrame, others).frame);
        }}>智能对齐</button>
        <span className="canvas-group-label">对齐</span>
        {([
          ['left', '左'], ['centerH', '水平居中'], ['right', '右'],
          ['top', '上'], ['centerV', '垂直居中'], ['bottom', '下'],
        ] as [AlignKind, string][]).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className="canvas-mini"
            disabled={!selectedFrame}
            title={`对齐到画布：${label}`}
            onClick={() => selectedFrame && commitFrame(alignFrame(selectedFrame, kind))}
          >{label}</button>
        ))}
        <span className="canvas-sep" />
        <button type="button" className="canvas-mini" disabled={!selectedFrame} title="置于顶层" onClick={() => selectedFrame && commitFrame({ ...selectedFrame, z: maxZ + 1 })}>置顶</button>
        <button type="button" className="canvas-mini" disabled={!selectedFrame} title="置于底层" onClick={() => selectedFrame && commitFrame({ ...selectedFrame, z: 0 })}>置底</button>
        <button type="button" className="canvas-mini canvas-mode-toggle" title="切换为文档流排版" onClick={() => props.onUpdatePage({ canvas: { ...FREE_SLIDE_CANVAS, mode: 'flow' } })}>切为文档流</button>
      </div>
      <div className="slide-canvas-viewport" ref={viewportRef}>
        <div
          className="slide-canvas-frame"
          style={{ width: SLIDE_WIDTH * scale, height: SLIDE_HEIGHT * scale }}
        >
          <div
            ref={canvasRef}
            className="pe-canvas-surface"
            tabIndex={0}
            data-slide-canvas
            onKeyDown={onKeyDown}
            onDoubleClick={onCanvasDoubleClick}
            onPointerDown={(event) => {
              if (event.target === canvasRef.current || (event.target as HTMLElement).classList.contains('pe-canvas-surface')) {
                setEditingId(null);
                props.onSelectBlock(null);
              }
            }}
            style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          >
            <div className="pe-canvas-title" data-canvas-title>
              <input value={page.title} placeholder="点击输入页面标题" aria-label="页面标题" onChange={(e) => props.onUpdatePage({ title: e.target.value })} />
              <input className="pe-canvas-subtitle" value={page.subtitle} placeholder="副标题 / 一句话说明（可选）" aria-label="页面副标题" onChange={(e) => props.onUpdatePage({ subtitle: e.target.value })} />
            </div>
            {page.blocks.map((block) => {
              const frame: BlockFrame = interaction.preview[block.id] || block.frame || defaultBlockFrame(block.type, page.blocks.indexOf(block), page.blocks.indexOf(block) + 1);
              const selectedHere = selectedBlockId === block.id;
              const editing = editingId === block.id;
              const label = BLOCK_CATALOG.find((item) => item.type === block.type)?.label || block.type;
              return (
                <div
                  key={block.id}
                  className={`pe-canvas-block ${selectedHere ? 'selected' : ''} ${editing ? 'editing' : ''} ${interaction.activeId === block.id ? 'dragging' : ''}`}
                  data-canvas-block={block.id}
                  data-block-type={block.type}
                  style={frameToCss(frame)}
                  onPointerDown={(event) => interaction.beginMove(event, block)}
                  onDoubleClick={(event) => { event.stopPropagation(); setEditingId(block.id); props.onSelectBlock(block.id); }}
                >
                  {selectedHere ? (
                    <div className="pe-canvas-block-bar" onPointerDown={(event) => event.stopPropagation()}>
                      <span>{label}</span>
                      <button title="复制 (Ctrl+D)" onClick={(e) => { e.stopPropagation(); props.onDuplicateBlock(block.id); }}>⧉</button>
                      <button title="删除" onClick={(e) => { e.stopPropagation(); props.onRemoveBlock(block.id); }}>×</button>
                    </div>
                  ) : null}
                  <div className="pe-canvas-block-body" style={{ pointerEvents: editing ? 'auto' : 'none' }}>
                    <BlockBody block={block} pages={project.pages} project={project} onChange={(patch) => props.onUpdateBlock(block.id, patch)} />
                  </div>
                  {selectedHere ? HANDLES.map((handle) => (
                    <span
                      key={handle}
                      className={`pe-canvas-handle handle-${handle}`}
                      data-handle={handle}
                      title="拖拽调整大小"
                      onPointerDown={(event) => interaction.beginResize(event, block, handle)}
                    />
                  )) : null}
                </div>
              );
            })}
            {interaction.guides.vertical.map((x) => <span key={`v${x}`} className="pe-snap-guide vertical" style={{ left: x }} />)}
            {interaction.guides.horizontal.map((y) => <span key={`h${y}`} className="pe-snap-guide horizontal" style={{ top: y }} />)}
          </div>
        </div>
      </div>
      <div className="slide-canvas-status">
        单击选中并拖动 · 双击编辑文字 · 拖拽 8 个角/边缩放 · 方向键微调 2px（Shift 20px）· Alt 临时关闭吸附 · 双击空白页快速新建文本框
      </div>
    </div>
  );
}
