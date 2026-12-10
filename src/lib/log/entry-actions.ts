import { db, generateId } from '@/lib/db/opencalory-db';
import type { FoodLogEntry } from '@/types/nutrition';

/**
 * Where a group of entries lands. 'keep' keeps each entry's clock time on the new date;
 * 'at' puts the earliest entry at hour:minute (minute defaults to the earliest entry's own minute)
 * and keeps the others' spacing from it.
 */
export type Placement =
  | { date: string; kind: 'keep' }
  | { date: string; kind: 'at'; hour: number; minute?: number };

const pad = (n: number) => String(n).padStart(2, '0');

export function isoOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function atLocal(iso: string, hour: number, minute: number, second = 0, ms = 0): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hour, minute, second, ms).getTime();
}

/** The time an entry shows in the log (entries without one sit at noon, as the timeline draws them). */
export function entryTime(e: Pick<FoodLogEntry, 'createdAt' | 'date'>): number {
  return Number.isFinite(e.createdAt) && e.createdAt > 0 ? e.createdAt : atLocal(e.date, 12, 0);
}

/** New {date, createdAt} for each entry (same order as given) under a placement. */
export function placeEntries(entries: FoodLogEntry[], placement: Placement): Array<{ date: string; createdAt: number }> {
  if (entries.length === 0) return [];
  const times = entries.map(entryTime);
  if (placement.kind === 'keep') {
    return times.map((t) => {
      const d = new Date(t);
      return { date: placement.date, createdAt: atLocal(placement.date, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()) };
    });
  }
  const earliest = Math.min(...times);
  const minute = placement.minute ?? new Date(earliest).getMinutes();
  const anchor = atLocal(placement.date, placement.hour, minute);
  return times.map((t) => {
    const createdAt = anchor + (t - earliest);
    // Spacing can push a late entry past midnight; it then belongs to the next day.
    return { date: isoOf(createdAt), createdAt };
  });
}

function cloneForCopy(e: FoodLogEntry, date: string, createdAt: number): FoodLogEntry {
  return {
    ...e,
    id: generateId(),
    date,
    createdAt,
    nutritionSnapshot: JSON.parse(JSON.stringify(e.nutritionSnapshot ?? { calories: 0, protein: 0, carbs: 0, fat: 0, micros: {} })),
  };
}

/** Copies entries to each placement; returns the new ids. Copies of one entry never share a timestamp. */
export async function copyEntries(entries: FoodLogEntry[], placements: Placement[]): Promise<string[]> {
  const sorted = [...entries].sort((a, b) => entryTime(a) - entryTime(b));
  const clones: FoodLogEntry[] = [];
  for (const placement of placements) {
    const spots = placeEntries(sorted, placement);
    sorted.forEach((e, i) => clones.push(cloneForCopy(e, spots[i].date, spots[i].createdAt)));
  }
  if (clones.length > 0) await db.foodLogs.bulkAdd(clones);
  return clones.map((c) => c.id);
}

/** Moves entries in place (same ids); returns the previous versions for undo. */
export async function moveEntries(entries: FoodLogEntry[], placement: Placement): Promise<FoodLogEntry[]> {
  const sorted = [...entries].sort((a, b) => entryTime(a) - entryTime(b));
  const spots = placeEntries(sorted, placement);
  const before = sorted.map((e) => ({ ...e }));
  await db.foodLogs.bulkPut(sorted.map((e, i) => ({ ...e, date: spots[i].date, createdAt: spots[i].createdAt })));
  return before;
}

/** Copies entries to now: today's date, the earliest at the current minute. */
export function placementNow(now = Date.now()): Placement {
  const d = new Date(now);
  return { date: isoOf(now), kind: 'at', hour: d.getHours(), minute: d.getMinutes() };
}
