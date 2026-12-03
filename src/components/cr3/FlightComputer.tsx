import { useRef, useCallback, useEffect, useState } from 'react';
import masksJson from '@/data/cr3_masks.json';

const BASE = import.meta.env.BASE_URL + 'cr3/';

export type DrawMode = 'rotate' | 'pan' | 'pen' | 'dot' | 'line' | 'erase';

/** A pencil mark. It belongs to the disc it was drawn on (or 'fixed' off the discs) and turns with it.
 *  Coordinates are in that disc's own frame, as fractions of the dial size, centred (−0.5…0.5). */
export type Annotation =
  | { type: 'dot'; id: string; side: Side; layer: string; x: number; y: number }
  | { type: 'line'; id: string; side: Side; layer: string; x1: number; y1: number; x2: number; y2: number }
  | { type: 'path'; id: string; side: Side; layer: string; pts: [number, number][] };

type NewAnnotation = Annotation extends infer A ? (A extends Annotation ? Omit<A, 'id'> : never) : never;

export type AnnotateAction =
  | { action: 'add'; ann: NewAnnotation }
  | { action: 'remove'; id: string };

interface LayerDef {
  key: string;
  src: string;
  draggable: boolean;
}

const CALC_LAYERS: LayerDef[] = [
  { key: 'calc-rear', src: BASE + 'calc-rear.png', draggable: true },
  { key: 'calc-inner', src: BASE + 'calc-inner.png', draggable: true },
  { key: 'calc-cursor', src: BASE + 'calc-cursor.png', draggable: true },
];

const WIND_LAYERS: LayerDef[] = [
  { key: 'wind-rear', src: BASE + 'wind-rear.png', draggable: true },
  { key: 'wind-inner', src: BASE + 'wind-inner.png', draggable: true },
  { key: 'wind-overlay', src: BASE + 'wind-overlay.png', draggable: true },
  { key: 'wind-center', src: BASE + 'wind-center.png', draggable: false },
];

export type Side = 'calculator' | 'wind';

interface FlightComputerProps {
  side: Side;
  rotations: Record<string, number>;
  onRotate: (key: string, angle: number) => void;
  size: number;
  annotations?: Annotation[];
  drawMode?: DrawMode;
  onAnnotate?: (action: AnnotateAction) => void;
}

/** Where each disc can be held: its whole outline, pre-computed (tools/build_cr3_masks.py), no canvas read-back. */
interface Mask { n: number; bits: Uint8Array }
const MASKS: Record<string, Mask> = Object.fromEntries(
  Object.entries(masksJson as Record<string, { n: number; bits: string }>).map(([k, v]) => [
    k,
    { n: v.n, bits: Uint8Array.from(atob(v.bits), (c) => c.charCodeAt(0)) },
  ]),
);

/** A point on the screen, in a layer's own frame (undo the layer's rotation about the centre). */
function toLayer(fracX: number, fracY: number, rotationDeg: number): { x: number; y: number } {
  const dx = fracX - 0.5;
  const dy = fracY - 0.5;
  const rad = (-rotationDeg * Math.PI) / 180;
  return { x: dx * Math.cos(rad) - dy * Math.sin(rad), y: dx * Math.sin(rad) + dy * Math.cos(rad) };
}

/** Is this screen point on the layer's disc? */
function hitTest(key: string, fracX: number, fracY: number, rotationDeg: number): boolean {
  const m = MASKS[key];
  if (!m) return false;
  const p = toLayer(fracX, fracY, rotationDeg);
  const px = Math.floor((p.x + 0.5) * m.n);
  const py = Math.floor((p.y + 0.5) * m.n);
  if (px < 0 || px >= m.n || py < 0 || py >= m.n) return false;
  const i = py * m.n + px;
  return ((m.bits[i >> 3] >> (i & 7)) & 1) === 1;
}

function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(px, py, x1, y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return dist(px, py, x1 + t * dx, y1 + t * dy);
}

const INK = '#ef4444';

