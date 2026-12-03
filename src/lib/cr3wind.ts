/**
 * The CR-3 wind side, set the way the CR-3 manual does it, step by step.
 * Geometry: src/data/cr3_wind_geometry.json, exported from the calibrated emulator model
 * (checked against the manual's worked examples). Image frame 1250 px, pivot at the centre.
 * Angles: degrees clockwise from the top, per layer, at rotation 0.
 */
import g from '@/data/cr3_wind_geometry.json';

export type Cr3Layer = 'wind-rear' | 'wind-inner' | 'wind-overlay';
export type Cr3Mark =
  | { k: 'ring'; layer: Cr3Layer; x: number; y: number; r: number; style: 'set' | 'read' }
  | { k: 'dot'; layer: Cr3Layer; x: number; y: number; r: number; style: 'read' }
  | { k: 'line'; layer: Cr3Layer; x1: number; y1: number; x2: number; y2: number; style: 'set' | 'read' };
export interface Cr3State { rot: Partial<Record<Cr3Layer, number>>; marks: Cr3Mark[] }
export interface Cr3Steps { steps: { caption: string; state: Cr3State }[] }

const C = 625.0;
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const mod = (a: number) => ((a % 360) + 360) % 360;

function interp(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 1;
  while (xs[i] < x) i++;
  return ys[i - 1] + ((x - xs[i - 1]) / (xs[i] - xs[i - 1])) * (ys[i] - ys[i - 1]);
}

/** angle of a value on the outer (TAS) log ring */
export function rearAng(value: number): number {
  let m = value;
  while (m >= 100) m /= 10;
  while (m < 10) m *= 10;
  return mod(g.windRear.index + interp(Math.log10(m), g.windRear.lv, g.windRear.rel));
}

export function ktToRadius(kt: number): number {
  const ks = g.speedKt, rs = g.speedRadii;
  const n = ks.length - 1;
  if (kt > ks[n]) return rs[n] + ((kt - ks[n]) * (rs[n] - rs[n - 1])) / (ks[n] - ks[n - 1]);
  return interp(kt, ks, rs);
}

function pt(angle: number, radius: number, cx = C, cy = C): [number, number] {
  const a = (angle * Math.PI) / 180;
  return [cx + radius * Math.sin(a), cy - radius * Math.cos(a)];
}
const ring = (layer: Cr3Layer, angle: number, radius: number, style: 'set' | 'read', r = 28): Cr3Mark => {
  const [x, y] = pt(angle, radius);
  return { k: 'ring', layer, x, y, r, style };
};

/** wind dot (overlay frame) and the same point in the page frame */
function dot(tc: number, wd: number, ws: number) {
  const [cx, cy] = g.arcCentre;
  const r = ktToRadius(ws);
  const local = pt(wd, r, cx + 0.5, cy + 0.5);
  const page = pt(wd - tc, r, cx + 0.5, cy + 0.5);
  return { local, page };
}

/** Wind correction angle, heading and groundspeed (CR-3 manual, wind side, "Leg No. 1"). */
export function cr3WindTriangle(tc: number, tas: number, wd: number, ws: number): Cr3Steps {
  const rel = ((wd - tc) * Math.PI) / 180;
  const xw = ws * Math.sin(rel);
  const crab = Math.abs((Math.asin(xw / tas) * 180) / Math.PI);
  const rr = Math.round(wrap(-rearAng(tas)) * 1000) / 1000;
  const ro = wrap(-tc);
  const d = dot(tc, wd, ws);
  const [px, py] = d.page;
  const tasMark = ring('wind-rear', rearAng(tas), 520, 'set');
  const tcMark = ring('wind-overlay', mod(tc), g.varR, 'set');
  const wdMark = ring('wind-overlay', mod(wd), g.varR, 'set');
  const dotMark: Cr3Mark = { k: 'dot', layer: 'wind-overlay', x: d.local[0], y: d.local[1], r: 13, style: 'read' };
  const down: Cr3Mark = { k: 'line', layer: 'wind-inner', x1: px, y1: py, x2: px, y2: C, style: 'set' };
  const across: Cr3Mark = { k: 'line', layer: 'wind-inner', x1: px, y1: py, x2: C, y2: py, style: 'set' };
  const crabMark = ring('wind-inner', rearAng(Math.abs(xw)) + rr, 520, 'read');
  const cosMark = ring('wind-inner', mod(360 * Math.log10(Math.cos((crab * Math.PI) / 180))), 492, 'read', 26);
  const s1 = { 'wind-rear': rr, 'wind-overlay': 0 };
  const s2 = { 'wind-rear': rr, 'wind-overlay': ro };
  return {
    steps: [
      { caption: `Set the TAS index on ${tas} kt.`, state: { rot: s1, marks: [tasMark] } },
      { caption: 'Turn the green scale: the true course under the TC index.', state: { rot: s2, marks: [tasMark, tcMark] } },
      { caption: 'Find the wind direction on the green scale; mark the wind dot at the wind speed.', state: { rot: s2, marks: [tasMark, tcMark, wdMark, dotMark] } },
      { caption: 'Straight down from the dot: crosswind. Find it on the outer scale; the crab angle is opposite it.', state: { rot: s2, marks: [tasMark, tcMark, wdMark, dotMark, down, crabMark] } },
      { caption: 'Straight across: head/tailwind. Effective TAS above the crab angle on the cos strip.', state: { rot: s2, marks: [tasMark, tcMark, wdMark, dotMark, down, crabMark, across, cosMark] } },
    ],
  };
}

/** Runway wind components: QFU under the TC index, wind dot, read down and across. */
export function cr3WindComponents(qfu: number, wd: number, ws: number): Cr3Steps {
  const ro = wrap(-qfu);
  const d = dot(qfu, wd, ws);
  const [px, py] = d.page;
  const rot = { 'wind-rear': 0, 'wind-overlay': ro };
  const qMark = ring('wind-overlay', mod(qfu), g.varR, 'set');
  const wdMark = ring('wind-overlay', mod(wd), g.varR, 'set');
  const dotMark: Cr3Mark = { k: 'dot', layer: 'wind-overlay', x: d.local[0], y: d.local[1], r: 13, style: 'read' };
  const down: Cr3Mark = { k: 'line', layer: 'wind-inner', x1: px, y1: py, x2: px, y2: C, style: 'read' };
  const across: Cr3Mark = { k: 'line', layer: 'wind-inner', x1: px, y1: py, x2: C, y2: py, style: 'read' };
  return {
    steps: [
      { caption: 'Turn the green scale: the QFU under the TC index.', state: { rot, marks: [qMark] } },
      { caption: 'Find the wind direction on the green scale; mark the wind dot at the wind speed.', state: { rot, marks: [qMark, wdMark, dotMark] } },
      { caption: 'Straight down from the dot: crosswind. Straight across: head/tailwind.', state: { rot, marks: [qMark, wdMark, dotMark, down, across] } },
    ],
  };
}
