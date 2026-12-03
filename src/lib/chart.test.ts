import { describe, expect, it } from 'vitest';
import { cap698Fig21 } from './chart';

describe('CAP 698 Figure 2.1', () => {
  it("reproduces the CAP's own worked example (ground roll 1,900 ft, distance over 50 ft 3,450 ft)", () => {
    const r = cap698Fig21.solve({ oat: 15, pa: 5653, mass: 3650, wind: 10 });
    expect(Math.abs(r.values.groundRoll - 1900)).toBeLessThan(40);
    expect(Math.abs(r.values.tod - 3450)).toBeLessThan(60);
  });
  it('behaves like the physics: more mass, more height, more heat, tailwind = longer', () => {
    const base = { oat: 15, pa: 4000, mass: 3400, wind: 0 };
    const d = (p: Partial<typeof base>) => cap698Fig21.solve({ ...base, ...p }).values.tod;
    expect(d({ mass: 3600 })).toBeGreaterThan(d({}));
    expect(d({ pa: 6000 })).toBeGreaterThan(d({}));
    expect(d({ oat: 30 })).toBeGreaterThan(d({}));
    expect(d({ wind: -5 })).toBeGreaterThan(d({}));
    expect(d({ wind: 10 })).toBeLessThan(d({}));
  });
});

import { cap698Fig24 } from './chart';
describe('CAP 698 Figure 2.4 (landing)', () => {
  it("reproduces the CAP's own example: 25 °C, 3,965 ft, 3,479 lb, 10 kt head → 960 ft / 1,470 ft", () => {
    const r = cap698Fig24.solve({ oat: 25, pa: 3965, mass: 3479, wind: 10 });
    console.log('fig24 example', r.values);
    expect(Math.abs(r.values.groundRoll - 960)).toBeLessThan(30);
    expect(Math.abs(r.values.tod - 1470)).toBeLessThan(45);
  });
  it('more mass, more altitude, more heat, tailwind: longer; headwind: shorter', () => {
    const base = { oat: 15, pa: 2000, mass: 3200, wind: 0 };
    const d = (x: Partial<typeof base>) => cap698Fig24.solve({ ...base, ...x }).values.tod;
    const b = d({});
    expect(d({ mass: 3600 })).toBeGreaterThan(b);
    expect(d({ pa: 6000 })).toBeGreaterThan(b);
    expect(d({ oat: 35 })).toBeGreaterThan(b);
    expect(d({ wind: -5 })).toBeGreaterThan(b);
    expect(d({ wind: 20 })).toBeLessThan(b);
  });
});

import { cap698Fig22 } from './chart';
describe('CAP 698 Figure 2.2 (take-off, flaps approach)', () => {
  it("reproduces the CAP's own example: 15 °C, 5,653 ft, 3,250 lb, 10 kt head → 1,150 ft / 2,200 ft", () => {
    const r = cap698Fig22.solve({ oat: 15, pa: 5653, mass: 3250, wind: 10 });
    console.log('fig22 example', r.values);
    expect(Math.abs(r.values.groundRoll - 1150)).toBeLessThan(40);
    expect(Math.abs(r.values.tod - 2200)).toBeLessThan(70);
  });
  it('monotonic in mass, altitude, heat and wind', () => {
    const base = { oat: 15, pa: 2000, mass: 3200, wind: 0 };
    const d = (x: Partial<typeof base>) => cap698Fig22.solve({ ...base, ...x }).values.tod;
    const b = d({});
    expect(d({ mass: 3600 })).toBeGreaterThan(b);
    expect(d({ pa: 6000 })).toBeGreaterThan(b);
    expect(d({ oat: 35 })).toBeGreaterThan(b);
    expect(d({ wind: -5 })).toBeGreaterThan(b);
    expect(d({ wind: 20 })).toBeLessThan(b);
  });
});

