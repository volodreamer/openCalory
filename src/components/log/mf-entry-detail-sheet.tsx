'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Heart, MinusCircle, Pencil, X } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { aggregateDailySummary, type MicroMetric } from '@/lib/nutrition/daily-summary';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { getServingOptionsForFood, scaleFoodByOption } from '@/lib/nutrition/scaling';
import { togglePinEntry } from '@/lib/foods/search-history';
import { EASE_EXPRESSIVE, isTestEnvironment, triggerHaptic } from '@/lib/motion';
import { resolveFoodForEntry, scaleSnapshotProportionally } from '@/components/logging/edit-log-entry-drawer';
import { CustomFoodModal } from '@/components/recipes/custom-food-modal';
import { useLoggerStore } from '@/stores/logger-store';
import { cloneEntrySnapshot } from './diary-entries-view';
import { foodEmoji } from './mf-hourly-timeline';
import { MfTimeSheet } from './mf-pickers';
import type { FoodItem, FoodLogEntry, UserGoals } from '@/types/nutrition';

const FALLBACK_GOALS: UserGoals = {
  id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], updatedAt: 0,
};

type Snapshot = FoodLogEntry['nutritionSnapshot'];

/** Breakdown rows in MacroFactor's order and wording. 'macro' rows read the macro fields. */
type Row = { key: string; label: string; macro?: 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'net' };
const SECTIONS: Array<{ title: string; color: string; rows: Row[] }> = [
  { title: 'Carb Breakdown', color: 'var(--macro-carbs)', rows: [
    { key: 'carbs', label: 'Carbs', macro: 'carbs' }, { key: 'fiber', label: 'Fiber', macro: 'fiber' },
    { key: 'net', label: 'Net (Non-fiber)', macro: 'net' }, { key: 'starchG', label: 'Starch' },
    { key: 'sugarG', label: 'Sugars' }, { key: 'addedSugarG', label: 'Sugars Added' },
  ] },
  { title: 'Fat Breakdown', color: 'var(--macro-fat)', rows: [
    { key: 'fat', label: 'Fat', macro: 'fat' }, { key: 'monounsaturatedFatG', label: 'Monounsaturated' },
    { key: 'polyunsaturatedFatG', label: 'Polyunsaturated' }, { key: 'omega3G', label: 'Omega-3' },
    { key: 'omega3AlaG', label: 'Omega-3 ALA' }, { key: 'omega3DhaG', label: 'Omega-3 DHA' },
    { key: 'omega3EpaG', label: 'Omega-3 EPA' }, { key: 'omega6G', label: 'Omega-6' },
    { key: 'saturatedFatG', label: 'Saturated' }, { key: 'transFatG', label: 'Trans Fat' },
  ] },
  { title: 'Protein Breakdown', color: 'var(--macro-protein)', rows: [
    { key: 'protein', label: 'Protein', macro: 'protein' },
    ...['Cysteine', 'Histidine', 'Isoleucine', 'Leucine', 'Lysine', 'Methionine', 'Phenylalanine', 'Threonine', 'Tryptophan', 'Tyrosine', 'Valine']
      .map((n) => ({ key: `${n.toLowerCase()}G`, label: n })),
  ] },
  { title: 'Vitamins', color: '#8b7cf0', rows: [
    { key: 'vitaminB1Mg', label: 'B1, Thiamine' }, { key: 'vitaminB2Mg', label: 'B2, Riboflavin' },
    { key: 'vitaminB3Mg', label: 'B3, Niacin' }, { key: 'vitaminB5Mg', label: 'B5, Pantothenic Acid' },
    { key: 'vitaminB6Mg', label: 'B6, Pyridoxine' }, { key: 'vitaminB12Mcg', label: 'B12, Cobalamin' },
    { key: 'folateMcg', label: 'Folate' }, { key: 'vitaminAMcg', label: 'Vitamin A' }, { key: 'vitaminCMg', label: 'Vitamin C' },
    { key: 'vitaminDMcg', label: 'Vitamin D' }, { key: 'vitaminEMg', label: 'Vitamin E' }, { key: 'vitaminKMcg', label: 'Vitamin K' },
  ] },
  { title: 'Minerals', color: '#e2607f', rows: [
    { key: 'calciumMg', label: 'Calcium' }, { key: 'copperMg', label: 'Copper' }, { key: 'ironMg', label: 'Iron' },
    { key: 'magnesiumMg', label: 'Magnesium' }, { key: 'manganeseMg', label: 'Manganese' }, { key: 'phosphorusMg', label: 'Phosphorus' },
    { key: 'potassiumMg', label: 'Potassium' }, { key: 'seleniumMcg', label: 'Selenium' }, { key: 'sodiumMg', label: 'Sodium' },
    { key: 'zincMg', label: 'Zinc' },
  ] },
  { title: 'Other', color: '#3f6fd8', rows: [
    { key: 'calories', label: 'Calories', macro: 'calories' }, { key: 'alcoholG', label: 'Alcohol' },
    { key: 'caffeineMg', label: 'Caffeine' }, { key: 'cholesterolMg', label: 'Cholesterol' },
    { key: 'cholineMg', label: 'Choline' }, { key: 'waterG', label: 'Water' },
  ] },
];

