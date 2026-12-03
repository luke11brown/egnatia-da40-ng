/**
 * "Teach me" for the leg exercise: deck 3's method (070 Part 3, 1.3.2) one step at a time. Each step checks what
 * the student did — where the tools lie, or what was typed — from the chart's georeference, never by guessing.
 *
 * Tolerances (instructor 2026-12-03: 1 mm / 1° "too strict"): tool placement 2 mm on paper (500 m at
 * 1:250 000), alignment with the meridian 2°. Typed answers use the exercise's own tolerances (TOL).
 */
import { CHART, toChart, fromChart, type Pt } from './geo';
import { leg, convergence, angleDiff, fmtCourse, fmtVar, type Leg } from './nav';
import { TOL, parseCourse, parseVariation, type ChartPoint } from './legExercise';
import { parseNumber } from '@/lib/calc';
import iso from '@/data/vfr/si-2026-isogonals.json';

/** A variation as the chart prints it on an isogonic line: 4° 45′ E. */
export const dm = (v: number) => {
  const d = Math.floor(Math.abs(v)), m = Math.round((Math.abs(v) - d) * 60);
  return `${d}°${m ? ` ${String(m).padStart(2, '0')}′` : ''} ${v >= 0 ? 'E' : 'W'}`;
};

/** Chart pixels per millimetre of paper: the tiles are a 300 dpi render of the 1:250 000 sheet. */
export const PX_PER_MM = CHART.dpi / 25.4;
export const PLACE_MM = 2;
export const ALIGN_DEG = 2;

/** A tool laid on the chart: position in chart pixels, rotation in degrees clockwise from the sheet's up. */
export interface Placed { x: number; y: number; rot: number }
export interface Dividers { a: Pt; b: Pt }

export interface Ctx {
  from: ChartPoint; to: ChartPoint; l: Leg;
  A: Pt; B: Pt; M: Pt; // chart px: ends and mid-point
  protractor: Placed | null; dividers: Dividers | null;
  answers: Record<string, string>;
}
export function makeCtx(from: ChartPoint, to: ChartPoint, protractor: Placed | null, dividers: Dividers | null, answers: Record<string, string>): Ctx {
  const A = toChart(from), B = toChart(to);
  return { from, to, l: leg(from, to), A, B, M: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, protractor, dividers, answers };
}

export interface Result { ok: boolean; hint?: string }
export type Highlight = 'leg' | 'mid' | 'meridian' | 'ends' | 'isogonals' | 'extend' | 'printed' | null;
/** The part of a tool the student must take hold of: it pulses until the step is right. */
export type Grab = 'protractor-band' | 'protractor-n' | 'dividers-tips' | 'dividers-carry';
export interface Step {
  id: string;
  grab?: Grab;
  title: string;
  text: (c: Ctx) => string;
  highlight: Highlight;
  /** The tool the step works with: turned on for the student if it is off. */
  tool?: 'protractor' | 'dividers';
  /** A typed answer. */
  input?: { key: string; label: string; unit: string; placeholder: string };
  /** Undefined: a reading step, always fine. */
  check?: (c: Ctx) => Result;
  /** "Show me": where the tools go. */
  show?: (c: Ctx) => { protractor?: Placed; dividers?: Dividers };
}

const mm = (px: number) => px / PX_PER_MM;
const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);

/** The printed meridian nearest a point (every 15′), and how far off it the point lies, in mm on paper. */
export function offMeridian(p: Pt): { lon: number; mm: number } {
  const ll = fromChart(p);
  const lon = Math.round(ll.lon * 4) / 4;
  const on = toChart({ lat: ll.lat, lon });
  return { lon, mm: mm(dist(p, on)) };
}

/** Where the dividers lie on a meridian: their span in minutes of latitude (= NM). */
export function dividersMinutes(d: Dividers): number {
  return Math.abs(fromChart(d.a).lat - fromChart(d.b).lat) * 60;
}

/** The dividers carried onto the meridian nearest the leg's mid-point, centred on its latitude, same span. */
function dividersOnMeridian(c: Ctx): Dividers {
  const span = dist(c.A, c.B);
  const lon = Math.round(c.l.mid.lon * 4) / 4;
  const mid = toChart({ lat: c.l.mid.lat, lon });
  const n = toChart({ lat: c.l.mid.lat + 0.05, lon });
  const len = dist(mid, n), ux = (n.x - mid.x) / len, uy = (n.y - mid.y) / len;
  return { a: { x: mid.x - (ux * span) / 2, y: mid.y - (uy * span) / 2 }, b: { x: mid.x + (ux * span) / 2, y: mid.y + (uy * span) / 2 } };
}