import { cap698Fig23 } from './chart';
describe('CAP 698 Figure 2.3 (climb)', () => {
  it("reproduces the CAP's own example: −5 °C, 11,500 ft, 3,600 lb → 515 fpm; TAS 120 kt → 4.2 %", () => {
    const r = cap698Fig23.solve({ oat: -5, pa: 11500, mass: 3600, tas: 120 });
    console.log('fig23 example', r.values);
    expect(Math.abs(r.values.roc - 515)).toBeLessThan(20);
    expect(Math.abs(r.values.gradient - 4.2)).toBeLessThan(0.15);
  });
  it('gradient panel = ROC / (TAS × 1.0127) within reading accuracy, over the whole panel', () => {
    let worst = 0;
    for (let oat = -30; oat <= 30; oat += 10) for (let pa = 0; pa <= 12000; pa += 3000) for (const tas of [95, 105, 115, 125, 135]) {
      const r = cap698Fig23.solve({ oat, pa, mass: 3200, tas });
      if (r.values.roc < 150 || r.values.roc > 1300) continue;
      const exact = r.values.roc / (tas * 1.0127);
      worst = Math.max(worst, Math.abs(r.values.gradient - exact));
    }
    console.log('fig23 worst gradient difference vs formula', worst.toFixed(3));
    expect(worst).toBeLessThan(0.25);
  });
  it('more mass, altitude or heat: less climb', () => {
    const b = cap698Fig23.solve({ oat: 0, pa: 4000, mass: 3200, tas: 110 }).values.roc;
    expect(cap698Fig23.solve({ oat: 0, pa: 4000, mass: 3600, tas: 110 }).values.roc).toBeLessThan(b);
    expect(cap698Fig23.solve({ oat: 0, pa: 8000, mass: 3200, tas: 110 }).values.roc).toBeLessThan(b);
    expect(cap698Fig23.solve({ oat: 20, pa: 4000, mass: 3200, tas: 110 }).values.roc).toBeLessThan(b);
  });
});

describe('Figure 2.3 climb drill: TAS from 100 kt IAS', () => {
  it("the CAP's example conditions give the CAP's own TAS (−5 °C, 11,500 ft → 120 kt)", () => {
    const sigma = Math.pow(1 - 6.8756e-6 * 11500, 5.2559) * (288.15 / 268.15);
    expect(Math.round(100 / Math.sqrt(sigma))).toBe(120);
  });
});

import { cap697Fig21 } from './chart';
describe('CAP 697 Figure 2.1 (time, fuel, distance to climb)', () => {
  it("reproduces the CAP's example: 15 °C 5,653 ft → 6.5 min 2.5 gal 12.5 NM; −5 °C 11,500 ft → 18 min 6.0 gal 36 NM (3,650 lb)", () => {
    const lo = cap697Fig21.solve({ oat: 15, pa: 5653, mass: 3650 }).values;
    const hi = cap697Fig21.solve({ oat: -5, pa: 11500, mass: 3650 }).values;
    console.log('c697 f21', lo, hi);
    expect(Math.abs(lo.time - 6.5)).toBeLessThan(0.6);
    expect(Math.abs(lo.fuel - 2.5)).toBeLessThan(0.25);
    expect(Math.abs(lo.distance - 12.5)).toBeLessThan(1.2);
    expect(Math.abs(hi.time - 18)).toBeLessThan(0.8);
    expect(Math.abs(hi.fuel - 6.0)).toBeLessThan(0.3);
    expect(Math.abs(hi.distance - 36)).toBeLessThan(1.8);
  });
  it('zero at sea level, more with altitude, heat and mass', () => {
    const v = (o: number, p: number, m: number) => cap697Fig21.solve({ oat: o, pa: p, mass: m }).values.time;
    expect(Math.abs(v(15, 0, 3650))).toBeLessThan(0.3);
    expect(v(0, 8000, 3000)).toBeGreaterThan(v(0, 4000, 3000));
    expect(v(20, 6000, 3000)).toBeGreaterThan(v(-10, 6000, 3000));
    expect(v(0, 8000, 3650)).toBeGreaterThan(v(0, 8000, 2600));
  });
});

