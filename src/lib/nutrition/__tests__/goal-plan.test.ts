import { describe, expect, it } from 'vitest';
import {
  MIN_DAILY_CALORIES,
  checkInCountdown,
  currentGoalAsHistory,
  previousGoal,
  reopenPreviousGoal,
  applyGoalPlanToGoals,
  buildGoalPlan,
  directionFor,
  projectGoalPath,
  resolveExpenditure,
} from '@/lib/nutrition/goal-plan';
import { UserGoalsSchema } from '@/lib/db/backup';
import type { UserGoals } from '@/types/nutrition';

const goals: UserGoals = {
  id: 'active', dailyCalories: 1800, proteinG: 150, carbsG: 170, fatG: 55, fiberG: 25,
  micronutrientTargets: {}, updatedAt: 1,
};

describe('goal planner', () => {
  it('works out direction with a small maintenance band', () => {
    expect(directionFor(80, 79.8)).toBe('maintain');
    expect(directionFor(80, 75)).toBe('lose');
    expect(directionFor(80, 85)).toBe('gain');
  });

  it('turns a weekly % rate into calories and a target date', () => {
    const plan = buildGoalPlan({ currentKg: 80, goalKg: 76, ratePct: 0.5, expenditure: 2400, today: '2026-12-09' });
    expect(plan.kgPerWeek).toBeCloseTo(-0.4);
    expect(plan.deltaKcal).toBe(-440);
    expect(plan.dailyCalories).toBe(1960);
    expect(plan.weeks).toBeCloseTo(10);
    expect(plan.targetDate).toBe('2027-02-17');
    const path = projectGoalPath(plan, '2026-12-09');
    expect(path[0]).toEqual({ date: '2026-12-09', kg: 80 });
    expect(path.at(-1)).toEqual({ date: '2027-02-17', kg: 76 });
  });

  it('never sets calories below the minimum and says so', () => {
    const plan = buildGoalPlan({ currentKg: 60, goalKg: 50, ratePct: 1, expenditure: 1600, today: '2026-12-09' });
    expect(plan.dailyCalories).toBe(MIN_DAILY_CALORIES);
    expect(plan.flooredAtMinimum).toBe(true);
  });

  it('maintenance keeps calories at expenditure with no date', () => {
    const plan = buildGoalPlan({ currentKg: 80, goalKg: 80.2, ratePct: 0.5, expenditure: 2300, today: '2026-12-09' });
    expect(plan).toMatchObject({ direction: 'maintain', deltaKcal: 0, dailyCalories: 2300, targetDate: null });
  });

  it('prefers measured expenditure, then the profile estimate, then current targets', () => {
    expect(resolveExpenditure({ observedTdee: 2210.4, mifflinEstimate: 2000 }, goals)).toEqual({ kcal: 2210, source: 'observed' });
    expect(resolveExpenditure({ observedTdee: null, mifflinEstimate: 2000 }, goals)).toEqual({ kcal: 2000, source: 'estimated' });
    expect(resolveExpenditure({ observedTdee: null, mifflinEstimate: null }, { ...goals, goalDeltaKcal: -300 })).toEqual({ kcal: 2100, source: 'targets' });
  });

  it('saves the goal and rebalances macros, and the server keeps the new fields', () => {
    const plan = buildGoalPlan({ currentKg: 80, goalKg: 76, ratePct: 0.5, expenditure: 2400, today: '2026-12-09' });
    const next = applyGoalPlanToGoals(goals, plan, 5);
    expect(next).toMatchObject({ dailyCalories: 1960, proteinG: 150, goalDeltaKcal: -440, goalWeightKg: 76, goalRatePctPerWeek: 0.5, goalSetAt: 5, updatedAt: 5 });
    expect(next.proteinG * 4 + next.fatG * 9 + next.carbsG * 4).toBeGreaterThan(1940);
    expect(UserGoalsSchema.parse(next)).toMatchObject({ goalWeightKg: 76, goalRatePctPerWeek: 0.5 });
  });

  it('shifts every day of a weekly schedule by the same amount', () => {
    const row = { calories: 1800, proteinG: 150, carbsG: 170, fatG: 55, fiberG: 25 };
    const cycling: UserGoals = {
      ...goals, weeklyCyclingEnabled: true,
      weeklySchedule: { mon: row, tue: row, wed: row, thu: row, fri: row, sat: { ...row, calories: 2200 }, sun: { ...row, calories: 2200 } },
    };
    const plan = buildGoalPlan({ currentKg: 80, goalKg: 76, ratePct: 0.5, expenditure: 2400, today: '2026-12-09' });
    const next = applyGoalPlanToGoals(cycling, plan, 5);
    expect(next.weeklySchedule!.sat.calories - next.weeklySchedule!.mon.calories).toBe(400);
    expect(Math.abs(next.dailyCalories - 1960)).toBeLessThanOrEqual(5);
  });

  it('keeps a goal history and restarts the check-in week', () => {
    const first = applyGoalPlanToGoals(goals, buildGoalPlan({ currentKg: 80, goalKg: 76, ratePct: 0.5, expenditure: 2400, today: '2026-12-09' }), 1000);
    expect(first.lastCheckInAt).toBe(1000);
    expect(first.goalHistory).toEqual([{ startedAt: 1000, startKg: 80, goalKg: 76, ratePct: 0.5, direction: 'lose' }]);
    const later = 1000 + 11 * 86_400_000;
    const second = applyGoalPlanToGoals(first, buildGoalPlan({ currentKg: 78.04, goalKg: 75, ratePct: 0.25, expenditure: 2300, today: '2026-12-20' }), later);
    expect(second.goalHistory).toEqual([
      { startedAt: 1000, endedAt: later, startKg: 80, endKg: 78, goalKg: 76, ratePct: 0.5, direction: 'lose' },
      { startedAt: later, startKg: 78, goalKg: 75, ratePct: 0.25, direction: 'lose' },
    ]);
    // Changing it again the same day replaces the new goal instead of adding to history.
    const third = applyGoalPlanToGoals(second, buildGoalPlan({ currentKg: 78, goalKg: 74, ratePct: 0.5, expenditure: 2300, today: '2026-12-20' }), later + 60_000);
    expect(third.goalHistory).toHaveLength(2);
    expect(third.goalHistory![1]).toMatchObject({ goalKg: 74, ratePct: 0.5 });
    expect(UserGoalsSchema.parse(second).goalHistory).toHaveLength(2);
  });

  it('turns a goal saved before history existed into an open entry', () => {
    expect(currentGoalAsHistory({ goalWeightKg: 75, goalRatePctPerWeek: 0.5, goalSetAt: 7 }, 79.34)).toEqual([
      { startedAt: 7, startKg: 79.3, goalKg: 75, ratePct: 0.5, direction: 'lose' },
    ]);
    expect(currentGoalAsHistory({})).toEqual([]);
  });

  it('counts down to the next check-in day (Monday unless changed)', () => {
    const wed = new Date(2026, 11, 9, 17, 30).getTime();
    const doneMonday = new Date(2026, 11, 7, 9, 0).getTime();
    const c = checkInCountdown({ lastCheckInAt: doneMonday }, wed);
    expect(c).toMatchObject({ daysLeft: 5, due: false });
    expect(c.dayProgress).toBeCloseTo(2 / 7);
    expect(c.progress).toBeGreaterThan(c.dayProgress);
    // A goal set today (Wednesday) still counts to Monday.
    expect(checkInCountdown({ lastCheckInAt: wed - 60_000 }, wed).daysLeft).toBe(5);
    // Missed Monday's check-in: ready.
    expect(checkInCountdown({ lastCheckInAt: new Date(2026, 10, 30, 9, 0).getTime() }, wed)).toMatchObject({ due: true });
    // Check-in day Friday.
    expect(checkInCountdown({ lastCheckInAt: doneMonday, checkInWeekday: 5 }, new Date(2026, 11, 3, 10, 0).getTime() + 7 * 86_400_000).daysLeft).toBe(1);
  });

  it('edits the open goal in place and can reopen the previous one', () => {
    const day = 86_400_000;
    const g1 = applyGoalPlanToGoals(goals, buildGoalPlan({ currentKg: 85, goalKg: 80, ratePct: 0.5, expenditure: 2400, today: '2026-11-01' }), 1000);
    const g2 = applyGoalPlanToGoals(g1, buildGoalPlan({ currentKg: 80, goalKg: 77, ratePct: 0.5, expenditure: 2300, today: '2026-11-20' }), 1000 + 20 * day);
    const edited = applyGoalPlanToGoals(g2, buildGoalPlan({ currentKg: 79.3, goalKg: 76, ratePct: 0.25, expenditure: 2300, today: '2026-12-09' }), 1000 + 40 * day, { mode: 'edit' });
    expect(edited.goalHistory).toHaveLength(2);
    expect(edited.goalHistory![1]).toEqual({ startedAt: 1000 + 20 * day, startKg: 80, goalKg: 76, ratePct: 0.25, direction: 'lose' });
    expect(edited.goalSetAt).toBe(1000 + 20 * day);
    expect(previousGoal(edited.goalHistory!)).toMatchObject({ goalKg: 80 });

    const reopened = reopenPreviousGoal(edited, 79.3, 2300, '2026-12-09', 1000 + 41 * day)!;
    expect(reopened.goalHistory).toEqual([{ startedAt: 1000, startKg: 85, goalKg: 80, ratePct: 0.5, direction: 'lose' }]);
    expect(reopened.goalWeightKg).toBe(80);
    expect(reopened.goalSetAt).toBe(1000);
    expect(reopenPreviousGoal(reopened, 79.3, 2300, '2026-12-09', 0)).toBeNull();
  });
});
