/**
 * 16:9 自由画布的纯几何计算（逻辑坐标 1280×720，不依赖 DOM）。
 * 编辑与导出共用同一套坐标语义：屏幕位移除以缩放比得到逻辑位移。
 */
import type { CSSProperties } from 'react';
import { SLIDE_HEIGHT, SLIDE_WIDTH, clamp, type BlockFrame } from '@web3d/project-model';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type AlignKind = 'left' | 'centerH' | 'right' | 'top' | 'centerV' | 'bottom';

export interface SnapGuides {
  vertical: number[];
  horizontal: number[];
}

export const MIN_FRAME_WIDTH = 60;
export const MIN_FRAME_HEIGHT = 36;
export const SNAP_THRESHOLD = 6;

/** 按容器可用空间计算「适应窗口」缩放比（上限 1，避免小页被放大失真）。 */
export function fitCanvasScale(width: number, height: number, padding = 48): number {
  const availableW = Math.max(1, width - padding);
  const availableH = Math.max(1, height - padding);
  return clamp(Math.min(1, availableW / SLIDE_WIDTH, availableH / SLIDE_HEIGHT), 0.45, 1.5);
}

export function screenDeltaToCanvas(dx: number, dy: number, scale: number): { dx: number; dy: number } {
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('scale 必须大于 0');
  return { dx: dx / scale, dy: dy / scale };
}

export function clampFrame(frame: BlockFrame): BlockFrame {
  const w = clamp(frame.w, MIN_FRAME_WIDTH, SLIDE_WIDTH);
  const h = clamp(frame.h, MIN_FRAME_HEIGHT, SLIDE_HEIGHT);
  return {
    ...frame,
    x: clamp(frame.x, 0, SLIDE_WIDTH - w),
    y: clamp(frame.y, 0, SLIDE_HEIGHT - h),
    w,
    h,
  };
}

export function nudgeFrame(frame: BlockFrame, dx: number, dy: number): BlockFrame {
  return clampFrame({ ...frame, x: frame.x + dx, y: frame.y + dy });
}

/** 从 8 个方向手柄缩放，保证最小尺寸且不越出画布。 */
export function resizeFrame(start: BlockFrame, handle: ResizeHandle, dx: number, dy: number): BlockFrame {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (handle.includes('w')) left = clamp(start.x + dx, 0, right - MIN_FRAME_WIDTH);
  if (handle.includes('e')) right = clamp(start.x + start.w + dx, left + MIN_FRAME_WIDTH, SLIDE_WIDTH);
  if (handle.includes('n')) top = clamp(start.y + dy, 0, bottom - MIN_FRAME_HEIGHT);
  if (handle.includes('s')) bottom = clamp(start.y + start.h + dy, top + MIN_FRAME_HEIGHT, SLIDE_HEIGHT);
  return { ...start, x: left, y: top, w: right - left, h: bottom - top };
}

function nearestSnap(value: number, targets: number[], threshold: number): { value: number; guide?: number } {
  let best = value;
  let guide: number | undefined;
  let distance = threshold + 1;
  for (const target of targets) {
    const d = Math.abs(value - target);
    if (d <= threshold && d < distance) {
      distance = d;
      best = target;
      guide = target;
    }
  }
  return { value: best, guide };
}

/**
 * 对齐吸附：把拖动块的左/中/右、上/中/下与画布及其他块对齐，返回吸附后的帧与参考线。
 * 按住 Alt 时调用方可跳过此函数实现自由移动。
 */
