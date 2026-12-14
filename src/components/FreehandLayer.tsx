import { useCallback, useEffect, useMemo, useRef } from 'react';
import { BOOK_METRICS, INK_PALETTE } from '../lib/ink';
import { generateUuid } from '../lib/dateUtils';
import type {
  HandwritingStroke,
  InkColor,
  StrokePoint,
  WritingMode,
} from '../types/diary';

interface FreehandLayerProps {
  pageNumber: number;
  strokes: HandwritingStroke[];
  mode: WritingMode;
  inkColor: InkColor;
  nibSize: number;
  onChangeStrokes: (pageNumber: number, nextStrokes: HandwritingStroke[]) => void;
}

/**
 * Convert stroke points with pressure/velocity into a smooth tapered SVG path
 * (filled ribbon polygon) so strokes retain calligraphic weight variations
 * AND survive StPageFlip's DOM cloneNode() during page turns.
 */
function buildCalligraphicPath(points: StrokePoint[], baseWidth: number): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    const r = Math.max(0.7, (baseWidth * (0.55 + p.pressure * 0.9)) / 2);
    return `M ${p.x - r} ${p.y} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`;
  }

  const leftEdge: [number, number][] = [];
  const rightEdge: [number, number][] = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const curr = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;

    // Combine true stylus pressure with velocity-based taper for mouse/touch
    const dt = Math.max(1, next.t - prev.t);
    const speed = dist / dt;
    const velocityFactor = Math.max(0.65, Math.min(1.25, 1.18 - speed * 0.14));
    const pressureFactor = curr.pressure > 0 && curr.pressure !== 0.5
      ? 0.45 + curr.pressure * 1.1
      : velocityFactor;

    // Gentle taper at stroke ends
    const endTaper =
      i === 0 || i === points.length - 1
        ? 0.65
        : i === 1 || i === points.length - 2
          ? 0.85
          : 1;

    const halfW = Math.max(0.55, (baseWidth * pressureFactor * endTaper) / 2);
    leftEdge.push([curr.x + nx * halfW, curr.y + ny * halfW]);
    rightEdge.push([curr.x - nx * halfW, curr.y - ny * halfW]);
  }

  const parts: string[] = [];
  parts.push(`M ${leftEdge[0][0].toFixed(2)} ${leftEdge[0][1].toFixed(2)}`);

  for (let i = 1; i < leftEdge.length; i++) {
    const prev = leftEdge[i - 1];
    const curr = leftEdge[i];
    const mx = ((prev[0] + curr[0]) / 2).toFixed(2);
    const my = ((prev[1] + curr[1]) / 2).toFixed(2);
    parts.push(`Q ${prev[0].toFixed(2)} ${prev[1].toFixed(2)} ${mx} ${my}`);
  }
  const lastL = leftEdge[leftEdge.length - 1];
  parts.push(`L ${lastL[0].toFixed(2)} ${lastL[1].toFixed(2)}`);

  for (let i = rightEdge.length - 1; i >= 0; i--) {
    const curr = rightEdge[i];
    if (i === rightEdge.length - 1) {
      parts.push(`L ${curr[0].toFixed(2)} ${curr[1].toFixed(2)}`);
    } else {
      const next = rightEdge[i + 1];
      const mx = ((next[0] + curr[0]) / 2).toFixed(2);
      const my = ((next[1] + curr[1]) / 2).toFixed(2);
      parts.push(`Q ${next[0].toFixed(2)} ${next[1].toFixed(2)} ${mx} ${my}`);
    }
  }

  parts.push('Z');
  return parts.join(' ');
}

function pointNearStroke(x: number, y: number, stroke: HandwritingStroke, radius: number): boolean {
  for (const pt of stroke.points) {
    if (Math.hypot(pt.x - x, pt.y - y) <= radius) {
      return true;
    }
  }
  return false;
}

