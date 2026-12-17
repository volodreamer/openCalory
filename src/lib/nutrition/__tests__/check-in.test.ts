import { describe, expect, it } from 'vitest';
import { applyDayReview, buildCheckInReview, reviewDates } from '../check-in';
import { computeAdaptiveTdee } from '../adaptive-tdee';
import type { FoodLogEntry, UserGoals, WeightLogEntry } from '@/types/nutrition';

const goals: UserGoals = {
  id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 70, fiberG: 30,
  micronutrientTargets: {}, mealSlots: [], targetMode: 'custom', updatedAt: 0,
};
const food = (date: string, calories: number): FoodLogEntry =>
  ({ id: `${date}-${calories}`, date, nutritionSnapshot: { calories, protein: 0, carbs: 0, fat: 0, fiber: 0 } }) as unknown as FoodLogEntry;
// Thursday 17 Dec 2026, midday
const NOW = new Date(2026, 11, 17, 12).getTime();

describe('check-in review', () => {
  it('reviews the 7 days before today', () => {
    expect(reviewDates(NOW)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']);
  });

  it('finds a logging break and low days, defaulting very low days to partial', () => {
    const logs = [food('2026-12-10', 1900), food('2026-12-13', 1200), food('2026-12-14', 500), food('2026-12-15', 2100), food('2026-12-16', 1950)];
    const r = buildCheckInReview(goals, logs, NOW);
    expect(r.breakDays).toEqual(['2026-12-11', '2026-12-12']);
    expect(r.partialCandidates.map((d) => [d.date, d.status])).toEqual([
      ['2026-12-13', 'complete'],
      ['2026-12-14', 'partial'],
    ]);
  });

  it('a single empty day is not a break', () => {
    const logs = reviewDates(NOW).filter((d) => d !== '2026-12-12').map((d) => food(d, 2000));
    expect(buildCheckInReview(goals, logs, NOW).breakDays).toEqual([]);
  });

  it('saved answers flip a day between the two lists', () => {
    const g1 = applyDayReview(goals, { '2026-12-13': 'partial', '2026-12-14': 'complete' });
    expect(g1.tdeeExcludedDays).toEqual(['2026-12-13']);
    expect(g1.tdeeCompleteDays).toEqual(['2026-12-14']);
    const g2 = applyDayReview(g1, { '2026-12-13': 'complete' });
    expect(g2.tdeeExcludedDays).toEqual([]);
    expect(g2.tdeeCompleteDays).toEqual(['2026-12-13', '2026-12-14']);
  });
});

describe('expenditure respects the review', () => {
  const days = Array.from({ length: 21 }, (_, i) => {
    const d = new Date(2026, 10, 26 + i, 12);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const weights: WeightLogEntry[] = days.filter((_, i) => i % 2 === 0).map((date, i) =>
    ({ id: `w${i}`, date, weightKg: 80, createdAt: i }) as unknown as WeightLogEntry);
  const logs = days.map((d, i) => food(d, i === 20 ? 700 : 2000));
  const today = days[20];

  it('partial days are left out, complete days count even when low', () => {
    const base = computeAdaptiveTdee({ weights, foodLogs: logs, goals, today });
    // 700 kcal is under 40% of target: already left out by default
    expect(base.loggedFoodDays).toBe(20);
    const confirmed = computeAdaptiveTdee({ weights, foodLogs: logs, goals: { ...goals, tdeeCompleteDays: [today] }, today });
    expect(confirmed.loggedFoodDays).toBe(21);
    const excluded = computeAdaptiveTdee({ weights, foodLogs: logs, goals: { ...goals, tdeeExcludedDays: [days[5], days[6]] }, today });
    expect(excluded.loggedFoodDays).toBe(18);
  });
});