export function FlightComputer({
  side,
  rotations,
  onRotate,
  size,
  annotations = [],
  drawMode = 'rotate',
  onAnnotate,
}: FlightComputerProps) {
  const layers = side === 'calculator' ? CALC_LAYERS : WIND_LAYERS;

  const rot = useCallback((key: string) => (key === 'fixed' ? 0 : rotations[key] ?? 0), [rotations]);

  const activeLayer = useRef<string | null>(null);
  const startAngle = useRef(0);
  const startRotation = useRef(0);

  // drawing state (screen fractions while drawing; converted to the disc's frame when finished)
  const pendingLine = useRef<{ layer: string; x: number; y: number } | null>(null);
  const penPath = useRef<{ layer: string; pts: [number, number][] } | null>(null);
  const [preview, setPreview] = useState<Annotation | null>(null);

  // a new tool or side drops any half-drawn mark
  const [tool, setTool] = useState(`${drawMode}/${side}`);
  if (tool !== `${drawMode}/${side}`) {
    setTool(`${drawMode}/${side}`);
    setPreview(null);
  }
  useEffect(() => {
    pendingLine.current = null;
    penPath.current = null;
  }, [drawMode, side]);

  const getAngle = (clientX: number, clientY: number, rect: DOMRect) => {
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
  };

  /** the disc under a point: the topmost layer whose image is opaque there (the centre grommet counts as fixed) */
  const discAt = useCallback(
    (fx: number, fy: number) => {
      for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        if (hitTest(l.key, fx, fy, rot(l.key))) return l.draggable ? l.key : 'fixed';
      }
      return 'fixed';
    },
    [layers, rot],
  );

  const frac = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { fx: (e.clientX - rect.left) / rect.width, fy: (e.clientY - rect.top) / rect.height, rect };
  };

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const { fx, fy, rect } = frac(e);
      if (drawMode === 'pan') return; // the page moves the view

      if (drawMode !== 'rotate' && onAnnotate) {
        e.preventDefault();
        if (drawMode === 'dot') {
          const layer = discAt(fx, fy);
          const p = toLayer(fx, fy, rot(layer));
          onAnnotate({ action: 'add', ann: { type: 'dot', side, layer, x: p.x, y: p.y } });
          return;
        }
        if (drawMode === 'line') {
          if (!pendingLine.current) {
            const layer = discAt(fx, fy);
            const p = toLayer(fx, fy, rot(layer));
            pendingLine.current = { layer, x: p.x, y: p.y };
          } else {
            const s = pendingLine.current;
            const p = toLayer(fx, fy, rot(s.layer));
            onAnnotate({ action: 'add', ann: { type: 'line', side, layer: s.layer, x1: s.x, y1: s.y, x2: p.x, y2: p.y } });
            pendingLine.current = null;
            setPreview(null);
          }
          return;
        }
        if (drawMode === 'pen') {
          const layer = discAt(fx, fy);
          const p = toLayer(fx, fy, rot(layer));
          penPath.current = { layer, pts: [[p.x, p.y]] };
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
        if (drawMode === 'erase') {
          const THRESHOLD = 0.02;
          let closest: { id: string; d: number } | null = null;
          for (const a of annotations) {
            if (a.side !== side) continue;
            const p = toLayer(fx, fy, rot(a.layer));
            let d: number;
            if (a.type === 'dot') d = dist(p.x, p.y, a.x, a.y);
            else if (a.type === 'line') d = pointToSegmentDist(p.x, p.y, a.x1, a.y1, a.x2, a.y2);
            else {
              d = Infinity;
              for (let i = 1; i < a.pts.length; i++) {
                d = Math.min(d, pointToSegmentDist(p.x, p.y, a.pts[i - 1][0], a.pts[i - 1][1], a.pts[i][0], a.pts[i][1]));
              }
              if (a.pts.length === 1) d = dist(p.x, p.y, a.pts[0][0], a.pts[0][1]);
            }
            if (d < THRESHOLD && (!closest || d < closest.d)) closest = { id: a.id, d };
          }
          if (closest) onAnnotate({ action: 'remove', id: closest.id });
          return;
        }
      }

      // rotate: the topmost draggable disc under the pointer
      const draggable = layers.filter((l) => l.draggable);
      for (let i = draggable.length - 1; i >= 0; i--) {
        const layer = draggable[i];
        if (hitTest(layer.key, fx, fy, rotations[layer.key] ?? 0)) {
          e.preventDefault();
          activeLayer.current = layer.key;
          startAngle.current = getAngle(e.clientX, e.clientY, rect);
          startRotation.current = rotations[layer.key] ?? 0;
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
    },
    [layers, rotations, side, drawMode, onAnnotate, annotations, discAt, rot],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const { fx, fy, rect } = frac(e);
      if (drawMode === 'line' && pendingLine.current) {
        const s = pendingLine.current;
        const p = toLayer(fx, fy, rot(s.layer));
        setPreview({ type: 'line', id: 'preview', side, layer: s.layer, x1: s.x, y1: s.y, x2: p.x, y2: p.y });
        return;
      }
      if (drawMode === 'pen' && penPath.current) {
        const p = toLayer(fx, fy, rot(penPath.current.layer));
        const last = penPath.current.pts[penPath.current.pts.length - 1];
        if (dist(p.x, p.y, last[0], last[1]) > 0.002) penPath.current.pts.push([p.x, p.y]);
        setPreview({ type: 'path', id: 'preview', side, layer: penPath.current.layer, pts: [...penPath.current.pts] });
        return;
      }
      if (!activeLayer.current) return;
      if (e.buttons === 0) { activeLayer.current = null; return; } // the release went elsewhere (e.g. a pinch took it)
      e.preventDefault();
      onRotate(activeLayer.current, startRotation.current + getAngle(e.clientX, e.clientY, rect) - startAngle.current);
    },
    [onRotate, side, drawMode, rot],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (drawMode === 'pen' && penPath.current && onAnnotate) {
        const { layer, pts } = penPath.current;
        onAnnotate({ action: 'add', ann: { type: 'path', side, layer, pts } });
        penPath.current = null;
        setPreview(null);
      }
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      activeLayer.current = null;
    },
    [drawMode, onAnnotate, side],
  );

  const cursorForMode = drawMode === 'pan' ? 'move' : drawMode === 'rotate' ? 'grab' : drawMode === 'erase' ? 'pointer' : 'crosshair';
  const shown = [...annotations.filter((a) => a.side === side), ...(preview ? [preview] : [])];
  const byLayer = new Map<string, Annotation[]>();
  for (const a of shown) byLayer.set(a.layer, [...(byLayer.get(a.layer) ?? []), a]);
  const S = (v: number) => (v + 0.5) * size;

  return (
    <div className="relative" style={{ width: size, height: size }}>
      {layers.map((layer, i) => (
        <div
          key={layer.key}
          className="absolute"
          style={{
            width: size,
            height: size,
            zIndex: i + 1,
            transform: `rotate(${rotations[layer.key] ?? 0}deg)`,
            transformOrigin: 'center',
            pointerEvents: 'none',
            willChange: 'transform', // each disc on its own layer: turning it moves pixels, it does not repaint them
          }}
        >
          <img src={layer.src} alt="" draggable={false} decoding="async" className="h-full w-full select-none" />
        </div>
      ))}

      {/* pencil marks, each turning with its own disc; above all discs so they stay visible */}
      {[...byLayer.entries()].map(([layer, anns]) => (
        <svg
          key={layer}
          className="absolute"
          style={{ width: size, height: size, zIndex: 99, transform: `rotate(${rot(layer)}deg)`, transformOrigin: 'center', pointerEvents: 'none' }}
          viewBox={`0 0 ${size} ${size}`}
        >
          {anns.map((a) =>
            a.type === 'dot' ? (
              <circle key={a.id} cx={S(a.x)} cy={S(a.y)} r={4} fill={INK} />
            ) : a.type === 'line' ? (
              <line key={a.id} x1={S(a.x1)} y1={S(a.y1)} x2={S(a.x2)} y2={S(a.y2)} stroke={INK} strokeWidth={2} strokeDasharray={a.id === 'preview' ? '6 4' : undefined} />
            ) : (
              <polyline key={a.id} points={a.pts.map(([x, y]) => `${S(x)},${S(y)}`).join(' ')} fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            ),
          )}
        </svg>
      ))}

      {/* interaction surface: round, so the corners of the square let the page scroll */}
      <div
        className="absolute rounded-full"
        style={{ width: size, height: size, zIndex: 100, touchAction: 'none', cursor: cursorForMode }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
    </div>
  );
}
