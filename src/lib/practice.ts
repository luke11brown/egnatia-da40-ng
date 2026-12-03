/**
 * Performance practice: exercise generators.
 *
 * Every answer comes from the app's own tested calculation functions
 * (calculateTakeoff, calculateLanding, calculateCruise, pressureAltitude, …)
 * or from a stated rule of thumb. Nothing here re-implements a table lookup.
 */
import {
  calculateTakeoff,
  densityAltitude,
  isaTemperature,
  pressureAltitude,
  windComponents,
} from './performanceCalculations';
import { calculateLanding } from './landingCalculations';
import { cr3WindComponents, cr3WindTriangle, type Cr3Steps } from './cr3wind';
import { calculateCruise } from './cruiseCalculations';
import { lookupRoc } from './climbCalculations';
import { cap697Fig21, cap697Fig24, cap697Fig25, cap697Fig36, type ProfilePower, cap698Fig21, cap698Fig22, cap698Fig23, cap698Fig24 } from './chart';
import { cruiseClimbRocTables } from '@/data/performance/cruiseClimbRoc';
import { takeoffTables } from '@/data/performance/takeoffDistance';
import { landingLdgTables } from '@/data/performance/landingDistance';
import { cruisePerformanceTable } from '@/data/performance/cruisePerformance';
import type { CruiseIsaDev, CruisePower, LandingInputs, TakeoffInputs } from './types';

export interface Step {
  label: string;
  unit: string;
  answer: number;
  /** accepted ± */
  tol: number;
  /** decimals shown */
  dp: number;
  /**
   * The answer worked from the student's own earlier entries, so one accepted reading carries
   * forward: own[j] is the student's entry for step j if it was accepted, else the exact value.
   */
  from?: (own: number[]) => number;
  /** a choice instead of a number: answer = index of the right option */
  choices?: string[];
  /** can be negative: phones get a keyboard with a minus sign */
  signed?: boolean;
}

/** A table laid out like the AFM page: leading header columns, a column group with optional sub-columns. */
export interface TableView {
  title: string;
  /** conditions printed under the title, as on the AFM page */
  meta: string[];
  /** headers of the leading columns, e.g. ['Press. Alt. [ft]', 'Distance [m]'] */
  lead: string[];
  /** header over all value columns, e.g. 'Outside Air Temperature [°C]' */
  group: string;
  cols: string[];
  /** sub-columns under each column, e.g. ['Pwr [%]', 'FF [US gal/h]', 'TAS [kt]'] */
  sub: string[];
  /** body rows: lead cells (null = same as the row above, merged) and the value cells */
  rows: { lead: (string | null)[]; cells: string[] }[];
  /** [row, value-cell] pairs the answer is read from */
  highlight: [number, number][];
  note?: string;
}

export interface ChartView {
  image: string;
  size: [number, number];
  credit: string;
  /** the correct reading, in image pixels */
  path: [number, number][];
  /** second answer line, e.g. the ground roll read across from the obstacle reference line */
  groundRoll?: [number, number][];
  /** what the red and green lines mean, shown under the graph on reveal */
  legend?: { red: string; green: string };
  /** further correct readings, drawn red like the path */
  extra?: [number, number][][];
}

export interface Exercise {
  title: string;
  given: string[];
  /** rules the student needs (e.g. the AFM correction factors), shown before answering */
  rules?: string[];
  /** correction factors as printed in the AFM: [condition, correction] */
  factors?: { title: string; rows: [string, string][]; note: string; method: string };
  /** links to other tools of the app (e.g. the CR-3 emulator, opened on the given side) */
  links?: { label: string; to: string; side?: 'wind' | 'calculator' }[];
  tables: TableView[];
  chart?: ChartView;
  /** the student picks the graph: step `step` is a choice, charts[i] is shown for option i */
  chartChoice?: { step: number; charts: ChartView[] };
  /** the CR-3 wind side, step by step, shown with the working */
  cr3?: Cr3Steps;
  steps: Step[];
  working: string[];
}

export interface Drill {
  id: string;
  name: string;
  /** button group on the page */
  group: 'calc' | 'afm' | 'graph';
  generate: (seed: number) => Exercise;
}

// ── helpers ───────────────────────────────────────────────────────

/** Small seeded random generator (mulberry32), so each seed gives the same exercise. */
function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)];
  /** integer from lo to hi (inclusive) in steps of `step` */
  const int = (lo: number, hi: number, step = 1) => lo + step * Math.floor(next() * (Math.floor((hi - lo) / step) + 1));
  return { next, pick, int };
}

