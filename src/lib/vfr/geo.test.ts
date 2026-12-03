import { describe, it, expect } from 'vitest';
import { toUtm, toChart, fromChart, fmtLatLon } from './geo';

// Reference values from the Python fit that put the back-table aerodromes on their chart symbols.
const REF: [number, number, number, number, number, number][] = [
  [46.48, 15.6861, 552664.986, 5147609.691, 8518.236, 2153.257],
  [45.4733, 13.615, 391743.408, 5036463.123, 913.542, 7405.976],
  [46.75, 13.5, 385431.584, 5178475.584, 615.118, 694.796],
  [45.5, 16.5, 617189.987, 5039590.765, 11567.654, 7257.913],
  [46.0, 14.0, 422567.817, 5094533.591, 2370.179, 4661.662],
];

describe('VFR chart georeference', () => {
  it('matches the Python fit to the millimetre and the pixel', () => {
    for (const [lat, lon, E, N, x, y] of REF) {
      const u = toUtm({ lat, lon });
      expect(Math.abs(u.E - E)).toBeLessThan(0.01);
      expect(Math.abs(u.N - N)).toBeLessThan(0.01);
      const p = toChart({ lat, lon });
      expect(Math.abs(p.x - x)).toBeLessThan(0.01);
      expect(Math.abs(p.y - y)).toBeLessThan(0.01);
    }
  });
  it('goes back from the chart to the same latitude and longitude', () => {
    for (const [lat, lon] of REF) {
      const ll = fromChart(toChart({ lat, lon }));
      expect(Math.abs(ll.lat - lat)).toBeLessThan(1e-8);
      expect(Math.abs(ll.lon - lon)).toBeLessThan(1e-8);
    }
  });
  it('writes coordinates as the chart does', () => {
    expect(fmtLatLon({ lat: 46 + 28 / 60 + 48 / 3600, lon: 15 + 41 / 60 + 10 / 3600 })).toBe('46°28′48″ N  015°41′10″ E');
  });
});
