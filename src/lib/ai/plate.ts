import { generateId } from '@/lib/db/opencalory-db';
import { scaleNutrition } from '@/lib/nutrition/scaling';
import type { AiDraftItem } from '@/stores/logger-store';
import type { FoodLogEntry, FoodSource, Micronutrients } from '@/types/nutrition';

/*
 * The AI plate: what the meal scanner found, grouped into dishes as served (MacroFactor style).
 * Each dish is logged as one food; its ingredients set its nutrition.
 */

export interface PlateDish {
  key: string;
  name: string;
  quantity: number;
  unit: string;
  items: AiDraftItem[];
}

type Snapshot = FoodLogEntry['nutritionSnapshot'];

const round = (n: number, step = 0.01) => Math.round(n / step) * step;
export const fmtAmount = (n: number) => String(Number(round(n, n >= 10 ? 1 : 0.01).toFixed(2)));

/** Attaches the server's dishes and kitchen measures to freshly scanned items. */
export function attachDishes(
  items: AiDraftItem[],
  raw: Array<{ dish?: unknown; amount?: unknown; unit?: unknown; measures?: unknown; gPerMl?: unknown }>,
  dishes: Array<{ name?: unknown; quantity?: unknown; unit?: unknown }> | undefined,
): AiDraftItem[] {
  const ids = (dishes ?? []).map(() => generateId());
  return items.map((it, i) => {
    const r = raw[i] ?? {};
    const out: AiDraftItem = { ...it };
    const idx = typeof r.dish === 'number' ? r.dish : dishes && dishes.length === 1 ? 0 : -1;
    const d = idx >= 0 ? dishes?.[idx] : undefined;
    if (d && typeof d.name === 'string' && d.name.trim()) {
      out.dish = {
        id: ids[idx],
        name: d.name.trim(),
        quantity: typeof d.quantity === 'number' && d.quantity > 0 ? d.quantity : 1,
        unit: typeof d.unit === 'string' && d.unit.trim() ? d.unit.trim() : 'serving',
      };
    }
    if (typeof r.amount === 'number' && r.amount > 0 && typeof r.unit === 'string' && r.unit.trim() && !/^g(rams?)?$/i.test(r.unit.trim())) {
      out.household = { unit: r.unit.trim(), grams: it.grams / r.amount };
      out.aiUnit = { ...out.household };
    }
    if (Array.isArray(r.measures)) {
      const ms = r.measures.filter(
        (m): m is { unit: string; grams: number } =>
          !!m && typeof m.unit === 'string' && !!m.unit.trim() && typeof m.grams === 'number' && m.grams > 0,
      );
      if (ms.length) out.measures = ms.map((m) => ({ unit: m.unit.trim(), grams: m.grams }));
    }
    if (typeof r.gPerMl === 'number' && r.gPerMl > 0) out.gPerMl = r.gPerMl;
    return out;
  });
}

/** Refined items lose dish info on the server; carry it over by name, or into the only dish there is. */
export function carryDishes(previous: AiDraftItem[], refined: AiDraftItem[]): AiDraftItem[] {
  const byName = new Map(previous.map((p) => [p.name.trim().toLowerCase(), p]));
  const dishIds = new Set(previous.map((p) => p.dish?.id).filter(Boolean));
  const onlyDish = dishIds.size === 1 ? previous.find((p) => p.dish)?.dish : undefined;
  return refined.map((r) => {
    if (r.dish) return r;
    const same = byName.get(r.name.trim().toLowerCase());
    const dish = same?.dish ?? onlyDish;
    return {
      ...r,
      ...(dish ? { dish: { ...dish } } : {}),
      ...(!r.household && same?.household ? { household: { ...same.household } } : {}),
      ...(!r.aiUnit && same?.aiUnit ? { aiUnit: { ...same.aiUnit } } : {}),
      ...(!r.measures && same?.measures ? { measures: same.measures.map((m) => ({ ...m })) } : {}),
      ...(!r.gPerMl && same?.gPerMl ? { gPerMl: same.gPerMl } : {}),
    };
  });
}

/** Dishes in scan order; items without a dish are a dish of their own. */
export function groupPlate(items: AiDraftItem[]): PlateDish[] {
  const out: PlateDish[] = [];
  const byId = new Map<string, PlateDish>();
  for (const it of items) {
    if (it.dish) {
      let g = byId.get(it.dish.id);
      if (!g) {
        g = { key: it.dish.id, name: it.dish.name, quantity: it.dish.quantity, unit: it.dish.unit, items: [] };
        byId.set(it.dish.id, g);
        out.push(g);
      }
      g.items.push(it);
    } else {
      const m = itemMeasure(it);
      out.push({ key: it.id, name: it.name, quantity: m.amount, unit: m.unit, items: [it] });
    }
  }
  return out;
}