/** Limits: the shaded band runs from 0 to the target. Everything else with a target is a floor. */
const CEILINGS = new Set(['saturatedFatG', 'transFatG', 'addedSugarG', 'cholesterolMg', 'caffeineMg', 'alcoholG', 'sodiumMg']);
/** The target tick sits at this share of the bar, as in MacroFactor. */
const TICK = 0.58;

const fmtVal = (n: number) => {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 100) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
};

function NutrientBar({ label, value, target, unit, color, kind }: {
  label: string; value: number; target: number; unit: string; color: string; kind: 'macro' | 'floor' | 'ceiling';
}) {
  const hasTarget = target > 0;
  const pct = hasTarget ? Math.round((value / target) * 100) : 0;
  const max = hasTarget ? target / TICK : Math.max(value, 1);
  const fill = hasTarget ? Math.min(1, value / max) : 0;
  const band = !hasTarget ? [0, 1] : kind === 'floor' ? [TICK * 0.8, 1] : kind === 'ceiling' ? [0, TICK] : null;
  return (
    <div className="px-4 pb-[29px]" data-testid={`nutrient-${label}`}>
      <div className="h-5 grid grid-cols-[1fr_auto_4.2rem] items-center gap-2 text-[15px]">
        <span className="font-medium text-white truncate">{label}</span>
        <span className="text-[14px] text-white tabular-nums whitespace-nowrap">{hasTarget ? `${fmtVal(value)} / ${fmtVal(target)} ${unit}` : `${fmtVal(value)} ${unit}`}</span>
        <span className="text-[14px] text-white text-right tabular-nums">{hasTarget ? `${pct}%` : 'No Target'}</span>
      </div>
      <div className="relative mt-[10px] h-[15px] bg-[#2a2a2a] overflow-hidden" aria-hidden="true">
        {band && <span className="absolute inset-y-0" style={{ left: `${band[0] * 100}%`, width: `${(band[1] - band[0]) * 100}%`, backgroundColor: color, opacity: 0.28 }} />}
        {fill > 0 && <span className="absolute inset-y-0 left-0" style={{ width: `max(${fill * 100}%, 3px)`, backgroundColor: color }} />}
        {hasTarget && <span className="absolute top-1/2 -translate-y-1/2 w-[2px] h-[8px] bg-[#8a8a8a]" style={{ left: `${TICK * 100}%` }} />}
      </div>
    </div>
  );
}

function Ring({ pct, color, label }: { pct: number; color: string; label: string }) {
  const r = 24.5, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-[53px] h-[53px]">
        <svg viewBox="0 0 53 53" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle cx="26.5" cy="26.5" r={r} fill="none" stroke="#333" strokeWidth="2.2" />
          {p > 0 && <circle cx="26.5" cy="26.5" r={r} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} />}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[14px] text-white tabular-nums">{Math.round(pct)}%</span>
      </div>
      <span className="text-[13px] text-[#9a9a9a]">{label}</span>
    </div>
  );
}

const noopSubscribe = () => () => {};

/** MacroFactor's food detail: change amount and time, see impact on targets and every nutrient. */
export function MfEntryDetailSheet({ entry, onClose }: { entry: FoodLogEntry; onClose: () => void }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(<DetailBody key={entry.id} entry={entry} onClose={onClose} />, document.body);
}

