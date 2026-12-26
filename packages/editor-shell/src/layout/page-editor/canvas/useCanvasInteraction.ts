import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { BlockFrame, TextBlock } from '@web3d/project-model';
import {
  nudgeFrame, resizeFrame, screenDeltaToCanvas, snapFrame, snapFrameToGrid,
  type ResizeHandle, type SnapGuides,
} from './canvas-math.ts';

export interface UseCanvasInteractionOptions {
  blocks: readonly TextBlock[];
  scale: number;
  snapEnabled: boolean;
  gridSnapEnabled?: boolean;
  onSelect: (id: string | null) => void;
  onUpdateFrame: (id: string, frame: BlockFrame) => void;
}

interface ActiveInteraction {
  mode: 'move' | 'resize';
  id: string;
  startX: number;
  startY: number;
  startFrame: BlockFrame;
  others: BlockFrame[];
}

/** 16:9 画布的指针交互：拖动预览、8 向缩放、对齐吸附、放开一次性提交（保证单步撤销）。 */
export function useCanvasInteraction(options: UseCanvasInteractionOptions) {
  const [preview, setPreview] = useState<Record<string, BlockFrame>>({});
  const [guides, setGuides] = useState<SnapGuides>({ vertical: [], horizontal: [] });
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeRef = useRef<ActiveInteraction | null>(null);
  const latestRef = useRef(options);
  latestRef.current = options;

  const begin = useCallback((
    event: ReactPointerEvent,
    block: TextBlock,
    mode: 'move' | 'resize',
  ) => {
    if (event.button !== 0) return;
    const frame = block.frame;
    if (!frame) return;
    event.stopPropagation();
    event.preventDefault();
    latestRef.current.onSelect(block.id);
    const others = latestRef.current.blocks
      .filter((item) => item.id !== block.id && item.frame)
      .map((item) => item.frame!);
    activeRef.current = {
      mode,
      id: block.id,
      startX: event.clientX,
      startY: event.clientY,
      startFrame: { ...frame },
      others,
    };
    setActiveId(block.id);
    setPreview({ [block.id]: { ...frame } });
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const active = activeRef.current;
      if (!active) return;
      const { scale, snapEnabled, gridSnapEnabled } = latestRef.current;
      const delta = screenDeltaToCanvas(event.clientX - active.startX, event.clientY - active.startY, scale);
      let next: BlockFrame;
      let nextGuides: SnapGuides = { vertical: [], horizontal: [] };
      if (active.mode === 'resize' && handleRef.current) {
        next = resizeFrame(active.startFrame, handleRef.current, delta.dx, delta.dy);
      } else {
        const moved = nudgeFrame(active.startFrame, delta.dx, delta.dy);
        const snapped = snapFrame(moved, active.others, 6, snapEnabled && !event.altKey);
        next = snapped.frame;
        nextGuides = snapped.guides;
        if (gridSnapEnabled && !nextGuides.vertical.length && !nextGuides.horizontal.length && !event.altKey) {
          next = snapFrameToGrid(next);
        }
      }
      latestFrameRef.current = { id: active.id, frame: next };
      setPreview({ [active.id]: next });
      setGuides(nextGuides);
    };
    const finish = (commit: boolean) => {
      const active = activeRef.current;
      if (!active) return;
      if (commit) {
        const current = latestRef.current.blocks.find((item) => item.id === active.id)?.frame;
        const changed = latestFrameRef.current?.id === active.id ? latestFrameRef.current.frame : undefined;
        if (changed && (!current || changed.x !== current.x || changed.y !== current.y || changed.w !== current.w || changed.h !== current.h)) {
          latestRef.current.onUpdateFrame(active.id, changed);
        }
      }
      activeRef.current = null;
      handleRef.current = null;
      latestFrameRef.current = null;
      setActiveId(null);
      setPreview({});
      setGuides({ vertical: [], horizontal: [] });
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, []);

  const handleRef = useRef<ResizeHandle | null>(null);
  const latestFrameRef = useRef<{ id: string; frame: BlockFrame } | null>(null);

  const beginMove = useCallback((event: ReactPointerEvent, block: TextBlock) => {
    begin(event, block, 'move');
  }, [begin]);

  const beginResize = useCallback((event: ReactPointerEvent, block: TextBlock, handle: ResizeHandle) => {
    handleRef.current = handle;
    begin(event, block, 'resize');
  }, [begin]);

  return { preview, guides, activeId, beginMove, beginResize };
}
