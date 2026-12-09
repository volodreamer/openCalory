import { computeWeeklyScheduleAverage, WEEKDAY_KEYS } from '@/lib/nutrition/goals';
import { DEFAULT_CHECK_IN_WEEKDAY, lastCheckInDayStart, rebaseTargets, type AdaptiveTdeeResult } from '@/lib/nutrition/adaptive-tdee';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import type { DailyMacroTargets, GoalHistoryEntry, UserGoals, WeekdayKey } from '@/types/nutrition';

export type GoalDirection = 'lose' | 'maintain' | 'gain';

export interface GoalRateOption { pct: number; label: string }

/** Weekly change as % of body weight, like MacroFactor's goal rates. */
export const LOSS_RATES: GoalRateOption[] = [
  { pct: 0.25, label: 'Gentle' },
  { pct: 0.5, label: 'Moderate' },
  { pct: 0.75, label: 'Fast' },
  { pct: 1, label: 'Very fast' },
];
export const GAIN_RATES: GoalRateOption[] = [
  { pct: 0.1, label: 'Slow' },
  { pct: 0.25, label: 'Moderate' },
  { pct: 0.5, label: 'Fast' },
];

export const KCAL_PER_KG = 7700;
/** Calorie targets never drop below this; the planner says so when it applies. */
export const MIN_DAILY_CALORIES = 1200;
/** Goals within this many kg of the current trend count as maintenance. */
const MAINTAIN_BAND_KG = 0.5;

export function directionFor(currentKg: number, goalKg: number): GoalDirection {
  if (Math.abs(goalKg - currentKg) < MAINTAIN_BAND_KG) return 'maintain';
  return goalKg < currentKg ? 'lose' : 'gain';
}

export type ExpenditureSource = 'observed' | 'estimated' | 'targets';

export function resolveExpenditure(adaptive: Pick<AdaptiveTdeeResult, 'observedTdee' | 'mifflinEstimate'>, goals: Pick<UserGoals, 'dailyCalories' | 'goalDeltaKcal'>): { kcal: number; source: ExpenditureSource } {
  if (adaptive.observedTdee !== null && Number.isFinite(adaptive.observedTdee)) return { kcal: Math.round(adaptive.observedTdee), source: 'observed' };
  if (adaptive.mifflinEstimate !== null && Number.isFinite(adaptive.mifflinEstimate)) return { kcal: Math.round(adaptive.mifflinEstimate), source: 'estimated' };
  return { kcal: Math.round(goals.dailyCalories - (goals.goalDeltaKcal ?? 0)), source: 'targets' };
}

export interface GoalPlan {
  direction: GoalDirection;
  currentKg: number;
  goalKg: number;
  ratePct: number;
  /** Signed: negative when losing. */
  kgPerWeek: number;
  weeks: number | null;
  targetDate: string | null;
  expenditure: number;
  deltaKcal: number;
  dailyCalories: number;
  flooredAtMinimum: boolean;
}

const roundTo10 = (v: number) => Math.round(v / 10) * 10;

export function buildGoalPlan(input: { currentKg: number; goalKg: number; ratePct: number; expenditure: number; today: string }): GoalPlan {
  const { currentKg, goalKg, expenditure, today } = input;
  const direction = directionFor(currentKg, goalKg);
  const ratePct = direction === 'maintain' ? 0 : Math.max(0, input.ratePct);
  const sign = direction === 'lose' ? -1 : direction === 'gain' ? 1 : 0;
  const kgPerWeek = sign * (ratePct / 100) * currentKg;
  const deltaKcal = roundTo10((kgPerWeek * KCAL_PER_KG) / 7);
  const raw = expenditure + deltaKcal;
  const flooredAtMinimum = raw < MIN_DAILY_CALORIES;
  const dailyCalories = roundTo10(Math.max(MIN_DAILY_CALORIES, raw));
  let weeks: number | null = null;
  let targetDate: string | null = null;
  if (direction !== 'maintain' && kgPerWeek !== 0) {
    weeks = Math.abs(goalKg - currentKg) / Math.abs(kgPerWeek);
    targetDate = offsetIsoDate(today, Math.ceil(weeks * 7));
  }
  return { direction, currentKg, goalKg, ratePct, kgPerWeek, weeks, targetDate, expenditure, deltaKcal, dailyCalories, flooredAtMinimum };
}

