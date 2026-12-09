/**
 * Import a MacroFactor data export (the "Food Log" and "Scale Weight" TSV files).
 *
 * Entry and food IDs match the ones the original command-line converter made, so
 * importing again fills in nutrients on entries that are already here instead of
 * duplicating them. Edits made in OpenFactor (time, amount, name) are kept, and
 * entries deleted here are not brought back.
 */
import { db } from '@/lib/db/opencalory-db';
import { bodyMetricId } from '@/lib/body-metrics';
import type { BodyMetricEntry, FoodItem, FoodLogEntry, Micronutrients, WeightLogEntry } from '@/types/nutrition';

/** MacroFactor column → OpenFactor nutrient key. Calories, protein, carbs, fat and fiber are macros. */
export const MACROFACTOR_NUTRIENT_COLUMNS: Record<string, string> = {
  'Alcohol (g)': 'alcoholG',
  'B12, Cobalamin (mcg)': 'vitaminB12Mcg',
  'B1, Thiamine (mg)': 'vitaminB1Mg',
  'B2, Riboflavin (mg)': 'vitaminB2Mg',
  'B3, Niacin (mg)': 'vitaminB3Mg',
  'B5, Pantothenic Acid (mg)': 'vitaminB5Mg',
  'B6, Pyridoxine (mg)': 'vitaminB6Mg',
  'Caffeine (mg)': 'caffeineMg',
  'Calcium (mg)': 'calciumMg',
  'Cholesterol (mg)': 'cholesterolMg',
  'Choline (mg)': 'cholineMg',
  'Copper (mg)': 'copperMg',
  'Cysteine (g)': 'cysteineG',
  'Monounsaturated Fat (g)': 'monounsaturatedFatG',
  'Polyunsaturated Fat (g)': 'polyunsaturatedFatG',
  'Saturated Fat (g)': 'saturatedFatG',
  'Trans Fat (g)': 'transFatG',
  'Folate (mcg)': 'folateMcg',
  'Histidine (g)': 'histidineG',
  'Iron (mg)': 'ironMg',
  'Isoleucine (g)': 'isoleucineG',
  'Leucine (g)': 'leucineG',
  'Lysine (g)': 'lysineG',
  'Magnesium (mg)': 'magnesiumMg',
  'Manganese (mg)': 'manganeseMg',
  'Methionine (g)': 'methionineG',
  'Omega-3 ALA (g)': 'omega3AlaG',
  'Omega-3 DHA (g)': 'omega3DhaG',
  'Omega-3 EPA (g)': 'omega3EpaG',
  'Omega-3 (g)': 'omega3G',
  'Omega-6 (g)': 'omega6G',
  'Phenylalanine (g)': 'phenylalanineG',
  'Phosphorus (mg)': 'phosphorusMg',
  'Potassium (mg)': 'potassiumMg',
  'Selenium (mcg)': 'seleniumMcg',
  'Sodium (mg)': 'sodiumMg',
  'Starch (g)': 'starchG',
  'Sugars (g)': 'sugarG',
  'Sugars Added (g)': 'addedSugarG',
  'Threonine (g)': 'threonineG',
  'Tryptophan (g)': 'tryptophanG',
  'Tyrosine (g)': 'tyrosineG',
  'Valine (g)': 'valineG',
  'Vitamin A (mcg)': 'vitaminAMcg',
  'Vitamin C (mg)': 'vitaminCMg',
  'Vitamin D (mcg)': 'vitaminDMcg',
  'Vitamin E (mg)': 'vitaminEMg',
  'Vitamin K (mcg)': 'vitaminKMcg',
  'Water (g)': 'waterG',
  'Zinc (mg)': 'zincMg',
};

