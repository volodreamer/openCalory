import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useLoggerStore } from '@/stores/logger-store';
import { db } from '@/lib/db/opencalory-db';
import { AiMealScannerSheet, parseAddInstruction } from '../ai-meal-scanner-sheet';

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
    const pad = await screen.findByRole('group', { name: 'Amount keypad' });
    // The first digit replaces the current amount
    fireEvent.click(within(pad).getByRole('button', { name: '6' }));
    expect(dishBox).toHaveTextContent('6pieces');
    fireEvent.click(within(pad).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' })).toHaveTextContent('0.75cup'));

    // Rice: 1 1/2 in grams via the unit chips
    fireEvent.click(within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' }));
    const pad2 = await screen.findByRole('group', { name: 'Amount keypad' });
    const units = within(pad2).getByRole('toolbar', { name: 'Units' });
    expect(within(units).getByRole('button', { name: /cup/ })).toHaveAttribute('aria-pressed', 'true');
    for (const k of ['1', 'Space', '1', '/', '2']) fireEvent.click(within(pad2).getByRole('button', { name: k }));
    expect(within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' })).toHaveTextContent('1 1/2cup');
    fireEvent.click(within(units).getByRole('button', { name: 'g' }));
    fireEvent.click(within(pad2).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(pad2).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(pad2).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(pad2).getByRole('button', { name: 'Delete' }));
    fireEvent.click(within(pad2).getByRole('button', { name: 'Delete' }));
    for (const k of ['1', '2', '0']) fireEvent.click(within(pad2).getByRole('button', { name: k }));
    fireEvent.click(within(pad2).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' })).toHaveTextContent('120g'));

    await act(async () => { fireEvent.click(within(plate).getByRole('button', { name: 'Log Foods' })); });
    await waitFor(async () => expect(await db.foodLogs.count()).toBe(1));
    const [entry] = await db.foodLogs.toArray();
    expect(entry).toMatchObject({ name: 'Philadelphia Salmon Roll', amount: 6, unit: 'pieces', date: '2026-12-10', source: 'ai_scan' });
    // 120 g rice at 130 + (30 g salmon × 1.5) at 140
    expect(entry.nutritionSnapshot.calories).toBeCloseTo(156 + 42 * 1.5);
    expect(onClose).toHaveBeenCalled();
    expect(useLoggerStore.getState().aiDraft).toBeNull();
    expect(useLoggerStore.getState().undoToast?.message).toBe('Logged Philadelphia Salmon Roll');
  });

  test('swiping an ingredient left reveals remove', async () => {
    render(<AiMealScannerSheet open date="2026-12-10" mealSlot="log" plateView onClose={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: /describe meal/i }));
    fireEvent.change(screen.getByPlaceholderText(/2 boiled eggs, 150g white rice/i), { target: { value: 'Philadelphia roll, 4 pieces' } });
    fireEvent.click(screen.getByRole('button', { name: /analyze meal/i }));
    const plate = await screen.findByRole('dialog', { name: 'AI Plate' });
    fireEvent.click(within(plate).getByRole('button', { name: 'Expand Ingredients' }));
    const box = within(plate).getByRole('button', { name: 'Amount of White Rice, Cooked' });
    const row = box.closest('[data-testid="swipe-row"]')!.lastElementChild as HTMLElement;
    fireEvent.pointerDown(row, { clientX: 300, clientY: 100, pointerType: 'touch' });
    fireEvent.pointerMove(row, { clientX: 250, clientY: 102, pointerType: 'touch' });
    fireEvent.pointerMove(row, { clientX: 180, clientY: 102, pointerType: 'touch' });
    fireEvent.pointerUp(row, { clientX: 180, clientY: 102, pointerType: 'touch' });
    fireEvent.click(await within(plate).findByRole('button', { name: 'Remove White Rice, Cooked' }));
    await waitFor(() => expect(within(plate).queryByText('White Rice, Cooked')).toBeNull());
    expect(within(plate).getByText('Philadelphia Salmon Roll')).toBeInTheDocument();
  });

  test('"add …" in the change field estimates only the new food and appends it', async () => {
    const EGG = { items: [{ name: 'Egg, Boiled', grams: 100, amount: 2, unit: 'large', per100g: { calories: 155, protein: 13, carbs: 1.1, fat: 11, fiber: 0 } }] };
    const bodies: string[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/ai/meal-scan')) {
        bodies.push(String(init?.body ?? ''));
        const body = bodies.length === 1 ? PLATE : EGG;
        return { ok: true, status: 200, headers: new Headers(), json: async () => body } as Response;
      }
      return { ok: false, status: 404 } as Response;
    });
    render(<AiMealScannerSheet open date="2026-12-10" mealSlot="log" plateView onClose={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: /describe meal/i }));
    fireEvent.change(screen.getByPlaceholderText(/2 boiled eggs, 150g white rice/i), { target: { value: 'Philadelphia roll, 4 pieces' } });
    fireEvent.click(screen.getByRole('button', { name: /analyze meal/i }));
    const plate = await screen.findByRole('dialog', { name: 'AI Plate' });

    fireEvent.change(within(plate).getByRole('textbox', { name: 'Tell AI what to change' }), { target: { value: 'add 2 boiled eggs' } });
    fireEvent.click(within(plate).getByRole('button', { name: 'Refine' }));

    expect(await within(plate).findByText('Egg, Boiled')).toBeInTheDocument();
    expect(within(plate).getByText('Philadelphia Salmon Roll')).toBeInTheDocument();
    expect(within(plate).getByRole('button', { name: 'Amount of Egg, Boiled' })).toHaveTextContent('2large');
    expect(bodies[1]).toContain('2 boiled eggs');
    expect(bodies[1]).not.toContain('add 2');
    // The refine endpoint (whole-plate re-estimate) was never called
    expect(vi.mocked(global.fetch).mock.calls.some(([u]) => String(u).includes('/api/ai/refine'))).toBe(false);
    expect(within(plate).getByRole('textbox', { name: 'Tell AI what to change' })).toHaveValue('');
  });

  test('recognises add phrases in English and Ukrainian', () => {
    expect(parseAddInstruction('add 1 tbsp olive oil')).toBe('1 tbsp olive oil');
    expect(parseAddInstruction('Also had 2 eggs')).toBe('2 eggs');
    expect(parseAddInstruction('I also ate a banana')).toBe('a banana');
    expect(parseAddInstruction('+ toast')).toBe('toast');
    expect(parseAddInstruction('додай яйце')).toBe('яйце');
    expect(parseAddInstruction('також кава з молоком')).toBe('кава з молоком');
    expect(parseAddInstruction('it was brown rice')).toBeNull();
    expect(parseAddInstruction('additional cheese is wrong')).toBeNull();
    expect(parseAddInstruction('add')).toBeNull();
  });

  test('reopening the AI screen picks up a scan the app lost track of', async () => {
    localStorage.setItem('openfactor:pending-scan', JSON.stringify({ jobId: 'job-resume-1', startedAt: Date.now() - 20_000, contextPrompt: '' }));
    let polls = 0;
    vi.spyOn(global, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/ai/meal-scan?job=job-resume-1')) {
        polls += 1;
        return new Response(JSON.stringify(polls === 1 ? { state: 'pending', phase: 'provider_connected' } : { state: 'done', result: PLATE }), { status: polls === 1 ? 202 : 200 });
      }
      throw new Error(`unexpected ${url}`);
    });
    render(<AiMealScannerSheet open date="2026-12-10" mealSlot="log" plateView onClose={() => {}} />);
    const plate = await screen.findByRole('dialog', { name: 'AI Plate' });
    expect(within(plate).getByText('Philadelphia Salmon Roll')).toBeInTheDocument();
    expect(localStorage.getItem('openfactor:pending-scan')).toBeNull();
  });

  test('a stale remembered scan is ignored', () => {
    localStorage.setItem('openfactor:pending-scan', JSON.stringify({ jobId: 'job-old', startedAt: Date.now() - 60 * 60_000, contextPrompt: '' }));
    const spy = vi.spyOn(global, 'fetch');
    render(<AiMealScannerSheet open date="2026-12-10" mealSlot="log" plateView onClose={() => {}} />);
    expect(spy.mock.calls.some(([u]) => String(u).includes('job-old'))).toBe(false);
    expect(localStorage.getItem('openfactor:pending-scan')).toBeNull();
  });
});
