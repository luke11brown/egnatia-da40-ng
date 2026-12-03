/**
 * Course, distance and variation for a leg drawn on the Slovenian VFR chart, worked the way a student
 * works them on paper: the leg is the straight line between the two points on the chart; its true
 * course is measured with a protractor laid on the true meridian at the leg's midpoint; variation is
 * read from the chart's own isogonic lines at that midpoint.
 */
import iso from '@/data/vfr/si-2026-isogonals.json';
import { toChart, fromChart, type LatLon, type Pt } from './geo';

const rad = Math.PI / 180;
export const wrap360 = (d: number) => ((d % 360) + 360) % 360;
/** Smallest difference between two directions, 0..180. */
export const angleDiff = (a: number, b: number) => { const d = Math.abs(wrap360(a) - wrap360(b)); return Math.min(d, 360 - d); };

/** The chart direction of true north at a point (unit vector, chart pixels, y down). */
export function northAt(ll: LatLon): Pt {
  const a = toChart(ll);
  const b = toChart({ lat: ll.lat + 0.01, lon: ll.lon });
  const n = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / n, y: (b.y - a.y) / n };
}

/** Direction of a chart vector measured clockwise from true north at a point, 0..360. */
export function bearingOn(v: Pt, at: LatLon): number {
  const n = northAt(at);
  return wrap360(Math.atan2(n.x * v.y - n.y * v.x, n.x * v.x + n.y * v.y) / rad);
}

/** True north measured clockwise from the sheet's up (grid north) at a point: + when true north leans right of it (west of 15° E). */
export function convergence(at: LatLon): number {
  const t = bearingOn({ x: 0, y: -1 }, at);
  return t > 180 ? 360 - t : -t;
}

/** WGS84 geodesic distance in metres (Vincenty). */
export function distanceM(p: LatLon, q: LatLon): number {
  const a = 6378137, f = 1 / 298.257223563, b = a * (1 - f);
  const L = (q.lon - p.lon) * rad;
  const U1 = Math.atan((1 - f) * Math.tan(p.lat * rad));
  const U2 = Math.atan((1 - f) * Math.tan(q.lat * rad));
  const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
  let lam = L, prev = 0, sS = 0, cS = 0, sig = 0, c2a = 0, c2sm = 0;
  for (let i = 0; i < 200; i++) {
    const sl = Math.sin(lam), cl = Math.cos(lam);
    sS = Math.hypot(cU2 * sl, cU1 * sU2 - sU1 * cU2 * cl);
    if (sS === 0) return 0;
    cS = sU1 * sU2 + cU1 * cU2 * cl;
    sig = Math.atan2(sS, cS);
    const sa = (cU1 * cU2 * sl) / sS;
    c2a = 1 - sa * sa;
    c2sm = c2a ? cS - (2 * sU1 * sU2) / c2a : 0;
    const C = (f / 16) * c2a * (4 + f * (4 - 3 * c2a));
    prev = lam;
    lam = L + (1 - C) * f * sa * (sig + C * sS * (c2sm + C * cS * (-1 + 2 * c2sm * c2sm)));
    if (Math.abs(lam - prev) < 1e-12) break;
  }
  const u2 = (c2a * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = B * sS * (c2sm + (B / 4) * (cS * (-1 + 2 * c2sm * c2sm) - (B / 6) * c2sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2sm * c2sm)));
  return b * A * (sig - dS);
}

type Line = { variationE: number; points: number[][] };
const LINES = (iso.lines as Line[]).slice().sort((p, q) => p.variationE - q.variationE);

/** x of a polyline at height y, extending its end segments beyond the sheet. */
function xAt(points: number[][], y: number): number {
  const pts = points.slice().sort((p, q) => p[1] - q[1]);
  let i = pts.findIndex((p) => p[1] >= y);
  if (i <= 0) i = i === 0 ? 1 : pts.length - 1;
  const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
}

export interface VariationRead { value: number; between: [number, number]; fraction: number }

/** Variation (degrees east +) at a point, interpolated between the chart's isogonic lines along the sheet's x. */
export function variationAt(ll: LatLon): VariationRead {
  const p = toChart(ll);
  const xs = LINES.map((l) => xAt(l.points, p.y));
  let i = xs.findIndex((x) => x > p.x);
  if (i === -1) i = xs.length - 1; else if (i === 0) i = 1;
  const t = (p.x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  const v0 = LINES[i - 1].variationE, v1 = LINES[i].variationE;
  return { value: v0 + t * (v1 - v0), between: [v0, v1], fraction: t };
}

export interface Leg {
  from: LatLon; to: LatLon; mid: LatLon;
  trueCourse: number; distanceNm: number; variation: VariationRead; magneticCourse: number;
  courseAtStart: number; courseAtEnd: number;
  /** The course measured against the sheet's edge (grid north): the error the meridian avoids. */
  gridCourse: number;
}

/** Everything a student measures and works out for one leg. */
export function leg(from: LatLon, to: LatLon): Leg {
  const a = toChart(from), b = toChart(to);
  const v = { x: b.x - a.x, y: b.y - a.y };
  const mid = fromChart({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const trueCourse = bearingOn(v, mid);
  const variation = variationAt(mid);
  return {
    from, to, mid, trueCourse,
    distanceNm: distanceM(from, to) / 1852,
    variation,
    // CDMVT: T = M + VAR (E +), so M = T − VAR
    magneticCourse: wrap360(trueCourse - variation.value),
    courseAtStart: bearingOn(v, from), courseAtEnd: bearingOn(v, to),
    // measured against the sheet's edge instead of a meridian: wrong by the convergence
    gridCourse: wrap360(Math.atan2(v.x, -v.y) / rad),
  };
}

export const fmtCourse = (d: number) => String(Math.round(wrap360(d)) % 360).padStart(3, '0') + '°';
export const fmtVar = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace(/\.0$/, '')}° ${v >= 0 ? 'E' : 'W'}`;
