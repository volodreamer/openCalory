'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Heart, MinusCircle, Pencil, X } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';
import { NutrientBreakdown, fmtVal } from './nutrient-breakdown';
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

            <NutrientBreakdown summary={own} />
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
