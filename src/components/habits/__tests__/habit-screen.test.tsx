import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { getTodayIsoDate } from '@/stores/logger-store';
import { HabitScreen, DAY_ENTRY_PREFIX, habitStreak, monthGrid } from '../habit-screen';

describe('habit helpers', () => {
  it('counts the streak ending today, or yesterday when today is not tracked yet', () => {
    const t = new Set(['2026-12-23', '2026-12-24', '2026-12-25']);
    expect(habitStreak(t, '2026-12-25')).toBe(3);
    expect(habitStreak(t, '2026-12-26')).toBe(3);
    expect(habitStreak(t, '2026-12-27')).toBe(0);
  });

  it('builds a Monday-first 6-week month grid', () => {
    const g = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(g).toHaveLength(42);
    expect(g[0]).toEqual({ iso: '2026-11-30', inMonth: false });
    expect(g[1]).toEqual({ iso: '2026-12-01', inMonth: true });
    expect(g.filter((d) => d.inMonth)).toHaveLength(31);
  });
});

describe('habit screens', () => {
  beforeEach(async () => {
    await db.foodLogs.clear();
    await db.weightLogs.clear();
    await db.userGoals.put({
      id: 'active', dailyCalories: 1500, proteinG: 150, carbsG: 120, fatG: 45, fiberG: 25,
      micronutrientTargets: {}, mealSlots: [], targetMode: 'custom', updatedAt: 1,
    });
  });

  it('weigh-in: tapping today saves a weight', async () => {
    render(<HabitScreen kind="weigh-in" />);
    const today = getTodayIsoDate();
    const btn = await screen.findAllByRole('button', { name: /not tracked/i });
    const todayBtn = btn.find((b) => b.textContent?.startsWith(String(Number(today.slice(8)))) && !(b as HTMLButtonElement).disabled)!;
    fireEvent.click(todayBtn);
    fireEvent.change(screen.getByLabelText('Weight'), { target: { value: '77.6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const w = await db.weightLogs.where('date').equals(today).toArray();
      expect(w).toHaveLength(1);
      expect(w[0].weightKg).toBeCloseTo(77.6);
    });
    await waitFor(() => expect(screen.getByTestId('habit-today')).toHaveTextContent('77.6'));
  });

  it('food: a hand-entered total becomes one editable entry; fasting and incomplete are saved on goals', async () => {
    render(<HabitScreen kind="food" />);
    const today = getTodayIsoDate();
    const btns = await screen.findAllByRole('button', { name: /not tracked/i });
    fireEvent.click(btns.find((b) => b.textContent?.startsWith(String(Number(today.slice(8)))) && !(b as HTMLButtonElement).disabled)!);
    fireEvent.change(screen.getByLabelText('Energy'), { target: { value: '1450' } });
    fireEvent.change(screen.getByLabelText('Protein'), { target: { value: '140' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Not fully logged' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const logs = await db.foodLogs.where('date').equals(today).toArray();
      expect(logs).toHaveLength(1);
      expect(logs[0].foodId.startsWith(DAY_ENTRY_PREFIX)).toBe(true);
      expect(logs[0].nutritionSnapshot.calories).toBe(1450);
      const g = await db.userGoals.get('active');
      expect(g?.tdeeExcludedDays).toContain(today);
    });
    expect(screen.getByTestId('habit-streak')).toHaveTextContent('1');
  });
});
