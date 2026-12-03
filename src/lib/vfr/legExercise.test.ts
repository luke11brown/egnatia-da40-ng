import { describe, it, expect } from 'vitest';
import { LEG_POINTS, randomLeg, parseVariation, parseCourse, mark, findPoint } from './legExercise';
import { leg, fmtCourse, fmtVar } from './nav';

describe('leg exercise', () => {
  it('uses only Slovenian, unexcluded points', () => {
    expect(LEG_POINTS.length).toBeGreaterThan(120);
    expect(LEG_POINTS.some((p) => p.exclude)).toBe(false);
    expect(findPoint('LJHI')).toBeUndefined();
    expect(findPoint('LJLJ')).toBeDefined();
  });
  it('random legs are 15–60 NM', () => {
    let s = 1;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) {
      const [a, b] = randomLeg(r);
      const d = leg(a, b).distanceNm;
      expect(d).toBeGreaterThanOrEqual(15);
      expect(d).toBeLessThanOrEqual(60);
    }
  });
  it('reads variation as pilots write it', () => {
    expect(parseVariation('+4.8 E')).toBe(4.8);
    expect(parseVariation('4.8E')).toBe(4.8);
    expect(parseVariation('5° E')).toBe(5);
    expect(parseVariation('−3 W')).toBe(-3);
    expect(parseVariation('3W')).toBe(-3);
    expect(parseVariation('4,5')).toBe(4.5);
    expect(parseVariation('+3 W')).toBeNaN();
    expect(parseVariation('abc')).toBeNaN();
  });
  it('reads courses', () => {
    expect(parseCourse('038')).toBe(38);
    expect(parseCourse('360')).toBe(0);
    expect(parseCourse('361')).toBeNaN();
  });
  it('marks a right answer right and names the usual mistakes', () => {
    const l = leg(findPoint('LJPZ')!, findPoint('LJLJ')!);
    const f = { course: fmtCourse, var: fmtVar };
    const good = mark(l, { tc: 38, dist: 57, var: 4.6, mc: 33 }, f);
    expect([good.tc.ok, good.dist.ok, good.var.ok, good.mc.ok]).toEqual([true, true, true, true]);
    const bad = mark(l, { tc: 38, dist: 57, var: -4.6, mc: 43 }, f);
    expect(bad.var.note).toMatch(/sign/);
    expect(bad.mc.ok).toBe(false);
    const added = mark(l, { tc: 38, dist: 57, var: 4.6, mc: 42.6 }, f);
    expect(added.mc.note).toMatch(/added/);
  });
});