/** Tab-separated rows → objects keyed by header. Quotes only count at the start of a field. */
export function parseTsv(text: string): Record<string, string>[] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let i = 0;
  let atFieldStart = true;
  while (i < src.length) {
    const c = src[i];
    if (atFieldStart && c === '"') {
      i++;
      while (i < src.length) {
        if (src[i] === '"') {
          if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
          i++;
          break;
        }
        field += src[i++];
      }
      atFieldStart = false;
      continue;
    }
    if (c === '\t') { row.push(field); field = ''; atFieldStart = true; i++; continue; }
    if (c === '\r' || c === '\n') {
      row.push(field); field = ''; atFieldStart = true;
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      i += c === '\r' && src[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    field += c; atFieldStart = false; i++;
  }
  if (field !== '' || row.length > 0) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells) => Object.fromEntries(header.map((h, idx) => [h, cells[idx] ?? ''])));
}

const num = (v: string | undefined): number | null => {
  const s = (v ?? '').trim();
  if (s === '') return null;
  const x = Number(s);
  return Number.isFinite(x) && x >= 0 ? x : null;
};
const r2 = (x: number) => Math.round(x * 100) / 100;
/** Python's str(float): 2 → "2.0", 0.5 → "0.5". Needed so IDs match the original converter. */
export const pyFloatStr = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

export function cleanFoodName(raw: string): string {
  const lowered = raw.replace(/&([A-Za-z]+);/g, (_, n: string) => `&${n.toLowerCase()};`);
  if (typeof document === 'undefined') {
    return lowered.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  }
  const ta = document.createElement('textarea');
  ta.innerHTML = lowered;
  return ta.value.trim();
}

async function shortHash(...parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.join('|'));
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** "10:54 AM" on "2026-06-14" → epoch ms in the device's time zone. */
function parseMfTime(date: string, time: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec((time || '12:00 PM').trim());
  if (!d || !t) return null;
  let h = Number(t[1]) % 12;
  if (t[3].toUpperCase() === 'PM') h += 12;
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), h, Number(t[2])).getTime();
}

export interface MacroFactorFoodImport {
  foodLogs: FoodLogEntry[];
  foods: FoodItem[];
  skippedLines: number[];
  nutrientColumns: number;
}

