import { useEffect, useMemo, useRef, useState } from 'react';
import { lineRangeOf, trimLineEnd, tokensInRange } from './token-helpers.ts';

const DARK_TOKEN_COLORS = [
  '#d4d4d4', '#569cd6', '#808080', '#9cdcfe', '#ce9178', '#ce9178', '#6a9955', '#b5cea8',
  '#c586c0', '#9cdcfe', '#dcdcaa', '#4ec9b0', '#9cdcfe', '#4ec9b0', '#569cd6', '#d7ba7d',
  '#d16969', '#d7ba7d', '#d4d4d4', '#4fc1ff', '#9cdcfe', '#4ec9b0',
];
const LIGHT_TOKEN_COLORS = [
  '#1f2937', '#800000', '#800000', '#0451a5', '#a31515', '#a31515', '#008000', '#098658',
  '#0000ff', '#333333', '#795e26', '#267f99', '#001080', '#267f99', '#af00db', '#800000',
  '#811f3f', '#800000', '#333333', '#0070c1', '#0451a5', '#267f99',
];

function useDocumentTheme(): 'dark' | 'light' {
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light') ? 'light' : 'dark');
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const el = document.documentElement;
    const obs = new MutationObserver(() => setTheme(el.getAttribute('data-theme') === 'light' ? 'light' : 'dark'));
    obs.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  return theme;
}

export interface MinimapProps {
  source: string;
  tokens: Uint32Array;
  lineStarts: Uint32Array;
  visibleLines: number[];
  scrollTop: number;
  viewportHeight: number;
  totalHeight: number;
  highlightRange?: { start: number; end: number } | null;
  onScrollTo: (top: number) => void;
}

/** VS Code 风格代码缩略图（Minimap）：按 Token 颜色绘制字符块、视口滑块与选区条。 */
export function Minimap(props: MinimapProps) {
  const { source, tokens, lineStarts, visibleLines, scrollTop, viewportHeight, totalHeight, onScrollTo } = props;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [height, setHeight] = useState(300);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const theme = useDocumentTheme();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setHeight(Math.max(80, el.clientHeight || 300));
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, []);

  const palette = theme === 'light' ? LIGHT_TOKEN_COLORS : DARK_TOKEN_COLORS;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const width = 96;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const n = visibleLines.length;
    if (n > 0) {
      const rowScale = Math.max(1, n / Math.max(1, height - 4));
      const drawnRows = Math.min(n, Math.max(1, Math.floor(height - 4)));
      for (let r = 0; r < drawnRows; r += 1) {
        const lineIdx = visibleLines[Math.min(n - 1, Math.floor(r * rowScale))];
        if (lineIdx === undefined || lineIdx >= lineStarts.length) continue;
        const range = lineRangeOf(lineStarts, lineIdx, source.length);
        const end = Math.min(range.end, trimLineEnd(source, range.start, range.end));
        const limitEnd = Math.min(end, range.start + 240);
        if (limitEnd <= range.start) continue;
        const spans = tokensInRange(tokens, range.start, limitEnd);
        const y = 2 + r * ((height - 4) / drawnRows);
        for (const t of spans) {
          const s = Math.max(range.start, t.start);
          const e = Math.min(limitEnd, t.end);
          if (e <= s || t.kind === 0 || t.kind === 2 || t.kind === 18) continue;
          const x = 4 + (s - range.start) * 0.62;
          const w = Math.max(1.5, (e - s) * 0.62 - 0.6);
          ctx.fillStyle = palette[t.kind] || palette[0];
          ctx.globalAlpha = 0.72;
          ctx.fillRect(x, y, Math.min(w, width - x - 4), 1.6);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 外部高亮区间在缩略图上标记为亮条
    if (props.highlightRange && props.highlightRange.end > props.highlightRange.start) {
      ctx.fillStyle = '#4c8dff';
      const ratio = props.highlightRange.start / Math.max(1, source.length);
      const h = Math.max(2, ((props.highlightRange.end - props.highlightRange.start) / Math.max(1, source.length)) * height);
      ctx.fillRect(0, Math.max(0, Math.min(height - h, ratio * height)), 3, h);
    }
  }, [source, tokens, lineStarts, visibleLines, height, palette, props.highlightRange]);

  const maxScroll = Math.max(0, totalHeight - viewportHeight);
  const sliderH = totalHeight > 0 ? Math.max(24, Math.min(height, (viewportHeight / totalHeight) * height)) : height;
  const sliderTop = totalHeight > 0 ? Math.min(Math.max(0, height - sliderH), (scrollTop / totalHeight) * height) : 0;

  const scrollFromClientY = (clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    onScrollTo(Math.max(0, Math.min(maxScroll, ratio * totalHeight - viewportHeight / 2)));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollFromClientY(e.clientY);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) setHoverY(e.clientY - rect.top);
    if (e.currentTarget.hasPointerCapture(e.pointerId) && e.buttons === 1) scrollFromClientY(e.clientY);
  };

  const hoverLine = useMemo(() => {
    if (hoverY === null || visibleLines.length === 0 || height <= 0) return null;
    const idx = Math.min(visibleLines.length - 1, Math.floor((hoverY / height) * visibleLines.length));
    return (visibleLines[idx] ?? 0) + 1;
  }, [hoverY, height, visibleLines]);

  return (
    <div className="wb-minimap" ref={wrapRef} data-code-minimap>
      <canvas
        ref={canvasRef}
        className="wb-minimap-canvas"
        style={{ width: 96, height: '100%' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHoverY(null)}
        title={hoverLine ? `缩略图 · 跳转到第 ${hoverLine} 行` : '代码缩略图'}
      />
      <div
        className="wb-minimap-slider"
        style={{ top: sliderTop, height: sliderH }}
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget.parentElement?.querySelector('canvas'))?.setPointerCapture?.(e.pointerId);
          onScrollTo(Math.max(0, Math.min(maxScroll, ((e.clientY - (canvasRef.current?.getBoundingClientRect().top || 0)) / height) * totalHeight - sliderH * (totalHeight / Math.max(1, height)) / 2)));
        }}
      />
    </div>
  );
}
