import { describe, expect, it } from 'vitest';
import { attachDishes, carryDishes, groupPlate, itemMeasure, plateEntries, scaleDish, setItemAmount, dishSnapshot } from '../plate';
import type { AiDraftItem } from '@/stores/logger-store';

const item = (id: string, name: string, grams: number, kcal100: number): AiDraftItem => ({
  id, name, grams, per100g: { calories: kcal100, protein: 5, carbs: 20, fat: 3, fiber: 1 }, microsPer100g: { sodiumMg: 100 }, verifiedSource: null,
});

describe('AI plate', () => {
  const raw = [{ dish: 0, amount: 0.5, unit: 'cup' }, { dish: 0, amount: 4, unit: 'slices' }, { dish: 1 }];
  const scanned = attachDishes(
    [item('a', 'White Rice, Cooked', 80, 130), item('b', 'Salmon, Raw', 30, 140), item('c', 'Green Tea', 250, 1)],
    raw,
    [{ name: 'Philadelphia Salmon Roll', quantity: 4, unit: 'pieces' }, { name: 'Green Tea', quantity: 1, unit: 'cup' }],
  );

  it('groups ingredients into the dishes the AI named, with kitchen measures', () => {
    const dishes = groupPlate(scanned);
    expect(dishes.map((d) => [d.name, d.quantity, d.unit, d.items.length])).toEqual([
      ['Philadelphia Salmon Roll', 4, 'pieces', 2],
      ['Green Tea', 1, 'cup', 1],
    ]);
    expect(itemMeasure(scanned[0])).toEqual({ amount: 0.5, unit: 'cup' });
    expect(itemMeasure(scanned[2])).toEqual({ amount: 250, unit: 'g' });
  });

  it('scales every ingredient when the dish quantity changes', () => {
    const roll = groupPlate(scanned)[0];
    const out = scaleDish(scanned, roll, 6);
    expect(out[0].grams).toBe(120);
    expect(out[1].grams).toBe(45);
    expect(out[2].grams).toBe(250);
    expect(groupPlate(out)[0].quantity).toBe(6);
  });

  it('sets an ingredient by its kitchen measure', () => {
    const out = setItemAmount(scanned, 'a', 1);
    expect(out[0].grams).toBe(160);
    expect(itemMeasure(out[0])).toEqual({ amount: 1, unit: 'cup' });
  });

  it('logs one entry per dish with the summed nutrition', () => {
    const dishes = groupPlate(scanned);
    const entries = plateEntries(dishes, '2026-12-10', 1000, 'log');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ name: 'Philadelphia Salmon Roll', amount: 4, unit: 'pieces', source: 'ai_scan', date: '2026-12-10', createdAt: 1000 });
    expect(entries[0].nutritionSnapshot.calories).toBeCloseTo(dishSnapshot(dishes[0]).calories);
    expect(entries[0].nutritionSnapshot.calories).toBeCloseTo(104 + 42);
    expect(entries[1].createdAt).toBe(1001);
  });

  it('keeps refined ingredients in their dish', () => {
    const refined = carryDishes(scanned.slice(0, 2), [item('x', 'White Rice, Cooked', 100, 130), item('y', 'Avocado', 20, 160)]);
    expect(refined[0].dish?.name).toBe('Philadelphia Salmon Roll');
    expect(refined[0].household?.unit).toBe('cup');
    expect(refined[1].dish?.name).toBe('Philadelphia Salmon Roll');
  });
});
