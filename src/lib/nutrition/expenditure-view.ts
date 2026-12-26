/**
 * Shaping the expenditure series for the Expenditure screen: grouping by day, week or month,
 * a "likely range" band, and how much the estimate moved recently.
 */

export interface ExpPoint { date: string; value: number }
export interface BandPoint extends ExpPoint { low: number; high: number }
export type Grouping = 'D' | 'W' | 'M';

const dayNum = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};
const isoOf = (n: number) => {
  const d = new Date(n * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

/** Averages points into weeks (starting Monday) or months, dated by the period's first day. */
export function groupSeries(points: ExpPoint[], grouping: Grouping): ExpPoint[] {
  if (grouping === 'D') return points;
  const buckets = new Map<string, number[]>();
  for (const p of points) {
    let key: string;
    if (grouping === 'M') key = `${p.date.slice(0, 7)}-01`;
    else {
      const n = dayNum(p.date);
      const weekday = (new Date(n * 86_400_000).getUTCDay() + 6) % 7; // Monday = 0
      key = isoOf(n - weekday);
    }
    const b = buckets.get(key) ?? [];
    b.push(p.value);
    buckets.set(key, b);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, vs]) => ({ date, value: vs.reduce((a, b) => a + b, 0) / vs.length }));
}

/**
 * Likely range around each point: how much the estimate has moved over the previous
 * `lookback` points (standard deviation), never narrower than `floor` kcal either side.
 */
export function likelyBand(points: ExpPoint[], lookback = 14, floor = 25): BandPoint[] {
  return points.map((p, i) => {
    const win = points.slice(Math.max(0, i - lookback + 1), i + 1).map((q) => q.value);
    const mean = win.reduce((a, b) => a + b, 0) / win.length;
    const sd = Math.sqrt(win.reduce((a, b) => a + (b - mean) ** 2, 0) / win.length);
    const half = Math.max(floor, Math.round(sd * 1.5));
    return { ...p, low: p.value - half, high: p.value + half };
  });
}

export interface RecentChange {
  days: number;
  delta: number | null;
  direction: 'up' | 'down' | 'none';
  /** The daily values across the span, for a small chart. */
  series: number[];
}

/** Change in the latest value versus `days` days before it (on the full daily series). */
export function recentChanges(points: ExpPoint[], spans = [3, 7, 14, 30, 90], threshold = 5, decimals = 0): RecentChange[] {
  if (points.length === 0) return spans.map((days) => ({ days, delta: null, direction: 'none', series: [] }));
  const last = points[points.length - 1];
  const lastN = dayNum(last.date);
  const f = 10 ** decimals;
  return spans.map((days) => {
    const target = lastN - days;
    let base: ExpPoint | null = null;
    for (const p of points) if (dayNum(p.date) <= target) base = p;
    if (!base) return { days, delta: null, direction: 'none', series: [] };
    const delta = Math.round((last.value - base.value) * f) / f;
    const series = points.filter((p) => dayNum(p.date) >= target).map((p) => p.value);
    return { days, delta, direction: Math.abs(delta) < threshold ? 'none' : delta > 0 ? 'up' : 'down', series };
  });
}

/** Y-axis bounds: tight around the data, or a wider view that keeps small moves in proportion. */
export function axisBounds(band: BandPoint[], fit: boolean, minHalf = 150): [number, number] {
  if (band.length === 0) return [0, 1];
  const lo = Math.min(...band.map((b) => b.low));
  const hi = Math.max(...band.map((b) => b.high));
  if (fit) return [lo, hi];
  const mid = (lo + hi) / 2;
  const half = Math.max((hi - lo) / 2, minHalf, minHalf === 150 ? mid * 0.08 : 0);
  return [mid - half, mid + half];
}
