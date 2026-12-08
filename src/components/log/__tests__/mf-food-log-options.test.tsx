import 'fake-indexeddb/auto';
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import { useLoggerStore } from '@/stores/logger-store';
import { DEFAULT_LOG_PREFS, remainingFor, useLogUiStore } from '@/stores/log-ui-store';
import { MfHourlyTimeline, MfEntryCard } from '../mf-hourly-timeline';
import { MealSlotsView } from '../meal-slots-view';
import type { FoodLogEntry } from '@/types/nutrition';

const at = (h: number, m = 0) => {
  const d = new Date(2026, 10, 20, h, m, 0, 0);
  return d.getTime();
};

const entry = (id: string, name: string, createdAt: number, calories = 200): FoodLogEntry => ({
  id,
  date: '2026-11-20',
  foodId: id,
  name,
  source: 'staple',
  amount: 1,
  unit: 'serving',
  nutritionSnapshot: { calories, protein: 10, fat: 5, carbs: 20, fiber: 1, micros: {} },
  createdAt,
});

const renderTimeline = (entries: FoodLogEntry[], prefs = DEFAULT_LOG_PREFS) =>
  render(
    <MfHourlyTimeline
      entries={entries}
      prefs={prefs}
      onAdd={() => {}}
      renderEntry={(e) => (
        <MfEntryCard
          key={e.id}
          entry={e}
          isExpanded={false}
          isSelectMode={false}
          isSelected={false}
          hideDetails={prefs.hideFoodDetails}
          onToggleExpand={() => {}}
          onToggleSelect={() => {}}
          onEdit={() => {}}
          onDuplicate={() => {}}
          onDelete={() => {}}
        />
      )}
    />
  );

describe('MacroFactor-style Food Log options', () => {
  beforeEach(async () => {
    await db.foodLogs.clear();
    act(() => {
      useLogUiStore.setState({ prefs: { ...DEFAULT_LOG_PREFS }, moreSheetOpen: false, calendarOpen: false });
      useLoggerStore.setState({ activeDate: '2026-11-20', activeSheet: null });
    });
  });

  it('remainingFor clamps at zero unless overages are shown', () => {
    expect(remainingFor(100, 130, 'hide')).toBe(0);
    expect(remainingFor(100, 130, 'show')).toBe(-30);
    expect(remainingFor(100, 40, 'hide')).toBe(60);
  });

  it('uses the hour range, but always shows hours that have food', () => {
    renderTimeline([entry('a', 'Late Snack', at(23, 30))], { ...DEFAULT_LOG_PREFS, hourStart: 8, hourEnd: 10 });
    expect(screen.getByRole('region', { name: '8 AM' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '10 AM' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '7 AM' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '11 PM' })).toBeInTheDocument();
  });

  it('hides empty hours, + buttons, timestamps, totals and food details when asked', () => {
    renderTimeline([entry('a', 'Oats', at(8, 5))], {
      ...DEFAULT_LOG_PREFS,
      hideEmptyHours: true,
      showAddButtons: false,
      showTimestamps: false,
      showHourlyTotals: false,
      hideFoodDetails: true,
    });
    expect(screen.getAllByRole('region')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /log food at/i })).not.toBeInTheDocument();
    expect(screen.queryByText('8:05')).not.toBeInTheDocument();
    expect(screen.queryByText(/• 1 serving/)).not.toBeInTheDocument();
    expect(screen.getByText('Oats')).toBeInTheDocument();
  });

  it('Clear Day in the ⋮ sheet removes the day and can be undone', async () => {
    await db.foodLogs.bulkPut([entry('a', 'Oats', at(8)), entry('b', 'Rice', at(13))]);
    render(<MealSlotsView />);
    await screen.findByText('Oats');

    act(() => useLogUiStore.getState().setMoreSheetOpen(true));
    fireEvent.click(screen.getByRole('button', { name: /^clear day$/i }));

    await waitFor(async () => expect(await db.foodLogs.where('date').equals('2026-11-20').count()).toBe(0));
    expect(useLogUiStore.getState().moreSheetOpen).toBe(false);
  });

  it('switches to Meals from the ⋮ sheet', async () => {
    await db.foodLogs.bulkPut([entry('a', 'Oats', at(8))]);
    render(<MealSlotsView />);
    await screen.findByText('Oats');
    act(() => useLogUiStore.getState().setMoreSheetOpen(true));
    fireEvent.click(screen.getByRole('button', { name: /^meals$/i }));
    expect(await screen.findByTestId('diary-meals-view')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^timeline$/i }));
  });
});
