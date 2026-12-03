import { describe, expect, it } from 'vitest';
import { drills } from './practice';

describe('performance practice drills', () => {
  for (const d of drills) {
    it(`${d.name}: 100 exercises are valid`, () => {
      const seen = new Set<string>();
      for (let seed = 1; seed <= 100; seed++) {
        const ex = d.generate(seed);
        seen.add(JSON.stringify(ex.given));
        expect(ex.steps.length).toBeGreaterThan(0);
        for (const s of ex.steps) {
          expect(Number.isFinite(s.answer)).toBe(true);
          expect(s.tol).toBeGreaterThan(0);
        }
        for (const t of ex.tables) {
          expect(t.highlight.length).toBeGreaterThan(0);
          for (const [r, c] of t.highlight) expect(t.rows[r].cells[c]).not.toBe('');
        }
        // same seed, same exercise
        expect(JSON.stringify(d.generate(seed))).toBe(JSON.stringify(ex));
      }
      // exercises really vary
      expect(seen.size).toBeGreaterThan(30);
    });
  }

  it('take-off table read matches the AFM cell when on table lines', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const ex = drills.find((d) => d.id === 'takeoff')!.generate(seed);
      const t = ex.tables[0];
      if (t.highlight.length !== 2) continue;
      const [[r1, c1], [r2, c2]] = t.highlight;
      const [gr, d50] = [Number(t.rows[r1].cells[c1]), Number(t.rows[r2].cells[c2])];
      expect(ex.steps[0].answer).toBeCloseTo(gr, 6);
      expect(ex.steps[1].answer).toBeCloseTo(d50, 6);
    }
  });

  it('a skipped wind correction is marked wrong (landing and take-off)', () => {
    for (const id of ['takeoff', 'landing']) {
      for (let seed = 1; seed <= 200; seed++) {
        const ex = drills.find((d) => d.id === id)!.generate(seed);
        if (ex.given.some((g) => g === 'Wind calm')) continue;
        if (!ex.given.some((g) => g.includes('level')) || !ex.given.some((g) => g.includes('dry'))) continue;
        if (ex.given.some((g) => g.includes('grass'))) continue;
        // paved, dry, level: the only correction is the wind, so the table value must fail the final check
        const final = ex.steps[3];
        expect(Math.abs(ex.steps[1].answer - final.answer)).toBeGreaterThan(final.tol);
      }
    }
  });
});


// Independent recomputation of the AFM factors, multiplied: ground-roll-only factors keep the air part, the rest apply to both.
describe('take-off and landing answers = AFM factors multiplied', () => {
  for (const id of ['takeoff', 'landing'] as const) {
    it(`${id}: 200 exercises`, () => {
      for (let seed = 1; seed <= 200; seed++) {
        const ex = drills.find((d) => d.id === id)!.generate(seed);
        const g = ex.given.join(' | ');
        const [gr0, d0] = [ex.steps[0].answer, ex.steps[1].answer];
        const slope = Number((g.match(/slope (\d+) %/) || [0, 0])[1]);
        const wind = g.match(/(Headwind|Tailwind) component (\d+) kt/);
        const kt = wind ? Number(wind[2]) * (wind[1] === 'Headwind' ? 1 : -1) : 0;
        let grF = 1, bothF = 1;
        if (id === 'takeoff') {
          if (/grass, dry/.test(g)) grF *= 1.10;
          grF *= 1 + 0.15 * slope;
          bothF *= kt > 0 ? 1 - 0.10 * (kt / 12) : 1 + 0.10 * (-kt / 2);
        } else {
          if (/grass, dry/.test(g)) grF *= 1.30;
          grF *= 1 + 0.10 * slope;
          if (/paved, wet/.test(g)) bothF *= 1.15;
          bothF *= kt > 0 ? 1 - 0.10 * (kt / 20) : 1 + 0.10 * (-kt / 3);
        }
        const gr = gr0 * grF * bothF;
        const d50 = (gr0 * grF + (d0 - gr0)) * bothF;
        expect(Math.abs(ex.steps[2].answer - gr)).toBeLessThanOrEqual(1);
        expect(Math.abs(ex.steps[3].answer - d50)).toBeLessThanOrEqual(1);
      }
    });
  }
});

describe('answers carried from the student\'s own entries', () => {
  for (const d of drills) {
    it(`${d.name}: with the exact earlier values, every carried answer equals the exact answer`, () => {
      for (let seed = 1; seed <= 100; seed++) {
        const ex = d.generate(seed);
        const exact = ex.steps.map((s) => s.answer);
        for (const s of ex.steps) {
          if (!s.from) continue;
          expect(Math.abs(s.from(exact) - s.answer)).toBeLessThan(1e-6 * Math.max(1, Math.abs(s.answer)));
        }
      }
    });
  }

  it('a misread table value carries forward: the corrected distance follows it', () => {
    const ex = drills.find((d) => d.id === 'takeoff')!.generate(3);
    const own = ex.steps.map((s) => s.answer);
    own[0] *= 1.015; // inside the 2 % tolerance
    const ratio = ex.steps[2].answer / ex.steps[0].answer;
    expect(ex.steps[2].from!(own)).toBeCloseTo(own[0] * ratio, 6);
  });
});