/** What to show in an item's amount box: its kitchen measure, or grams. */
export function itemMeasure(it: AiDraftItem): { amount: number; unit: string } {
  if (it.household && it.household.grams > 0) return { amount: round(it.grams / it.household.grams), unit: it.household.unit };
  return { amount: Math.round(it.grams), unit: 'g' };
}

export function itemSnapshot(it: AiDraftItem): Snapshot {
  const s = scaleNutrition(it.per100g, it.microsPer100g ?? {}, 'per100g', it.grams);
  return { ...s.macros, micros: s.micros };
}

export function sumSnapshots(list: Snapshot[]): Snapshot {
  const micros: Record<string, number> = {};
  let calories = 0, protein = 0, carbs = 0, fat = 0, fiber = 0;
  for (const s of list) {
    calories += s.calories || 0; protein += s.protein || 0; carbs += s.carbs || 0; fat += s.fat || 0; fiber += s.fiber || 0;
    for (const [k, v] of Object.entries(s.micros ?? {})) if (typeof v === 'number' && Number.isFinite(v)) micros[k] = (micros[k] ?? 0) + v;
  }
  return { calories, protein, carbs, fat, fiber, micros: micros as Micronutrients };
}

export const dishSnapshot = (d: PlateDish) => sumSnapshots(d.items.map(itemSnapshot));
export const dishGrams = (d: PlateDish) => d.items.reduce((n, it) => n + it.grams, 0);

/** Changing a dish's quantity scales every ingredient in it. */
export function scaleDish(items: AiDraftItem[], dish: PlateDish, quantity: number): AiDraftItem[] {
  if (!(quantity > 0) || !(dish.quantity > 0)) return items;
  const f = quantity / dish.quantity;
  const ids = new Set(dish.items.map((i) => i.id));
  return items.map((it) => {
    if (!ids.has(it.id)) return it;
    return { ...it, grams: it.grams * f, ...(it.dish ? { dish: { ...it.dish, quantity } } : {}) };
  });
}

/** Sets one ingredient by its own measure (kitchen unit or grams). */
export function setItemAmount(items: AiDraftItem[], id: string, amount: number): AiDraftItem[] {
  if (!(amount > 0)) return items;
  return items.map((it) => {
    if (it.id !== id) return it;
    const grams = it.household && it.household.grams > 0 ? amount * it.household.grams : amount;
    return { ...it, grams };
  });
}

const SOURCES = new Set<FoodSource>(['usda', 'off', 'staple', 'custom_food', 'recipe']);

/** One log entry per dish. A dish of one verified food keeps that food's identity. */
export function plateEntries(dishes: PlateDish[], date: string, createdAt: number, mealSlot: string): FoodLogEntry[] {
  return dishes
    .filter((d) => d.items.length > 0)
    .map((d, i) => {
      const single = d.items.length === 1 && !d.items[0].dish ? d.items[0] : null;
      const verified = single?.verifiedSource && SOURCES.has(single.verifiedSource as FoodSource) ? single : null;
      return {
        id: generateId(),
        date,
        mealSlot,
        foodId: verified?.verifiedFoodId || `ai_plate:${d.key}`,
        name: d.name,
        source: (verified?.verifiedSource as FoodSource) ?? 'ai_scan',
        amount: Number(fmtAmount(d.quantity)),
        unit: d.unit,
        nutritionSnapshot: dishSnapshot(d),
        // Keep the plate's order on the timeline.
        createdAt: createdAt + i,
      };
    });
}

/* ---------- Units and the amount keypad ---------- */

export interface UnitOption {
  unit: string;
  /** Grams in one unit. */
  grams: number;
  /** The unit the AI picked. */
  ai?: boolean;
}

const OZ = 28.3495;
const LB = 453.592;
const VOLUME_ML: Array<[string, number]> = [['tbsp', 14.787], ['tsp', 4.929], ['fl oz', 29.574], ['cup', 236.588], ['ml', 1]];
const GENERIC = new Set(['g', 'gram', 'grams', 'oz', 'ounce', 'ounces', 'lb', 'lbs', 'pound', 'pounds', ...VOLUME_ML.map(([u]) => u)]);
const norm = (u: string) => u.trim().toLowerCase();