export async function buildMacroFactorFoodImport(text: string): Promise<MacroFactorFoodImport> {
  const rows = parseTsv(text);
  if (rows.length > 0 && !('Food Name' in rows[0] && 'Calories (kcal)' in rows[0])) {
    throw new Error('This does not look like a MacroFactor food log export (no "Food Name" and "Calories (kcal)" columns).');
  }
  const columns = rows.length ? Object.keys(rows[0]) : [];
  const nutrientColumns = Object.keys(MACROFACTOR_NUTRIENT_COLUMNS).filter((c) => columns.includes(c));

  const foodLogs: FoodLogEntry[] = [];
  const foods = new Map<string, FoodItem & { _at: number }>();
  const seen = new Map<string, number>();
  const skippedLines: number[] = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const rawName = (r['Food Name'] ?? '').trim();
    const name = cleanFoodName(rawName);
    const date = (r['Date'] ?? '').trim();
    const kcal = num(r['Calories (kcal)']);
    const qty = num(r['Serving Qty']);
    const createdAt = parseMfTime(date, r['Time'] ?? '');
    if (!name || !date || kcal === null || !qty || createdAt === null) { skippedLines.push(idx + 2); continue; }
    const unit = (r['Serving Size'] ?? '').trim() || 'serving';

    const macros = {
      calories: r2(kcal),
      protein: r2(num(r['Protein (g)']) ?? 0),
      carbs: r2(num(r['Carbs (g)']) ?? 0),
      fat: r2(num(r['Fat (g)']) ?? 0),
      fiber: r2(num(r['Fiber (g)']) ?? 0),
    };
    const micros: Micronutrients = {};
    for (const col of nutrientColumns) {
      const v = num(r[col]);
      if (v !== null) micros[MACROFACTOR_NUTRIENT_COLUMNS[col]] = r2(v);
    }

    const foodId = 'mf-food-' + (await shortHash(rawName.toLowerCase(), unit.toLowerCase()));
    const baseKey = await shortHash(date, r['Time'] ?? '', rawName, pyFloatStr(qty), pyFloatStr(kcal));
    const n = seen.get(baseKey) ?? 0;
    seen.set(baseKey, n + 1);
    foodLogs.push({
      id: `mf-${baseKey}-${n}`,
      date,
      foodId,
      name,
      source: 'custom_food',
      amount: r2(qty),
      unit,
      nutritionSnapshot: { ...macros, micros },
      note: 'Imported from MacroFactor',
      createdAt,
    } as FoodLogEntry);

    const prev = foods.get(foodId);
    if (!prev || createdAt >= prev._at) {
      const weight = num(r['Serving Weight (g)']);
      const metric = unit.toLowerCase() === 'g' || unit.toLowerCase() === 'ml';
      const factor = metric ? 100 / qty : 1 / qty;
      const basisFields = metric
        ? { basis: unit.toLowerCase() === 'ml' ? 'per100ml' : 'per100g', servingSize: r2(qty), servingUnit: unit.toLowerCase() }
        : { basis: 'perServing', servingSize: 1, servingUnit: unit, ...(weight && weight > 0 ? { servingWeightGrams: r2(weight) } : {}) };
      foods.set(foodId, {
        _at: createdAt,
        id: foodId,
        source: 'custom_food',
        name,
        brand: 'MacroFactor',
        ...basisFields,
        nutrientsPerBasis: Object.fromEntries(Object.entries(macros).map(([k, v]) => [k, r2(v * factor)])),
        micronutrientsPerBasis: Object.fromEntries(Object.entries(micros).map(([k, v]) => [k, r2((v ?? 0) * factor)])),
        updatedAt: createdAt,
      } as unknown as FoodItem & { _at: number });
    }
  }

  return {
    foodLogs,
    foods: [...foods.values()].map(({ _at, ...f }) => { void _at; return f as FoodItem; }),
    skippedLines,
    nutrientColumns: nutrientColumns.length,
  };
}

export interface MacroFactorWeightImport { weights: WeightLogEntry[]; bodyFat: BodyMetricEntry[] }

export function buildMacroFactorWeightImport(text: string): MacroFactorWeightImport {
  const rows = parseTsv(text);
  if (rows.length > 0 && !('Weight (kg)' in rows[0] || 'Weight (lbs)' in rows[0])) {
    throw new Error('This does not look like a MacroFactor scale weight export (no "Weight (kg)" column).');
  }
  const weights: WeightLogEntry[] = [];
  const bodyFat: BodyMetricEntry[] = [];
  for (const r of rows) {
    const kg = num(r['Weight (kg)']) ?? ((lb) => (lb === null ? null : lb * 0.45359237))(num(r['Weight (lbs)']));
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((r['Date'] ?? '').trim());
    if (!kg || !m) continue;
    const day = new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]), 8, 0);
    const iso = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    const ms = day.getTime();
    weights.push({
      id: `mf-weight-${iso}`, date: iso, weightKg: r2(kg), source: 'manual',
      recordedAt: day.toISOString(), createdAt: ms, updatedAt: ms, note: 'Imported from MacroFactor',
    });
    const fat = num(r['Fat Percent']);
    if (fat && fat < 100) bodyFat.push({ id: bodyMetricId('bodyFat', iso), date: iso, kind: 'bodyFat', value: fat, createdAt: ms, updatedAt: ms });
  }
  return { weights, bodyFat };
}

export interface MacroFactorImportResult {
  entriesAdded: number;
  entriesEnriched: number;
  entriesUnchanged: number;
  entriesSkippedDeleted: number;
  foodsAdded: number;
  foodsEnriched: number;
  weighInsAdded: number;
  bodyFatAdded: number;
}

const sameMicros = (a: Micronutrients, b: Micronutrients) => {
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
};

