import { describe, expect, it } from 'vitest';
import { axisBounds, groupSeries, likelyBand, recentChanges } from '../expenditure-view';

const days = (start: string, values: number[]) => {
  const [y, m, d] = start.split('-').map(Number);
  return values.map((value, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    return { date: dt.toISOString().slice(0, 10), value };
  });
};

describe('expenditure view', () => {
  it('groups days into Monday-based weeks and calendar months', () => {
    // Mon 30 Nov 2026 .. Sun 13 Dec 2026
    const pts = days('2026-11-30', [1800, 1800, 1800, 1800, 1800, 1800, 1800, 1900, 1900, 1900, 1900, 1900, 1900, 1900]);
    expect(groupSeries(pts, 'W')).toEqual([{ date: '2026-11-30', value: 1800 }, { date: '2026-12-07', value: 1900 }]);
    expect(groupSeries(pts, 'M').map((p) => p.date)).toEqual(['2026-11-01', '2026-12-01']);
    expect(groupSeries(pts, 'D')).toBe(pts);
  });

  it('band is at least the floor and widens when the estimate moves', () => {
    const flat = likelyBand(days('2026-12-01', [1850, 1850, 1850]));
    expect(flat[2].high - flat[2].low).toBe(50);
    const moving = likelyBand(days('2026-12-01', [1700, 1850, 2000]));
    expect(moving[2].high - moving[2].low).toBeGreaterThan(50);
  });

  it('recent changes compare the latest estimate with N days before', () => {
    const pts = days('2026-11-20', Array.from({ length: 31 }, (_, i) => 1900 - i * 2));
    const c = recentChanges(pts);
    expect(c.map((x) => x.delta)).toEqual([-6, -14, -28, -60, null]);
    expect(c[1].series).toHaveLength(8);
    expect(c[0].direction).toBe('down');
    const steady = recentChanges(days('2026-12-01', [1841, 1842, 1841, 1840]));
    expect(steady[0]).toMatchObject({ days: 3, delta: -1, direction: 'none' });
    expect(steady[1].delta).toBeNull();
  });

  it('fit mode hugs the data; wide mode keeps small moves in proportion', () => {
    const band = likelyBand(days('2026-12-01', [1850, 1845, 1840]));
    const [flo, fhi] = axisBounds(band, true);
    const [wlo, whi] = axisBounds(band, false);
    expect(fhi - flo).toBeLessThan(whi - wlo);
    expect(whi - wlo).toBeGreaterThanOrEqual(300);
  });
});