const tcOf = (c: Ctx) => parseCourse(c.answers.tc ?? '');
const varOf = (c: Ctx) => parseVariation(c.answers.var ?? '');
/** The student's own TC and VAR for the MC step; a skipped step falls back to the chart's value. */
function tcVar(c: Ctx) {
  const t = tcOf(c), v = varOf(c), own = Number.isFinite(t) && Number.isFinite(v);
  return { tc: Number.isFinite(t) ? t : Math.round(c.l.trueCourse), v: Number.isFinite(v) ? v : Math.round(c.l.variation.value * 4) / 4, own };
}

export const STEPS: Step[] = [
  {
    id: 'leg', title: 'Your leg', highlight: 'leg',
    text: (c) => `You fly from ${c.from.id} to ${c.to.id}. The route is drawn as in the lesson: a circle round each point and a black line between them. You will find the true course, the distance, the variation and the magnetic course.`,
  },
  {
    id: 'mid', title: 'Why the mid-point', highlight: 'mid',
    text: () => 'On this chart the meridians are not parallel: they come closer together towards the north. So a straight line crosses each meridian at a slightly different angle. We measure the course at the middle of the leg, where it is the average. The red dashed mark shows the mid-point.',
  },
  {
    id: 'protractor-centre', title: 'Protractor on the mid-point', highlight: 'mid', tool: 'protractor', grab: 'protractor-band',
    text: () => 'Hold the protractor by its frosted edge (it is flashing) and move it until the small hole in its centre lies on the mid-point of the leg.',
    check: (c) => {
      if (!c.protractor) return { ok: false, hint: 'Turn on the protractor.' };
      const d = mm(dist(c.protractor, c.M));
      return d <= PLACE_MM ? { ok: true } : { ok: false, hint: `The centre is ${d.toFixed(0)} mm from the mid-point on the chart. Bring it closer.` };
    },
    show: (c) => ({ protractor: { x: c.M.x, y: c.M.y, rot: c.protractor?.rot ?? 25 } }), // moved only: turning it is the next step
  },
  {
    id: 'protractor-align', title: 'Line it up with the meridian', highlight: 'meridian', tool: 'protractor', grab: 'protractor-n',
    text: (c) => `Turn the protractor with the red N handle (it is flashing) until its N–S line lies along the meridian (the blue line through the mid-point), with N to the north. Keep the centre on the mid-point. Use the meridian, not the edge of the sheet: on this chart the meridians lean away from the edge, more the further you are from 15° E. Here the lean is ${Math.abs(convergence(c.l.mid)).toFixed(1)}°.`,
    check: (c) => {
      const p = c.protractor;
      if (!p) return { ok: false, hint: 'Turn on the protractor.' };
      if (mm(dist(p, c.M)) > PLACE_MM) return { ok: false, hint: 'The centre has moved off the mid-point. Put it back first.' };
      const conv = convergence(c.l.mid), off = angleDiff(p.rot, conv);
      if (off <= ALIGN_DEG) return { ok: true };
      if (angleDiff(p.rot, conv + 180) <= ALIGN_DEG) return { ok: false, hint: 'The protractor is upside down: N must point to the north.' };
      return { ok: false, hint: `It is ${off.toFixed(0)}° off the meridian. Turn it a little more.` };
    },
    show: (c) => ({ protractor: { x: c.M.x, y: c.M.y, rot: convergence(c.l.mid) } }),
  },
  {
    id: 'tc', title: 'Read the true course', highlight: 'extend', tool: 'protractor',
    input: { key: 'tc', label: 'True course (TC)', unit: '°T', placeholder: 'e.g. 038' },
    text: (c) => `Follow the black line from the centre in the direction you fly (towards ${c.to.id}) to the edge of the protractor. Read the black number on the outer scale there. If the line is shorter than the protractor, lay a ruler along it: the dashed line shows where it goes on.`,
    check: (c) => {
      const tc = tcOf(c);
      if (!Number.isFinite(tc)) return { ok: false, hint: 'Type the course as three figures, e.g. 038.' };
      if (angleDiff(tc, c.l.trueCourse) <= TOL.course) return { ok: true };
      if (angleDiff(tc, c.l.trueCourse + 180) <= TOL.course)
        return { ok: false, hint: `That is the course the other way, from ${c.to.id} to ${c.from.id} (the blue number, or the wrong end of the line). Read where the line leaves the protractor towards ${c.to.id}.` };
      return { ok: false, hint: 'Not quite. Check the protractor is still lined up with the meridian, and read the scale again.' };
    },
    show: (c) => ({ protractor: { x: c.M.x, y: c.M.y, rot: convergence(c.l.mid) } }),
  },
  {
    id: 'dividers-ends', title: 'Dividers on the leg', highlight: 'ends', tool: 'dividers', grab: 'dividers-tips',
    text: () => 'Now the distance. Put one point of the dividers on the centre of each circle (drag each flashing point).',
    check: (c) => {
      const d = c.dividers;
      if (!d) return { ok: false, hint: 'Turn on the dividers.' };
      const e1 = Math.max(mm(dist(d.a, c.A)), mm(dist(d.b, c.B))), e2 = Math.max(mm(dist(d.a, c.B)), mm(dist(d.b, c.A)));
      const e = Math.min(e1, e2);
      return e <= PLACE_MM ? { ok: true } : { ok: false, hint: `A point is ${e.toFixed(0)} mm from the centre of its circle. Put both points on the centres.` };
    },
    show: (c) => ({ dividers: { a: c.A, b: c.B } }),
  },
  {
    id: 'dividers-meridian', title: 'Carry them onto a meridian', highlight: 'printed', tool: 'dividers', grab: 'dividers-carry',
    text: () => 'Keep them open. Carry the dividers by the hinge onto a meridian (the printed north–south line, highlighted) and turn them with the red knob until both points lie on it. The hinge and the knob are flashing.',
    check: (c) => {
      const d = c.dividers;
      if (!d) return { ok: false, hint: 'Turn on the dividers.' };
      const span = mm(dist(d.a, d.b)), want = mm(dist(c.A, c.B));
      if (Math.abs(span - want) > PLACE_MM) return { ok: false, hint: 'The dividers have opened or closed. Put them back on the leg first (step back), then carry them.' };
      const a = offMeridian(d.a), b = offMeridian(d.b);
      if (a.lon !== b.lon || Math.max(a.mm, b.mm) > PLACE_MM) return { ok: false, hint: 'Both points must lie on the same meridian. Turn them along it.' };
      return { ok: true };
    },
    show: (c) => ({ dividers: dividersOnMeridian(c) }),
  },
  {
    id: 'dist', title: 'Count the minutes', highlight: null, tool: 'dividers',
    input: { key: 'dist', label: 'Distance', unit: 'NM', placeholder: 'e.g. 27' },
    text: () => 'Zoom in and count the minutes of latitude between the two points along the meridian. One minute of latitude is one nautical mile.',
    check: (c) => {
      const v = parseNumber(c.answers.dist ?? '');
      if (!Number.isFinite(v)) return { ok: false, hint: 'Type the distance in NM.' };
      if (Math.abs(v - c.l.distanceNm) <= TOL.distance(c.l.distanceNm)) return { ok: true };
      if (c.dividers && Math.abs(v - dividersMinutes(c.dividers)) <= 0.6) return { ok: false, hint: 'You counted the dividers correctly, but they are not open to the length of the leg. Put them on the leg again.' };
      if (Math.abs(v / 1.852 - c.l.distanceNm) <= TOL.distance(c.l.distanceNm)) return { ok: false, hint: 'That looks like kilometres. Count minutes of latitude: 1′ = 1 NM.' };
      return { ok: false, hint: 'Not quite. Count the small marks again: each one is one minute.' };
    },
  },
  {
    id: 'var', title: 'Find the variation', highlight: 'isogonals',
    input: { key: 'var', label: 'Variation (VAR)', unit: '', placeholder: 'e.g. +4.5 E' },
    text: (c) => `Variation is printed on the blue isogonic lines (e.g. 4° 45′ E). The mid-point of your leg lies between the two lines shown, ${dm(c.l.variation.between[0])} and ${dm(c.l.variation.between[1])} (highlighted). Estimate the value at the mid-point, in degrees: 4° 45′ is 4.75°. Write the sign with the letter: east is +, west is −.`,
    check: (c) => {
      const v = varOf(c);
      if (!Number.isFinite(v)) return { ok: false, hint: 'Write it like +4.5 E.' };
      if (Math.abs(v - c.l.variation.value) <= TOL.variation) return { ok: true };
      if (Math.abs(v + c.l.variation.value) <= TOL.variation) return { ok: false, hint: 'Right size, wrong sign: east is +, west is −.' };
      return { ok: false, hint: 'Look again at where the mid-point lies between the two lines.' };
    },
  },
  {
    id: 'mc', title: 'Magnetic course: CDMVT', highlight: null,
    input: { key: 'mc', label: 'Magnetic course (MC)', unit: '°M', placeholder: 'e.g. 034' },
    text: (c) => {
      const { tc, v, own } = tcVar(c);
      return `Write C – D – M – V – T. Going towards True you add: T = M + VAR. You have T and want M, so go the other way: M = T − VAR. ${own ? 'Your' : 'The'} TC is ${fmtCourse(tc)} and ${own ? 'your' : 'the'} VAR is ${fmtVar(v)}.`;
    },
    check: (c) => {
      const mc = parseCourse(c.answers.mc ?? ''), { tc, v } = tcVar(c);
      if (!Number.isFinite(mc)) return { ok: false, hint: 'Type the course as three figures.' };
      if (angleDiff(mc, tc - v) <= 0.6) return { ok: true };
      if (angleDiff(mc, tc + v) <= 0.6) return { ok: false, hint: 'You added the variation. T = M + VAR, so M = T − VAR.' };
      return { ok: false, hint: `M = T − VAR = ${fmtCourse(tc)} − (${fmtVar(v)}).` };
    },
  },
];

