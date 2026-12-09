import 'fake-indexeddb/auto';
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { logTimestamp, logTimestampFor } from '@/lib/nutrition/log-time';
import { useLoggerStore } from '@/stores/logger-store';
import { db } from '@/lib/db/opencalory-db';
import { MealSlotsView } from '@/components/log/meal-slots-view';
import { EditLogEntryDrawer } from '@/components/logging/edit-log-entry-drawer';
import type { FoodLogEntry } from '@/types/nutrition';

const at = (iso: string, h: number, m = 0) => {
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m, 0, 0).getTime();
};

describe('log timestamps', () => {
  const now = new Date(2026, 11, 9, 5, 1, 30); // Wed Dec 9, 05:01:30 local

  it('uses the hour picked with a timeline "+"', () => {
    expect(logTimestampFor('2026-12-08', 18, now)).toBe(at('2026-12-08', 18, 0));
    expect(logTimestampFor('2026-12-09', 7, now)).toBe(at('2026-12-09', 7, 0));
  });

  it('uses the current time today and keeps other days on their own date', () => {
    expect(logTimestampFor('2026-12-09', null, now)).toBe(now.getTime());
    const past = new Date(logTimestampFor('2026-12-08', null, now));
    expect([past.getFullYear(), past.getMonth(), past.getDate(), past.getHours(), past.getMinutes()]).toEqual([2026, 11, 8, 5, 1]);
  });

  it('ignores invalid hours', () => {
    expect(logTimestampFor('2026-12-09', 24, now)).toBe(now.getTime());
  });
});

describe('adding at an hour from the Food Log timeline', () => {
  beforeEach(async () => {
    await db.foodLogs.clear();
    act(() => useLoggerStore.setState({ activeDate: '2026-12-08', activeSheet: null, pendingLogHour: null }));
  });

  it('remembers the tapped hour until the sheet closes, and new entries use it', async () => {
    render(<MealSlotsView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log food at 6 PM' }));
    const s = useLoggerStore.getState();
    expect(s.activeSheet).toBe('search');
    expect(s.pendingLogHour).toBe(18);
    expect(logTimestamp('2026-12-08')).toBe(at('2026-12-08', 18));

    act(() => useLoggerStore.getState().closeSheet());
    expect(useLoggerStore.getState().pendingLogHour).toBeNull();
    act(() => useLoggerStore.getState().openSheet('search'));
    expect(useLoggerStore.getState().pendingLogHour).toBeNull();
  });
});

describe('editing an entry time', () => {
  it('moves the entry to the chosen time on its day', async () => {
    const entry: FoodLogEntry = {
      id: 'e1', date: '2026-12-08', foodId: 'f1', name: 'Pepsi', source: 'staple', amount: 1, unit: 'bottle',
      nutritionSnapshot: { calories: 227, protein: 0, fat: 0, carbs: 59, fiber: 0, micros: {} },
      createdAt: at('2026-12-09', 5, 1),
    };
    await db.foodLogs.put(entry);
    render(<EditLogEntryDrawer entry={entry} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Log time'), { target: { value: '19:30' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(async () => {
      const saved = await db.foodLogs.get('e1');
      expect(saved!.createdAt).toBe(at('2026-12-08', 19, 30));
      expect(saved!.date).toBe('2026-12-08');
    });
  });
});
