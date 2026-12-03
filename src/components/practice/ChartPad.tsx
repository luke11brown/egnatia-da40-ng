import { useCallback, useEffect, useRef, useState } from 'react';
import { TourButton } from './PracticeTour';
import { GRAPH_TOUR, tourActive } from './tourStore';
import { ChevronDown, ChevronUp, Hand, Maximize2, Minus, Pencil, Plus, Scan, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ChartView } from '@/lib/practice';

type Pt = [number, number];

const RED = '#dc2626';
const GREEN = '#16a34a';
const BLUE = '#2563eb';

const poly = (pts: Pt[]) => pts.map((p) => p.join(',')).join(' ');

interface Drawing {
  lines: Pt[][];
  setLines: React.Dispatch<React.SetStateAction<Pt[][]>>;
}

/** end the line being drawn: the next click starts a new one */
const finish = (ls: Pt[][]): Pt[][] => (ls[ls.length - 1].length ? [...ls, []] : ls);

/**
 * The graph image with the student's lines on top. Click to add a corner; double-click, tap the
 * last point again, or press Enter / Esc to end the line. The real crosshair pointer is kept, and
 * thin guide lines across the whole graph follow it directly (no re-render), so nothing lags.
 */
function Surface({ c, reveal, d, mode, multi }: {
  c: ChartView;
  reveal: boolean;
  d: Drawing;
  mode: 'draw' | 'move';
  /** set while a second finger is down (a pinch): no point is placed */
  multi?: { current: boolean };
}) {
  const [w, h] = c.size;
  const svgRef = useRef<SVGSVGElement>(null);
  const guide = useRef<SVGGElement>(null);
  const hLine = useRef<SVGLineElement>(null);
  const vLine = useRef<SVGLineElement>(null);
  const band = useRef<SVGLineElement>(null);
  const down = useRef<number | null>(null);
  const lastClick = useRef<{ t: number; x: number; y: number } | null>(null);

  const cur = d.lines[d.lines.length - 1];
  const last = cur.length ? cur[cur.length - 1] : null;
  const lastRef = useRef<Pt | null>(last);
  useEffect(() => { lastRef.current = last; });

  const toImg = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h];
  };
  /** screen pixels per image pixel */
  const scale = () => svgRef.current!.getBoundingClientRect().width / w;

  const showGuide = (p: Pt | null) => {
    const g = guide.current;
    if (!g) return;
    if (!p || mode !== 'draw') { g.style.display = 'none'; return; }
    g.style.display = '';
    hLine.current!.setAttribute('y1', String(p[1])); hLine.current!.setAttribute('y2', String(p[1]));
    vLine.current!.setAttribute('x1', String(p[0])); vLine.current!.setAttribute('x2', String(p[0]));
    const l = lastRef.current;
    if (l) {
      band.current!.style.display = '';
      band.current!.setAttribute('x1', String(l[0])); band.current!.setAttribute('y1', String(l[1]));
      band.current!.setAttribute('x2', String(p[0])); band.current!.setAttribute('y2', String(p[1]));
    } else band.current!.style.display = 'none';
  };
  // after a point is added or a line ends, the band starts from the new last point
  useEffect(() => { if (!last && band.current) band.current.style.display = 'none'; }, [last]);

  const add = (p: Pt) => d.setLines((ls) => [...ls.slice(0, -1), [...ls[ls.length - 1], p]]);
  const end = () => d.setLines(finish);

  return (
    <div className="relative">
      <img src={`${import.meta.env.BASE_URL}${c.image}`} alt="Performance graph" className="block w-full select-none" draggable={false} />
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className={`absolute inset-0 h-full w-full ${mode === 'draw' ? 'cursor-crosshair' : 'cursor-grab'}`}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || down.current === e.pointerId) showGuide(toImg(e));
        }}
        onPointerDown={(e) => {
          if (mode !== 'draw' || !e.isPrimary || e.button > 0) return;
          if (e.pointerType === 'mouse') {
            // the mouse places the point where it is pressed; a second press on the same spot
            // within 400 ms (a double-click) ends the line. (Pointer events carry no click count in Chrome.)
            const prev = lastClick.current;
            const now = { t: e.timeStamp, x: e.clientX, y: e.clientY };
            lastClick.current = now;
            if (prev && now.t - prev.t < 400 && Math.hypot(now.x - prev.x, now.y - prev.y) < 6) { lastClick.current = null; end(); } else add(toImg(e));
            return;
          }
          down.current = e.pointerId;
          showGuide(toImg(e));
        }}
        onPointerUp={(e) => {
          if (down.current !== e.pointerId) return;
          down.current = null;
          showGuide(null);
          if (multi?.current) return;
          const p = toImg(e);
          const l = lastRef.current;
          // a tap on the last point ends the line
          if (l && Math.hypot(p[0] - l[0], p[1] - l[1]) * scale() < 14) end(); else add(p);
        }}
        onPointerCancel={() => { down.current = null; showGuide(null); }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') showGuide(null); }}
      >
        {reveal && c.path.length > 0 && <polyline points={poly(c.path)} fill="none" stroke={RED} strokeWidth={5} strokeLinejoin="round" opacity={0.85} />}
        {reveal && c.extra?.map((e, k) => <polyline key={k} points={poly(e)} fill="none" stroke={RED} strokeWidth={5} opacity={0.85} />)}
        {reveal && c.groundRoll && c.groundRoll.length > 0 && <polyline points={poly(c.groundRoll)} fill="none" stroke={GREEN} strokeWidth={5} strokeDasharray="18 10" opacity={0.9} />}
        {d.lines.map((ln, i) => (
          <g key={i}>
            <polyline points={poly(ln)} fill="none" stroke={BLUE} strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {ln.map((p, j) => <circle key={j} cx={p[0]} cy={p[1]} r={4} fill={BLUE} />)}
          </g>
        ))}
        <g ref={guide} pointerEvents="none" style={{ display: 'none' }}>
          <line ref={hLine} x1={0} x2={w} stroke="#0f172a" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line ref={vLine} y1={0} y2={h} stroke="#0f172a" strokeOpacity={0.55} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line ref={band} stroke={BLUE} strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
    </div>
  );
}

