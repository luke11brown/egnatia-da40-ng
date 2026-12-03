/**
 * Reading a CAP "carpet" performance graph the way a pilot does:
 * enter on the first axis, go up to the curve, then across each panel,
 * paralleling the guide lines from the reference line to the input.
 *
 * Geometry comes from the CAP PDF's own vector paths (tools/digitise_*.py),
 * in image pixels: X to the right, Y down.
 */
export type Pt = [number, number];
export type Line = Pt[];

export interface Axis { px0: number; v0: number; px1: number; v1: number }
export interface VAxis { py0: number; v0: number; py1: number; v1: number }

export const toPx = (a: Axis, v: number) => a.px0 + ((v - a.v0) / (a.v1 - a.v0)) * (a.px1 - a.px0);
export const fromPy = (a: VAxis, py: number) => a.v0 + ((py - a.py0) / (a.py1 - a.py0)) * (a.v1 - a.v0);

/** Y of a polyline at image X (extends the end segments if X is outside). */
export function yAt(line: Line, x: number): number {
  const pts = [...line].sort((p, q) => p[0] - q[0]);
  let i = pts.findIndex((p) => p[0] >= x);
  if (i <= 0) i = i === 0 ? 1 : pts.length - 1;
  const [a, b] = [pts[i - 1], pts[i]];
  return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

/** Follow a family of guide lines from (x0, y0) to x1: keep the same proportion between the two neighbouring guides. */
export function follow(guides: Line[], x0: number, y0: number, x1: number, n = 16): Line {
  const at0 = guides.map((g) => yAt(g, x0));
  const order = at0.map((y, i) => [y, i] as const).sort((p, q) => p[0] - q[0]);
  let k = order.findIndex(([y]) => y >= y0);
  if (k <= 0) k = k === 0 ? 1 : order.length - 1;
  const [ya, ia] = order[k - 1];
  const [yb, ib] = order[k];
  const f = (y0 - ya) / (yb - ya);
  const path: Line = [];
  for (let s = 0; s <= n; s++) {
    const x = x0 + ((x1 - x0) * s) / n;
    path.push([x, yAt(guides[ia], x) + f * (yAt(guides[ib], x) - yAt(guides[ia], x))]);
  }
  return path;
}

/** Y on a set of parameter curves (e.g. pressure altitude) at image X, interpolated in the parameter. */
export function yOnCurves(curves: { v: number; pts: Line }[], x: number, v: number): number {
  const cs = [...curves].sort((a, b) => a.v - b.v);
  let k = cs.findIndex((c) => c.v >= v);
  if (k <= 0) k = k === 0 ? 1 : cs.length - 1;
  const [a, b] = [cs[k - 1], cs[k]];
  const f = (v - a.v) / (b.v - a.v);
  return yAt(a.pts, x) + f * (yAt(b.pts, x) - yAt(a.pts, x));
}

// ── what a graph covers: an input outside it would only be extrapolated, so it is refused with a reason ──

const num = (v: number) => v.toLocaleString('en-GB').replace(/^-/, '−');
const axisVal = (a: Axis, px: number) => a.v0 + ((px - a.px0) / (a.px1 - a.px0)) * (a.v1 - a.v0);
/** the values a family of guide lines spans on its axis, rounded to `q` */
function span(a: Axis, guides: number[][][], q: number): [number, number] {
  const xs = guides.flat().map((p) => p[0]);
  const v = [axisVal(a, Math.min(...xs)), axisVal(a, Math.max(...xs))].map((x) => Math.round(x / q) * q);
  return [Math.min(...v), Math.max(...v)];
}
/** pressure altitude within the curves, and the OAT inside the part of the graph the curves around it are drawn */
function oatPaLimits(curves: { pa: number; pts: number[][] }[], oat: Axis, t: number, pa: number): string[] {
  const cs = [...curves].sort((a, b) => a.pa - b.pa);
  const lo = cs[0].pa, hi = cs[cs.length - 1].pa;
  if (pa < lo || pa > hi) return [`Pressure altitude ${num(pa)} ft is off the graph (${num(lo)} to ${num(hi)} ft).`];
  const x = toPx(oat, t);
  const near = [[...cs].reverse().find((c) => c.pa <= pa)!, cs.find((c) => c.pa >= pa)!];
  const inside = near.every((c) => { const xs = c.pts.map((q) => q[0]); return x >= Math.min(...xs) - 3 && x <= Math.max(...xs) + 3; });
  return inside ? [] : [`OAT ${num(t)} °C at ${num(pa)} ft is off the graph: the pressure-altitude lines do not reach that temperature.`];
}
function within(name: string, v: number, [lo, hi]: [number, number], unit: string): string[] {
  return v < lo - 1e-9 || v > hi + 1e-9 ? [`${name} ${num(v)} ${unit} is off the graph (${num(lo)} to ${num(hi)} ${unit}).`] : [];
}

// ── CAP 698 SEP1 carpet graphs (Figure 2.1 take-off, Figure 2.4 landing) ──

import fig21 from '@/data/charts/cap698_fig21.json';
import fig22 from '@/data/charts/cap698_fig22.json';
import fig24 from '@/data/charts/cap698_fig24.json';

export interface CarpetInputs { oat: number; pa: number; mass: number; wind: number /* + head, − tail */ }
export interface ChartResult { values: Record<string, number>; path: Line; groundRoll: Line; size: [number, number] }
type CarpetData = typeof fig21 & { massRef?: number };

/** OAT → pressure altitude → mass → wind → obstacle, read the way the CAP's own example does it. */
function carpet(c: CarpetData) {
  const size = c.size as [number, number];
  const massSpan = span(c.mass, c.massGuides, 50);
  const headMax = span(c.wind, c.headGuides, 5)[1], tailMax = span(c.wind, c.tailGuides, 5)[1];
  return {
    title: c.title, image: c.image, credit: c.credit, size,
    distanceMax: c.distance.v1,
    /** reasons the inputs are off the graph (empty = the graph covers them) */
    limits(inp: CarpetInputs): string[] {
      return [
        ...oatPaLimits(c.paCurves, c.oat, inp.oat, inp.pa),
        ...within('Mass', inp.mass, massSpan, 'lb'),
        ...(inp.wind > headMax ? [`Headwind ${num(inp.wind)} kt is off the graph (up to ${headMax} kt).`] : []),
        ...(-inp.wind > tailMax ? [`Tailwind ${num(-inp.wind)} kt is off the graph (up to ${tailMax} kt).`] : []),
      ];
    },
    solve(inp: CarpetInputs): ChartResult {
      const bottom = c.distance.py0;
      const x1 = toPx(c.oat, inp.oat);
      const y1 = yOnCurves(c.paCurves.map((p) => ({ v: p.pa, pts: p.pts as Line })), x1, inp.pa);
      const xm0 = toPx(c.mass, c.massRef ?? 3650);
      const m = follow(c.massGuides as Line[], xm0, y1, toPx(c.mass, inp.mass));
      const y2 = m[m.length - 1][1];
      const xw0 = toPx(c.wind, 0);
      const w = inp.wind === 0
        ? [[xw0, y2], [xw0, y2]] as Line
        : follow((inp.wind > 0 ? c.headGuides : c.tailGuides) as Line[], xw0, y2, toPx(c.wind, Math.abs(inp.wind)));
      const y3 = w[w.length - 1][1];
      const xo0 = toPx(c.obstacle, 0);
      const o = follow(c.obstacleGuides as Line[], xo0, y3, toPx(c.obstacle, 50));
      const y4 = o[o.length - 1][1];
      const right = size[0] - 4;
      const path: Line = [[x1, bottom], [x1, y1], [xm0, y1], ...m, [xw0, y2], ...w, [xo0, y3], ...o, [right, y4]];
      return {
        // checkpoints: the height of the line at each reference line, on the distance scale (one scale for every panel)
        values: { groundRoll: fromPy(c.distance, y3), tod: fromPy(c.distance, y4), atMassRef: fromPy(c.distance, y1), afterMass: fromPy(c.distance, y2) },
        path,
        // ground roll: read at the obstacle reference line (0 ft), straight across to the distance scale
        groundRoll: [[xo0, y3], [right, y3]],
        size,
      };
    },
  };
}

export const cap698Fig21 = carpet(fig21);
export const cap698Fig22 = carpet(fig22 as CarpetData);
export const cap698Fig24 = carpet(fig24 as CarpetData);
export type Fig21Inputs = CarpetInputs;

// ── CAP 698 SEP1 Figure 2.3: climb ──────────────────────────────
import fig23 from '@/data/charts/cap698_fig23.json';

export interface ClimbInputs { oat: number; pa: number; mass: number; tas: number }

export const cap698Fig23 = {
  title: fig23.title, image: fig23.image, credit: fig23.credit, size: fig23.size as [number, number],
  limits(inp: ClimbInputs): string[] {
    return [
      ...oatPaLimits(fig23.paCurves, fig23.oat, inp.oat, inp.pa),
      ...within('Mass', inp.mass, span(fig23.mass, fig23.massGuides, 50), 'lb'),
      ...within('TAS', inp.tas, span(fig23.tas, fig23.gradGuides, 5), 'kt'),
    ];
  },
  /** OAT → pressure altitude → mass reference → mass → rate of climb; then gradient panel: reference (TAS 140) → TAS → gradient scale. */
  solve(inp: ClimbInputs): ChartResult {
    const c = fig23;
    const bottom = c.size[1] - 4;
    const x1 = toPx(c.oat, inp.oat);
    const y1 = yOnCurves(c.paCurves.map((p) => ({ v: p.pa, pts: p.pts as Line })), x1, inp.pa);
    const m = follow(c.massGuides as Line[], c.massRefX, y1, toPx(c.mass, inp.mass));
    const y2 = m[m.length - 1][1];
    const g = follow(c.gradGuides as Line[], c.gradRefX, y2, toPx(c.tas, inp.tas));
    const y3 = g[g.length - 1][1];
    const xt = toPx(c.tas, inp.tas);
    const path: Line = [[x1, bottom], [x1, y1], [c.massRefX, y1], ...m, [c.gradRefX, y2], ...g, [c.gradEdgeX, y3]];
    return {
      values: { roc: fromPy(c.roc, y2), gradient: fromPy(c.gradient, y3), atMassRef: fromPy(c.roc, y1) },
      path,
      // the TAS, entered from the TAS scale at the bottom of the gradient panel
      groundRoll: [[xt, bottom], [xt, y3]],
      size: this.size,
    };
  },
};

// ── CAP 697 SEP1 Figure 2.1: time, fuel and distance to climb ──
import c697f21 from '@/data/charts/cap697_fig21.json';

const fromPx = (a: Axis, px: number) => a.v0 + ((px - a.px0) / (a.px1 - a.px0)) * (a.v1 - a.v0);
/** piecewise-linear scale from [pixel, value] ticks */
function fromTicks(ticks: number[][], px: number): number {
  const t = [...ticks].sort((p, q) => p[0] - q[0]);
  let i = t.findIndex((p) => p[0] >= px);
  if (i <= 0) i = i === 0 ? 1 : t.length - 1;
  const [a, b] = [t[i - 1], t[i]];
  return a[1] + ((px - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}
/** X of a polyline at image Y (the line must be monotonic in Y) */
function xAtY(line: Line, y: number): number {
  return yAt(line.map(([px, py]) => [py, px] as Pt), y);
}

export interface ClimbTfdInputs { oat: number; pa: number; mass: number }

export const cap697Fig21 = {
  title: c697f21.title, image: c697f21.image, credit: c697f21.credit, size: c697f21.size as [number, number],
  limits(inp: ClimbTfdInputs): string[] {
    const ms = c697f21.massCurves.map((m) => m.mass);
    return [...oatPaLimits(c697f21.paCurves, c697f21.oat as Axis, inp.oat, inp.pa), ...within('Mass', inp.mass, [Math.min(...ms), Math.max(...ms)], 'lb')];
  },
  /** the scales' ends: time, fuel, distance */
  scaleMax: { time: c697f21.time.v1, fuel: c697f21.fuel[c697f21.fuel.length - 1][1], distance: c697f21.distance[c697f21.distance.length - 1][1] },
  /** from sea level up to this pressure altitude: OAT → pressure altitude → across to the initial mass → down to the scales */
  solve(inp: ClimbTfdInputs): ChartResult {
    const c = c697f21;
    const x1 = toPx(c.oat as Axis, inp.oat);
    const yh = yOnCurves(c.paCurves.map((p) => ({ v: p.pa, pts: p.pts as Line })), x1, inp.pa);
    const ms = [...c.massCurves].sort((a, b) => a.mass - b.mass);
    let k = ms.findIndex((m) => m.mass >= inp.mass);
    if (k <= 0) k = k === 0 ? 1 : ms.length - 1;
    const [a, b] = [ms[k - 1], ms[k]];
    const f = (inp.mass - a.mass) / (b.mass - a.mass);
    const xa = xAtY(a.pts as Line, yh), xb = xAtY(b.pts as Line, yh);
    const x2 = xa + f * (xb - xa);
    return {
      values: { time: fromPx(c.time as Axis, x2), fuel: fromTicks(c.fuel, x2), distance: fromTicks(c.distance, x2) },
      path: [[x1, c.slY], [x1, yh], [x2, yh], [x2, c.scaleY]], // from the OAT axis, down to the distance scale
      groundRoll: [],
      size: this.size,
    };
  },
};

// ── CAP 697 SEP1 Figures 2.4 (range) and 2.5 (endurance) ─────────
import c697f24 from '@/data/charts/cap697_fig24.json';
import c697f25 from '@/data/charts/cap697_fig25.json';

export type ProfilePower = '2500' | '2300' | '2100' | '2100-21';
export interface ProfileInputs { pa: number; power: ProfilePower }
type ProfileData = typeof c697f24;

/** pressure altitude across to the power-setting line, then down to the scale */
function profile(c: ProfileData, title: string) {
  const size = c.size as [number, number];
  return {
    title, image: c.image, credit: c.credit, size,
    lines: c.lines.map((l) => ({ key: l.key as ProfilePower, knee: l.knee, top: l.top })),
    solve(inp: ProfileInputs): ChartResult {
      const line = c.lines.find((l) => l.key === inp.power)!;
      const py = c.pa.py0 + ((inp.pa - c.pa.v0) / (c.pa.v1 - c.pa.v0)) * (c.pa.py1 - c.pa.py0);
      const x = xAtY(line.pts as Line, py);
      return {
        values: { value: fromPx(c.scale as Axis, x) },
        path: [[c.edgeX, py], [x, py], [x, c.slY]],
        groundRoll: [],
        size,
      };
    },
  };
}

export const cap697Fig24 = profile(c697f24, 'CAP 697, SEP1, Figure 2.4: range');
export const cap697Fig25 = profile(c697f25 as ProfileData, 'CAP 697, SEP1, Figure 2.5: endurance');

// ── CAP 697 MEP1 Figure 3.6: fuel, time and distance to descend ──
import c697f36 from '@/data/charts/cap697_fig36.json';

export const cap697Fig36 = {
  title: c697f36.title, image: c697f36.image, credit: c697f36.credit, size: c697f36.size as [number, number],
  limits(inp: { oat: number; pa: number }): string[] {
    return oatPaLimits(c697f36.paCurves, c697f36.oat as Axis, inp.oat, inp.pa);
  },
  scaleMax: c697f36.scale.v1,
  /** from this pressure altitude down to sea level: OAT -> pressure altitude -> across to the three lines -> down to the scale */
  solve(inp: { oat: number; pa: number }): ChartResult & { drops: Line[] } {
    const c = c697f36;
    const x1 = toPx(c.oat as Axis, inp.oat);
    const yh = yOnCurves(c.paCurves.map((p) => ({ v: p.pa, pts: p.pts as Line })), x1, inp.pa);
    const at = (l: number[][]) => xAtY(l as Line, yh);
    const [xf, xt, xd] = [at(c.fuel), at(c.time), at(c.distance)];
    const v = (x: number) => fromPx(c.scale as Axis, x);
    return {
      values: { fuel: v(xf), time: v(xt), distance: v(xd) },
      path: [[x1, c.slY], [x1, yh], [xd, yh], [xd, c.slY]],
      drops: [[[xt, yh], [xt, c.slY]], [[xf, yh], [xf, c.slY]]],
      groundRoll: [],
      size: this.size,
    };
  },
};
