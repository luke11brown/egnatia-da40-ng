import { describe, it, expect } from 'vitest';
import { leg, distanceM, variationAt, convergence, angleDiff, fmtCourse, fmtVar } from './nav';
import data from '@/data/vfr/si-2026-points.json';

const P = (id: string) => { const p = data.points.find((q) => q.id === id)!; return { lat: p.lat, lon: p.lon }; };

describe('VFR chart navigation', () => {
  it('Vincenty distance matches a known geodesic', () => {
    // Flinders Peak – Buninyong, the classic Vincenty test: 54 972.271 m
    const d = distanceM({ lat: -(37 + 57 / 60 + 3.72030 / 3600), lon: 144 + 25 / 60 + 29.52440 / 3600 },
      { lat: -(37 + 39 / 60 + 10.15610 / 3600), lon: 143 + 55 / 60 + 35.38390 / 3600 });
    expect(Math.abs(d - 54972.271)).toBeLessThan(0.01);
  });
  it('a leg due north along a meridian is 000° and 60 NM per degree', () => {
    const l = leg({ lat: 46, lon: 14.5 }, { lat: 46.5, lon: 14.5 });
    expect(angleDiff(l.trueCourse, 0)).toBeLessThan(0.01);
    expect(Math.abs(l.distanceNm - 30.0)).toBeLessThan(0.05);
  });
  it('true north leans right of the sheet\'s up west of 15° E (about 1.4° at 13° E) and left east of it (about 1.1° at 16.5° E)', () => {
    // UTM meridian convergence (λ − 15°)·sin φ, with true north measured from grid north, clockwise +
    expect(convergence({ lat: 46, lon: 13 })).toBeCloseTo(2 * Math.sin(46 * Math.PI / 180), 1);
    expect(convergence({ lat: 46.5, lon: 16.5 })).toBeCloseTo(-1.5 * Math.sin(46.5 * Math.PI / 180), 1);
    expect(Math.abs(convergence({ lat: 46, lon: 15 }))).toBeLessThan(0.01);
  });
  it('the course does not depend on where along the leg it is worked out, by more than a degree on a 60 NM leg', () => {
    const l = leg(P('LJPZ'), P('LJMB'));
    expect(angleDiff(l.courseAtStart, l.courseAtEnd)).toBeLessThan(2);
    expect(angleDiff(l.trueCourse, (l.courseAtStart + l.courseAtEnd) / 2)).toBeLessThan(0.1);
  });
  it('a leg and its reverse have reciprocal courses and the same distance', () => {
    const a = leg(P('LJLJ'), P('LJCE')), b = leg(P('LJCE'), P('LJLJ'));
    expect(angleDiff(a.trueCourse + 180, b.trueCourse)).toBeLessThan(1e-6);
    expect(a.distanceNm).toBeCloseTo(b.distanceNm, 6);
  });
  it('variation is read from the chart isogonic lines: 4°30′ to 5°00′ E across Slovenia', () => {
    for (const p of data.points.filter((q) => q.kind !== 'navaid')) {
      const v = variationAt(p).value;
      expect(v).toBeGreaterThan(4.2);
      expect(v).toBeLessThan(5.3);
    }
    // on a line, the line's value
    expect(variationAt({ lat: 46.2244, lon: 14.4561 }).value).toBeGreaterThan(4.6); // LJLJ, just east of the 4°45′ line
  });
  it('a course measured against the sheet edge instead of the meridian is off by the convergence', () => {
    const l = leg(P('LJAJ'), P('LJBO'));
    expect(angleDiff(l.gridCourse, l.trueCourse + convergence(l.mid))).toBeLessThan(1e-6);
    expect(angleDiff(l.gridCourse, l.trueCourse)).toBeGreaterThan(0.8); // 0.9° at 13.7° E
  });
  it('magnetic course = true course − east variation (CDMVT: T = M + VAR)', () => {
    const l = leg(P('LJLJ'), P('LJMB'));
    expect(angleDiff(l.magneticCourse, l.trueCourse - l.variation.value)).toBeLessThan(1e-9);
  });
  it('formats as a pilot writes it', () => {
    expect(fmtCourse(7.4)).toBe('007°');
    expect(fmtCourse(359.6)).toBe('000°');
    expect(fmtVar(4.75)).toBe('+4.8° E');
    expect(fmtVar(5)).toBe('+5° E');
  });
});
