/** Every typed AFM table cell equals the AFM page (tools/afm_rev3_tables.json, extracted from the PDF text layer). */
import { describe, expect, it } from 'vitest';
import afm from '../../tools/afm_rev3_tables.json';
import { takeoffTables } from '@/data/performance/takeoffDistance';
import { landingLdgTables } from '@/data/performance/landingDistance';
import { cruiseClimbRocTables } from '@/data/performance/cruiseClimbRoc';
import { cruisePerformanceTable } from '@/data/performance/cruisePerformance';

type Ref = Record<string, (number[] | number | null)[][]>;

describe('typed tables equal the AFM (Rev. 3)', () => {
  it('take-off distance, 4 weights, every cell', () => {
    for (const t of takeoffTables) expect(t.rows).toEqual((afm.takeoff as unknown as Ref)[t.weight]);
  });
  it('landing distance flaps LDG, 4 weights, every cell', () => {
    for (const t of landingLdgTables) expect(t.rows).toEqual((afm.landing as unknown as Ref)[t.weight]);
  });
  it('cruise climb rate of climb, 4 weights, every cell', () => {
    for (const t of cruiseClimbRocTables) expect(t.rows).toEqual((afm.climb as unknown as Ref)[t.weight]);
  });
  it('cruise performance, every PA × ISA column × power row', () => {
    const devs = [-10, 0, 10, 20, 30] as const;
    const pw = [92, 75, 60, 45] as const;
    cruisePerformanceTable.rows.forEach((row, i) => {
      devs.forEach((d, ci) => pw.forEach((p, ri) => {
        const a = afm.cruise[i * 4 + ri].slice(ci * 3, ci * 3 + 3);
        expect([row.data[d][p].pwr, row.data[d][p].ff, row.data[d][p].tas]).toEqual(a);
      }));
    });
  });
});