/**
 * Writes an import into the app. Existing entries keep everything except their nutrient
 * list, which gains MacroFactor's values (scaled if you changed the amount here).
 */
export async function applyMacroFactorImport(
  food: MacroFactorFoodImport | null,
  weight: MacroFactorWeightImport | null,
  now = Date.now(),
): Promise<MacroFactorImportResult> {
  const res: MacroFactorImportResult = {
    entriesAdded: 0, entriesEnriched: 0, entriesUnchanged: 0, entriesSkippedDeleted: 0,
    foodsAdded: 0, foodsEnriched: 0, weighInsAdded: 0, bodyFatAdded: 0,
  };
  const tombs = new Set((await db.tombstones.toArray()).map((t) => t.id));

  if (food) {
    const existingLogs = await db.foodLogs.bulkGet(food.foodLogs.map((l) => l.id));
    const logPuts: FoodLogEntry[] = [];
    food.foodLogs.forEach((incoming, i) => {
      const current = existingLogs[i];
      if (!current) {
        if (tombs.has(`foodLogs:${incoming.id}`)) { res.entriesSkippedDeleted++; return; }
        logPuts.push(incoming); res.entriesAdded++; return;
      }
      const ratio = current.unit === incoming.unit && incoming.amount > 0 && current.amount > 0 ? current.amount / incoming.amount : 1;
      const scaled: Micronutrients = {};
      for (const [k, v] of Object.entries(incoming.nutritionSnapshot.micros)) if (v !== undefined) scaled[k] = r2(v * ratio);
      const merged = { ...(current.nutritionSnapshot.micros ?? {}), ...scaled };
      if (sameMicros(merged, current.nutritionSnapshot.micros ?? {})) { res.entriesUnchanged++; return; }
      logPuts.push({ ...current, nutritionSnapshot: { ...current.nutritionSnapshot, micros: merged } });
      res.entriesEnriched++;
    });

    const existingFoods = await db.foodsCache.bulkGet(food.foods.map((f) => f.id));
    const foodPuts: FoodItem[] = [];
    food.foods.forEach((incoming, i) => {
      const current = existingFoods[i];
      if (!current) {
        if (tombs.has(`foodsCache:${incoming.id}`)) return;
        foodPuts.push(incoming); res.foodsAdded++; return;
      }
      const merged = { ...(current.micronutrientsPerBasis ?? {}), ...incoming.micronutrientsPerBasis };
      if (sameMicros(merged, current.micronutrientsPerBasis ?? {})) return;
      foodPuts.push({ ...current, micronutrientsPerBasis: merged, updatedAt: Math.max(now, current.updatedAt + 1) });
      res.foodsEnriched++;
    });

    await db.transaction('rw', db.foodLogs, db.foodsCache, async () => {
      if (logPuts.length) await db.foodLogs.bulkPut(logPuts);
      if (foodPuts.length) await db.foodsCache.bulkPut(foodPuts);
    });
  }

  if (weight) {
    const curWeights = await db.weightLogs.bulkGet(weight.weights.map((w) => w.id));
    const sameDay = new Set((await db.weightLogs.toArray()).map((w) => w.date));
    const newWeights = weight.weights.filter((w, i) => !curWeights[i] && !sameDay.has(w.date) && !tombs.has(`weightLogs:${w.id}`));
    const curFat = await db.bodyMetrics.bulkGet(weight.bodyFat.map((m) => m.id));
    const newFat = weight.bodyFat.filter((m, i) => !curFat[i] && !tombs.has(`bodyMetrics:${m.id}`));
    await db.transaction('rw', db.weightLogs, db.bodyMetrics, async () => {
      if (newWeights.length) await db.weightLogs.bulkPut(newWeights);
      if (newFat.length) await db.bodyMetrics.bulkPut(newFat);
    });
    res.weighInsAdded = newWeights.length;
    res.bodyFatAdded = newFat.length;
  }
  return res;
}
