import { memo, useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import L from 'leaflet';
import { CHART, type Pt } from '@/lib/vfr/geo';

/**
 * The navigation tools of FPL deck 3 (070 Part 3, "Constructing the route"), laid on the chart at true scale:
 * the 128 mm transparent square protractor (our design, public/vfr/tools/protractor-128mm.svg, copied from
 * rebuild/fpl3/work/figs/wp9/protractor_ours.svg) and a pair of dividers. Positions are kept in chart pixels,
 * so a tool stays where it was put while the chart is panned and zoomed.
 */

import { PX_PER_MM, type Placed, type Dividers, type Grab } from '@/lib/vfr/teach';
export { PX_PER_MM, type Placed, type Dividers };
/** Chart pixels per nautical mile: 1 852 m at 1:250 000 is 7.408 mm. */
export const NM_PX = (1852 / 250) * PX_PER_MM;
const PROTRACTOR_MM = 128;
const BAND_MM = 12; // the scale band round the edge: where the protractor is held


interface View { s: number; ox: number; oy: number; zooming: boolean }

/** Chart pixels → screen pixels of the map container, kept in step with pan and zoom. */
function useView(map: L.Map): View {
  const zooming = useRef(false);
  const read = (): View => {
    const s = 2 ** (map.getZoom() - CHART.maxZoom);
    const o = map.latLngToContainerPoint(map.unproject([0, 0], CHART.maxZoom));
    return { s, ox: o.x, oy: o.y, zooming: zooming.current };
  };
  const [v, setV] = useState<View>(read);
  useEffect(() => {
    const upd = () => setV(read());
    const start = () => { zooming.current = true; upd(); };
    const end = () => { zooming.current = false; upd(); };
    map.on('move resize viewreset', upd);
    map.on('zoomstart', start);
    map.on('zoomend', end);
    return () => { map.off('move resize viewreset', upd); map.off('zoomstart', start); map.off('zoomend', end); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return v;
}

/** Told when a tool is taken hold of and let go: Teach me judges a step only once the tool is put down. */
let holding: ((held: boolean) => void) | undefined;

/** Drag with mouse, pen or finger; the handler gets the pointer in container pixels. */
function startDrag(e: RPE<SVGElement>, map: L.Map, move: (x: number, y: number) => void) {
  e.preventDefault();
  e.stopPropagation();
  const el = e.currentTarget;
  const box = el.ownerSVGElement!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  map.dragging.disable();
  holding?.(true);
  // Shift held: the tool follows the pointer at a fifth of its speed, for the last millimetre or degree
  let lx = e.clientX, ly = e.clientY, vx = e.clientX - box.left, vy = e.clientY - box.top;
  const mv = (ev: PointerEvent) => {
    const k = ev.shiftKey ? 0.2 : 1;
    vx += (ev.clientX - lx) * k; vy += (ev.clientY - ly) * k; lx = ev.clientX; ly = ev.clientY;
    move(vx, vy);
  };
  const up = () => {
    el.removeEventListener('pointermove', mv as EventListener);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    map.dragging.enable();
    holding?.(false);
  };
  el.addEventListener('pointermove', mv as EventListener);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
const local = (e: RPE<SVGElement>) => {
  const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

/** Bearing of a screen vector, clockwise from the screen's up, 0–360. */
const bearing = (dx: number, dy: number) => ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
const grip = { pointerEvents: 'auto', touchAction: 'none' } as const;
/** A finger needs a bigger target than a mouse. */
const COARSE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const HIT = COARSE ? 24 : 14;

/** "Take hold here": an amber ring that breathes. SMIL, so it needs no stylesheet and stops with the element. */
function Pulse({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={r} fill="rgba(245,158,11,0.25)" stroke="#f59e0b" strokeWidth={3}>
        <animate attributeName="r" values={`${r};${r * 1.6};${r}`} dur="1.4s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="1;0.35;1" dur="1.4s" repeatCount="indefinite" />
      </circle>
    </g>
  );
}

/** The square protractor, true size. Held by its scale band (drag to move) and turned by the N handle. */
function Protractor({ p, v, map, onChange, grab }: { p: Placed; v: View; map: L.Map; onChange: (p: Placed) => void; grab?: Grab | null }) {
  const cx = p.x * v.s + v.ox, cy = p.y * v.s + v.oy;
  const k = PX_PER_MM * v.s; // screen px per mm
  const h = (PROTRACTOR_MM / 2) * k, i = h - BAND_MM * k;
  const move = (e: RPE<SVGElement>) => {
    const s0 = local(e), px = p.x, py = p.y;
    startDrag(e, map, (x, y) => onChange({ ...p, x: px + (x - s0.x) / v.s, y: py + (y - s0.y) / v.s }));
  };
  const turn = (e: RPE<SVGElement>) => startDrag(e, map, (x, y) => onChange({ ...p, rot: bearing(x - cx, y - cy) }));
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${p.rot})`} aria-label="Protractor">
      {/* plastic: frosted where the scale is read, nearly clear in the middle so the meridian and the leg show */}
      <rect x={-h + 2} y={-h + 3} width={2 * h} height={2 * h} fill="rgba(0,0,0,0.16)" />
      <rect x={-h} y={-h} width={2 * h} height={2 * h} fill="rgba(255,255,255,0.14)" />
      <path d={`M${-h} ${-h}H${h}V${h}H${-h}Z M${-i} ${-i}V${i}H${i}V${-i}Z`} fill="rgba(255,255,255,0.8)" fillRule="evenodd" />
      <image href={`${import.meta.env.BASE_URL}vfr/tools/protractor-128mm.svg`} x={-h} y={-h} width={2 * h} height={2 * h} />
      <path d={`M${-h} ${-h}H${h}V${h}H${-h}Z M${-i} ${-i}V${i}H${i}V${-i}Z`} fill="rgba(0,0,0,0.001)" fillRule="evenodd"
        style={{ ...grip, cursor: 'move' }} onPointerDown={move} />
      <circle r={Math.max(HIT - 4, 3 * k)} fill="rgba(0,0,0,0.001)" style={{ ...grip, cursor: 'move' }} onPointerDown={move} />
      <g style={{ ...grip, cursor: 'grab' }} onPointerDown={turn} aria-label="Turn the protractor">
        <line x1={0} y1={-h} x2={0} y2={-h - 14} stroke="#dc2626" strokeWidth={1.5} />
        <circle cy={-h - 26} r={HIT} fill="rgba(0,0,0,0.001)" />
        <circle cy={-h - 26} r={13} fill="#dc2626" />
        <text y={-h - 22} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">N</text>
      </g>
      {grab === 'protractor-n' && <Pulse x={0} y={-h - 26} r={18} />}
      {grab === 'protractor-band' && (
        <path d={`M${-h} ${-h}H${h}V${h}H${-h}Z M${-i} ${-i}V${i}H${i}V${-i}Z`} fill="rgba(245,158,11,0.3)" fillRule="evenodd"
          stroke="#f59e0b" strokeWidth={3} pointerEvents="none">
          <animate attributeName="opacity" values="1;0.25;1" dur="1.4s" repeatCount="indefinite" />
        </path>
      )}
    </g>
  );
}

/** One leg of the dividers, hinge to point: a tapered steel bar ending in a needle. */
function Leg({ H, T, shadow = false }: { H: Pt; T: Pt; shadow?: boolean }) {
  const lx = T.x - H.x, ly = T.y - H.y, l = Math.hypot(lx, ly) || 1;
  const n = Math.min(26, 0.25 * l); // needle length
  const ang = (Math.atan2(-lx, ly) * 180) / Math.PI; // local +y runs from the hinge to the point
  return (
    <g transform={`translate(${H.x} ${H.y}) rotate(${ang})`}>
      <path d={`M-5.5 0L5.5 0L3 ${l - n}L-3 ${l - n}Z`} fill={shadow ? '#000' : 'url(#dv-steel)'} stroke={shadow ? 'none' : '#374151'} strokeWidth={0.7} />
      <path d={`M-1.8 ${l - n}L1.8 ${l - n}L0 ${l}Z`} fill={shadow ? '#000' : 'url(#dv-needle)'} stroke={shadow ? 'none' : '#111827'} strokeWidth={0.5} />
    </g>
  );
}

/** A pair of dividers: drag a point to open them, drag the hinge to carry them. */
function DividersTool({ d, v, map, onChange, grab }: { d: Dividers; v: View; map: L.Map; onChange: (d: Dividers) => void; grab?: Grab | null }) {
  const A = { x: d.a.x * v.s + v.ox, y: d.a.y * v.s + v.oy };
  const B = { x: d.b.x * v.s + v.ox, y: d.b.y * v.s + v.oy };
  const span = Math.hypot(B.x - A.x, B.y - A.y);
  // the hinge always sits on the same side of the line from point a to point b, so it never jumps while turning
  const nx = span ? (B.y - A.y) / span : 0, ny = span ? -(B.x - A.x) / span : -1;
  const up = 1;
  const hh = Math.max(46, 0.6 * span);
  const H = { x: (A.x + B.x) / 2 + nx * hh * up, y: (A.y + B.y) / 2 + ny * hh * up };
  const tip = (which: 'a' | 'b') => (e: RPE<SVGElement>) => {
    const s0 = local(e), p0 = d[which];
    startDrag(e, map, (x, y) => onChange({ ...d, [which]: { x: p0.x + (x - s0.x) / v.s, y: p0.y + (y - s0.y) / v.s } }));
  };
  // turn the dividers about the middle of their points, keeping the span: the knob beyond the hinge
  const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  const hl = Math.hypot(H.x - M.x, H.y - M.y) || 1;
  const K = { x: H.x + ((H.x - M.x) / hl) * 30, y: H.y + ((H.y - M.y) / hl) * 30 };
  const turn = (e: RPE<SVGElement>) => {
    const a0 = d.a, b0 = d.b, mc = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
    const start = Math.atan2(H.y - M.y, H.x - M.x);
    const rot = (q: Pt, t: number) => ({
      x: mc.x + (q.x - mc.x) * Math.cos(t) - (q.y - mc.y) * Math.sin(t),
      y: mc.y + (q.x - mc.x) * Math.sin(t) + (q.y - mc.y) * Math.cos(t),
    });
    startDrag(e, map, (x, y) => {
      const t = Math.atan2(y - M.y, x - M.x) - start;
      onChange({ a: rot(a0, t), b: rot(b0, t) });
    });
  };
  const carry = (e: RPE<SVGElement>) => {
    const s0 = local(e), a0 = d.a, b0 = d.b;
    startDrag(e, map, (x, y) => {
      const dx = (x - s0.x) / v.s, dy = (y - s0.y) / v.s;
      onChange({ a: { x: a0.x + dx, y: a0.y + dy }, b: { x: b0.x + dx, y: b0.y + dy } });
    });
  };
  return (
    <g aria-label="Dividers">
      <defs>
        <linearGradient id="dv-steel" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#4b5563" /><stop offset="0.35" stopColor="#e5e7eb" />
          <stop offset="0.55" stopColor="#f8fafc" /><stop offset="1" stopColor="#6b7280" />
        </linearGradient>
        <linearGradient id="dv-needle" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#1f2937" /><stop offset="0.5" stopColor="#cbd5e1" /><stop offset="1" stopColor="#1f2937" />
        </linearGradient>
        <radialGradient id="dv-head" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.45" stopColor="#cbd5e1" /><stop offset="1" stopColor="#475569" />
        </radialGradient>
      </defs>
      {/* shadow: a plain offset copy, no SVG filter (filters re-rasterise on every repaint and smear at high zoom) */}
      <g transform="translate(3 5)" opacity={0.22}>
        {[A, B].map((T, j) => <Leg key={j} H={H} T={T} shadow />)}
        <circle cx={H.x} cy={H.y} r={13} fill="#000" />
      </g>
      <g>
        {[A, B].map((T, j) => <Leg key={j} H={H} T={T} />)}
        <circle cx={H.x} cy={H.y} r={13} fill="url(#dv-head)" stroke="#334155" strokeWidth={1} />
        <circle cx={H.x} cy={H.y} r={7} fill="none" stroke="#64748b" strokeWidth={0.8} />
        <line x1={H.x - 4} y1={H.y} x2={H.x + 4} y2={H.y} stroke="#334155" strokeWidth={1.4} transform={`rotate(${(Math.atan2(H.y - M.y, H.x - M.x) * 180) / Math.PI} ${H.x} ${H.y})`} />
      </g>
      <line x1={H.x} y1={H.y} x2={K.x} y2={K.y} stroke="#0f172a" strokeWidth={1.5} />
      <g style={{ ...grip, cursor: 'grab' }} onPointerDown={turn} aria-label="Turn the dividers">
        <circle cx={K.x} cy={K.y} r={HIT} fill="rgba(0,0,0,0.001)" />
        <circle cx={K.x} cy={K.y} r={12} fill="#dc2626" />
        <path d={`M${K.x - 5} ${K.y + 2} a 5.5 5.5 0 1 1 3 4.5`} fill="none" stroke="#fff" strokeWidth={1.8} />
      </g>
      {grab === 'dividers-tips' && [A, B].map((T, j) => <Pulse key={j} x={T.x} y={T.y} r={14} />)}
      {grab === 'dividers-carry' && <><Pulse x={H.x} y={H.y} r={18} /><Pulse x={K.x} y={K.y} r={16} /></>}
      <circle cx={H.x} cy={H.y} r={HIT} fill="rgba(0,0,0,0.001)" style={{ ...grip, cursor: 'move' }} onPointerDown={carry} />
      {([['a', A], ['b', B]] as const).map(([w, T]) => (
        <g key={w}>
          <circle cx={T.x} cy={T.y} r={HIT} fill="rgba(0,0,0,0.001)" style={{ ...grip, cursor: 'crosshair' }} onPointerDown={tip(w)} />

        </g>
      ))}
    </g>
  );
}

/** The tools over the map: drawn in screen pixels, placed in chart pixels so they stay on their spot. */
export const ChartTools = memo(function ChartTools({ map, protractor, dividers, onProtractor, onDividers, guide, grab, onHolding }: {
  map: L.Map; protractor: Placed | null; dividers: Dividers | null;
  /** A line laid over the tools, like a ruler along the leg (chart px). */
  guide?: { a: Pt; b: Pt } | null;
  /** Teach me: the part to take hold of. */
  grab?: Grab | null;
  /** A tool has been taken hold of (true) or let go (false). */
  onHolding?: (held: boolean) => void;
  onProtractor: (p: Placed) => void; onDividers: (d: Dividers) => void;
}) {
  const v = useView(map);
  useEffect(() => { holding = onHolding; return () => { holding = undefined; }; }, [onHolding]);
  if (v.zooming || (!protractor && !dividers)) return null;
  return (
    <svg className="pointer-events-none absolute inset-0 z-[600] h-full w-full select-none" style={{ fontFamily: 'inherit' }}>
      {protractor && <Protractor p={protractor} v={v} map={map} onChange={onProtractor} grab={grab} />}
      {guide && (
        <line x1={v.ox + v.s * guide.a.x} y1={v.oy + v.s * guide.a.y} x2={v.ox + v.s * guide.b.x} y2={v.oy + v.s * guide.b.y}
          stroke="#111" strokeWidth={1.5} strokeDasharray="6 4" />
      )}
      {dividers && <DividersTool d={dividers} v={v} map={map} onChange={onDividers} grab={grab} />}
    </svg>
  );
});
