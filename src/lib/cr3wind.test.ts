import { describe, expect, it } from 'vitest';
import { cr3WindTriangle, cr3WindComponents } from './cr3wind';

// Reference: the calibrated Python model, wind_step_state(41, 120, 340, 25, 5) and wind_components_state(290, 330, 30).
describe('CR-3 wind side matches the calibrated model', () => {
  it('wind triangle TC 041, TAS 120, W/V 340/25', () => {
    const s = cr3WindTriangle(41, 120, 340, 25).steps[4].state;
    expect(s.rot['wind-rear']).toBeCloseTo(-30.113, 2);
    expect(s.rot['wind-overlay']).toBeCloseTo(-41, 6);
    const dot = s.marks.find((m) => m.k === 'dot')!;
    expect([dot.k === 'dot' && dot.x, dot.k === 'dot' && dot.y]).toEqual([expect.closeTo(580.39, 1), expect.closeTo(500.56, 1)]);
    const down = s.marks.find((m) => m.k === 'line')!;
    expect(down.k === 'line' && down.x1).toBeCloseTo(509.98, 1);
    expect(down.k === 'line' && down.y1).toBeCloseTo(560.69, 1);
    const crab = s.marks.filter((m) => m.k === 'ring' && m.layer === 'wind-inner')[0];
    expect(crab.k === 'ring' && crab.x).toBeCloseTo(1144.04, 0);
    expect(crab.k === 'ring' && crab.y).toBeCloseTo(656.53, 0);
  });
  it('runway 29, wind 330/30', () => {
    const s = cr3WindComponents(290, 330, 30).steps[2].state;
    expect(s.rot['wind-overlay']).toBeCloseTo(70, 6);
  });
});

// Cross-check: read every dial back from its own marks (as a pilot would) and compare with the formulas.
import g from '@/data/cr3_wind_geometry.json';
import { rearAng } from './cr3wind';

const radiusToKt = (r: number) => {
  const ks = g.speedKt, rs = g.speedRadii;
  let i = 1;
  while (i < rs.length - 1 && rs[i] < r) i++;
  return ks[i - 1] + ((r - rs[i - 1]) / (rs[i] - rs[i - 1])) * (ks[i] - ks[i - 1]);
};
// crab angle printed at angle `pos` on wind-inner (calibrated fit). Small angles (sin < 0.1) share positions
// with ten-times-larger ones, as on any log scale: take the reading nearest the pilot's estimate.
const crabAt = (pos: number, estimate: number) => {
  const [b, c, e1, e2] = g.crab;
  let best = 0, err = 1e9;
  for (let d = 0.8; d < 60; d += 0.01) {
    let p = 0;
    for (let k = 0; k < 6; k++) p = b * Math.log10(10 * Math.sin((d * Math.PI) / 180)) + c + e1 * Math.cos((p * Math.PI) / 180) + e2 * Math.sin((p * Math.PI) / 180);
    const e = Math.abs(((((p - pos) % 360) + 540) % 360) - 180) + (Math.abs(Math.log10(d / estimate)) > 0.5 ? 100 : 0);
    if (e < err) { err = e; best = d; }
  }
  return best;
};
const rnd = (s: number) => { let x = s; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); };

describe('CR-3 dial read back = formulas', () => {
  it('500 wind triangles: dot, crosswind, headwind, crab angle, set rings', () => {
    const r = rnd(7);
    let checked = 0;
    for (let n = 0; n < 500; n++) {
      const tc = Math.floor(r() * 360), tas = 80 + Math.floor(r() * 80), ws = 5 + Math.floor(r() * 45), wd = Math.floor(r() * 360);
      const rel = ((wd - tc) * Math.PI) / 180;
      const xw = ws * Math.sin(rel), hw = ws * Math.cos(rel);
      if (Math.abs(xw) < 2) continue;
      const s = cr3WindTriangle(tc, tas, wd, ws).steps[4].state;
      // TAS under the index, true course under the TC index
      expect(Math.abs(((rearAng(tas) + s.rot['wind-rear']! + 540) % 360) - 180)).toBeLessThan(0.01);
      expect(Math.abs(((((tc + s.rot['wind-overlay']!) % 360) + 540) % 360) - 180)).toBeLessThan(0.01);
      // the dot, read on the grid
      const line = s.marks.find((m) => m.k === 'line')!;
      if (line.k !== 'line') throw new Error();
      const dx = line.x1 - (g.arcCentre[0] + 0.5), dy = (g.arcCentre[1] + 0.5) - line.y1;
      const kt = radiusToKt(Math.hypot(dx, dy));
      expect(kt * (dx / Math.hypot(dx, dy))).toBeCloseTo(xw, 0);   // crosswind (+ right)
      expect(kt * (dy / Math.hypot(dx, dy))).toBeCloseTo(hw, 0);   // headwind (+), tailwind (−)
      // the crab angle opposite the crosswind
      const ring = s.marks.filter((m) => m.k === 'ring' && m.layer === 'wind-inner')[0];
      if (ring.k !== 'ring') throw new Error();
      const pos = (Math.atan2(ring.x - 625, 625 - ring.y) * 180) / Math.PI;
      const exact = Math.abs((Math.asin(xw / tas) * 180) / Math.PI);
      // estimate as a pilot does it: about 1° per kt of crosswind per 60 kt TAS
      const estimate = Math.max(1, (Math.abs(xw) * 60) / tas);
      // effective TAS: the outer-scale value above the crab angle on the cos strip = TAS × cos(crab)
      const cosRing = s.marks.filter((m) => m.k === 'ring' && m.layer === 'wind-inner')[1];
      if (cosRing.k !== 'ring') throw new Error();
      const pc = (Math.atan2(cosRing.x - 625, 625 - cosRing.y) * 180) / Math.PI;
      const relA = (((pc - s.rot['wind-rear']! - g.windRear.index) % 360) + 360) % 360;
      const { rel: rr, lv } = g.windRear;
      let j = 1; while (j < rr.length - 1 && rr[j] < relA) j++;
      const mant = 10 ** (lv[j - 1] + ((relA - rr[j - 1]) / (rr[j] - rr[j - 1])) * (lv[j] - lv[j - 1]));
      const etas = mant * 10 ** Math.round(Math.log10(tas / mant));
      expect(Math.abs(etas - tas * Math.cos(Math.asin(xw / tas)))).toBeLessThan(1.5);
      if (exact > 1 && exact < 45) { checked++; expect(Math.abs(crabAt(pos, estimate) - exact)).toBeLessThan(0.8); }
    }
    expect(checked).toBeGreaterThan(400);
  }, 30000); // 500 cases: slow on the capped laptop cores
});
