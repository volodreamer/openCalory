import { resolveGoalsForDate } from '@/lib/nutrition/goals';
import { PARTIAL_DAY_RATIO } from '@/lib/nutrition/adaptive-tdee';
import type { FoodLogEntry, UserGoals } from '@/types/nutrition';

/** A logged day under this share of its target is offered for review as possibly partial. */
export const REVIEW_DAY_RATIO = 0.75;
/** This many days in a row with nothing logged counts as a logging break. */
export const BREAK_MIN_DAYS = 2;
const REVIEW_DAYS = 7;

export interface CheckInDay {
  date: string;
  kcal: number;
  target: number;
  /** What the day is treated as now: counted or left out. */
  status: 'complete' | 'partial';
}

export interface CheckInReview {
  /** The days reviewed: the week before today, oldest first. */
  dates: string[];
  /** Days with nothing logged. */
  emptyDays: string[];
  /** Longest run of empty days, if it counts as a break. */
  breakDays: string[];
  /** Logged days low enough to ask about. */
  partialCandidates: CheckInDay[];
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function reviewDates(now: number, days = REVIEW_DAYS): string[] {
  const out: string[] = [];
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  for (let i = days; i >= 1; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    out.push(iso(x));
  }
  return out;
}

export function buildCheckInReview(goals: UserGoals, foodLogs: FoodLogEntry[], now: number): CheckInReview {
  const dates = reviewDates(now);
  const inRange = new Set(dates);
  const kcal = new Map<string, number>();
  for (const f of foodLogs) {
    const c = f?.nutritionSnapshot?.calories;
    if (!f || !inRange.has(f.date) || typeof c !== 'number' || !Number.isFinite(c)) continue;
    kcal.set(f.date, (kcal.get(f.date) ?? 0) + c);
  }
  const excluded = new Set(goals.tdeeExcludedDays ?? []);
  const complete = new Set(goals.tdeeCompleteDays ?? []);

  const emptyDays = dates.filter((d) => !((kcal.get(d) ?? 0) > 0));
  let run: string[] = [];
  let best: string[] = [];
  for (const d of dates) {
    if (emptyDays.includes(d)) run.push(d);
    else run = [];
    if (run.length > best.length) best = [...run];
  }

  const partialCandidates: CheckInDay[] = [];
  for (const d of dates) {
    const k = kcal.get(d) ?? 0;
    if (k <= 0) continue;
    const target = resolveGoalsForDate(goals, d).dailyCalories;
    if (!(target > 0)) continue;
    const low = k < REVIEW_DAY_RATIO * target;
    if (!low && !excluded.has(d)) continue;
    const status = excluded.has(d)
      ? 'partial'
      : complete.has(d) || k >= PARTIAL_DAY_RATIO * target
        ? 'complete'
        : 'partial';
    partialCandidates.push({ date: d, kcal: k, target, status });
  }

  return { dates, emptyDays, breakDays: best.length >= BREAK_MIN_DAYS ? best : [], partialCandidates };
}

/** Saves the user's answers: partial days are left out, complete days always count. */
export function applyDayReview(goals: UserGoals, answers: Record<string, 'complete' | 'partial'>): UserGoals {
  const excluded = new Set(goals.tdeeExcludedDays ?? []);
  const complete = new Set(goals.tdeeCompleteDays ?? []);
  for (const [date, a] of Object.entries(answers)) {
    if (a === 'partial') { excluded.add(date); complete.delete(date); }
    else { complete.add(date); excluded.delete(date); }
  }
  // Only the recent past matters to the estimate; keep the lists short.
  const keep = (s: Set<string>) => [...s].sort().slice(-120);
  return { ...goals, tdeeExcludedDays: keep(excluded), tdeeCompleteDays: keep(complete) };
}
