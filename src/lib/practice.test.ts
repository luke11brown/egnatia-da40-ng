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
