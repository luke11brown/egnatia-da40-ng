/** The leg exercise: two named points on the chart; the student measures and works out the leg. */
import data from '@/data/vfr/si-2026-points.json';
import { CHART, toChart, type LatLon } from './geo';
import { leg, angleDiff, wrap360, type Leg } from './nav';

export interface ChartPoint extends LatLon { id: string; name: string; kind: string; country?: string; exclude?: string }
export const POINTS = data.points as ChartPoint[];

/** How a point is named to the student, as the chart prints it. */
export function label(p: ChartPoint): string {
  if (p.kind === 'aerodrome') return `${p.id} ${p.name}`;
  if (p.kind === 'vrp') return p.name ? `${p.id} (${p.name})` : p.id;
  return p.name || p.id;
}
export const KIND: Record<string, string> = { aerodrome: 'aerodrome', airfield: 'airfield', vrp: 'VFR reporting point', heliport: 'heliport', navaid: 'navaid' };

const MARGIN = 350; // chart px from the sheet edge: keeps both points and the meridian at the midpoint on the sheet
/** Points a leg may start or end at: Slovenian aerodromes, airfields and reporting points, on the sheet, not excluded. */
export const LEG_POINTS = POINTS.filter((p) => {
  if (p.exclude || !['aerodrome', 'airfield', 'vrp'].includes(p.kind)) return false;
  if (p.kind === 'aerodrome' && p.country && p.country !== 'SI') return false;
  const c = toChart(p);
  return c.x > MARGIN && c.y > MARGIN && c.x < CHART.width - MARGIN && c.y < CHART.height - MARGIN;
});

export const findPoint = (id: string) => LEG_POINTS.find((p) => p.id === id);

/** A random leg of 15–60 NM. */
export function randomLeg(rand: () => number = Math.random): [ChartPoint, ChartPoint] {
  for (let i = 0; i < 1000; i++) {
    const a = LEG_POINTS[Math.floor(rand() * LEG_POINTS.length)];
    const b = LEG_POINTS[Math.floor(rand() * LEG_POINTS.length)];
    if (a === b) continue;
    const d = leg(a, b).distanceNm;
    if (d >= 15 && d <= 60) return [a, b];
  }
  throw new Error('no leg found');
}

/** Tolerances (instructor's rulings 2026-12-02/03): course ±3°; distance ±1 NM, or 3 % where that is larger (legs over 33 NM); variation ±0.5°. */
export const TOL = { course: 3, variation: 0.5, distance: (d: number) => Math.max(1, 0.03 * d) };

/** Reads a variation as a pilot writes it: "+4.8 E", "4.8E", "5° E", "−3 W", "-3". W makes it negative. */
export function parseVariation(t: string): number {
  const s = t.trim().toUpperCase().replace(/[−–]/g, '-').replace(/[°\s]/g, '').replace(',', '.');
  const m = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)([EW]?)$/.exec(s);
  if (!m) return NaN;
  const v = Number(m[2]);
  if (m[3] === 'W') return m[1] === '+' ? NaN : -v; // "+3 W" contradicts itself
  if (m[3] === 'E' && m[1] === '-') return NaN;
  return m[1] === '-' ? -v : v;
}

/** A course typed as 0–360 (360 is 000). */
export function parseCourse(t: string): number {
  const s = t.trim().replace(/[°\s]/g, '');
  if (!/^\d{1,3}(\.\d*)?$/.test(s)) return NaN;
  const v = Number(s);
  return v > 360 ? NaN : wrap360(v);
}

export interface Mark { ok: boolean; answer: string; note?: string }
export interface Marks { tc: Mark; dist: Mark; var: Mark; mc: Mark }

export function mark(l: Leg, a: { tc: number; dist: number; var: number; mc: number }, fmt: { course: (d: number) => string; var: (v: number) => string }): Marks {
  const vOk = Math.abs(a.var - l.variation.value) <= TOL.variation;
  const own = wrap360(a.tc - a.var);
  const mcOk = angleDiff(a.mc, l.magneticCourse) <= TOL.course + TOL.variation;
  return {
    tc: { ok: angleDiff(a.tc, l.trueCourse) <= TOL.course, answer: fmt.course(l.trueCourse),
      note: angleDiff(a.tc, l.gridCourse) < 0.6 && angleDiff(a.tc, l.trueCourse) > 0.6 ? 'This is the course against the edge of the sheet, not against the meridian.' : undefined },
    dist: { ok: Math.abs(a.dist - l.distanceNm) <= TOL.distance(l.distanceNm), answer: `${l.distanceNm.toFixed(1)} NM` },
    var: { ok: vOk, answer: fmt.var(l.variation.value),
      note: !vOk && Math.abs(a.var + l.variation.value) <= TOL.variation ? 'Right size, wrong sign: east is +, west is −.' : undefined },
    mc: { ok: mcOk, answer: fmt.course(l.magneticCourse),
      note: !mcOk && Number.isFinite(a.tc) && Number.isFinite(a.var) && angleDiff(a.mc, wrap360(a.tc + a.var)) < 0.6
        ? 'You added the east variation. T = M + VAR, so M = T − VAR.'
        : !Number.isNaN(own) && angleDiff(a.mc, own) > 0.6 ? `From your own TC and variation, MC = ${fmt.course(own)}.` : undefined },
  };
}