const minus = (t: string) => t.replace(/^-/, '−');
const n0 = (v: number) => minus(Math.round(v).toLocaleString('en-GB'));
const n1 = (v: number) => minus((Math.round(v * 10) / 10).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const signed = (v: number) => (v > 0 ? `+${v}` : minus(`${v}`));

/** Bracket rows/cols (1 or 2 indices each) for a value that sits on or between grid lines. */
function around(arr: number[], v: number): number[] {
  const i = arr.indexOf(v);
  if (i >= 0) return [i];
  const j = arr.findIndex((x) => x > v);
  return [j - 1, j];
}

function cross(rows: number[], cols: number[]): [number, number][] {
  return rows.flatMap((r) => cols.map((c) => [r, c] as [number, number]));
}

// ── interpolation, written out ──

/** a value as read or interpolated: whole numbers plain, otherwise one more decimal than the step shows */
function shower(dp: number) {
  return (v: number) => {
    const k = 10 ** dp;
    if (Math.abs(v * k - Math.round(v * k)) < 0.005) return minus((Math.round(v * k) / k).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
    return minus(v.toLocaleString('en-GB', { minimumFractionDigits: dp + 1, maximumFractionDigits: dp + 1 }));
  };
}
const frac = (f: number) => String(Math.round(f * 100) / 100);
const paLabel = (p: number) => (p === 0 ? 'SL' : `${n0(p)} ft`);

function lerpText(what: string, a: number, b: number, f: number, lo: string, hi: string, at: string, show: (v: number) => string) {
  const v = a + f * (b - a);
  return { v, line: `${what}: ${show(a)} at ${lo}, ${show(b)} at ${hi}. At ${at}: ${show(a)} + ${frac(f)} × (${show(b)} − ${show(a)}) = ${show(v)}` };
}

/**
 * Bilinear interpolation, step by step. rows = pressure altitude [lo, hi, fraction, value label],
 * cols = the second entry (OAT or ISA deviation). c = cells [rowLo/colLo, rowLo/colHi, rowHi/colLo, rowHi/colHi].
 */
export function interpLines(name: string, unit: string, dp: number, rows: [number, number, number, string], cols: [string, string, number, string], c: number[]): string[] {
  const show = shower(dp);
  const rHi = rows[1], cHi = cols[1];
  let [rLo, , rf] = rows;
  let [cLo, , cf] = cols;
  const rAt = rows[3], cAt = cols[3];
  // a value on the upper line of its bracket (fraction 1) is read from that line
  if (rf > 1 - 1e-9) { c = [c[2], c[3], c[2], c[3]]; rLo = rHi; rf = 0; }
  if (cf > 1 - 1e-9) { c = [c[1], c[1], c[3], c[3]]; cLo = cHi; cf = 0; }
  if (!rf && !cf) return [`${name}: on the table lines, read the cell (${paLabel(rLo)}, ${cLo}): ${show(c[0])} ${unit}.`];
  if (!rf) return [`${lerpText(`${name} at ${paLabel(rLo)}`, c[0], c[1], cf, cLo, cHi, cAt, show).line} ${unit}.`];
  if (!cf) return [`${lerpText(`${name} at ${cLo}`, c[0], c[2], rf, paLabel(rLo), paLabel(rHi), rAt, show).line} ${unit}.`];
  const a = lerpText(`${name} at ${paLabel(rLo)}`, c[0], c[1], cf, cLo, cHi, cAt, show);
  const b = lerpText(`${name} at ${paLabel(rHi)}`, c[2], c[3], cf, cLo, cHi, cAt, show);
  const z = lerpText(`${name} at ${cAt}`, a.v, b.v, rf, paLabel(rLo), paLabel(rHi), rAt, show);
  return [`${a.line} ${unit}.`, `${b.line} ${unit}.`, `${z.line} ${unit}.`];
}

const oatLabel = (o: number) => `${minus(String(o))} °C`;

/** Re-draw until the exercise is valid (inside the tables, no warnings). */
function retry<T>(seed: number, make: (r: ReturnType<typeof rng>) => T | null): T {
  for (let k = 0; k < 200; k++) {
    const out = make(rng(seed * 1000 + k));
    if (out) return out;
  }
  throw new Error('no valid exercise found');
}

// ── 1. Pressure and density altitude ─────────────────────────────

const altitudeDrill: Drill = {
  id: 'altitude',
  name: 'Pressure and density altitude',
  group: 'calc',
  generate: (seed) =>
    retry(seed, (r) => {
      const elev = r.int(0, 3000, 50);
      const qnh = r.int(995, 1030);
      const pa = pressureAltitude(elev, qnh);
      const isa = isaTemperature(pa);
      const oat = Math.round(isa) + r.int(-10, 20);
      const da = densityAltitude(pa, oat);
      return {
        title: 'Pressure altitude, ISA temperature and density altitude',
        given: [`Aerodrome elevation ${n0(elev)} ft`, `QNH ${qnh} hPa`, `OAT ${n0(oat)} °C`],
        tables: [],
        steps: [
          { label: 'Pressure altitude', unit: 'ft', answer: pa, tol: 10, dp: 0, signed: true },
          { label: 'ISA temperature at that pressure altitude', unit: '°C', answer: isa, tol: 0.5, dp: 1, signed: true, from: (o) => 15 - (2 * o[0]) / 1000 },
          { label: 'Density altitude', unit: 'ft', answer: da, tol: 100, dp: 0, signed: true, from: (o) => o[0] + 120 * (oat - o[1]) },
        ],
        working: [
          'Rules: 1 hPa = 30 ft; ISA is 15 °C at sea level, minus 2 °C per 1,000 ft; density altitude adds 120 ft for each °C above ISA.',
          `Pressure altitude = ${n0(elev)} + 30 × (1013 − ${qnh}) = ${n0(elev)} ${30 * (1013 - qnh) >= 0 ? '+' : '−'} ${n0(Math.abs(30 * (1013 - qnh)))} = ${n0(pa)} ft`,
          `ISA temperature = 15 − 2 × ${n0(pa)} / 1,000 = ${n1(isa)} °C`,
          `ISA deviation = ${n0(oat)} − (${n1(isa)}) = ${n1(oat - isa)} °C`,
          `Density altitude = ${n0(pa)} + 120 × (${n1(oat - isa)}) = ${n0(da)} ft`,
        ],
      };
    }),
};

// ── 2. Wind components ───────────────────────────────────────────

const pad3 = (d: number) => String(Math.round(((d % 360) + 360) % 360) || 360).padStart(3, '0');
const CR3_LINK = [{ label: 'Open the CR-3 emulator (wind side)', to: '/cr3' }];

const windDrill: Drill = {
  id: 'wind',
  name: 'Wind components (CR-3)',
  group: 'calc',
  generate: (seed) =>
    retry(seed, (r) => {
      const rwy = r.int(1, 36);
      const hdg = rwy * 10;
      const angle = r.int(10, 170, 5) * r.pick([1, -1]);
      const dir = Number(pad3(hdg + angle));
      const spd = r.int(10, 40, 5);
      const { headwind, crosswind } = windComponents(dir, spd, hdg);
      if (Math.abs(headwind) < 1) return null;
      const side = angle > 0 ? 'right' : 'left';
      const tail = headwind < 0;
      const theta = Math.abs(angle) > 90 ? 180 - Math.abs(angle) : Math.abs(angle);
      return {
        title: 'Runway wind components on the CR-3',
        cr3: cr3WindComponents(hdg, dir, spd),
        given: [`Runway ${String(rwy).padStart(2, '0')} (QFU ${pad3(hdg)}°)`, `Wind ${pad3(dir)}° / ${spd} kt`],
        rules: ['Use the wind side of the CR-3. Read each component to the nearest knot.'],
        links: CR3_LINK,
        tables: [],
        steps: [
          { label: `${tail ? 'Tailwind' : 'Headwind'} component`, unit: 'kt', answer: Math.abs(headwind), tol: 2, dp: 0 },
          { label: 'Crosswind component', unit: 'kt', answer: crosswind, tol: 2, dp: 0 },
          { label: 'Crosswind from the', unit: '', answer: side === 'left' ? 0 : 1, tol: 0.5, dp: 0, choices: ['left', 'right'] },
        ],
        working: [
          `Use the wind side. Turn the green scale so the QFU ${pad3(hdg)}° is at the top, under the TC index.`,
          `Find the wind direction ${pad3(dir)}° on the green scale (${Math.abs(angle)}° ${side} of the index).`,
          `Follow that line to ${spd} kt and mark the wind dot.`,
          `Read straight down from the dot: crosswind ${n0(crosswind)} kt, from the ${side}.`,
          `Read straight across: ${tail ? `the dot is below the centre, so it is a tailwind of ${n0(-headwind)} kt` : `headwind ${n0(headwind)} kt`}.`,
          `Check by calculation. Angle between the wind and the runway: ${theta}°${tail ? ' (the wind is from behind, so it is a tailwind)' : ''}. Crosswind = ${spd} × sin ${theta}° = ${n1(crosswind)} kt; ${tail ? 'tailwind' : 'headwind'} = ${spd} × cos ${theta}° = ${n1(Math.abs(headwind))} kt.`,
        ],
      };
    }),
};

const wcaDrill: Drill = {
  id: 'wca',
  name: 'Wind correction angle (CR-3)',
  group: 'calc',
  generate: (seed) =>
    retry(seed, (r) => {
      const tc = r.int(5, 360, 5);
      const tas = r.int(95, 140, 5);
      const ws = r.int(10, 35, 5);
      const rel = r.int(20, 160, 10) * r.pick([1, -1]);
      const wd = Number(pad3(tc + rel));
      const rad = (rel * Math.PI) / 180;
      const xw = ws * Math.sin(rad);              // + = from the right
      const hw = ws * Math.cos(rad);              // + = headwind
      const wca = (Math.asin(xw / tas) * 180) / Math.PI;
      if (Math.abs(wca) < 3) return null;
      const etas = tas * Math.cos((wca * Math.PI) / 180);
      const gs = etas - hw;
      const th = (((tc + wca) % 360) + 360) % 360;
      const side = xw > 0 ? 'right' : 'left';
      return {
        title: 'Wind correction angle, heading and groundspeed on the CR-3',
        cr3: cr3WindTriangle(tc, tas, wd, ws),
        given: [`True course ${pad3(tc)}°`, `TAS ${tas} kt`, `Wind ${pad3(wd)}° / ${ws} kt (true)`],
        rules: [
          'Use the wind side of the CR-3. WCA: wind from the right = + (heading more than the course), wind from the left = −.',
          'Enter the WCA with its sign, e.g. −8 for 8° left.',
        ],
        links: CR3_LINK,
        tables: [],
        steps: [
          { label: 'Crosswind component', unit: 'kt', answer: Math.abs(xw), tol: 2, dp: 0 },
          { label: `${hw < 0 ? 'Tailwind' : 'Headwind'} component`, unit: 'kt', answer: Math.abs(hw), tol: 2, dp: 0 },
          { label: 'Wind correction angle (WCA)', unit: '°', answer: wca, tol: 1, dp: 0, signed: true },
          { label: 'True heading', unit: '°', answer: th, tol: 1, dp: 0, from: (o) => (((tc + o[2]) % 360) + 360) % 360 },
          { label: 'Groundspeed', unit: 'kt', answer: gs, tol: 2, dp: 0, from: (o) => tas * Math.cos((o[2] * Math.PI) / 180) + (hw < 0 ? o[1] : -o[1]) },
        ],
        working: [
          `Set the TAS index on ${tas} kt (outer scale).`,
          `Turn the green scale so the true course ${pad3(tc)}° is under the TC index.`,
          `Find the wind direction ${pad3(wd)}° on the green scale; follow it to ${ws} kt and mark the wind dot.`,
          `Read straight down from the dot: crosswind ${n0(Math.abs(xw))} kt from the ${side}. Find ${n0(Math.abs(xw))} on the outer scale and read the crab angle opposite it: ${n0(Math.abs(wca))}° ${side}, so WCA = ${signed(Math.round(wca))}°.`,
          `Read straight across: ${hw < 0 ? 'tailwind' : 'headwind'} ${n0(Math.abs(hw))} kt.`,
          `Effective TAS on the cos strip at ${n0(Math.abs(wca))}°: ${n0(etas)} kt. Groundspeed = ${n0(etas)} ${hw < 0 ? '+' : '−'} ${n0(Math.abs(hw))} = ${n0(gs)} kt.`,
          `True heading = TC + WCA = ${pad3(tc)} ${wca < 0 ? '−' : '+'} ${n0(Math.abs(wca))} = ${pad3(th)}°.`,
        ],
      };
    }),
};

// ── 3 and 4. Take-off and landing distance ───────────────────────

type Cell = [number, number] | null;
interface DistTable { weight: number; pressureAltitudes: number[]; oats: number[]; rows: Cell[][] }

function distTableView(t: DistTable, kind: 'takeoff' | 'landing', pa: number, oat: number): TableView {
  const pr = around(t.pressureAltitudes, pa), oc = around(t.oats, oat);
  const w = t.weight, lb = Math.round(w * 2.20462);
  return {
    title: kind === 'takeoff' ? `Take-Off Distance - Normal Procedure - ${w} kg / ${lb} lb` : `Landing Distance - Flaps LDG - ${w} kg / ${lb} lb`,
    meta: kind === 'takeoff'
      ? [`Weight: ${w} kg / ${lb} lb`, 'Flaps: T/O', 'Power: MAX', 'Runway: dry, paved, level']
      : [`Weight: ${w} kg / ${lb} lb`, 'Flaps: LDG', 'Power: IDLE', 'Runway: dry, paved, level'],
    lead: ['Press. Alt. [ft]', 'Distance [m]'],
    group: 'Outside Air Temperature [°C]',
    cols: t.oats.map(String),
    sub: [],
    rows: t.pressureAltitudes.flatMap((p, i) => [
      { lead: [p === 0 ? 'SL' : String(p), 'Ground Roll'], cells: t.rows[i].map((c) => (c ? String(c[0]) : '')) },
      { lead: [null, '15 m / 50 ft'], cells: t.rows[i].map((c) => (c ? String(c[1]) : '')) },
    ]),
    highlight: pr.flatMap((r) => oc.flatMap((c) => [[2 * r, c], [2 * r + 1, c]] as [number, number][])),
    note: 'Empty cells: no AFM data (hatched in the AFM).',
  };
}

/** Common corrections lines from the calculation's correction steps. */

function windGiven(hw: number) {
  return hw === 0 ? 'Wind calm' : hw > 0 ? `Headwind component ${hw} kt` : `Tailwind component ${-hw} kt`;
}

/** AFM 5.3.7 (p. 5-11), word for word. */
const TAKEOFF_FACTORS = {
  title: 'Take-off distance: correction factors (AFM 5.3.7)',
  rows: [
    ['Headwind', 'Decrease by 10 % for each 12 kt (6.2 m/s) headwind.'],
    ['Tailwind', 'Increase by 10 % for each 2 kt (1.0 m/s) tailwind.'],
    ['Grass runway, dry, 5 cm (2 in) long', 'Increase the ground roll by 10 %.'],
    ['Grass runway, dry, 5 cm (2 in) to 10 cm (3.9 in) long', 'Increase the ground roll by 30 %.'],
    ['Grass runway, dry, 25 cm (9.8 in) long', 'Increase the ground roll by 45 %.'],
    ['Grass runway, longer than 25 cm (9.8 in)', 'A take-off should not be attempted.'],
    ['Grass runway, wet', 'Increase the dry grass runway distance calculation by 20 %.'],
    ['Soft ground', 'Increase the ground roll by 50 % (in addition to the grass runway distance calculation, if applicable).'],
    ['Uphill slope', 'Increase the ground roll by 15 % for each 1 % (1 m per 100 m or 1 ft per 100 ft) slope.'],
    ['Without wheel fairings', 'Increase ground roll by 20 m. Increase take-off distance over a 50 ft obstacle by 30 m.'],
  ] as [string, string][],
  note: 'AFM note: the effect of 50 % of the headwind component and 150 % of the tailwind component is already incorporated in the head- and tailwind factors.',
  method: 'Method used here (same as the Performance calculator): the factors multiply, one after another: surface, slope, then wind on both distances. A ground-roll-only factor leaves the air part (distance over 50 ft − ground roll) unchanged.',
};

/** AFM 5.3.12 (p. 5-28), word for word. */
const LANDING_FACTORS = {
  title: 'Landing distance: correction factors (AFM 5.3.12)',
  rows: [
    ['Headwind', 'Decrease by 10 % for each 20 kt (10.3 m/s) headwind.'],
    ['Tailwind', 'Increase by 10 % for each 3 kt (1.5 m/s) tailwind.'],
    ['Paved runway, wet', 'Increase by 15 %.'],
    ['Grass runway, dry, 5 cm (2 in) long', 'Increase the ground roll by 30 %.'],
    ['Grass runway, dry, longer than 5 cm (2 in)', 'Increase the ground roll at least by 45 %.'],
    ['Grass runway, wet or soft runway', 'Increase the ground roll by 15 %.'],
    ['Downhill slope', 'Increase the ground roll by 10 % for each 1 % (1 m per 100 m or 1 ft per 100 ft) slope.'],
  ] as [string, string][],
  note: 'AFM note: the effect of 50 % of the headwind component and 150 % of the tailwind component is already incorporated in the head- and tailwind factors.',
  method: 'Method used here (same as the Performance calculator): the factors multiply, one after another: surface, slope, paved wet, then wind on both distances. A ground-roll-only factor leaves the air part (landing distance from 50 ft − ground roll) unchanged.',
};


/** Working lines from the calculator's own correction steps (factors multiply, one after another). */
function multiplyLines(baseGr: number, baseD50: number, steps: { label: string; factor: number | null; addGr: number; addD50: number; grAfter: number; d50After: number }[], d50name: string): string[] {
  if (steps.length === 0) return ['No corrections: the table values are the answer.'];
  const air = baseD50 - baseGr;
  const lines = [`Air part (${d50name.toLowerCase()} − ground roll) = ${n0(baseD50)} − ${n0(baseGr)} = ${n0(air)} m.`];
  let gr = baseGr, d50 = baseD50;
  for (const st of steps) {
    const both = Math.abs(st.d50After - (st.grAfter + air)) > 0.5 || st.factor === null;
    if (st.factor === null) {
      lines.push(`${st.label}: ground roll ${n0(gr)} + ${st.addGr} = ${n0(st.grAfter)} m; ${d50name.toLowerCase()} ${n0(d50)} + ${st.addD50} = ${n0(st.d50After)} m.`);
    } else if (both) {
      lines.push(`${st.label} (× ${st.factor.toFixed(3)}, on both): ground roll ${n0(gr)} × ${st.factor.toFixed(3)} = ${n0(st.grAfter)} m; ${d50name.toLowerCase()} ${n0(d50)} × ${st.factor.toFixed(3)} = ${n0(st.d50After)} m.`);
    } else {
      lines.push(`${st.label} (× ${st.factor.toFixed(3)}, ground roll only): ${n0(gr)} × ${st.factor.toFixed(3)} = ${n0(st.grAfter)} m; ${d50name.toLowerCase()} = ${n0(st.grAfter)} + ${n0(air)} = ${n0(st.d50After)} m.`);
    }
    gr = st.grAfter; d50 = st.d50After;
  }
  return lines;
}

/** Interpolation lines for both columns of a distance table, from the calculation's own bracket. */
function distInterp(i: { lowerPa: number; upperPa: number; paFraction: number; lowerOat: number; upperOat: number; oatFraction: number; lowerTableCells: ([number, number] | null)[] }, pa: number, oat: number, d50name: string): string[] | null {
  const c = i.lowerTableCells;
  if (c.some((x) => x === null)) return null;
  const rows: [number, number, number, string] = [i.lowerPa, i.upperPa, i.paFraction, paLabel(pa)];
  const cols: [string, string, number, string] = [oatLabel(i.lowerOat), oatLabel(i.upperOat), i.oatFraction, oatLabel(oat)];
  return [
    ...interpLines('Ground roll', 'm', 0, rows, cols, c.map((x) => x![0])),
    ...interpLines(d50name, 'm', 0, rows, cols, c.map((x) => x![1])),
  ];
}

/** Corrected distances from the student's own table reads: the same factors the calculation applied. */
function carry(baseGr: number, baseD50: number, gr: number, d50: number) {
  const both = (d50 - gr) / (baseD50 - baseGr);      // factors on both distances (wind, paved wet)
  const grOnly = gr / (baseGr * both);                // ground-roll-only factors (surface, slope)
  return {
    gr: (o: number[]) => o[0] * grOnly * both,
    d50: (o: number[]) => (o[0] * grOnly + (o[1] - o[0])) * both,
  };
}

// ── Runway fit (Part NCO: the corrected distances against the declared distances, no factor on top) ──

type Rng = ReturnType<typeof rng>;
const FIT_RULE = 'Runway fit (Part NCO, no regulatory factor): the corrected ground roll must fit in the TORA and the corrected distance over 50 ft in the TODA; on landing, the corrected landing distance from 50 ft must fit in the LDA. Margin = declared distance − required distance (negative = it does not fit).';
const fitWord = (m: number) => (m >= 0 ? 'fits' : 'does NOT fit');
const margin = (m: number, unit: string) => `${m >= 0 ? '+' : '−'}${n0(Math.abs(m))} ${unit}`;

/** Take-off: TODA drawn around the distance over 50 ft, TORA = TODA − clearway. Null if a margin is too close to call. */
function takeoffFit(r: Rng, unit: 'm' | 'ft', gr: number, d50: number, grTol: number, d50Tol: number, grStep: number, d50Step: number, first: number) {
  const q = unit === 'm' ? 10 : 50;
  const toda = Math.round((d50 * r.pick([0.86, 0.92, 1.1, 1.18, 1.3, 1.5])) / q) * q;
  const tora = toda - (unit === 'm' ? r.pick([0, 0, 60, 100]) : r.pick([0, 0, 200, 300]));
  const mR = tora - gr, mD = toda - d50;
  if (Math.abs(mR) < 1.5 * grTol || Math.abs(mD) < 1.5 * d50Tol) return null;
  const ok = mR >= 0 && mD >= 0;
  return {
    given: `Declared distances: TORA ${n0(tora)} ${unit}, TODA ${n0(toda)} ${unit}`,
    steps: [
      { label: 'Margin on the TORA (TORA − ground roll)', unit, answer: mR, tol: grTol, dp: 0, signed: true, from: (o: number[]) => tora - o[grStep] },
      { label: 'Margin on the TODA (TODA − distance over 50 ft)', unit, answer: mD, tol: d50Tol, dp: 0, signed: true, from: (o: number[]) => toda - o[d50Step] },
      { label: 'Take-off possible on this runway?', unit: '', answer: ok ? 0 : 1, tol: 0.5, dp: 0, choices: ['yes', 'no'],
        from: (o: number[]) => (o[first] >= 0 && o[first + 1] >= 0 ? 0 : 1) },
    ] as Step[],
    working: [
      `TORA ${n0(tora)} − ground roll ${n0(gr)} = ${margin(mR, unit)}: ${fitWord(mR)}.`,
      `TODA ${n0(toda)} − distance over 50 ft ${n0(d50)} = ${margin(mD, unit)}: ${fitWord(mD)}.`,
      ok ? 'Both fit: take-off possible.' : 'At least one does not fit: take-off NOT possible on this runway.',
    ],
  };
}

/** Landing: LDA drawn around the landing distance from 50 ft. */
function landingFit(r: Rng, unit: 'm' | 'ft', ld: number, tol: number, ldStep: number, first: number) {
  const q = unit === 'm' ? 10 : 50;
  const lda = Math.round((ld * r.pick([0.86, 0.92, 1.1, 1.18, 1.3, 1.5])) / q) * q;
  const m = lda - ld;
  if (Math.abs(m) < 1.5 * tol) return null;
  return {
    given: `Declared distance: LDA ${n0(lda)} ${unit}`,
    steps: [
      { label: 'Margin on the LDA (LDA − landing distance)', unit, answer: m, tol, dp: 0, signed: true, from: (o: number[]) => lda - o[ldStep] },
      { label: 'Landing possible on this runway?', unit: '', answer: m >= 0 ? 0 : 1, tol: 0.5, dp: 0, choices: ['yes', 'no'],
        from: (o: number[]) => (o[first] >= 0 ? 0 : 1) },
    ] as Step[],
    working: [
      `LDA ${n0(lda)} − landing distance ${n0(ld)} = ${margin(m, unit)}: ${fitWord(m)}.`,
      m >= 0 ? 'Landing possible.' : 'Landing NOT possible on this runway.',
    ],
  };
}

const takeoffDrill: Drill = {
  id: 'takeoff',
  group: 'afm',
  name: 'Take-off distance',
  generate: (seed) =>
    retry(seed, (r) => {
      const t = r.pick(takeoffTables);
      const pa = r.int(0, 8000, 500);
      const oat = r.int(0, 40, 5);
      const surface = r.pick(['paved', 'paved', 'grass'] as const);
      const slope = r.pick([0, 0, 1, 2]);
      const hw = r.pick([0, 5, 10, 15, 20, -2, -4]);
      const inputs: TakeoffInputs = {
        mass: t.weight, elevation: pa, qnh: 1013, oat,
        windDirection: hw >= 0 ? 360 : 180, windSpeed: Math.abs(hw), runwayHeading: 360,
        surface, grassLength: 'lte5cm', rwycc: 6, softGround: false, slope, wheelFairings: true,
        tora: 0, toda: 0, asda: 0, lda: 0,
      };
      const res = calculateTakeoff(inputs);
      if (res.warnings.length > 0) return null;
      const i = res.interpolation;
      const interp = distInterp(i, pa, oat, 'Distance over 50 ft');
      if (!interp) return null;
      const own = carry(i.baseGr, i.baseD50, res.torr, res.todr);
      const fit = takeoffFit(r, 'm', res.torr, res.todr, Math.max(10, 0.03 * res.torr), Math.max(10, 0.03 * res.todr), 2, 3, 4);
      if (!fit) return null;
      return {
        title: `Take-off distance, ${t.weight} kg (AFM 5.3.7, flaps T/O)`,
        given: [
          `Mass ${t.weight} kg, wheel fairings fitted`,
          `Pressure altitude ${n0(pa)} ft, OAT ${oat} °C`,
          `Runway: ${surface === 'paved' ? 'paved, dry' : 'grass, dry, 5 cm long'}, ${slope ? `uphill slope ${slope} %` : 'level'}`,
          windGiven(hw),
          fit.given,
        ],
        rules: [FIT_RULE],
        factors: TAKEOFF_FACTORS,
        tables: [distTableView(t, 'takeoff', pa, oat)],
        steps: [
          { label: 'Ground roll from the table', unit: 'm', answer: i.baseGr, tol: Math.max(5, 0.02 * i.baseGr), dp: 0 },
          { label: 'Distance over 50 ft from the table', unit: 'm', answer: i.baseD50, tol: Math.max(5, 0.02 * i.baseD50), dp: 0 },
          { label: 'Take-off ground roll after corrections', unit: 'm', answer: res.torr, tol: Math.max(10, 0.03 * res.torr), dp: 0, from: own.gr },
          { label: 'Take-off distance (over 50 ft) after corrections', unit: 'm', answer: res.todr, tol: Math.max(10, 0.03 * res.todr), dp: 0, from: own.d50 },
          ...fit.steps,
        ],
        working: [
          ...interp,
          `Table values: ground roll ${n0(i.baseGr)} m, distance over 50 ft ${n0(i.baseD50)} m.`,
          ...multiplyLines(i.baseGr, i.baseD50, res.corrections, 'Distance over 50 ft'),
          ...fit.working,
        ],
      };
    }),
};

const landingDrill: Drill = {
  id: 'landing',
  group: 'afm',
  name: 'Landing distance',
  generate: (seed) =>
    retry(seed, (r) => {
      const t = r.pick(landingLdgTables);
      const pa = r.int(0, 8000, 500);
      const oat = r.int(0, 40, 5);
      const surf = r.pick(['paved dry', 'paved dry', 'paved wet', 'grass dry'] as const);
      const slope = r.pick([0, 0, -1, -2]);
      const hw = r.pick([0, 10, 15, 20, -3, -6]);
      const inputs: LandingInputs = {
        mass: t.weight, elevation: pa, qnh: 1013, oat,
        windDirection: hw >= 0 ? 360 : 180, windSpeed: Math.abs(hw), runwayHeading: 360,
        surface: surf === 'grass dry' ? 'grass' : 'paved', grassLength: 'lte5cm',
        rwycc: surf === 'paved wet' ? 5 : 6, slope, wheelFairings: true, flap: 'LDG', lda: 0,
      };
      const res = calculateLanding(inputs);
      if (res.warnings.length > 0) return null;
      const i = res.interpolation;
      const interp = distInterp(i, pa, oat, 'Landing distance from 50 ft');
      if (!interp) return null;
      const own = carry(i.baseGr, i.baseD50, res.lgrr, res.ldr);
      const fit = landingFit(r, 'm', res.ldr, Math.max(10, 0.03 * res.ldr), 3, 4);
      if (!fit) return null;
      return {
        title: `Landing distance, ${t.weight} kg (AFM 5.3.12, flaps LDG)`,
        given: [
          `Mass ${t.weight} kg`,
          `Pressure altitude ${n0(pa)} ft, OAT ${oat} °C`,
          `Runway: ${surf === 'grass dry' ? 'grass, dry, 5 cm long' : surf === 'paved wet' ? 'paved, wet' : 'paved, dry'}, ${slope ? `downhill slope ${-slope} %` : 'level'}`,
          windGiven(hw),
          fit.given,
        ],
        rules: [FIT_RULE],
        factors: LANDING_FACTORS,
        tables: [distTableView(t, 'landing', pa, oat)],
        steps: [
          { label: 'Ground roll from the table', unit: 'm', answer: i.baseGr, tol: Math.max(5, 0.02 * i.baseGr), dp: 0 },
          { label: 'Landing distance from 50 ft from the table', unit: 'm', answer: i.baseD50, tol: Math.max(5, 0.02 * i.baseD50), dp: 0 },
          { label: 'Landing ground roll after corrections', unit: 'm', answer: res.lgrr, tol: Math.max(10, 0.03 * res.lgrr), dp: 0, from: own.gr },
          { label: 'Landing distance (from 50 ft) after corrections', unit: 'm', answer: res.ldr, tol: Math.max(10, 0.03 * res.ldr), dp: 0, from: own.d50 },
          ...fit.steps,
        ],
        working: [
          ...interp,
          `Table values: ground roll ${n0(i.baseGr)} m, landing distance from 50 ft ${n0(i.baseD50)} m.`,
          ...multiplyLines(i.baseGr, i.baseD50, res.corrections, 'Landing distance from 50 ft'),
          ...fit.working,
        ],
      };
    }),
};

// ── 5. Climb gradient ────────────────────────────────────────────

const climbDrill: Drill = {
  id: 'climb',
  group: 'afm',
  name: 'Climb rate and gradient',
  generate: (seed) =>
    retry(seed, (r) => {
      const t = r.pick(cruiseClimbRocTables);
      const pa = r.int(0, 12000, 1000);
      const oat = r.int(-20, 40, 5);
      if (Math.abs(oat - (15 - (2 * pa) / 1000)) > 30) return null;
      const look = lookupRoc([t], t.weight, pa, oat, 40, true);
      if (look.isNa || !look.detail) return null;
      const roc = look.roc;
      const d = look.detail;
      const cell = (p: number, o: number) => t.rows[t.pressureAltitudes.indexOf(p)][t.oats.indexOf(o)];
      const corners = [cell(d.lowerPa, d.lowerOat), cell(d.lowerPa, d.upperOat), cell(d.upperPa, d.lowerOat), cell(d.upperPa, d.upperOat)];
      if (corners.some((c) => c === null)) return null;
      const cas = 87;
      // TAS as the CR-3 gives it: CAS against the density (pressure altitude and OAT)
      const sigma = Math.pow(1 - 6.8756e-6 * pa, 5.2559) * (288.15 / (oat + 273.15));
      const tas = cas / Math.sqrt(sigma);
      const grad = (roc / tas) * 0.98;
      return {
        title: `Cruise climb, ${t.weight} kg (AFM 5.3.9)`,
        given: [`Mass ${t.weight} kg, wheel fairings fitted`, `Pressure altitude ${n0(pa)} ft, OAT ${n0(oat)} °C`, `Climb at Vy 88 KIAS = 87 KCAS (AFM airspeed calibration)`],
        rules: [
          'TAS: on the CR-3 calculator side, set the pressure altitude against the OAT in the airspeed window, then read the TAS on the outer scale opposite the CAS on the inner scale.',
          'DA40 NG AFM 5.3.9: Gradient [%] = ROC [ft/min] / TAS [kt] × 0.98',
        ],
        links: [{ label: 'Open the CR-3 emulator (calculator side)', to: '/cr3', side: 'calculator' }],
        tables: [{
          title: 'Cruise Climb - Flaps UP',
          meta: [`Weight: ${t.weight} kg / ${Math.round(t.weight * 2.20462)} lb`, 'Flaps: UP', 'Power: 92 % or max. 2100 RPM', 'vY: 88 KIAS'],
          lead: ['Press. Alt. [ft]'],
          group: 'Rate of Climb [ft/min] at Outside Air Temperature [°C]',
          cols: t.oats.map((o) => minus(String(o))),
          sub: [],
          rows: t.pressureAltitudes.map((p, i) => ({ lead: [p === 0 ? 'SL' : String(p)], cells: t.rows[i].map((c) => (c === null ? '' : String(c))) })),
          highlight: cross(around(t.pressureAltitudes, pa), around(t.oats, oat)),
          note: 'Empty cells: no AFM data (hatched in the AFM).',
        }],
        steps: [
          { label: 'Rate of climb from the table', unit: 'ft/min', answer: roc, tol: Math.max(5, 0.015 * roc), dp: 0 },
          { label: 'TAS (CR-3)', unit: 'kt', answer: tas, tol: 3, dp: 0 },
          { label: 'Climb gradient', unit: '%', answer: grad, tol: 0.2, dp: 1, from: (o) => (o[0] / o[1]) * 0.98 },
        ],
        working: [
          ...interpLines('Rate of climb', 'ft/min', 0, [d.lowerPa, d.upperPa, d.paFraction, paLabel(pa)], [oatLabel(d.lowerOat), oatLabel(d.upperOat), d.oatFraction, oatLabel(oat)], corners as number[]),
          `TAS on the CR-3 calculator side: set ${n0(pa)} ft against ${n0(oat)} °C in the airspeed window. Opposite ${cas} kt CAS on the inner scale, read ${n0(tas)} kt TAS on the outer scale.`,
          `Gradient = ${n0(roc)} / ${n0(tas)} × 0.98 = ${n1(grad)} %`,
        ],
      };
    }),
};

// ── 7. CAP 698 graph: take-off distance (Figure 2.1) ─────────────

const GRASS = 'grass up to 20 cm on firm soil';
/** Where the red line crosses each reference line, read on the distance scale: shows which panel a reading went wrong in. */
function carpetCheckpoints(v: Record<string, number>, wind: number, last: string): string {
  const r = (x: number) => n0(Math.round(x / 10) * 10);
  return `Checkpoints along the red line (distance scale): at the mass reference line ≈ ${r(v.atMassRef)} ft; after the mass, at the wind reference line ≈ ${r(v.afterMass)} ft; after the ${wind === 0 ? 'wind (calm: straight across)' : 'wind'}, at the obstacle reference line ≈ ${r(v.groundRoll)} ft (the ground roll); ${last} ≈ ${r(v.tod)} ft.`;
}

const DRAW_RULE = 'Draw your reading on the graph, then compare it with the answer.';

/** Take-off from the CAP 698 graphs: the flap setting decides the figure (2.1 flaps up, 2.2 flaps approach). */
const capTakeoffDrill: Drill = {
  id: 'cap-takeoff',
  name: 'Graph: take-off (CAP 698)',
  group: 'graph',
  generate: (seed) =>
    retry(seed, (r) => {
      const flaps = r.pick(['up', 'approach'] as const);
      const figs = [cap698Fig21, cap698Fig22];
      const k = flaps === 'up' ? 0 : 1;
      const fig = figs[k];
      const pa = r.int(0, 8000, 500);
      const oat = r.int(-10, 40, 5);
      const mass = r.int(2800, 3650, 50);
      const wind = r.pick([0, 5, 10, 15, 20, 25, -5, -10]);
      const surface = r.pick(['paved', 'paved', 'grass dry', 'grass wet'] as const);
      const slope = r.pick([0, 0, 1, 1.5, 2]);
      const isaX = 15 - (2 * pa) / 1000;
      if (oat > isaX + 35 || oat < isaX - 30) return null;
      const res = fig.solve({ oat, pa, mass, wind });
      const { groundRoll, tod } = res.values;
      if (!Number.isFinite(tod) || groundRoll < 700 || tod > 7600 || groundRoll >= tod) return null;
      const sf = surface === 'grass dry' ? 1.2 : surface === 'grass wet' ? 1.3 : 1.0;
      const slf = 1 + 0.05 * slope;
      const fact = tod * sf * slf;
      const grF = groundRoll * sf * slf;
      const fit = takeoffFit(r, 'ft', grF, fact, Math.max(100, 0.05 * grF), Math.max(120, 0.05 * fact), 4, 3, 5);
      if (!fit) return null;
      const view = (j: number): ChartView => (j === k
        ? { image: fig.image, size: fig.size, credit: fig.credit, path: res.path, groundRoll: res.groundRoll }
        : { image: figs[j].image, size: figs[j].size, credit: figs[j].credit, path: [] });
      return {
        title: 'Take-off distance from the graph (CAP 698, SEP1)',
        given: [
          `Flaps ${flaps}`,
          `Pressure altitude ${n0(pa)} ft, OAT ${n0(oat)} °C`,
          `Take-off mass ${n0(mass)} lb`,
          wind === 0 ? 'Wind calm' : wind > 0 ? `Headwind component ${wind} kt` : `Tailwind component ${-wind} kt`,
          `Runway ${surface === 'paved' ? 'paved, dry' : `${GRASS}, ${surface === 'grass dry' ? 'dry' : 'wet'}`}, ${slope ? `uphill slope ${slope} %` : 'level'}`,
          fit.given,
        ],
        rules: [
          'First pick the graph: its Associated Conditions box must match the flap setting.',
          'Enter at the OAT, go up to the pressure altitude, then right. At each reference line, parallel the guide lines to the mass, then to the wind. At the last reference line read the ground roll; parallel the guide lines to read the distance over 50 ft.',
          `CAP 698 factors: ${GRASS}, dry × 1.2, wet × 1.3; paved wet × 1.0; + 5 % for each 1 % uphill (none for downhill). CAP 698 (2.1, note): the same surface and slope factors are used for the take-off run, so apply them to the ground roll too.`,
          FIT_RULE,
          DRAW_RULE,
        ],
        tables: [],
        chartChoice: { step: 0, charts: [view(0), view(1)] },
        steps: [
          { label: 'Which graph?', unit: '', answer: k, tol: 0.5, dp: 0, choices: ['Figure 2.1', 'Figure 2.2'] },
          { label: 'Ground roll from the graph', unit: 'ft', answer: groundRoll, tol: Math.max(60, 0.04 * groundRoll), dp: 0 },
          { label: 'Distance over 50 ft from the graph', unit: 'ft', answer: tod, tol: Math.max(100, 0.04 * tod), dp: 0 },
          { label: 'Take-off distance with surface and slope factors', unit: 'ft', answer: fact, tol: Math.max(120, 0.05 * fact), dp: 0, from: (o) => o[2] * sf * slf },
          { label: 'Ground roll with surface and slope factors', unit: 'ft', answer: grF, tol: Math.max(100, 0.05 * grF), dp: 0, from: (o) => o[1] * sf * slf },
          ...fit.steps,
        ],
        working: [
          `Flaps ${flaps}: Figure ${k === 0 ? '2.1' : '2.2'} (Associated Conditions: flaps ${flaps === 'up' ? 'UP' : 'APPROACH'}).`,
          'The red line on the graph is the correct reading.',
          carpetCheckpoints(res.values, wind, 'over 50 ft'),
          `Graph: ground roll ≈ ${n0(Math.round(groundRoll / 10) * 10)} ft, distance over 50 ft ≈ ${n0(Math.round(tod / 10) * 10)} ft (a graph reading is good to about ± 3 %).`,
          `Factors: surface × ${sf.toFixed(1)}, slope × ${slf.toFixed(3)}.`,
          `Take-off distance = ${n0(tod)} × ${sf.toFixed(1)} × ${slf.toFixed(3)} = ${n0(fact)} ft`,
          `Ground roll = ${n0(groundRoll)} × ${sf.toFixed(1)} × ${slf.toFixed(3)} = ${n0(grF)} ft`,
          ...fit.working,
        ],
      };
    }),
};

const capLandingDrill: Drill = {
  id: 'cap-landing',
  name: 'Graph: landing (CAP 698)',
  group: 'graph',
  generate: (seed) =>
    retry(seed, (r) => {
      const pa = r.int(0, 8000, 500);
      const oat = r.int(-10, 40, 5);
      const mass = r.int(2800, 3650, 50);
      const wind = r.pick([0, 5, 10, 15, 20, 25, -5, -10]);           // the graph's tailwind guides stop at 10 kt
      const surface = r.pick(['paved', 'paved', 'grass'] as const);
      const wet = r.pick([false, false, true]);
      const slope = r.pick([0, 0, 1, 2]);
      const isaX = 15 - (2 * pa) / 1000;
      if (oat > isaX + 35 || oat < isaX - 30) return null;
      const res = cap698Fig24.solve({ oat, pa, mass, wind });
      const { groundRoll, tod } = res.values;
      if (!Number.isFinite(tod) || groundRoll < 450 || tod > 2900 || groundRoll >= tod) return null;
      const sf = surface === 'grass' ? 1.15 : 1;
      const wf = wet ? 1.15 : 1;
      const slf = 1 + 0.05 * slope;
      const ld = tod * sf * wf * slf;
      const fit = landingFit(r, 'ft', ld, Math.max(70, 0.05 * ld), 2, 3);
      if (!fit) return null;
      return {
        title: 'Landing distance from the graph (CAP 698, SEP1, Figure 2.4)',
        given: [
          `Pressure altitude ${n0(pa)} ft, OAT ${n0(oat)} °C`,
          `Landing mass ${n0(mass)} lb`,
          wind === 0 ? 'Wind calm' : wind > 0 ? `Headwind component ${wind} kt` : `Tailwind component ${-wind} kt`,
          `Runway ${surface === 'grass' ? GRASS : 'paved'}, ${wet ? 'may be wet at arrival' : 'dry'}, ${slope ? `downhill slope ${slope} %` : 'level'}`,
          fit.given,
        ],
        rules: [
          'Enter at the OAT, go up to the pressure altitude, then right. At each reference line, parallel the guide lines to the mass, then to the wind. At the last reference line read the ground roll; parallel the guide lines to read the graphical distance (from 50 ft).',
          `CAP 698 factors (5.1), all multiplied: ${GRASS} × 1.15; runway may be wet × 1.15; + 5 % for each 1 % downhill (none for uphill). Part NCO: no regulatory factor on top.`,
          FIT_RULE,
          DRAW_RULE,
        ],
        tables: [],
        chart: { image: cap698Fig24.image, size: cap698Fig24.size, credit: cap698Fig24.credit, path: res.path, groundRoll: res.groundRoll },
        steps: [
          { label: 'Ground roll from the graph', unit: 'ft', answer: groundRoll, tol: Math.max(40, 0.04 * groundRoll), dp: 0 },
          { label: 'Graphical distance (from 50 ft)', unit: 'ft', answer: tod, tol: Math.max(60, 0.04 * tod), dp: 0 },
          { label: 'Landing distance (surface, wet, slope factors)', unit: 'ft', answer: ld, tol: Math.max(70, 0.05 * ld), dp: 0, from: (o) => o[1] * sf * wf * slf },
          ...fit.steps,
        ],
        working: [
          'The red line on the graph is the correct reading.',
          carpetCheckpoints(res.values, wind, 'graphical distance from 50 ft'),
          `Graph: ground roll ≈ ${n0(Math.round(groundRoll / 10) * 10)} ft, graphical distance ≈ ${n0(Math.round(tod / 10) * 10)} ft (a graph reading is good to about ± 3 %).`,
          `Factors: surface × ${sf.toFixed(2)}, wet × ${wf.toFixed(2)}, slope × ${slf.toFixed(2)}.`,
          `Landing distance = ${n0(tod)} × ${sf.toFixed(2)} × ${wf.toFixed(2)} × ${slf.toFixed(2)} = ${n0(ld)} ft`,
          ...fit.working,
        ],
      };
    }),
};

const capClimbDrill: Drill = {
  id: 'cap-climb',
  name: 'Graph: climb (CAP 698)',
  group: 'graph',
  generate: (seed) =>
    retry(seed, (r) => {
      const pa = r.int(0, 14000, 500);
      const isaX = 15 - (2 * pa) / 1000;
      const oat = r.int(-30, 40, 5);
      if (oat > isaX + 30 || oat < isaX - 25) return null;
      const mass = r.int(2800, 3650, 50);
      // the graph's climb speed is 100 kt IAS for all masses; TAS follows from pressure altitude and OAT (density)
      const sigma = Math.pow(1 - 6.8756e-6 * pa, 5.2559) * (288.15 / (oat + 273.15));
      const tasExact = 100 / Math.sqrt(sigma);
      const tas = Math.round(tasExact);
      const res = cap698Fig23.solve({ oat, pa, mass, tas });
      const { roc, gradient } = res.values;
      if (!Number.isFinite(roc) || roc < 200 || roc > 1300 || gradient < 1.5 || gradient > 13.5) return null;
      const exact = roc / (tas * 1.0127);
      return {
        title: 'Rate and gradient of climb from the graph (CAP 698, SEP1, Figure 2.3)',
        given: [
          `Pressure altitude ${n0(pa)} ft, OAT ${n0(oat)} °C`,
          `Mass ${n0(mass)} lb`,
          'Climb at 100 kt IAS (the graph\'s climb speed)',
        ],
        rules: [
          'Enter at the OAT, go up to the pressure altitude, then right to the reference line. Parallel the guide lines to the mass and read the rate of climb.',
          'Find the TAS for 100 kt IAS at this pressure altitude and OAT (CR-3 calculator side, or the 2 % per 1,000 ft rule as a check).',
          'Carry on across to the gradient panel: parallel the guide lines from the reference line to the TAS, and read the gradient (%).',
          DRAW_RULE,
        ],
        tables: [],
        chart: { image: cap698Fig23.image, size: cap698Fig23.size, credit: cap698Fig23.credit, path: res.path, groundRoll: res.groundRoll,
          legend: { red: 'OAT, pressure altitude, mass to the rate of climb, then through the gradient panel to the gradient.', green: 'up from the TAS scale (TAS for 100 kt IAS) to where the gradient is read.' } },
        steps: [
          { label: 'Rate of climb from the graph', unit: 'ft/min', answer: roc, tol: Math.max(25, 0.05 * roc), dp: 0 },
          { label: 'TAS in the climb', unit: 'kt', answer: tasExact, tol: 3, dp: 0 },
          { label: 'Climb gradient from the graph', unit: '%', answer: gradient, tol: Math.max(0.3, 0.06 * gradient), dp: 1 },
        ],
        working: [
          'The red line on the graph is the correct reading; the green dashed line is the TAS entry.',
          `Checkpoints along the red line (rate-of-climb scale): at the mass reference line ≈ ${n0(Math.round(res.values.atMassRef / 5) * 5)} ft/min; after the mass ≈ ${n0(Math.round(roc / 5) * 5)} ft/min (the rate of climb); then across the gradient panel to ${n1(gradient)} %.`,
          `TAS: 100 kt IAS at ${n0(pa)} ft and ${n0(oat)} °C = ${n0(tasExact)} kt (density ratio ${sigma.toFixed(3)}; TAS = 100 / √${sigma.toFixed(3)}). Rule of thumb: + 2 % per 1,000 ft = ${n0(100 * (1 + 0.02 * pa / 1000))} kt.`,
          `Graph: rate of climb ≈ ${n0(Math.round(roc / 5) * 5)} ft/min, gradient ≈ ${n1(gradient)} % (a graph reading is good to about ± 3 %).`,
          `Check with the formula: gradient = ROC / (TAS × 1.0127) = ${n0(roc)} / (${tas} × 1.0127) = ${n1(exact)} %. (1 kt = 101.27 ft/min.)`,
        ],
      };
    }),
};

const capClimbTfdDrill: Drill = {
  id: 'cap697-climb',
  name: 'Graph: time, fuel, distance to climb (CAP 697)',
  group: 'graph',
  generate: (seed) =>
    retry(seed, (r) => {
      const apPa = r.int(0, 5000, 500);
      const crPa = r.int(apPa + 3000, 14000, 500);
      const isa = (pa: number) => 15 - (2 * pa) / 1000;
      const dev = r.int(-15, 20, 5);
      const apOat = Math.round(isa(apPa) + dev);
      const crOat = Math.round(isa(crPa) + dev + r.pick([-5, 0, 0, 5]));
      const mass = r.int(2600, 3650, 50);
      const top = cap697Fig21.solve({ oat: crOat, pa: crPa, mass });
      const bot = cap697Fig21.solve({ oat: apOat, pa: apPa, mass });
      const [t2, t1] = [top.values, bot.values];
      if (![t2.time, t2.fuel, t2.distance].every(Number.isFinite) || t2.time > 39 || t2.fuel > 10.8 || t2.distance > 78) return null;
      const time = t2.time - t1.time, fuel = t2.fuel - t1.fuel, dist = t2.distance - t1.distance;
      if (time < 3) return null;
      return {
        title: 'Time, fuel and distance to climb (CAP 697, SEP1, Figure 2.1)',
        given: [
          `Aerodrome pressure altitude ${n0(apPa)} ft, OAT at take-off ${n0(apOat)} °C`,
          `Cruise pressure altitude ${n0(crPa)} ft, OAT at cruise ${n0(crOat)} °C`,
          `Initial climb mass ${n0(mass)} lb`,
        ],
        rules: [
          'The graph gives time, fuel and distance from sea level. Read it twice: once for the cruise level (OAT at cruise), once for the aerodrome (OAT at take-off), both with the initial climb mass.',
          'Each reading: enter at the OAT, go up to the pressure altitude, across to the initial mass, then down to the three scales. Climb to cruise = cruise reading − aerodrome reading.',
          DRAW_RULE,
        ],
        tables: [],
        chart: { image: cap697Fig21.image, size: cap697Fig21.size, credit: cap697Fig21.credit, path: top.path, extra: [bot.path],
          legend: { red: 'the two correct readings, cruise level and aerodrome level, each down to the time, fuel and distance scales.', green: '' } },
        steps: [
          { label: 'Time from sea level to cruise level (graph)', unit: 'min', answer: t2.time, tol: Math.max(0.8, 0.05 * t2.time), dp: 1 },
          { label: 'Time from sea level to aerodrome level (graph)', unit: 'min', answer: t1.time, tol: Math.max(0.8, 0.06 * t1.time), dp: 1 },
          { label: 'Time to climb', unit: 'min', answer: time, tol: Math.max(1, 0.07 * time), dp: 1, from: (o) => o[0] - o[1] },
          { label: 'Fuel to climb', unit: 'US gal', answer: fuel, tol: Math.max(0.3, 0.07 * fuel), dp: 1 },
          { label: 'Distance to climb (still air)', unit: 'NM', answer: dist, tol: Math.max(1.5, 0.07 * dist), dp: 1 },
        ],
        working: [
          'The red lines on the graph are the correct readings (cruise level and aerodrome level).',
          `Cruise level: ${n1(t2.time)} min, ${n1(t2.fuel)} gal, ${n1(t2.distance)} NM. Aerodrome: ${n1(t1.time)} min, ${n1(t1.fuel)} gal, ${n1(t1.distance)} NM.`,
          `Time to climb = ${n1(t2.time)} − ${n1(t1.time)} = ${n1(time)} min`,
          `Fuel to climb = ${n1(t2.fuel)} − ${n1(t1.fuel)} = ${n1(fuel)} US gal (${n0(fuel * 6)} lb at 6.0 lb/gal)`,
          `Distance to climb = ${n1(t2.distance)} − ${n1(t1.distance)} = ${n1(dist)} NM (still air; a graph reading is good to about ± 3 %)`,
        ],
      };
    }),
};

/** Range (Fig 2.4) and endurance (Fig 2.5): pressure altitude across to the power line, down to the scale. */
function capProfile(id: string, name: string, fig: typeof cap697Fig24, what: 'range' | 'endurance'): Drill {
  const POWER: Record<ProfilePower, [string, string, number]> = {
    '2500': ['full throttle, 2,500 rpm', '25 in Hg, 2,500 rpm', 2500],
    '2300': ['full throttle, 2,300 rpm', '23 in Hg, 2,300 rpm', 2300],
    '2100': ['full throttle, 2,100 rpm', '25 in Hg, 2,100 rpm', 2100],
    '2100-21': ['', '21 in Hg, 2,100 rpm', 2100],
  };
  return {
    id, name, group: 'graph',
    generate: (seed) =>
      retry(seed, (r) => {
        const line = r.pick(fig.lines);
        const pa = r.int(0, line.top - 500, 500);
        if (line.knee !== null && Math.abs(pa - line.knee) < 400) return null;   // not on the knee
        const above = line.knee !== null && pa > line.knee;
        const setting = above ? POWER[line.key][0] : POWER[line.key][1];
        const res = fig.solve({ pa, power: line.key });
        const v = res.values.value;
        const range = what === 'range';
        return {
          title: `${range ? 'Range' : 'Endurance'} from the graph (CAP 697, SEP1, Figure ${range ? '2.4' : '2.5'})`,
          given: [`Cruise pressure altitude ${n0(pa)} ft, ISA`, `Power ${setting}, mixture 20 °C lean of peak EGT`, 'Mass 3,663 lb before engine start, 74 US gal of fuel, take-off at sea level, wind zero'],
          rules: [
            `Enter at the cruise pressure altitude, go across to the line for the power setting, then down to the ${range ? 'range scale (NM)' : 'endurance scale (hours)'}.`,
            `Each power line is full throttle above its knee and the fixed manifold pressure below it. The graph includes the climb and allows for taxi, run-up and 45 minutes' reserve at economy cruise power${range ? '; still air' : ''}.`,
            DRAW_RULE,
          ],
          tables: [],
          chart: { image: fig.image, size: fig.size, credit: fig.credit, path: res.path,
            legend: { red: `across from ${n0(pa)} ft to the ${setting} line, then down to the ${range ? 'range' : 'endurance'}.`, green: '' } },
          steps: range
            ? [{ label: 'Still-air range', unit: 'NM', answer: v, tol: Math.max(8, 0.012 * v), dp: 0 }]
            : [
              { label: 'Endurance', unit: 'h', answer: v, tol: 0.07, dp: 2 },
              { label: 'Endurance in minutes', unit: 'min', answer: v * 60, tol: 4, dp: 0, from: (o) => o[0] * 60 },
            ],
          working: [
            'The red line on the graph is the correct reading.',
            `${n0(pa)} ft is ${above ? 'above' : line.knee === null ? 'on the 21 in Hg line, which has no full-throttle part' : 'below'}${line.knee !== null ? ` the knee of the ${POWER[line.key][2].toLocaleString('en-GB')} rpm line (about ${n0(Math.round(line.knee / 100) * 100)} ft), so use its ${above ? 'full-throttle' : 'manifold-pressure'} part` : ''}.`,
            range
              ? `Range ≈ ${n0(Math.round(v / 5) * 5)} NM (still air; a graph reading is good to about ± 1 %).`
              : `Endurance ≈ ${v.toFixed(2)} h = ${Math.floor(v)} h ${Math.round((v % 1) * 60)} min.`,
          ],
        };
      }),
  };
}

const capDescentDrill: Drill = {
  id: 'cap697-descent',
  name: 'Graph: time, fuel, distance to descend (CAP 697, MEP1)',
  group: 'graph',
  generate: (seed) =>
    retry(seed, (r) => {
      const crPa = r.int(6000, 20000, 500);
      const dePa = r.int(0, 5000, 500);
      const isa = (pa: number) => 15 - (2 * pa) / 1000;
      const dev = r.int(-10, 20, 5);
      const crOat = Math.round(isa(crPa) + dev + r.pick([-5, 0, 0, 5]));
      const deOat = Math.round(isa(dePa) + dev);
      if (crOat < -38 || deOat > 38) return null;
      const top = cap697Fig36.solve({ oat: crOat, pa: crPa });
      const bot = cap697Fig36.solve({ oat: deOat, pa: dePa });
      const [a, b] = [top.values, bot.values];
      if (![a.fuel, a.time, a.distance].every(Number.isFinite) || a.distance > 79) return null;
      const time = a.time - b.time, fuel = a.fuel - b.fuel, dist = a.distance - b.distance;
      if (time < 4) return null;
      return {
        title: 'Time, fuel and distance to descend (CAP 697, MEP1, Figure 3.6)',
        given: [
          `Cruise pressure altitude ${n0(crPa)} ft, OAT at cruise ${n0(crOat)} °C`,
          `Destination pressure altitude ${n0(dePa)} ft, OAT at destination ${n0(deOat)} °C`,
          'Descent at 145 kt IAS and 1,000 ft/min, aircraft clean, no wind',
        ],
        rules: [
          'This graph is for the twin (MEP1), not the single (SEP1).',
          'The graph gives fuel, time and distance from the pressure altitude down to sea level. Read it twice: once for the cruise level (OAT at cruise), once for the destination (OAT at destination).',
          'Each reading: enter at the OAT, go up to the pressure altitude, then across to the fuel, time and distance lines, and down from each to the scale. Descent = cruise reading − destination reading.',
          DRAW_RULE,
        ],
        tables: [],
        chart: { image: cap697Fig36.image, size: cap697Fig36.size, credit: cap697Fig36.credit, path: top.path, extra: [...top.drops, bot.path, ...bot.drops],
          legend: { red: 'the two correct readings, cruise level and destination, each across to the distance, time and fuel lines and down to the scale.', green: '' } },
        steps: [
          { label: 'Time from cruise level (graph)', unit: 'min', answer: a.time, tol: Math.max(0.8, 0.05 * a.time), dp: 1 },
          { label: 'Time from destination level (graph)', unit: 'min', answer: b.time, tol: 0.8, dp: 1 },
          { label: 'Time to descend', unit: 'min', answer: time, tol: Math.max(1, 0.07 * time), dp: 1, from: (o) => o[0] - o[1] },
          { label: 'Fuel to descend', unit: 'US gal', answer: fuel, tol: Math.max(0.4, 0.08 * fuel), dp: 1 },
          { label: 'Distance to descend (still air)', unit: 'NM', answer: dist, tol: Math.max(1.5, 0.06 * dist), dp: 1 },
        ],
        working: [
          'The red lines on the graph are the correct readings (cruise level and destination).',
          `Cruise level: ${n1(a.fuel)} gal, ${n1(a.time)} min, ${n1(a.distance)} NM. Destination: ${n1(b.fuel)} gal, ${n1(b.time)} min, ${n1(b.distance)} NM.`,
          `Time to descend = ${n1(a.time)} − ${n1(b.time)} = ${n1(time)} min. Check: ${n0(crPa - dePa)} ft at 1,000 ft/min ≈ ${n1((crPa - dePa) / 1000)} min (the graph works in pressure altitude corrected for temperature, so it differs a little).`,
          `Fuel to descend = ${n1(a.fuel)} − ${n1(b.fuel)} = ${n1(fuel)} US gal`,
          `Distance to descend = ${n1(a.distance)} − ${n1(b.distance)} = ${n1(dist)} NM (still air; a graph reading is good to about ± 3 %)`,
        ],
      };
    }),
};

const capRangeDrill = capProfile('cap697-range', 'Graph: range (CAP 697)', cap697Fig24, 'range');
const capEnduranceDrill = capProfile('cap697-endurance', 'Graph: endurance (CAP 697)', cap697Fig25, 'endurance');

// ── 6. Cruise: TAS, fuel flow, endurance, range ──────────────────

const ISA_COLS: CruiseIsaDev[] = [-10, 0, 10, 20, 30];

function cruiseTableView(power: CruisePower, pa: number, dev: number): TableView {
  const pas = cruisePerformanceTable.rows.map((x) => x.pressureAltitude);
  const pw: CruisePower[] = [92, 75, 60, 45];
  const ri = pw.indexOf(power);
  return {
    title: 'Cruise Performance',
    meta: ['Flaps: UP', 'Wheel fairings fitted'],
    lead: ['Press. Alt. [ft]'],
    group: 'Outside Air Temperature [°C]',
    cols: ISA_COLS.map((d) => (d === 0 ? 'ISA' : `ISA${signed(d)}`)),
    sub: ['Pwr [%]', 'FF [US gal/h]', 'TAS [kt]'],
    rows: cruisePerformanceTable.rows.flatMap((row) => pw.map((p, k) => ({
      lead: [k === 0 ? String(row.pressureAltitude) : null],
      cells: ISA_COLS.flatMap((d) => [String(row.data[d][p].pwr), row.data[d][p].ff.toFixed(1), String(row.data[d][p].tas)]),
    }))),
    highlight: around(pas, pa).flatMap((r) => around(ISA_COLS, dev).flatMap((c) => [0, 1, 2].map((k) => [r * 4 + ri, c * 3 + k] as [number, number]))),
  };
}

const RESERVE_MIN = 30;

const cruiseDrill: Drill = {
  id: 'cruise',
  name: 'Cruise, range and endurance',
  group: 'afm',
  generate: (seed) =>
    retry(seed, (r) => {
      const rows = cruisePerformanceTable.rows;
      const pas = rows.map((x) => x.pressureAltitude);
      const pa = r.int(pas[0], pas[pas.length - 2], 1000);        // on a table line or halfway between two
      const dev = r.int(-10, 25, 5);                               // on a column or between two
      const power = r.pick([75, 60, 45] as const);
      // every cell used must be at this power (high and hot, the AFM shows less)
      for (const pi of around(pas, pa)) for (const di of around(ISA_COLS, dev)) if (rows[pi].data[ISA_COLS[di]][power].pwr !== power) return null;
      const oat = 15 - (2 * pa) / 1000 + dev;
      const fuel = r.int(20, 39);
      const hw = r.pick([-20, -15, -10, 10, 15, 20]);
      const res = calculateCruise({
        cruiseAltitude: pa, qnh: 1013, oat, power, wheelFairings: true,
        usableFuelUsg: fuel, reserveMinutes: RESERVE_MIN, alternateDistance: 0, alternateAltitude: pa, includeClimb: false,
      });
      if (res.warnings.length > 0) return null;
      const ff = res.fuelFlow;
      const usable = (fuel / ff) * 60 - RESERVE_MIN;              // minutes, keeping the final reserve
      if (usable < 60) return null;
      const sar = res.tas / ff;
      const gs = res.tas + hw;
      const sgr = gs / ff;
      const range = (gs * usable) / 60;
      const i = res.interpolation;
      if (!i) return null;
      const isaLabel = (d: number) => (d === 0 ? 'ISA' : `ISA ${signed(d)}`);
      const rowsI: [number, number, number, string] = [i.lowerPa, i.upperPa, i.paFraction, paLabel(pa)];
      const colsI: [string, string, number, string] = [isaLabel(i.lowerIsaDev), isaLabel(i.upperIsaDev), i.isaDevFraction, isaLabel(dev)];
      const reserveFuel = (RESERVE_MIN / 60) * ff;
      return {
        title: `Cruise at ${power} % power (AFM 5.3.11)`,
        given: [
          `Pressure altitude ${n0(pa)} ft, OAT ${n0(oat)} °C`,
          `${power} % power, wheel fairings fitted`,
          `Usable fuel ${fuel} US gal; keep a final reserve of ${RESERVE_MIN} min at this fuel flow`,
          hw > 0 ? `Tailwind ${hw} kt` : `Headwind ${-hw} kt`,
        ],
        tables: [cruiseTableView(power, pa, dev)],
        steps: [
          { label: 'ISA deviation', unit: '°C', answer: dev, tol: 0.5, dp: 0, signed: true },
          { label: 'TAS from the table', unit: 'kt', answer: res.tas, tol: 1, dp: 0 },
          { label: 'Fuel flow from the table', unit: 'US gal/h', answer: ff, tol: 0.1, dp: 1 },
          { label: `Endurance, keeping the ${RESERVE_MIN} min reserve`, unit: 'min', answer: usable, tol: 3, dp: 0, from: (o) => (fuel / o[2]) * 60 - RESERVE_MIN },
          { label: 'Specific air range (SAR)', unit: 'NM/US gal', answer: sar, tol: 0.3, dp: 1, from: (o) => o[1] / o[2] },
          { label: 'Groundspeed', unit: 'kt', answer: gs, tol: 1, dp: 0, from: (o) => o[1] + hw },
          { label: 'Specific ground range (SGR)', unit: 'NM/US gal', answer: sgr, tol: 0.3, dp: 1, from: (o) => o[5] / o[2] },
          { label: 'Range', unit: 'NM', answer: range, tol: Math.max(5, 0.03 * range), dp: 0, from: (o) => (o[5] * o[3]) / 60 },
        ],
        working: [
          `ISA at ${n0(pa)} ft = 15 − 2 × ${pa / 1000} = ${n0(15 - (2 * pa) / 1000)} °C. OAT ${n0(oat)} °C → ISA ${signed(dev)}.`,
          ...interpLines('TAS', 'kt', 0, rowsI, colsI, i.corners.map((c) => c.tas)),
          ...interpLines('Fuel flow', 'US gal/h', 1, rowsI, colsI, i.corners.map((c) => c.ff)),
          `Reserve fuel = ${RESERVE_MIN} / 60 × ${ff.toFixed(1)} = ${reserveFuel.toFixed(1)} US gal. Endurance = (${fuel} − ${reserveFuel.toFixed(1)}) / ${ff.toFixed(1)} h = ${n0(usable)} min (${Math.floor(usable / 60)} h ${Math.round(usable % 60)} min).`,
          `SAR = TAS / fuel flow = ${n0(res.tas)} / ${ff.toFixed(1)} = ${n1(sar)} NM per US gal`,
          `GS = TAS ${hw > 0 ? '+' : '−'} wind = ${n0(res.tas)} ${hw > 0 ? '+' : '−'} ${Math.abs(hw)} = ${n0(gs)} kt`,
          `SGR = GS / fuel flow = ${n0(gs)} / ${ff.toFixed(1)} = ${n1(sgr)} NM per US gal`,
          `Range = GS × endurance = ${n0(gs)} × ${n0(usable)} / 60 = ${n0(range)} NM`,
        ],
      };
    }),
};

export const drills: Drill[] = [altitudeDrill, windDrill, wcaDrill, takeoffDrill, landingDrill, climbDrill, cruiseDrill, capTakeoffDrill, capClimbDrill, capLandingDrill, capClimbTfdDrill, capRangeDrill, capEnduranceDrill, capDescentDrill];