/** What a step needs in view (chart px box), or null to leave the view alone. */
export function fitFor(step: Step, c: Ctx): [Pt, Pt] | null {
  const box = (xs: number[], ys: number[], pad: number): [Pt, Pt] =>
    [{ x: Math.min(...xs) - pad, y: Math.min(...ys) - pad }, { x: Math.max(...xs) + pad, y: Math.max(...ys) + pad }];
  // the whole protractor, to read its outer scale
  // the whole protractor, to read its outer scale: wide while it still has to be fetched, close once it is on the mid-point
  if (step.tool === 'protractor') return box([c.M.x], [c.M.y], (step.id === 'protractor-centre' ? 110 : 70) * PX_PER_MM);
  // the leg and the printed meridian beside it
  if (step.tool === 'dividers') return box([c.A.x, c.B.x, toChart({ lat: c.l.mid.lat, lon: Math.round(c.l.mid.lon * 4) / 4 }).x], [c.A.y, c.B.y], 25 * PX_PER_MM);
  // both isogonic lines either side of the mid-point
  if (step.highlight === 'isogonals') {
    const xs = (iso.lines as { variationE: number; points: number[][] }[])
      .filter((l) => c.l.variation.between.includes(l.variationE))
      .map((l) => l.points.reduce((best, p) => (Math.abs(p[1] - c.M.y) < Math.abs(best[1] - c.M.y) ? p : best))[0]);
    return box([c.M.x, ...xs], [c.M.y], 30 * PX_PER_MM);
  }
  return null;
}

/** Move a tool by mm on paper (screen directions: +x right, +y down) and turn it by degrees clockwise. */
export function nudgeTool<T extends Placed | Dividers>(t: T, dxMm: number, dyMm: number, dRot: number): T {
  const dx = dxMm * PX_PER_MM, dy = dyMm * PX_PER_MM;
  if ('rot' in t) return { ...t, x: t.x + dx, y: t.y + dy, rot: (((t.rot + dRot) % 360) + 360) % 360 } as T;
  const m = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }, r = (dRot * Math.PI) / 180;
  const turn = (q: Pt) => ({ x: m.x + (q.x - m.x) * Math.cos(r) - (q.y - m.y) * Math.sin(r) + dx, y: m.y + (q.x - m.x) * Math.sin(r) + (q.y - m.y) * Math.cos(r) + dy });
  return { a: turn(t.a), b: turn(t.b) } as T;
}
