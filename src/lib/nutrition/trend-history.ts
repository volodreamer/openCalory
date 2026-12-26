/**
 * Daily series for the Expenditure and Weight Trend screens, with "holding" days:
 * stretches where there isn't enough fresh data, so the value stays where it was.
 */
import { fillDaily, type DayValue } from './daily-fill';

export interface DailyPoint extends DayValue { holding: boolean }

/** Expenditure updates only with at least this much data in the 7 days ending that day. */
export const HOLD_MIN_FOOD_DAYS = 3;
export const HOLD_MIN_WEIGH_INS = 1;

const dayNum = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};

function countInWindow(sortedDays: number[], end: number, len = 7): number {
  let c = 0;
  for (const d of sortedDays) if (d > end - len && d <= end) c++;
  return c;
}

/**
 * One expenditure value per day. A day "holds" (keeps yesterday's value) when the 7 days ending
 * on it have fewer than 3 food-logged days or no weigh-in.
 */
export function expenditureDaily(
  estimates: DayValue[],
  foodDays: string[],
  weighInDays: string[],
  until: string,
): DailyPoint[] {
  const filled = fillDaily(estimates, until);
  const food = foodDays.map(dayNum).sort((a, b) => a - b);
  const weigh = weighInDays.map(dayNum).sort((a, b) => a - b);
  const out: DailyPoint[] = [];
  for (const p of filled) {
    const n = dayNum(p.date);
    const holding = countInWindow(food, n) < HOLD_MIN_FOOD_DAYS || countInWindow(weigh, n) < HOLD_MIN_WEIGH_INS;
    const prev = out[out.length - 1];
    out.push({ date: p.date, value: holding && prev ? prev.value : p.value, holding });
  }
  return out;
}

/** One trend value per day; days after the latest weigh-in hold at its value. */
export function weightDaily(trend: DayValue[], until: string): DailyPoint[] {
  if (trend.length === 0) return [];
  const last = trend.reduce((a, b) => (b.date > a.date ? b : a)).date;
  return fillDaily(trend, until).map((p) => ({ ...p, holding: p.date > last }));
}

/**
 * Day-to-day noise around the trend: 1.5 standard deviations of (scale − trend) over the
 * previous `lookback` weigh-ins, never under `floor`.
 */
export function noiseHalfWidths(
  weighIns: Array<{ date: string; scale: number; trend: number }>,
  dates: string[],
  lookback = 14,
  floor = 0.3,
): Map<string, number> {
  const sorted = [...weighIns].sort((a, b) => (a.date < b.date ? -1 : 1));
  const out = new Map<string, number>();
  let j = 0;
  const seen: number[] = [];
  for (const date of [...dates].sort()) {
    while (j < sorted.length && sorted[j].date <= date) { seen.push(sorted[j].scale - sorted[j].trend); j++; }
    const win = seen.slice(-lookback);
    if (win.length === 0) { out.set(date, floor); continue; }
    const mean = win.reduce((a, b) => a + b, 0) / win.length;
    const sd = Math.sqrt(win.reduce((a, b) => a + (b - mean) ** 2, 0) / win.length);
    out.set(date, Math.max(floor, sd * 1.5));
  }
  return out;
}

/** Change from the previous day, for the history lists. */
export function withDayChange<T extends DayValue>(points: T[]): Array<T & { change: number | null }> {
  return points.map((p, i) => ({ ...p, change: i === 0 ? null : p.value - points[i - 1].value }));
}