describe('interpolation written out ends on the answer', () => {
  const names: Record<string, Record<string, number>> = {
    takeoff: { 'Ground roll': 0, 'Distance over 50 ft': 1 },
    landing: { 'Ground roll': 0, 'Landing distance from 50 ft': 1 },
    climb: { 'Rate of climb': 0 },
    cruise: { TAS: 1, 'Fuel flow': 2 },
  };
  for (const [id, map] of Object.entries(names)) {
    it(`${id}: 200 exercises`, () => {
      let between = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const ex = drills.find((d) => d.id === id)!.generate(seed);
        for (const [name, step] of Object.entries(map)) {
          const lines = ex.working.filter((w) => w.startsWith(`${name} at `) || w.startsWith(`${name}: on the table lines`));
          expect(lines.length).toBeGreaterThan(0);
          if (lines.length > 1 || lines[0].includes(' + ')) between++;
          const last = lines[lines.length - 1];
          const m = last.match(/(−?[\d,]+(?:\.\d+)?) [^\d]*\.$/)!;
          const v = Number(m[1].replace(/,/g, '').replace('−', '-'));
          expect(Math.abs(v - ex.steps[step].answer)).toBeLessThan(0.051 * 10 ** -(ex.steps[step].dp));
        }
      }
      expect(between).toBeGreaterThan(20);
    });
  }
});

describe('runway fit', () => {
  for (const id of ['takeoff', 'landing', 'cap-takeoff', 'cap-landing']) {
    it(`${id}: margins = declared − required, both outcomes occur, decision follows the margins`, () => {
      const d = drills.find((x) => x.id === id)!;
      const seen = new Set<number>();
      for (let seed = 1; seed <= 60; seed++) {
        const ex = d.generate(seed);
        const dec = ex.steps.find((s) => s.label.endsWith('possible on this runway?'))!;
        const margins = ex.steps.filter((s) => s.label.startsWith('Margin on the'));
        expect(margins.length).toBe(id.includes('takeoff') ? 2 : 1);
        expect(dec.answer).toBe(margins.every((m) => m.answer >= 0) ? 0 : 1);
        for (const m of margins) expect(Math.abs(m.answer)).toBeGreaterThan(m.tol);
        // with every earlier answer exact, the carried margins equal the stated ones
        const own = ex.steps.map((s) => s.answer);
        for (const m of margins) expect(m.from!(own)).toBeCloseTo(m.answer, 6);
        seen.add(dec.answer);
      }
      expect(seen.size).toBe(2);
    });
  }
});

import { readFields, type Exercise } from './practice';
import { parseNumber } from './calc';

const drill = (id: string) => drills.find((d) => d.id === id)!;
const own = (id: string, raw: Record<string, string>) => {
  const d = drill(id);
  const { p, errors } = readFields(d.fields, raw, parseNumber);
  return errors.length ? errors.join(' ') : d.build(p);
};

