import type { BlockType } from './blocks.ts';
import { isWidgetType, widgetDefaultFrame } from './widgets.ts';

/** 16:9 幻灯片逻辑坐标系（编辑器固定 1280×720，导出按比例缩放）。 */
export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;

export type PageCanvasMode = 'free' | 'flow';

export interface PageCanvas {
  width: number;
  height: number;
  /** free：绝对定位、可自由拖动缩放的 PPT 画布；flow：原有文档流排版 */
  mode: PageCanvasMode;
}

/** 块在 16:9 画布上的几何位置（逻辑像素，z 决定叠放顺序）。 */
export interface BlockFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
}

export const FREE_SLIDE_CANVAS: PageCanvas = { width: SLIDE_WIDTH, height: SLIDE_HEIGHT, mode: 'free' };

const DEFAULT_SIZES: Record<string, { x: number; y: number; w: number; h: number }> = {
  heading: { x: 80, y: 64, w: 720, h: 80 },
  textbox: { x: 80, y: 180, w: 440, h: 150 },
  paragraph: { x: 80, y: 180, w: 620, h: 110 },
  bullets: { x: 80, y: 220, w: 560, h: 180 },
  callout: { x: 80, y: 400, w: 620, h: 96 },
  stat: { x: 80, y: 500, w: 220, h: 96 },
  button: { x: 80, y: 600, w: 190, h: 56 },
  dropdown: { x: 80, y: 540, w: 240, h: 64 },
  input: { x: 80, y: 460, w: 260, h: 64 },
  checkbox: { x: 80, y: 420, w: 200, h: 52 },
  slider: { x: 80, y: 500, w: 300, h: 64 },
  formula: { x: 80, y: 300, w: 520, h: 100 },
  stateText: { x: 80, y: 420, w: 520, h: 96 },
  shape: { x: 80, y: 340, w: 620, h: 44 },
  scene3d: { x: 640, y: 150, w: 560, h: 380 },
};

/** 连续插入时错开位置，避免新对象完全重叠。 */
export function defaultBlockFrame(type: BlockType, index = 0, z = index + 1): BlockFrame {
  if (isWidgetType(type)) return widgetDefaultFrame(type, index, z);
  const base = DEFAULT_SIZES[type] || DEFAULT_SIZES.textbox;
  const offset = (index % 6) * 24;
  return {
    x: Math.min(base.x + offset, SLIDE_WIDTH - base.w - 16),
    y: Math.min(base.y + offset, SLIDE_HEIGHT - base.h - 16),
    w: base.w,
    h: base.h,
    z,
  };
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 清洗外部传入的块坐标，保证落在 16:9 画布内且尺寸不小于 40×28。 */
export function sanitizeBlockFrame(raw: unknown, fallback?: BlockFrame): BlockFrame | undefined {
  if (!raw || typeof raw !== 'object') return fallback;
  const entry = raw as Record<string, unknown>;
  const base = fallback ?? defaultBlockFrame('textbox');
  const w = clamp(finite(entry.w, base.w), 40, SLIDE_WIDTH);
  const h = clamp(finite(entry.h, base.h), 28, SLIDE_HEIGHT);
  return {
    x: clamp(finite(entry.x, base.x), 0, SLIDE_WIDTH - w),
    y: clamp(finite(entry.y, base.y), 0, SLIDE_HEIGHT - h),
    w,
    h,
    z: clamp(Math.round(finite(entry.z, base.z)), 0, 9999),
  };
}

/** 只接受 1280×720 PPT 画布；旧版 flow 文档流加载时自动归一为 free。 */
export function sanitizePageCanvas(raw: unknown): PageCanvas | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const entry = raw as Record<string, unknown>;
  if (entry.mode !== 'free' && entry.mode !== 'flow') return undefined;
  return { ...FREE_SLIDE_CANVAS };
}