/**
 * Units offered for an ingredient, MacroFactor order: g, oz | the food's own measures |
 * volume units (from the food's density) and lb.
 */
export function unitOptions(it: AiDraftItem): UnitOption[] {
  const out: UnitOption[] = [{ unit: 'g', grams: 1 }, { unit: 'oz', grams: OZ }];
  const own = new Map<string, UnitOption>();
  const add = (unit: string, grams: number, ai = false) => {
    const k = norm(unit);
    if (!(grams > 0) || GENERIC.has(k)) return;
    const prev = own.get(k);
    if (prev) { if (ai) prev.ai = true; return; }
    own.set(k, { unit: unit.trim(), grams, ...(ai ? { ai: true } : {}) });
  };
  if (it.aiUnit) add(it.aiUnit.unit, it.aiUnit.grams, true);
  for (const m of it.measures ?? []) add(m.unit, m.grams);
  if (it.household) add(it.household.unit, it.household.grams);
  out.push(...[...own.values()].sort((a, b) => a.unit.localeCompare(b.unit)));

  const given = new Map((it.measures ?? []).map((m) => [norm(m.unit), m.grams]));
  const density = it.gPerMl && it.gPerMl > 0 ? it.gPerMl : 1;
  for (const [u, ml] of VOLUME_ML) {
    const g = given.get(u) ?? ml * density;
    out.push({ unit: u, grams: g, ...(it.aiUnit && norm(it.aiUnit.unit) === u ? { ai: true } : {}) });
  }
  out.push({ unit: 'lb', grams: LB });
  return out;
}

/** The option an ingredient is currently measured in. */
export function currentUnit(it: AiDraftItem, options = unitOptions(it)): UnitOption {
  const u = it.household && it.household.grams > 0 ? norm(it.household.unit) : 'g';
  return options.find((o) => norm(o.unit) === u) ?? { unit: it.household?.unit ?? 'g', grams: it.household?.grams ?? 1 };
}

/** Parses keypad input: "2", "1.5", "0,5", "3/4", "1 1/2". */
export function parseAmount(text: string): number {
  const t = text.trim().replace(',', '.').replace(/\s+/g, ' ');
  if (!t) return NaN;
  const mixed = /^(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(t);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(t);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN;
}

/** Sets an ingredient to `amount` of `option` (e.g. 2 large slices). */
export function setItemUnitAmount(items: AiDraftItem[], id: string, amount: number, option: UnitOption): AiDraftItem[] {
  if (!(amount > 0) || !(option.grams > 0)) return items;
  return items.map((it) => {
    if (it.id !== id) return it;
    const next: AiDraftItem = { ...it, grams: amount * option.grams };
    if (option.unit === 'g') delete next.household;
    else next.household = { unit: option.unit, grams: option.grams };
    return next;
  });
}

/** Units for a whole dish: its serving unit, then g and oz. */
export function dishUnitOptions(dish: PlateDish): UnitOption[] {
  const total = dishGrams(dish);
  const first = dish.items[0]?.dish;
  const serving = first?.serving ?? (norm(dish.unit) !== 'g' && norm(dish.unit) !== 'oz' && dish.quantity > 0
    ? { unit: dish.unit, grams: total / dish.quantity }
    : undefined);
  return [
    ...(serving ? [{ unit: serving.unit, grams: serving.grams, ai: true }] : []),
    { unit: 'g', grams: 1 },
    { unit: 'oz', grams: OZ },
  ];
}

/** Sets a dish to `amount` of `option`, scaling every ingredient. */
export function setDishAmount(items: AiDraftItem[], dish: PlateDish, amount: number, option: UnitOption): AiDraftItem[] {
  const total = dishGrams(dish);
  if (!(amount > 0) || !(option.grams > 0) || !(total > 0)) return items;
  const f = (amount * option.grams) / total;
  const ids = new Set(dish.items.map((i) => i.id));
  const serving = dishUnitOptions(dish).find((o) => o.ai);
  return items.map((it) => {
    if (!ids.has(it.id)) return it;
    return {
      ...it,
      grams: it.grams * f,
      ...(it.dish
        ? { dish: { ...it.dish, quantity: amount, unit: option.unit, ...(serving ? { serving: { unit: serving.unit, grams: serving.grams } } : {}) } }
        : {}),
    };
  });
}