function DetailBody({ entry, onClose }: { entry: FoodLogEntry; onClose: () => void }) {
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);
  const setEditingEntry = useLoggerStore((s) => s.setEditingEntry);
  const [amountText, setAmountText] = useState(() => String(Number((entry.amount ?? 0).toFixed(2))));
  const [unit, setUnit] = useState(entry.unit || 'serving');
  const [time, setTime] = useState(() => {
    const d = new Date(Number.isFinite(entry.createdAt) && entry.createdAt > 0 ? entry.createdAt : Date.now());
    return { hour: d.getHours(), minute: d.getMinutes() };
  });
  const [timeOpen, setTimeOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [food, setFood] = useState<FoodItem | null>(null);

  useEffect(() => {
    let live = true;
    void resolveFoodForEntry(entry).then((f) => { if (live) setFood(f); });
    return () => { live = false; };
  }, [entry]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !timeOpen) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, timeOpen]);

  const pinKind: 'food' | 'recipe' = entry.source === 'recipe' || entry.foodId?.startsWith('recipe:') ? 'recipe' : 'food';
  const pinRef = pinKind === 'recipe' && entry.foodId.startsWith('recipe:') ? entry.foodId.slice(7) : entry.foodId;
  const pinned = useLiveQuery(() => db.pinnedFoods.get(`${pinKind}:${pinRef}`), [pinKind, pinRef]);
  const dayLogs = useLiveQuery(() => db.foodLogs.where('date').equals(entry.date).toArray(), [entry.date]);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const goals = useMemo(() => resolveGoalsForDate(userGoals ?? FALLBACK_GOALS, entry.date), [userGoals, entry.date]);

  const amount = Math.max(0, Number(amountText.replace(',', '.')) || 0);
  const options = useMemo(() => (food ? getServingOptionsForFood(food) : []), [food]);
  const snapshot: Snapshot = useMemo(() => {
    if (unit !== entry.unit && food) {
      const opt = options.find((o) => o.unit === unit || o.id === unit);
      if (opt) {
        const scaled = scaleFoodByOption(food, amount, opt);
        return { ...scaled.macros, micros: scaled.micros };
      }
    }
    return scaleSnapshotProportionally(entry.nutritionSnapshot, entry.amount, amount);
  }, [unit, entry, food, options, amount]);

  const live: FoodLogEntry = useMemo(() => ({ ...entry, amount, unit, nutritionSnapshot: snapshot }), [entry, amount, unit, snapshot]);
  const own = useMemo(() => aggregateDailySummary([live], goals), [live, goals]);
  const day = useMemo(
    () => aggregateDailySummary([...(dayLogs ?? []).filter((e) => e.id !== entry.id), live], goals),
    [dayLogs, entry.id, live, goals]
  );

  const kcal = snapshot.calories || 0;
  const macroKcal = (snapshot.protein || 0) * 4 + (snapshot.carbs || 0) * 4 + (snapshot.fat || 0) * 9;
  const share = (k: number) => (macroKcal > 0 ? Math.round((k / macroKcal) * 100) : 0);

  const timeLabel = (() => {
    const h12 = time.hour % 12 === 0 ? 12 : time.hour % 12;
    return `${h12}:${String(time.minute).padStart(2, '0')} ${time.hour < 12 ? 'AM' : 'PM'}`;
  })();

  const save = async () => {
    const [y, m, d] = entry.date.split('-').map(Number);
    const orig = new Date(Number.isFinite(entry.createdAt) && entry.createdAt > 0 ? entry.createdAt : Date.now());
    const createdAt = orig.getHours() === time.hour && orig.getMinutes() === time.minute
      ? entry.createdAt
      : new Date(y, m - 1, d, time.hour, time.minute, orig.getSeconds(), 0).getTime();
    const changed = createdAt !== entry.createdAt || amount !== entry.amount || unit !== entry.unit;
    if (changed && amount > 0) {
      const before = cloneEntrySnapshot(entry);
      await db.foodLogs.put({ ...entry, amount, unit, nutritionSnapshot: snapshot, createdAt });
      showUndoToast({ message: `Updated ${entry.name}`, onUndo: async () => { await db.foodLogs.put(before); } });
    }
    triggerHaptic(10);
    onClose();
  };

  const remove = async () => {
    const before = cloneEntrySnapshot(entry);
    await db.foodLogs.delete(entry.id);
    triggerHaptic(12);
    showUndoToast({ message: `Removed ${entry.name}`, onUndo: async () => { await db.foodLogs.put(before); } });
    onClose();
  };

  const customDraft: FoodItem = useMemo(() => ({
    id: `custom_food:${crypto.randomUUID()}`, source: 'custom_food', name: entry.name, basis: 'perServing',
    servingSize: amount || 1, servingUnit: unit,
    nutrientsPerBasis: { calories: snapshot.calories, protein: snapshot.protein, carbs: snapshot.carbs, fat: snapshot.fat, fiber: snapshot.fiber ?? 0 },
    micronutrientsPerBasis: { ...(snapshot.micros ?? {}) }, updatedAt: 0,
  }), [entry.name, amount, unit, snapshot]);

  const isTest = isTestEnvironment();
  const topBars = [
    { m: day.calories, color: 'var(--macro-calories)', label: null },
    { m: day.protein, color: 'var(--macro-protein)', label: 'P' },
    { m: day.fat, color: 'var(--macro-fat)', label: 'F' },
    { m: day.carbs, color: 'var(--macro-carbs)', label: 'C' },
  ];
  const macroCols = [
    { v: snapshot.protein, label: 'Protein', pct: share((snapshot.protein || 0) * 4), bg: '#6b2b1d' },
    { v: snapshot.fat, label: 'Fat', pct: share((snapshot.fat || 0) * 9), bg: '#6a5612' },
    { v: snapshot.carbs, label: 'Carbs', pct: share((snapshot.carbs || 0) * 4), bg: '#145a2e' },
  ];

  const rowFor = (row: Row, color: string) => {
    let value = 0, target = 0, unitLabel = 'g';
    let kind: 'macro' | 'floor' | 'ceiling' = 'floor';
    if (row.macro) {
      kind = row.macro === 'fiber' ? 'floor' : 'macro';
      if (row.macro === 'net') { value = Math.max(0, (snapshot.carbs || 0) - (snapshot.fiber || 0)); }
      else {
        const metric = own[row.macro];
        value = metric.consumed; target = metric.target;
        unitLabel = row.macro === 'calories' ? 'kcal' : 'g';
      }
    } else {
      const metric: MicroMetric | undefined = own.micros[row.key];
      value = Number(snapshot.micros?.[row.key]) || 0;
      target = metric?.target ?? 0;
      unitLabel = metric?.unit ?? (row.key.endsWith('Mcg') ? 'mcg' : row.key.endsWith('Mg') ? 'mg' : 'g');
      if (CEILINGS.has(row.key)) kind = 'ceiling';
    }
    return <NutrientBar key={row.key} label={row.label} value={value} target={target} unit={unitLabel} color={color} kind={kind} />;
  };

  return (
    <>
      {!customOpen && <motion.div
        initial={isTest ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-[60] bg-[#141414] flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-label={entry.name}
        data-no-day-swipe
      >
        <div className="pt-[calc(env(safe-area-inset-top)+12px)] px-4">
          <div className="grid grid-cols-4 gap-[10.1px]" aria-label="Day totals with this food">
            {topBars.map(({ m, color, label }, i) => (
              <div key={i} className="min-w-0">
                <div className="text-[13px] text-white tabular-nums whitespace-nowrap">
                  {label ? <span className="font-bold mr-1">{label}</span> : <span aria-hidden="true">🔥</span>}
                  {Math.round(m.consumed)} / {Math.round(m.target)}
                </div>
                <div className="mt-1 h-[4.3px] bg-[#333] overflow-hidden"><div className="h-full" style={{ width: `${Math.min(100, m.percent)}%`, backgroundColor: color }} /></div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 mt-2.5 mb-3">
            <span className="w-10 h-10 rounded-full border border-[#3a3a3a] flex items-center justify-center text-[20px]" aria-hidden="true">{foodEmoji(entry.name)}</span>
            <button type="button" onClick={() => setTimeOpen(true)} aria-label={`Time ${timeLabel}`} className="ml-auto h-[39.5px] px-5 rounded-full bg-[#383838] text-[16px] text-white tabular-nums">{timeLabel}</button>
            <button type="button" onClick={() => void save()} className="h-[39.5px] px-6 rounded-full bg-white text-black text-[16px]">Done</button>
          </div>
        </div>

        <motion.div
          initial={isTest ? false : { y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.26, ease: EASE_EXPRESSIVE }}
          className="flex-1 min-h-0 bg-[#1f1f1f] rounded-t-[20px] flex flex-col"
        >
          <div className="relative flex items-center justify-center h-[62px] px-14 shrink-0">
            <button type="button" onClick={onClose} aria-label="Close" className="absolute left-3 w-[34px] h-[34px] rounded-full bg-[#383838] flex items-center justify-center">
              <X className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
            <h2 className="text-[17px] text-[#e6e6e6] truncate">{entry.name}</h2>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            {entry.note?.trim() && <p className="px-6 -mt-1 mb-3 text-center text-[13px] text-[#9a9a9a] whitespace-pre-wrap">{entry.note.trim()}</p>}
            <div className="grid grid-cols-4 items-end px-4">
              <div className="text-center">
                <div className="text-[34px] font-bold leading-none text-white tabular-nums">{Math.round(kcal)}</div>
                <div className="text-[14px] text-[#8a8a8a] mt-1">Calories</div>
              </div>
              {macroCols.map((c) => (
                <div key={c.label} className="text-center">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[12.5px] text-white tabular-nums" style={{ backgroundColor: c.bg }}>{c.pct}%</span>
                  <div className="mt-2 text-[19px] font-bold leading-none text-white tabular-nums">{fmtVal(c.v || 0)}</div>
                  <div className="text-[14px] text-[#8a8a8a] mt-1">{c.label}</div>
                </div>
              ))}
            </div>

            <div className="flex gap-5 px-6 mt-3">
              {[
                { label: 'Remove', icon: <MinusCircle className="w-5 h-5" aria-hidden="true" />, onClick: () => void remove() },
                { label: pinned ? 'Favorited' : 'Favorite', icon: <Heart className="w-5 h-5" fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />, onClick: () => { triggerHaptic(8); void togglePinEntry(pinKind, pinRef); } },
                { label: 'To Custom', icon: <span className="text-[17px] leading-none" aria-hidden="true">🍞</span>, onClick: () => setCustomOpen(true) },
                { label: 'Details', icon: <Pencil className="w-[18px] h-[18px]" aria-hidden="true" />, onClick: () => { onClose(); setEditingEntry(entry); } },
              ].map((a) => (
                <button key={a.label} type="button" onClick={a.onClick} aria-pressed={a.label === 'Favorited' ? true : undefined} className="flex flex-col items-center gap-1.5 min-w-[3.5rem]">
                  <span className="w-[38px] h-[38px] rounded-[10px] bg-[#2f2f2f] flex items-center justify-center text-white">{a.icon}</span>
                  <span className="text-[13.5px] text-white whitespace-nowrap">{a.label}</span>
                </button>
              ))}
            </div>

            <div className="mx-4 mt-4 border-t border-[#333]" />
            <h3 className="px-4 mt-5 mb-4 text-[19px] font-semibold text-[#e6e6e6]">Impact on Targets</h3>
            <div className="grid grid-cols-4 px-2">
              <Ring pct={own.calories.percent} color="var(--macro-calories)" label="Calories" />
              <Ring pct={own.protein.percent} color="var(--macro-protein)" label="Protein" />
              <Ring pct={own.fat.percent} color="var(--macro-fat)" label="Fat" />
              <Ring pct={own.carbs.percent} color="var(--macro-carbs)" label="Carbs" />
            </div>

            {SECTIONS.map((sec) => (
              <section key={sec.title} aria-label={sec.title}>
                <h3 className="px-4 mt-7 mb-4 text-[19px] font-bold text-white">{sec.title}</h3>
                {sec.rows.map((r) => rowFor(r, sec.color))}
              </section>
            ))}
          </div>
          <div className="shrink-0 border-t border-[#2a2a2a] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center gap-2.5 bg-[#1f1f1f]">
            <label className="flex-1 min-w-0 h-[46px] rounded-[8px] bg-[#383838] flex items-center px-4 gap-3">
              <span className="sr-only">Amount</span>
              <input
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void save(); }}
                aria-label="Amount"
                className="flex-1 min-w-0 bg-transparent text-[16px] text-white outline-none tabular-nums"
              />
              {options.length > 1 ? (
                <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} className="bg-transparent text-[16px] text-white text-right outline-none max-w-[45%]">
                  {!options.some((o) => o.unit === unit) && <option value={unit}>{unit}</option>}
                  {options.map((o) => <option key={o.id} value={o.unit} className="bg-[#2b2b2b]">{o.unit}</option>)}
                </select>
              ) : (
                <span className="text-[16px] text-white truncate max-w-[45%]">{unit}</span>
              )}
            </label>
            <button type="button" onClick={() => void save()} className="h-[46px] px-5 rounded-[8px] bg-white text-black text-[16px]">Done</button>
          </div>
        </motion.div>
      </motion.div>}

      <MfTimeSheet
        open={timeOpen}
        initial={time}
        onClose={() => setTimeOpen(false)}
        onDone={(hour, minute) => { setTime({ hour, minute }); setTimeOpen(false); }}
      />
      <CustomFoodModal open={customOpen} initialFood={customDraft} onClose={() => setCustomOpen(false)} onSaved={() => setCustomOpen(false)} />
    </>
  );
}
