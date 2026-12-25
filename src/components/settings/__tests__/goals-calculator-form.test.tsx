import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { GoalsCalculatorForm } from '../goals-calculator-form';
import {
  DEFAULT_RDA_MICROS,
  computeWeeklyScheduleAverage,
} from '@/lib/nutrition/goals';

describe('GoalsCalculatorForm', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('shows targets read-only with a link to Strategy, and no calculator or goal rate controls', async () => {
    await db.userGoals.put({
      id: 'active', dailyCalories: 1480, proteinG: 159, carbsG: 119, fatG: 41, fiberG: 21,
      micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], targetMode: 'custom',
      goalDeltaKcal: -445, updatedAt: 1, lastCheckInAt: 1,
    });
    render(<GoalsCalculatorForm />);
    await waitFor(() => expect(screen.getByTestId('active-targets-calories')).toHaveTextContent('1,480 kcal'));
    expect(screen.getByRole('link', { name: 'Strategy' })).toHaveAttribute('href', '/goal');
    expect(screen.queryByText(/Redo Guided Setup/i)).toBeNull();
    expect(screen.queryByText(/Mifflin/i)).toBeNull();
    expect(screen.queryByLabelText(/Goal Rate/i)).toBeNull();
    expect(screen.queryByLabelText(/biological sex/i)).toBeNull();
    expect(screen.queryByRole('tab', { name: /calculator/i })).toBeNull();
  });

  it('saving keeps the calorie targets, goal rate and profile that Strategy set', async () => {
    const profile = { sex: 'male' as const, age: 35, weightKg: 79, heightCm: 180, activityMultiplier: 1.4, goalDeltaKcal: -445, proteinPerKg: 2 };
    await db.userGoals.put({
      id: 'active', dailyCalories: 1480, proteinG: 159, carbsG: 119, fatG: 41, fiberG: 21,
      micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], targetMode: 'custom',
      goalDeltaKcal: -445, profile, updatedAt: 1, lastCheckInAt: 1,
    });
    render(<GoalsCalculatorForm />);
    await waitFor(() => expect(screen.getByTestId('active-targets-calories')).toHaveTextContent('1,480 kcal'));
    fireEvent.click(screen.getByRole('button', { name: /imperial/i }));
    fireEvent.click(screen.getByRole('button', { name: /save nutrition goals/i }));
    await waitFor(async () => {
      const g = await db.userGoals.get('active');
      expect(g?.unitSystem).toBe('imperial');
      expect(g?.dailyCalories).toBe(1480);
      expect(g?.proteinG).toBe(159);
      expect(g?.goalDeltaKcal).toBe(-445);
      expect(g?.targetMode).toBe('custom');
      expect(g?.profile).toEqual(profile);
    });
  });

  it('preserves coached targets when toggling weight unit and saving preferences', async () => {
    const coachedAt = Date.now() - 86_400_000;
    await db.userGoals.put({
      id: 'active',
      dailyCalories: 2350,
      proteinG: 175,
      carbsG: 255,
      fatG: 70,
      fiberG: 33,
      micronutrientTargets: { ...DEFAULT_RDA_MICROS },
      mealSlots: [],
      targetMode: 'calculator',
      goalDeltaKcal: -250,
      weightUnit: 'kg',
      lastCheckInAt: coachedAt,
      profile: {
        sex: 'male',
        age: 30,
        weightKg: 75,
        heightCm: 175,
        activityMultiplier: 1.55,
        goalDeltaKcal: -250,
        proteinPerKg: 2.0,
      },
      updatedAt: Date.now(),
    });

    render(<GoalsCalculatorForm />);

    await waitFor(() => {
      expect(screen.getByText(/coached/i)).toBeInTheDocument();
      expect(screen.getByText(/2,350 kcal/i)).toBeInTheDocument();
    });

    // Toggle Unit System to Imperial (lb / ft·in)
    fireEvent.click(screen.getByRole('button', { name: /imperial/i }));

    // Save preferences without clicking Recalculate
    fireEvent.click(screen.getByRole('button', { name: /save nutrition goals/i }));

    await waitFor(async () => {
      const saved = await db.userGoals.get('active');
      expect(saved?.weightUnit).toBe('lb');
      expect(saved?.unitSystem).toBe('imperial');
      expect(saved?.dailyCalories).toBe(2350);
      expect(saved?.proteinG).toBe(175);
      expect(saved?.carbsG).toBe(255);
      expect(saved?.fatG).toBe(70);
      expect(saved?.fiberG).toBe(33);
      expect(saved?.lastCheckInAt).toBe(coachedAt);
      expect(saved?.targetMode).toBe('calculator');
    });
  });

  it('resets custom micronutrient and extended targets back to Adult RDA defaults', async () => {
    await db.userGoals.put({
      id: 'active',
      dailyCalories: 2100,
      proteinG: 160,
      carbsG: 210,
      fatG: 65,
      fiberG: 30,
      micronutrientTargets: {
        ...DEFAULT_RDA_MICROS,
        sodiumMg: 1500,
        caffeineMg: 150,
      },
      mealSlots: [],
      updatedAt: Date.now(),
    });

    render(<GoalsCalculatorForm />);

    fireEvent.click(screen.getByRole('button', { name: /custom micronutrient targets/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/sodium \(mg\)/i)).toHaveValue(1500);
      expect(screen.getByLabelText(/caffeine \(mg\)/i)).toHaveValue(150);
    });

    fireEvent.click(screen.getByRole('button', { name: /reset to adult rda defaults/i }));

    expect(screen.getByLabelText(/sodium \(mg\)/i)).toHaveValue(2300);
    expect(screen.getByLabelText(/caffeine \(mg\)/i)).toHaveValue(400);
  });

  it('syncs weekly cycling average to Active Daily Targets and saved top-level dailyCalories when toggling and editing weekday rows', async () => {
    await db.userGoals.put({
      id: 'active',
      dailyCalories: 2350,
      proteinG: 175,
      carbsG: 255,
      fatG: 70,
      fiberG: 33,
      micronutrientTargets: { ...DEFAULT_RDA_MICROS },
      mealSlots: [],
      targetMode: 'custom',
      goalDeltaKcal: 0,
      weightUnit: 'kg',
      updatedAt: Date.now(),
    });

    render(<GoalsCalculatorForm />);

    await waitFor(() => {
      expect(screen.getByTestId('active-targets-calories')).toHaveTextContent(/2,350 kcal/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /weekly calorie cycling/i }));
    fireEvent.click(screen.getByLabelText(/enable weekly calorie cycling/i));

    // Initializes from active 2350 kcal (not 2000 kcal placeholder) even when hasSavedGoals is true
    expect(screen.getByLabelText(/mon calories/i)).toHaveValue(2350);

    // Edit Mon to 2700 -> 7-day average becomes (2350 * 6 + 2700) / 7 = 2400 kcal
    fireEvent.change(screen.getByLabelText(/mon calories/i), { target: { value: '2700' } });

    await waitFor(() => {
      expect(screen.getByTestId('active-targets-calories')).toHaveTextContent(/2,400 kcal/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /save nutrition goals/i }));

    await waitFor(async () => {
      const saved = await db.userGoals.get('active');
      const expectedAvg = computeWeeklyScheduleAverage(saved!.weeklySchedule!);
      expect(expectedAvg.calories).toBe(2400);
      expect(saved?.dailyCalories).toBe(2400);
      expect(saved?.proteinG).toBe(expectedAvg.proteinG);
      expect(saved?.carbsG).toBe(expectedAvg.carbsG);
      expect(saved?.fatG).toBe(expectedAvg.fatG);
      expect(saved?.fiberG).toBe(expectedAvg.fiberG);
    });
  });

});
