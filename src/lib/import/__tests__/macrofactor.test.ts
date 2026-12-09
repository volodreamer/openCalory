import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import {
  applyMacroFactorImport,
  buildMacroFactorFoodImport,
  buildMacroFactorWeightImport,
  parseTsv,
  pyFloatStr,
} from '@/lib/import/macrofactor';
import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';

const HEADER = 'Date\tTime\tFood Name\tServing Size\tServing Qty\tServing Weight (g)\tCalories (kcal)\tFat (g)\tCarbs (g)\tProtein (g)\tFiber (g)\tSodium (mg)\tVitamin K (mcg)\tLeucine (g)';
const FOOD_TSV = [
  HEADER,
  '2026-06-14\t10:54 AM\tHot Dog, Turkey\tjumbo - 8 per LB\t2\t57\t254\t20\t4\t14\t0\t1038.5\t\t1.2',
  '2026-06-15\t4:12 PM\tBanana, Fresh\tlarge - 8" to 8 7/8" long\t1\t136\t121\t0.4\t31\t1.5\t3.5\t1\t0.7\t0.1',
].join('\n');

describe('MacroFactor import parsing', () => {
  it('keeps quote marks inside fields, like Python csv', () => {
    const rows = parseTsv(FOOD_TSV);
    expect(rows[1]['Serving Size']).toBe('large - 8" to 8 7/8" long');
    expect(parseTsv('a\tb\n"x\ty"\tz\n')[0]).toEqual({ a: 'x\ty', b: 'z' });
  });

  it('writes numbers the way Python does so IDs match the first import', () => {
    expect(pyFloatStr(2)).toBe('2.0');
    expect(pyFloatStr(0.5)).toBe('0.5');
  });

  it('builds entries with the full nutrient list', async () => {
    const res = await buildMacroFactorFoodImport(FOOD_TSV);
    expect(res.foodLogs).toHaveLength(2);
    expect(res.nutrientColumns).toBe(3);
    expect(res.foodLogs[0].id).toMatch(/^mf-[0-9a-f]{16}-0$/);
    expect(res.foodLogs[0].nutritionSnapshot.micros).toEqual({ sodiumMg: 1038.5, leucineG: 1.2 });
    expect(res.foods.find((f) => f.name === 'Banana, Fresh')?.micronutrientsPerBasis.vitaminKMcg).toBe(0.7);
  });

  it('rejects files that are not a food log export', async () => {
    await expect(buildMacroFactorFoodImport('Date\tWeight (kg)\n5/19/2026\t89.9')).rejects.toThrow(/food log/);
  });

  it('reads the scale weight export with body fat', () => {
    const w = buildMacroFactorWeightImport('Date\tWeight (kg)\tFat Percent\n5/19/2026\t89.9\t23.3\n5/23/2026\t89.3\t');
    expect(w.weights.map((x) => x.date)).toEqual(['2026-05-19', '2026-05-23']);
    expect(w.bodyFat).toHaveLength(1);
  });
});

describe('applying a MacroFactor import', () => {
  beforeEach(async () => {
    await Promise.all([db.foodLogs.clear(), db.foodsCache.clear(), db.weightLogs.clear(), db.bodyMetrics.clear(), db.tombstones.clear()]);
  });

  it('adds nutrients to existing entries without undoing edits, and is repeatable', async () => {
    const imp = await buildMacroFactorFoodImport(FOOD_TSV);
    const [hotDog, banana] = imp.foodLogs;
    // As in the first import: only sodium, and later the hot dog was edited to 1 serving at another time.
    await db.foodLogs.bulkPut([
      { ...hotDog, amount: 1, createdAt: 123, nutritionSnapshot: { ...hotDog.nutritionSnapshot, calories: 127, micros: { sodiumMg: 519.25 } } },
    ]);
    await db.tombstones.put({ id: `foodLogs:${banana.id}`, tableName: 'foodLogs', recordId: banana.id, deletedAt: 1 });

    const res = await applyMacroFactorImport(imp, null);
    expect(res).toMatchObject({ entriesEnriched: 1, entriesAdded: 0, entriesSkippedDeleted: 1, foodsAdded: 2 });
    const edited = await db.foodLogs.get(hotDog.id);
    expect(edited).toMatchObject({ amount: 1, createdAt: 123 });
    expect(edited?.nutritionSnapshot.calories).toBe(127);
    expect(edited?.nutritionSnapshot.micros).toEqual({ sodiumMg: 519.25, leucineG: 0.6 });
    expect(await db.foodLogs.get(banana.id)).toBeUndefined();

    const again = await applyMacroFactorImport(imp, null);
    expect(again).toMatchObject({ entriesEnriched: 0, entriesUnchanged: 1, foodsAdded: 0, foodsEnriched: 0 });

    const summary = aggregateDailySummary(await db.foodLogs.toArray());
    expect(summary.micros.leucineG).toMatchObject({ name: 'Leucine', category: 'protein', consumed: 0.6 });
  });

  it('adds weigh-ins and body fat only for days that have none', async () => {
    await db.weightLogs.put({ id: 'w1', date: '2026-05-19', weightKg: 90, source: 'manual', recordedAt: 'x', createdAt: 1, updatedAt: 1 });
    const w = buildMacroFactorWeightImport('Date\tWeight (kg)\tFat Percent\n5/19/2026\t89.9\t23.3\n5/23/2026\t89.3\t22.8');
    const res = await applyMacroFactorImport(null, w);
    expect(res).toMatchObject({ weighInsAdded: 1, bodyFatAdded: 2 });
    expect(await db.weightLogs.count()).toBe(2);
  });
});
