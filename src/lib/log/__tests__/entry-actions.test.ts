import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import { copyEntries, isoOf, moveEntries, placeEntries, placementNow } from '../entry-actions';
import type { FoodLogEntry } from '@/types/nutrition';

const at = (iso: string, h: number, m = 0) => {
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m).getTime();
};
const entry = (id: string, createdAt: number, date = '2026-12-08'): FoodLogEntry => ({
  id, date, foodId: 'f-' + id, name: 'Food ' + id, source: 'custom_food', amount: 1, unit: 'serving',
  nutritionSnapshot: { calories: 100, protein: 5, carbs: 10, fat: 3, fiber: 1, micros: { sodiumMg: 50 } }, createdAt,
});

describe('placeEntries', () => {
  it('keeps clock times on a new date', () => {
    const out = placeEntries([entry('a', at('2026-12-08', 6, 3)), entry('b', at('2026-12-08', 13, 40))], { date: '2026-12-10', kind: 'keep' });
    expect(out).toEqual([
      { date: '2026-12-10', createdAt: at('2026-12-10', 6, 3) },
      { date: '2026-12-10', createdAt: at('2026-12-10', 13, 40) },
    ]);
  });

  it('anchors the earliest entry at an hour and keeps the spacing', () => {
    const out = placeEntries([entry('a', at('2026-12-08', 6, 3)), entry('b', at('2026-12-08', 6, 30))], { date: '2026-12-08', kind: 'at', hour: 9 });
    expect(out.map((o) => o.createdAt)).toEqual([at('2026-12-08', 9, 3), at('2026-12-08', 9, 30)]);
    const exact = placeEntries([entry('a', at('2026-12-08', 6, 3))], { date: '2026-12-09', kind: 'at', hour: 18, minute: 45 });
    expect(exact).toEqual([{ date: '2026-12-09', createdAt: at('2026-12-09', 18, 45) }]);
  });

  it('rolls an entry pushed past midnight onto the next day', () => {
    const out = placeEntries([entry('a', at('2026-12-08', 6)), entry('b', at('2026-12-08', 9))], { date: '2026-12-08', kind: 'at', hour: 22 });
    expect(out[1]).toEqual({ date: '2026-12-09', createdAt: at('2026-12-09', 1) });
  });

  it('placementNow points at the current minute today', () => {
    const now = at('2026-12-10', 8, 46);
    expect(placementNow(now)).toEqual({ date: '2026-12-10', kind: 'at', hour: 8, minute: 46 });
    expect(isoOf(now)).toBe('2026-12-10');
  });
});

describe('copy and move', () => {
  beforeEach(async () => { await db.foodLogs.clear(); });

  it('copies to several dates with fresh ids and deep-copied nutrients', async () => {
    const src = entry('a', at('2026-12-08', 6, 3));
    await db.foodLogs.put(src);
    const ids = await copyEntries([src], [{ date: '2026-12-11', kind: 'keep' }, { date: '2026-12-12', kind: 'keep' }]);
    expect(ids).toHaveLength(2);
    const copies = await db.foodLogs.bulkGet(ids);
    expect(copies.map((c) => c?.date)).toEqual(['2026-12-11', '2026-12-12']);
    expect(copies[0]?.createdAt).toBe(at('2026-12-11', 6, 3));
    expect(copies[0]?.nutritionSnapshot.micros).toEqual({ sodiumMg: 50 });
    expect(copies[0]?.nutritionSnapshot).not.toBe(src.nutritionSnapshot);
    expect(await db.foodLogs.count()).toBe(3);
  });

  it('moves in place and returns the old versions for undo', async () => {
    const a = entry('a', at('2026-12-08', 6, 3));
    await db.foodLogs.put(a);
    const before = await moveEntries([a], { date: '2026-12-10', kind: 'at', hour: 12 });
    const moved = await db.foodLogs.get('a');
    expect(moved?.date).toBe('2026-12-10');
    expect(moved?.createdAt).toBe(at('2026-12-10', 12, 3));
    expect(before[0].date).toBe('2026-12-08');
    expect(await db.foodLogs.count()).toBe(1);
  });
});
