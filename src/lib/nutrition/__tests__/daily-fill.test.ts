import { describe, expect, it } from 'vitest';
import { fillDaily } from '../daily-fill';

describe('fillDaily', () => {
  it('draws a straight line between weigh-in days and holds after the last one', () => {
    const out = fillDaily([{ date: '2026-12-21', value: 78 }, { date: '2026-12-24', value: 77.4 }], '2026-12-26');
    expect(out.map((p) => p.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
    expect(out.map((p) => Number(p.value.toFixed(2)))).toEqual([78, 77.8, 77.6, 77.4, 77.4, 77.4]);
  });

  it('keeps real points, sorts input and handles month ends', () => {
    const out = fillDaily([{ date: '2026-12-01', value: 1900 }, { date: '2026-11-29', value: 1800 }]);
    expect(out).toEqual([
      { date: '2026-11-29', value: 1800 },
      { date: '2026-11-30', value: 1850 },
      { date: '2026-12-01', value: 1900 },
    ]);
    expect(fillDaily([])).toEqual([]);
  });
});