function DrawButtons({ d }: { d: Drawing }) {
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => d.setLines((ls) => {
        const last = ls[ls.length - 1];
        if (last.length) return [...ls.slice(0, -1), last.slice(0, -1)];
        return ls.length > 1 ? ls.slice(0, -1) : ls;
      })}>Undo</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => d.setLines([[]])}>Clear</Button>
    </>
  );
}

const MAX = 8;

/** Full-screen graph: zoom (wheel, pinch, buttons) and pan (Move tool, or two fingers). */
function FullScreen({ c, reveal, d, onClose, task }: { c: ChartView; reveal: boolean; d: Drawing; onClose: () => void; task?: React.ReactNode }) {
  const [w, h] = c.size;
  const [vp, setVp] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ vw: 0, vh: 0 });
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const [mode, setMode] = useState<'draw' | 'move'>('draw');
  const pts = useRef(new Map<number, Pt>());
  const pinch = useRef<{ d: number; m: Pt } | null>(null);
  const drag = useRef<Pt | null>(null);
  const multi = useRef(false);

  useEffect(() => {
    if (!vp) return;
    const ro = new ResizeObserver(() => setBox({ vw: vp.clientWidth, vh: vp.clientHeight }));
    ro.observe(vp);
    return () => ro.disconnect();
  }, [vp]);

  // fitted size of the graph at zoom 1
  const cw = Math.min(box.vw, (box.vh * w) / h);
  const ch = (cw * h) / w;

  const clamp = useCallback((s: number, x: number, y: number) => {
    const sw = cw * s, sh = ch * s;
    const cx = sw <= box.vw ? (box.vw - sw) / 2 : Math.min(0, Math.max(box.vw - sw, x));
    const cy = sh <= box.vh ? (box.vh - sh) / 2 : Math.min(0, Math.max(box.vh - sh, y));
    return { s, x: cx, y: cy };
  }, [cw, ch, box.vw, box.vh]);

  const zoomAt = useCallback((f: number, px: number, py: number) => setZ((o) => {
    const s = Math.min(MAX, Math.max(1, o.s * f));
    const k = s / o.s;
    return clamp(s, px - (px - o.x) * k, py - (py - o.y) * k);
  }), [clamp]);

  // fit on open and on resize (render-time reset, no effect)
  const [fitFor, setFitFor] = useState('');
  const key = `${box.vw}x${box.vh}`;
  if (box.vw && fitFor !== key) {
    setFitFor(key);
    setZ((o) => clamp(o.s, o.x, o.y));
  }

  useEffect(() => {
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [vp, zoomAt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement | null)?.closest?.('[data-calc]')) onClose(); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const local = (e: React.PointerEvent): Pt => {
    const r = vp!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const mid = (): { d: number; m: Pt } => {
    const [a, b] = [...pts.current.values()];
    return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  };

  const center = (): [number, number] => [box.vw / 2, box.vh / 2];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" data-fullscreen>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Button type="button" size="sm" variant={mode === 'draw' ? 'default' : 'outline'} onClick={() => setMode('draw')} aria-label="Draw"><Pencil className="mr-1 h-4 w-4" />Draw</Button>
        <Button type="button" size="sm" variant={mode === 'move' ? 'default' : 'outline'} onClick={() => setMode('move')} aria-label="Move"><Hand className="mr-1 h-4 w-4" />Move</Button>
        <span className="mx-1 h-6 w-px bg-border" />
        <Button type="button" size="sm" variant="outline" onClick={() => zoomAt(1.25, ...center())} aria-label="Zoom in"><Plus className="h-4 w-4" /></Button>
        <Button type="button" size="sm" variant="outline" onClick={() => zoomAt(0.8, ...center())} aria-label="Zoom out"><Minus className="h-4 w-4" /></Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setZ(clamp(1, 0, 0))} aria-label="Fit"><Scan className="mr-1 h-4 w-4" />Fit</Button>
        <span className="mx-1 h-6 w-px bg-border" />
        <DrawButtons d={d} />
        <Button type="button" size="sm" variant="secondary" className="ml-auto" onClick={onClose}><X className="mr-1 h-4 w-4" />Close</Button>
      </div>
      <div
        ref={setVp}
        className="relative flex-1 overflow-hidden bg-muted/30"
        style={{ touchAction: 'none' }}
        onPointerDownCapture={(e) => {
          pts.current.set(e.pointerId, local(e));
          multi.current = pts.current.size > 1;
          if (pts.current.size === 2) pinch.current = mid();
          else if (mode === 'move') { drag.current = local(e); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
        }}
        onPointerMoveCapture={(e) => {
          if (!pts.current.has(e.pointerId)) return;
          const p = local(e);
          pts.current.set(e.pointerId, p);
          if (pinch.current && pts.current.size >= 2) {
            const now = mid();
            const f = now.d / pinch.current.d;
            setZ((o) => {
              const s = Math.min(MAX, Math.max(1, o.s * f));
              const k = s / o.s;
              const [mx, my] = pinch.current!.m;
              return clamp(s, now.m[0] - (mx - o.x) * k, now.m[1] - (my - o.y) * k);
            });
            pinch.current = now;
          } else if (drag.current) {
            const [dx, dy] = [p[0] - drag.current[0], p[1] - drag.current[1]];
            drag.current = p;
            setZ((o) => clamp(o.s, o.x + dx, o.y + dy));
          }
        }}
        onPointerUpCapture={(e) => {
          pts.current.delete(e.pointerId);
          if (pts.current.size < 2) pinch.current = null;
          if (pts.current.size === 0) drag.current = null;
        }}
        onPointerCancelCapture={(e) => {
          pts.current.delete(e.pointerId);
          pinch.current = null;
          drag.current = null;
        }}
      >
        {cw > 0 && (
          <div style={{ width: cw, height: ch, transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`, transformOrigin: '0 0' }}>
            <Surface c={c} reveal={reveal} d={d} mode={mode} multi={multi} />
          </div>
        )}
        <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-background/80 px-2 py-0.5 text-xs text-muted-foreground">{Math.round(z.s * 100)} %</span>
      </div>
      {task && <FloatingTask>{task}</FloatingTask>}
    </div>
  );
}

/** The task over the full-screen graph: drag it by its header, fold it to its header. */
function FloatingTask({ children }: { children: React.ReactNode }) {
  const [min, setMin] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);   // null = default corner
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const style: React.CSSProperties = pos ? { left: pos.x, top: pos.y } : { right: 12, bottom: 12 };
  return (
    <div ref={box} className="absolute z-10 w-[min(380px,calc(100vw-24px))] rounded-lg border bg-card shadow-lg" style={{ ...style, position: 'fixed' }}>
      <div
        className="flex cursor-move touch-none select-none items-center gap-2 border-b px-3 py-1.5"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          const r = box.current!.getBoundingClientRect();
          drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const w = box.current!.offsetWidth, h = box.current!.offsetHeight;
          setPos({
            x: Math.min(window.innerWidth - w, Math.max(0, e.clientX - drag.current.dx)),
            y: Math.min(window.innerHeight - h, Math.max(0, e.clientY - drag.current.dy)),
          });
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        <p className="text-sm font-semibold">Task</p>
        <span className="text-xs text-muted-foreground">drag to move</span>
        <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 px-2" onClick={() => setMin(!min)} aria-expanded={!min}>
          {min ? <><ChevronUp className="mr-1 h-4 w-4" />Show</> : <><ChevronDown className="mr-1 h-4 w-4" />Minimise</>}
        </Button>
      </div>
      {!min && <div className="max-h-[55vh] overflow-y-auto p-3">{children}</div>}
    </div>
  );
}

function Sample({ color, dash }: { color: string; dash?: boolean }) {
  return (
    <svg width="28" height="10" className="mr-1 inline-block align-middle" aria-hidden>
      <line x1="2" y1="5" x2="26" y2="5" stroke={color} strokeWidth="4" strokeDasharray={dash ? '6 4' : undefined} />
    </svg>
  );
}

export function ChartPad({ c, reveal, task }: { c: ChartView; reveal: boolean; task?: React.ReactNode }) {
  const [lines, setLines] = useState<Pt[][]>([[]]);
  const [full, setFull] = useState(false);
  const d: Drawing = { lines, setLines };
  const close = useCallback(() => setFull(false), []);
  const drawing = lines[lines.length - 1].length > 0;
  useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      if (tourActive()) return;                       // the tour owns the keys while it runs
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'BUTTON')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setLines(finish);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drawing]);
  const hasGreen = reveal && !!c.groundRoll && c.groundRoll.length > 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" data-tour="pr-graph-tools">
        <Button type="button" size="sm" onClick={() => setFull(true)}><Maximize2 className="mr-1 h-4 w-4" />Full screen (zoom)</Button>
        <DrawButtons d={d} />
        <span className="ml-auto"><TourButton id="graph" steps={GRAPH_TOUR} label="How to use the graph" /></span>
      </div>
      <div className="overflow-hidden rounded border" style={{ touchAction: 'pan-y pinch-zoom' }} data-tour="pr-graph">
        <Surface c={c} reveal={reveal} d={d} mode="draw" />
      </div>
      <p className="text-xs text-muted-foreground">
        Click or tap to add a corner. Double-click, tap the last point again, or press Enter to end the line; the next click starts a new one. The guide lines run across the whole graph so you can see that a line is level or upright before you place a point. Open the full screen to zoom.
      </p>
      <ul className="space-y-0.5 text-xs text-foreground" data-tour="pr-legend">
        <li><Sample color={BLUE} />Your lines.</li>
        <li><Sample color="#111" dash />Dashed black lines and the EXAMPLE box are the CAP&apos;s own worked example, not your task.</li>
        {reveal && <li><Sample color={RED} />{c.legend?.red ?? 'the correct reading, through the obstacle panel to the 50 ft distance.'}</li>}
        {hasGreen && <li><Sample color={GREEN} dash />{c.legend?.green || 'straight across from the obstacle reference line (0 ft) to the ground roll.'}</li>}
      </ul>
      <p className="text-xs text-muted-foreground">{c.credit}</p>
      {full && <FullScreen c={c} reveal={reveal} d={d} onClose={close} task={task} />}
    </div>
  );
}