export function snapFrame(
  frame: BlockFrame,
  others: readonly BlockFrame[],
  threshold = SNAP_THRESHOLD,
  enabled = true,
): { frame: BlockFrame; guides: SnapGuides } {
  const empty: SnapGuides = { vertical: [], horizontal: [] };
  if (!enabled || threshold <= 0) return { frame, guides: empty };

  const xTargets = [0, SLIDE_WIDTH / 2, SLIDE_WIDTH];
  const yTargets = [0, SLIDE_HEIGHT / 2, SLIDE_HEIGHT];
  for (const other of others) {
    xTargets.push(other.x, other.x + other.w / 2, other.x + other.w);
    yTargets.push(other.y, other.y + other.h / 2, other.y + other.h);
  }

  const xCandidates = [frame.x, frame.x + frame.w / 2, frame.x + frame.w];
  const yCandidates = [frame.y, frame.y + frame.h / 2, frame.y + frame.h];
  const bestSnap = (candidates: number[], targets: number[]) => candidates
    .map((candidate) => {
      const snap = nearestSnap(candidate, targets, threshold);
      return { delta: snap.value - candidate, guide: snap.guide };
    })
    .reduce((best, current) => (
      current.guide !== undefined && Math.abs(current.delta) <= Math.abs(best.delta) ? current : best
    ), { delta: Number.POSITIVE_INFINITY, guide: undefined as number | undefined });
  const xSnap = bestSnap(xCandidates, xTargets);
  const ySnap = bestSnap(yCandidates, yTargets);

  const next = clampFrame({
    ...frame,
    x: frame.x + (xSnap.guide !== undefined ? xSnap.delta : 0),
    y: frame.y + (ySnap.guide !== undefined ? ySnap.delta : 0),
  });
  return {
    frame: next,
    guides: {
      vertical: xSnap.guide !== undefined ? [xSnap.guide] : [],
      horizontal: ySnap.guide !== undefined ? [ySnap.guide] : [],
    },
  };
}

export function alignFrame(frame: BlockFrame, kind: AlignKind): BlockFrame {
  switch (kind) {
    case 'left': return clampFrame({ ...frame, x: 0 });
    case 'centerH': return clampFrame({ ...frame, x: (SLIDE_WIDTH - frame.w) / 2 });
    case 'right': return clampFrame({ ...frame, x: SLIDE_WIDTH - frame.w });
    case 'top': return clampFrame({ ...frame, y: 0 });
    case 'centerV': return clampFrame({ ...frame, y: (SLIDE_HEIGHT - frame.h) / 2 });
    case 'bottom': return clampFrame({ ...frame, y: SLIDE_HEIGHT - frame.h });
  }
}

export function frameToCss(frame: BlockFrame): CSSProperties {
  return {
    left: `${frame.x}px`,
    top: `${frame.y}px`,
    width: `${frame.w}px`,
    height: `${frame.h}px`,
    zIndex: frame.z,
  };
}

/** 将逻辑帧转为发布 HTML 的百分比定位（与 16:9 纸张等比缩放一致）。 */
export function frameToPercent(frame: BlockFrame): { left: string; top: string; width: string; height: string; zIndex: number } {
  const round = (value: number) => Number(((value / SLIDE_WIDTH) * 100).toFixed(4));
  const roundY = (value: number) => Number(((value / SLIDE_HEIGHT) * 100).toFixed(4));
  return {
    left: `${round(frame.x)}%`,
    top: `${roundY(frame.y)}%`,
    width: `${round(frame.w)}%`,
    height: `${roundY(frame.h)}%`,
    zIndex: frame.z,
  };
}

/** 贴合网格（默认 20px 逻辑网格），用于按钮 / 下拉等控件快速整齐排列。 */
export function snapFrameToGrid(frame: BlockFrame, grid = 20): BlockFrame {
  if (grid <= 0) return clampFrame(frame);
  const snap = (value: number) => Math.round(value / grid) * grid;
  return clampFrame({ ...frame, x: snap(frame.x), y: snap(frame.y) });
}

/** 一键智能对齐：先按对象 / 画布边缘与中心线对齐（阈值 24px），否则贴合网格。 */
export function smartAlignFrame(frame: BlockFrame, others: readonly BlockFrame[], grid = 20): { frame: BlockFrame; guides: SnapGuides } {
  const result = snapFrame(frame, others, 24, true);
  if (result.guides.vertical.length || result.guides.horizontal.length) return result;
  return { frame: snapFrameToGrid(frame, grid), guides: { vertical: [], horizontal: [] } };
}

/** 多对象水平 / 垂直等距分布（保持首尾不动，重排中间对象）。 */
export function distributeFrames(frames: readonly BlockFrame[], axis: 'h' | 'v'): BlockFrame[] {
  if (frames.length < 3) return frames.map((frame) => ({ ...frame }));
  const sorted = [...frames].sort((a, b) => (axis === 'h' ? a.x - b.x : a.y - b.y));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = axis === 'h' ? first.x : first.y;
  const end = axis === 'h' ? last.x : last.y;
  const step = (end - start) / (sorted.length - 1);
  return sorted.map((frame, index) => clampFrame(
    axis === 'h' ? { ...frame, x: start + step * index } : { ...frame, y: start + step * index },
  ));
}