describe('checkpoints at the reference lines', () => {
  it('CAP worked examples: values at each reference line are consistent', () => {
    const a = cap698Fig21.solve({ oat: 15, pa: 5653, mass: 3650, wind: 10 }).values;
    expect(Math.abs(a.afterMass - a.atMassRef)).toBeLessThan(1);     // 3,650 lb is the reference mass
    expect(a.groundRoll).toBeLessThan(a.afterMass);                   // a headwind shortens it
    const calm = cap698Fig22.solve({ oat: 15, pa: 5653, mass: 3250, wind: 0 }).values;
    expect(Math.abs(calm.groundRoll - calm.afterMass)).toBeLessThan(1);
    expect(calm.afterMass).toBeLessThan(calm.atMassRef);              // lighter, shorter
    const l = cap698Fig24.solve({ oat: 25, pa: 3965, mass: 3479, wind: 10 }).values;
    expect(l.afterMass).toBeLessThanOrEqual(l.atMassRef + 1);
    const c = cap698Fig23.solve({ oat: -5, pa: 11500, mass: 3600, tas: 120 }).values;
    expect(c.roc).toBeGreaterThan(c.atMassRef);                       // lighter than 3,650 climbs better
  });
});

import { cap697Fig24, cap697Fig25 } from './chart';
describe('CAP 697 Figures 2.4 and 2.5 (range, endurance)', () => {
  it('CAP worked example: 11,500 ft, full throttle 2,500 rpm = 866 NM and 5.4 h', () => {
    expect(Math.abs(cap697Fig24.solve({ pa: 11500, power: '2500' }).values.value - 866)).toBeLessThan(5);
    expect(Math.abs(cap697Fig25.solve({ pa: 11500, power: '2500' }).values.value - 5.4)).toBeLessThan(0.05);
  });
  it('below the knee the fixed manifold-pressure line: lower is shorter; lower power goes further', () => {
    for (const f of [cap697Fig24, cap697Fig25]) {
      const v = (pa: number, power: '2500' | '2300' | '2100' | '2100-21') => f.solve({ pa, power }).values.value;
      expect(v(4000, '2500')).toBeLessThan(v(1000, '2500'));            // below the knee: the higher, the shorter (as printed)
      expect(v(3000, '2100-21')).toBeGreaterThan(v(3000, '2100'));
      expect(v(3000, '2100')).toBeGreaterThan(v(3000, '2500'));
    }
  });
});

import { cap697Fig36 } from './chart';
describe('CAP 697 Figure 3.6 (descent)', () => {
  it('CAP worked example: cruise 16,500 ft / −13 °C = 6 gal, 16 min, 45 NM; destination 3,000 ft / 22 °C = 1 gal, 3 min, 8 NM', () => {
    const a = cap697Fig36.solve({ oat: -13, pa: 16500 }).values;
    const b = cap697Fig36.solve({ oat: 22, pa: 3000 }).values;
    expect(Math.abs(a.fuel - 6)).toBeLessThan(0.4);
    expect(Math.abs(a.time - 16)).toBeLessThan(0.6);
    expect(Math.abs(a.distance - 45)).toBeLessThan(1.2);
    expect(Math.abs(b.fuel - 1)).toBeLessThan(0.4);
    expect(Math.abs(b.time - 3)).toBeLessThan(0.6);
    expect(Math.abs(b.distance - 8)).toBeLessThan(1.2);
  });
  it('sea level reads zero; higher and warmer reads more', () => {
    const z = cap697Fig36.solve({ oat: 15, pa: 0 }).values;
    expect(z.distance).toBeLessThan(0.5);
    const v = (oat: number, pa: number) => cap697Fig36.solve({ oat, pa }).values.distance;
    expect(v(0, 12000)).toBeGreaterThan(v(0, 8000));
    expect(v(10, 10000)).toBeGreaterThan(v(-10, 10000));
  });
});