/** Planned weight path from today to the goal, one point per week. */
export function projectGoalPath(plan: GoalPlan, today: string): Array<{ date: string; kg: number }> {
  if (plan.weeks === null) return [{ date: today, kg: plan.currentKg }, { date: offsetIsoDate(today, 28), kg: plan.currentKg }];
  const totalDays = Math.ceil(plan.weeks * 7);
  const out: Array<{ date: string; kg: number }> = [];
  for (let d = 0; d < totalDays; d += 7) out.push({ date: offsetIsoDate(today, d), kg: plan.currentKg + (plan.kgPerWeek * d) / 7 });
  out.push({ date: offsetIsoDate(today, totalDays), kg: plan.goalKg });
  return out;
}

/** Saves the plan as the active goal and resets calorie targets to match it. */
/** Calorie and macro targets (and goal fields) for a plan, leaving goal history alone. */
function retarget(goals: UserGoals, plan: GoalPlan, now: number, goalSetAt: number): UserGoals {
  const cycling = !!goals.weeklyCyclingEnabled && !!goals.weeklySchedule;
  const avg = cycling ? computeWeeklyScheduleAverage(goals.weeklySchedule!) : null;
  const current: DailyMacroTargets = avg ?? {
    calories: goals.dailyCalories, proteinG: goals.proteinG, carbsG: goals.carbsG, fatG: goals.fatG, fiberG: goals.fiberG,
  };
  const delta = plan.dailyCalories - current.calories;

  let weeklySchedule = goals.weeklySchedule;
  if (goals.weeklySchedule) {
    const next = { ...goals.weeklySchedule } as Record<WeekdayKey, DailyMacroTargets>;
    for (const key of WEEKDAY_KEYS) {
      const row = goals.weeklySchedule[key];
      if (row) next[key] = rebaseTargets(row, delta);
    }
    weeklySchedule = next;
  }

  let top: DailyMacroTargets;
  if (cycling && weeklySchedule) {
    top = computeWeeklyScheduleAverage(weeklySchedule);
  } else {
    const calories = plan.dailyCalories;
    const ratio = current.calories > 0 ? calories / current.calories : 1;
    const proteinG = goals.targetMode !== 'custom' && goals.profile
      ? Math.round(goals.profile.weightKg * goals.profile.proteinPerKg)
      : Math.round(current.proteinG);
    const fatFloor = Math.round((calories * 0.2) / 9);
    const fatG = Math.max(fatFloor, Math.round(current.calories > 0 ? current.fatG * ratio : fatFloor));
    top = {
      calories,
      proteinG,
      carbsG: Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4)),
      fatG,
      fiberG: Math.round((calories / 1000) * 14),
    };
  }

  return {
    ...goals,
    dailyCalories: top.calories,
    proteinG: top.proteinG,
    carbsG: top.carbsG,
    fatG: top.fatG,
    fiberG: top.fiberG,
    ...(weeklySchedule ? { weeklySchedule } : {}),
    goalDeltaKcal: plan.deltaKcal,
    ...(goals.profile ? { profile: { ...goals.profile, goalDeltaKcal: plan.deltaKcal } } : {}),
    goalWeightKg: Math.round(plan.goalKg * 10) / 10,
    goalRatePctPerWeek: plan.ratePct,
    goalSetAt,
    // New targets were just set, so the next weekly check-in is a week from now.
    lastCheckInAt: now,
    updatedAt: now,
  };
}

const r1 = (kg: number) => Math.round(kg * 10) / 10;
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

export type GoalChangeMode = 'new' | 'edit';

/**
 * Saves a plan and resets calorie targets to it.
 * 'new' ends the open goal and starts another (one started earlier today is replaced instead).
 * 'edit' changes the open goal's weight and rate in place, keeping its start.
 */
export function applyGoalPlanToGoals(
  goals: UserGoals,
  plan: GoalPlan,
  now: number,
  opts: { mode?: GoalChangeMode; legacyStartKg?: number } = {},
): UserGoals {
  const mode = opts.mode ?? 'new';
  const base = goals.goalHistory ?? currentGoalAsHistory(goals, opts.legacyStartKg);
  const open = base.find((h) => h.endedAt === undefined);
  let history: GoalHistoryEntry[];
  let setAt = now;
  if (mode === 'edit' && open) {
    setAt = open.startedAt;
    history = base.map((h) => (h === open ? { ...h, goalKg: r1(plan.goalKg), ratePct: plan.ratePct, direction: plan.direction } : h));
  } else {
    history = base
      .filter((h) => h.endedAt !== undefined || !sameDay(h.startedAt, now))
      .map((h) => (h.endedAt === undefined ? { ...h, endedAt: now, endKg: r1(plan.currentKg) } : h));
    history.push({ startedAt: now, startKg: r1(plan.currentKg), goalKg: r1(plan.goalKg), ratePct: plan.ratePct, direction: plan.direction });
  }
  return { ...retarget(goals, plan, now, setAt), goalHistory: history };
}