export function FreehandLayer({
  pageNumber,
  strokes,
  mode,
  inkColor,
  nibSize,
  onChangeStrokes,
}: FreehandLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<HandwritingStroke | null>(null);
  const isErasingRef = useRef(false);
  const isInteractive = mode === 'handwriting' || mode === 'eraser';
  const strokesRef = useRef(strokes);
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  const svgPaths = useMemo(
    () =>
      strokes.map((s) => ({
        id: s.id,
        fill: INK_PALETTE[s.color]?.color ?? INK_PALETTE['blue-black'].color,
        d: buildCalligraphicPath(s.points, s.baseWidth),
      })),
    [strokes]
  );

  const getLocalPoint = useCallback((e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = BOOK_METRICS.writingWidth / (rect.width || BOOK_METRICS.writingWidth);
    const scaleY = BOOK_METRICS.writingHeight / (rect.height || BOOK_METRICS.writingHeight);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
      pressure: e.pressure > 0 ? e.pressure : 0.5,
      t: performance.now(),
    };
  }, []);

  const drawLiveStrokeOnCanvas = useCallback((stroke: HandwritingStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!stroke || stroke.points.length === 0) return;

    const dpr = canvas.width / BOOK_METRICS.writingWidth;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = INK_PALETTE[stroke.color]?.wetColor ?? '#253f70';
    const path = new Path2D(buildCalligraphicPath(stroke.points, stroke.baseWidth));
    ctx.fill(path);
    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = BOOK_METRICS.writingWidth * dpr;
    canvas.height = BOOK_METRICS.writingHeight * dpr;
  }, []);

  const eraseAt = useCallback(
    (x: number, y: number) => {
      const current = strokesRef.current;
      const filtered = current.filter((s) => !pointNearStroke(x, y, s, 14));
      if (filtered.length !== current.length) {
        onChangeStrokes(pageNumber, filtered);
      }
    },
    [onChangeStrokes, pageNumber]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isInteractive) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const pt = getLocalPoint(e);
    if (mode === 'eraser') {
      isErasingRef.current = true;
      eraseAt(pt.x, pt.y);
      return;
    }

    const stroke: HandwritingStroke = {
      id: generateUuid(),
      color: inkColor,
      baseWidth: nibSize,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    drawLiveStrokeOnCanvas(stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isInteractive) return;
    if (mode === 'eraser' && isErasingRef.current) {
      e.stopPropagation();
      const pt = getLocalPoint(e);
      eraseAt(pt.x, pt.y);
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;
    e.stopPropagation();

    const pt = getLocalPoint(e);
    const prev = active.points[active.points.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) {
      return;
    }
    active.points.push(pt);
    drawLiveStrokeOnCanvas(active);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isErasingRef.current) {
      isErasingRef.current = false;
    }
    const active = activeStrokeRef.current;
    if (!active) return;
    e.stopPropagation();

    activeStrokeRef.current = null;
    drawLiveStrokeOnCanvas(null);

    if (active.points.length > 0) {
      onChangeStrokes(pageNumber, [...strokesRef.current, active]);
    }
  };

  return (
    <div
      className={`freehand-layer ${isInteractive ? 'is-drawing-active' : ''} ${
        mode === 'eraser' ? 'is-eraser' : ''
      }`}
    >
      {/* Vector SVG layer so committed handwriting survives StPageFlip cloneNode() */}
      <svg
        className="freehand-svg"
        viewBox={`0 0 ${BOOK_METRICS.writingWidth} ${BOOK_METRICS.writingHeight}`}
        preserveAspectRatio="none"
      >
        {svgPaths.map((p) => (
          <path key={p.id} d={p.d} fill={p.fill} className="freehand-ink-path" />
        ))}
      </svg>

      {/* High-FPS Canvas for active pointer stroke */}
      <canvas
        ref={canvasRef}
        className="freehand-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onMouseDown={(e) => {
          if (isInteractive) e.stopPropagation();
        }}
        onTouchStart={(e) => {
          if (isInteractive) e.stopPropagation();
        }}
      />
    </div>
  );
}
