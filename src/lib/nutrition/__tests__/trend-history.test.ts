import { describe, expect, it } from 'vitest';
import { expenditureDaily, noiseHalfWidths, weightDaily, withDayChange } from '../trend-history';

describe('trend history', () => {
  it('expenditure holds when a 7-day stretch lacks food days or a weigh-in', () => {
    const est = [{ date: '2026-12-14', value: 1850 }, { date: '2026-12-21', value: 1780 }];
    const food = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'];
    const weigh = ['2026-12-14', '2026-12-21'];
    const out = expenditureDaily(est, food, weigh, '2026-12-30');
    const byDate = new Map(out.map((p) => [p.date, p]));
    expect(byDate.get('2026-12-21')).toMatchObject({ value: 1780, holding: false });
    // No weigh-in in the 7 days ending Dec 29 -> holding at the last value
    expect(byDate.get('2026-12-29')).toMatchObject({ value: 1780, holding: true });
    // Only Dec 15 and 16 logged in the week ending Dec 16, plus Dec 14 weigh-in -> fewer than 3 food days
    expect(byDate.get('2026-12-16')?.holding).toBe(true);
    expect(byDate.get('2026-12-16')?.value).toBe(1850);
  });

  it('weight trend holds after the latest weigh-in', () => {
    const out = weightDaily([{ date: '2026-12-21', value: 78 }, { date: '2026-12-23', value: 77.8 }], '2026-12-26');
    expect(out.map((p) => p.holding)).toEqual([false, false, false, true, true, true]);
    expect(out.at(-1)?.value).toBe(77.8);
  });

  it('noise band follows scale scatter, with a floor', () => {
    const w = [
      { date: '2026-12-01', scale: 79.4, trend: 79 },
      { date: '2026-12-02', scale: 78.6, trend: 79 },
    ];
    const m = noiseHalfWidths(w, ['2026-11-30', '2026-12-02']);
    expect(m.get('2026-11-30')).toBe(0.3);
    expect(m.get('2026-12-02')!).toBeCloseTo(0.6, 5);
  });

  it('adds the change from the previous day', () => {
    expect(withDayChange([{ date: 'a', value: 1 }, { date: 'b', value: 3 }]).map((p) => p.change)).toEqual([null, 2]);
  });
});