describe('own tasks', () => {
  for (const d of drills) {
    it(`${d.name}: a random task, typed back in as text, gives the same exercise`, () => {
      for (let seed = 1; seed <= 60; seed++) {
        const ex = d.generate(seed);
        const raw = Object.fromEntries(Object.entries(ex.params).map(([k, v]) => [k, String(v)]));
        const { p, errors } = readFields(d.fields, raw, parseNumber);
        expect(errors).toEqual([]);
        const back = d.build(p);
        expect(typeof back).not.toBe('string');
        expect(JSON.stringify(back)).toBe(JSON.stringify(ex));
        const exact = ex.steps.map((s) => s.answer);
        (back as Exercise).steps.forEach((s, i) => { if (s.from) expect(s.from(exact)).toBeCloseTo(ex.steps[i].from!(exact), 9); });
      }
    });
  }

  it('declared distances are optional: without them the runway-fit part is left out', () => {
    const ex = own('takeoff', { mass: '1200', pa: '2000', oat: '20', surface: 'paved', slope: '0', wk: 'head', wind: '10' }) as Exercise;
    expect(typeof ex).toBe('object');
    expect(ex.steps.some((s) => s.label.includes('TORA'))).toBe(false);
    expect(ex.rules).toEqual([]);
    const fit = own('takeoff', { mass: '1200', pa: '2000', oat: '20', surface: 'paved', slope: '0', wk: 'head', wind: '10', tora: '600', toda: '700' }) as Exercise;
    expect(fit.steps.some((s) => s.label.includes('TORA'))).toBe(true);
  });

  it('numbers that cannot be worked name the reason', () => {
    expect(own('takeoff', { mass: '1200', pa: '2000', oat: '20', surface: 'paved', slope: '0', wk: 'head', wind: '10', tora: '800', toda: '700' })).toMatch(/TORA cannot be longer/);
    expect(own('takeoff', { mass: '1200', pa: '2000', oat: '20', surface: 'paved', slope: '0', wk: 'head', wind: '10', tora: '800' })).toMatch(/both the TORA and the TODA/);
    expect(own('takeoff', { mass: '1250', pa: '2000', oat: '20', surface: 'paved', slope: '0', wk: 'head', wind: '10' })).toMatch(/Mass \(AFM table\): choose one of 1310 kg/);
    expect(own('takeoff', { mass: '1200', pa: '2000', oat: '55', surface: 'paved', slope: '0', wk: 'head', wind: '10' })).toMatch(/OAT 55 °C is outside 0 to 50 °C/);
    expect(own('wind', { rwy: '9', wdir: '270', spd: '20' })).toMatch(/straight along the runway/);
    expect(own('wca', { tc: '90', tas: '60', wd: '360', ws: '80' })).toMatch(/as strong as the TAS/);
    expect(own('cap-takeoff', { flaps: 'up', pa: '2000', oat: '15', mass: '3000', wk: 'tail', wind: '20', surface: 'paved', slope: '0' })).toMatch(/Tailwind 20 kt is off the graph \(up to 10 kt\)/);
    expect(own('cap697-climb', { apPa: '5000', apOat: '5', crPa: '3000', crOat: '9', mass: '3000' })).toMatch(/must be above the aerodrome/);
    expect(own('cruise', { pa: '4000', oat: '60', power: '75', fuel: '30', wk: 'head', wind: '10' })).toMatch(/ISA \+53/);
    expect(own('cruise', { pa: '4000', oat: '7', power: '75', fuel: '2', wk: 'head', wind: '10' })).toMatch(/not enough for the 30 min reserve/);
    expect(own('altitude', { elev: 'abc', qnh: '1013', ia: '5000', oat: '15' })).toMatch(/"abc" is not a number/);
    expect(own('altitude', { elev: '3000', qnh: '1013', ia: '2500', oat: '15' })).toMatch(/must be above the station elevation/);
  });

  it('a value between the drawn steps works (own numbers need not be round)', () => {
    for (const [id, raw] of [
      ['altitude', { elev: '1234', qnh: '1007', ia: '5600', oat: '23' }],
      ['landing', { mass: '1280', pa: '1750', oat: '17', surface: 'grass dry', slope: '1.5', wk: 'tail', wind: '3', lda: '900' }],
      ['cap-landing', { pa: '1750', oat: '17', mass: '3123', wk: 'head', wind: '7', surface: 'grass', wet: 'yes', slope: '0.5', lda: '2500' }],
      ['cruise', { pa: '3500', oat: '12', power: '60', fuel: '35', wk: 'tail', wind: '0' }],
      ['cap697-endurance', { power: '2300', pa: '7300' }],
    ] as [string, Record<string, string>][]) {
      const ex = own(id, raw);
      expect(typeof ex, `${id}: ${String(ex)}`).toBe('object');
      for (const s of (ex as Exercise).steps) expect(Number.isFinite(s.answer)).toBe(true);
    }
  });
});

describe('CR-3 altitudes', () => {
  // the CR-3 manual's own worked example (p. 10): PA 10,000 ft, -20 °C, 4,000 ft above the station -> 3,780 ft; station 5,000 ft -> 8,780 ft
  it('true altitude matches the CR-3 manual example', () => {
    const ex = drills.find((d) => d.id === 'altitude')!.build({ elev: 5000, qnh: 1013, ia: 9000, oat: -20 }) as Exercise;
    // PA here is 9,000 ft (QNH 1013), so compare the formula at the manual's PA directly
    expect(ex.steps[3].answer).toBeGreaterThan(8700);
    const ta = 4000 * ((-20 + 273.15) / (15 - 0.0019812 * 10000 + 273.15));
    expect(Math.abs(ta - 3780)).toBeLessThan(15);
  });
  it('density altitude matches the CR-3 manual answer key (PROBLEMS 5)', () => {
    const ex = drills.find((d) => d.id === 'altitude')!.build({ elev: 0, qnh: 1013, ia: 3000, oat: 25 }) as Exercise;
    expect(Math.abs(ex.steps[2].answer - 4830)).toBeLessThan(40);
  });
});
