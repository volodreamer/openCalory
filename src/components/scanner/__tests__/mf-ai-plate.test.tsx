import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useLoggerStore } from '@/stores/logger-store';
import { db } from '@/lib/db/opencalory-db';
import { AiMealScannerSheet } from '../ai-meal-scanner-sheet';

const PLATE = {
  dishes: [{ name: 'Philadelphia Salmon Roll', quantity: 4, unit: 'pieces' }],
  items: [
    { name: 'White Rice, Cooked', grams: 80, dish: 0, amount: 0.5, unit: 'cup', per100g: { calories: 130, protein: 2.7, carbs: 28.6, fat: 0.3, fiber: 0.4 } },
    { name: 'Salmon, Raw', grams: 30, dish: 0, amount: 4, unit: 'slices', per100g: { calories: 140, protein: 20, carbs: 0, fat: 6, fiber: 0 } },
  ],
};

describe('MacroFactor-style AI plate', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    useLoggerStore.setState({ activeDate: '2026-12-10', activeMealSlot: 'log', activeSheet: null, aiDraft: null, syncAuthLocked: false, undoToast: null });
    vi.spyOn(global, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/ai/meal-scan')) return { ok: true, status: 200, headers: new Headers(), json: async () => PLATE } as Response;
      return { ok: false, status: 404 } as Response;
    });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  test('shows the dish with its ingredients, scales it, and logs it as one food', async () => {
    const onClose = vi.fn();
    render(<AiMealScannerSheet open date="2026-12-10" mealSlot="log" plateView onClose={onClose} />);
    fireEvent.click(screen.getByRole('tab', { name: /describe meal/i }));
    fireEvent.change(screen.getByPlaceholderText(/2 boiled eggs, 150g white rice/i), { target: { value: 'Philadelphia roll, 4 pieces' } });
    fireEvent.click(screen.getByRole('button', { name: /analyze meal/i }));

    const plate = await screen.findByRole('dialog', { name: 'AI Plate' });
    expect(within(plate).getByText('Philadelphia Salmon Roll')).toBeInTheDocument();
    const dishBox = within(plate).getByRole('button', { name: 'Amount of Philadelphia Salmon Roll' });
    expect(dishBox).toHaveTextContent('4pieces');

    // Ingredients with their kitchen measures
    fireEvent.click(within(plate).getByRole('button', { name: 'Expand Ingredients' }));
    expect(within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' })).toHaveTextContent('0.5cup');

    // 4 → 6 pieces scales the ingredients by 1.5
    fireEvent.click(dishBox);
    const sheet = await screen.findByRole('dialog', { name: 'Change amount' });
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'Amount' }), { target: { value: '6' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' })).toHaveTextContent('0.75cup'));

    await act(async () => { fireEvent.click(within(plate).getByRole('button', { name: 'Log Foods' })); });
    await waitFor(async () => expect(await db.foodLogs.count()).toBe(1));
    const [entry] = await db.foodLogs.toArray();
    expect(entry).toMatchObject({ name: 'Philadelphia Salmon Roll', amount: 6, unit: 'pieces', date: '2026-12-10', source: 'ai_scan' });
    // (80 g rice at 130 + 30 g salmon at 140) × 1.5
    expect(entry.nutritionSnapshot.calories).toBeCloseTo((104 + 42) * 1.5);
    expect(onClose).toHaveBeenCalled();
    expect(useLoggerStore.getState().aiDraft).toBeNull();
    expect(useLoggerStore.getState().undoToast?.message).toBe('Logged Philadelphia Salmon Roll');
  });
});