/** The goal that "Reopen Previous" would bring back, if any. */
export function previousGoal(history: GoalHistoryEntry[]): GoalHistoryEntry | null {
  const open = history.findIndex((h) => h.endedAt === undefined);
  const before = (open === -1 ? history : history.slice(0, open)).filter((h) => h.endedAt !== undefined);
  return before.length ? before[before.length - 1] : null;
}

/** Deletes the open goal and makes the one before it current again, with targets to match. */
export function reopenPreviousGoal(goals: UserGoals, currentKg: number, expenditure: number, today: string, now: number): UserGoals | null {
  const history = goals.goalHistory ?? [];
  const prev = previousGoal(history);
  if (!prev) return null;
  const plan = buildGoalPlan({ currentKg, goalKg: prev.goalKg, ratePct: prev.ratePct, expenditure, today });
  const next = history
    .filter((h) => h.endedAt !== undefined)
    .map((h) => {
      if (h !== prev) return h;
      const reopened = { ...h };
      delete reopened.endedAt;
      delete reopened.endKg;
      return reopened;
    });
  return { ...retarget(goals, plan, now, prev.startedAt), goalHistory: next };
}

/**
 * Goals set before history was kept: treat the saved goal as one open entry.
 * Its start weight is unknown, so the goal weight stands in until it ends.
 */
export function currentGoalAsHistory(goals: Pick<UserGoals, 'goalWeightKg' | 'goalRatePctPerWeek' | 'goalSetAt' | 'goalHistory'>, startKg?: number): GoalHistoryEntry[] {
  if (goals.goalWeightKg === undefined || goals.goalSetAt === undefined) return [];
  const s = startKg ?? goals.goalWeightKg;
  return [{
    startedAt: goals.goalSetAt,
    startKg: Math.round(s * 10) / 10,
    goalKg: goals.goalWeightKg,
    ratePct: goals.goalRatePctPerWeek ?? 0,
    direction: directionFor(s, goals.goalWeightKg),
  }];
}

/**
 * Countdown to the next weekly check-in, which falls on a fixed weekday (Monday by default).
 * progress: how far through the week we are (outer ring); dayProgress: whole days only (inner ring).
 * due: a check-in day has passed since the last check-in and it hasn't been done yet.
 */
export function checkInCountdown(
  goals: Pick<UserGoals, 'lastCheckInAt' | 'lastCheckInDismissedAt' | 'checkInWeekday'>,
  now: number,
): { daysLeft: number; progress: number; dayProgress: number; due: boolean } {
  const weekday = goals.checkInWeekday ?? DEFAULT_CHECK_IN_WEEKDAY;
  const start = lastCheckInDayStart(now, weekday);
  const lastTouch = Math.max(goals.lastCheckInAt ?? 0, goals.lastCheckInDismissedAt ?? 0);
  if (lastTouch > 0 && lastTouch < start) return { daysLeft: 0, progress: 1, dayProgress: 1, due: true };
  const elapsed = now - start;
  const todayDow = new Date(now).getDay();
  const daysLeft = ((weekday - todayDow + 7) % 7) || 7;
  return {
    daysLeft,
    progress: Math.min(1, elapsed / (7 * 86_400_000)),
    dayProgress: Math.floor(elapsed / 86_400_000) / 7,
    due: false,
  };
}

/** Name for a pace, as shown above the goal rate slider. */
export function rateLabel(direction: 'lose' | 'gain', pct: number): string {
  if (direction === 'lose') {
    if (pct < 0.35) return 'Conservative';
    if (pct <= 0.65) return 'Standard (Recommended)';
    if (pct <= 1) return 'Aggressive';
    return 'Very Aggressive';
  }
  if (pct < 0.15) return 'Conservative';
  if (pct <= 0.3) return 'Standard (Recommended)';
  if (pct <= 0.5) return 'Aggressive';
  return 'Very Aggressive';
}
