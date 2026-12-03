import { describe, it, expect } from 'vitest';
import { STEPS, makeCtx, PX_PER_MM, dividersMinutes, nudgeTool, type Ctx } from './teach';
import { findPoint } from './legExercise';
import { convergence, fmtCourse } from './nav';

const step = (id: string) => STEPS.find((s) => s.id === id)!;
const base = (over: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(findPoint('LJMB')!, findPoint('MS1')!, null, null, {}), ...over });
const ok = (id: string, c: Ctx) => step(id).check!(c);

describe('teach me: every "show me" passes its own check', () => {
  for (const s of STEPS.filter((x) => x.show && x.check && !x.input)) {
    it(s.id, () => {
      const c = base();
      const shown = s.show!(c);
      expect(s.check!({ ...c, protractor: shown.protractor ?? c.protractor, dividers: shown.dividers ?? c.dividers }).ok).toBe(true);
    });
  }
});

describe('teach me: mistakes get the right hint', () => {
  it('protractor 3 mm off the mid-point fails, 1.5 mm passes', () => {
    const c = base();
    expect(ok('protractor-centre', { ...c, protractor: { x: c.M.x + 3 * PX_PER_MM, y: c.M.y, rot: 0 } }).ok).toBe(false);
    expect(ok('protractor-centre', { ...c, protractor: { x: c.M.x + 1.5 * PX_PER_MM, y: c.M.y, rot: 0 } }).ok).toBe(true);
  });
  it('alignment: within 2° passes; upside down and 5° off fail', () => {
    const c = base(), conv = convergence(c.l.mid);
    const at = (rot: number) => ok('protractor-align', { ...c, protractor: { x: c.M.x, y: c.M.y, rot } });
    expect(at(conv + 1.5).ok).toBe(true);
    expect(at(conv + 180).hint).toMatch(/upside down/);
    expect(at(conv + 5).ok).toBe(false);
  });
  it('the edge of the sheet is inside the 2° tolerance everywhere on this chart (the lean is taught in the text)', () => {
    const c = makeCtx(findPoint('LJAJ')!, findPoint('LJBO')!, null, null, {});
    expect(Math.abs(convergence(c.l.mid))).toBeLessThan(2);
    expect(step('protractor-align').text(c)).toMatch(/lean is \d\.\d°/);
  });
  it('TC: right, reciprocal', () => {
    const c = base();
    expect(ok('tc', { ...c, answers: { tc: fmtCourse(c.l.trueCourse).slice(0, 3) } }).ok).toBe(true);
    expect(ok('tc', { ...c, answers: { tc: fmtCourse(c.l.trueCourse + 180).slice(0, 3) } }).hint).toMatch(/other way/);
  });
  it('dividers: either way round on the ends; opened wider fails on the meridian', () => {
    const c = base();
    expect(ok('dividers-ends', { ...c, dividers: { a: c.B, b: c.A } }).ok).toBe(true);
    const on = step('dividers-meridian').show!(c).dividers!;
    expect(ok('dividers-meridian', { ...c, dividers: { a: on.a, b: { x: on.b.x, y: on.b.y + 10 * PX_PER_MM } } }).ok).toBe(false);
  });
  it('distance: dividers on the meridian read the leg in minutes', () => {
    const c = base();
    const on = step('dividers-meridian').show!(c).dividers!;
    expect(Math.abs(dividersMinutes(on) - c.l.distanceNm)).toBeLessThan(0.1);
    expect(ok('dist', { ...c, answers: { dist: c.l.distanceNm.toFixed(1) } }).ok).toBe(true);
    expect(ok('dist', { ...c, answers: { dist: (c.l.distanceNm * 1.852).toFixed(1) } }).hint).toMatch(/kilometres/);
  });
  it('variation sign, MC added instead of subtracted', () => {
    const c = base();
    expect(ok('var', { ...c, answers: { var: '-5 W' } }).hint).toMatch(/sign/);
    expect(ok('mc', { ...c, answers: { tc: '222', var: '+5 E', mc: '227' } }).hint).toMatch(/added/);
    expect(ok('mc', { ...c, answers: { tc: '222', var: '+5 E', mc: '217' } }).ok).toBe(true);
    // TC and VAR skipped: the chart's own values (222, +5 E) carry the step
    expect(ok('mc', { ...c, answers: { mc: '217' } }).ok).toBe(true);
    expect(ok('mc', { ...c, answers: { mc: '227' } }).hint).toMatch(/added/);
  });
});

describe('fine moves', () => {
  it('move the protractor by mm and turn it, wrapping at 360', () => {
    const p = nudgeTool({ x: 100, y: 100, rot: 359.8 }, 0.5, -0.5, 0.5);
    expect(p.x).toBeCloseTo(100 + 0.5 * PX_PER_MM);
    expect(p.y).toBeCloseTo(100 - 0.5 * PX_PER_MM);
    expect(p.rot).toBeCloseTo(0.3);
  });
  it('turn the dividers about their middle, keeping the span', () => {
    const d = nudgeTool({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }, 0, 0, 90);
    expect(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y)).toBeCloseTo(100);
    expect(d.a.x).toBeCloseTo(50); expect(d.a.y).toBeCloseTo(-50); expect(d.b.y).toBeCloseTo(50);
  });
});
