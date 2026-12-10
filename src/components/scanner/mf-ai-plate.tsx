'use client';

import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUp, ChevronDown, Flame, Loader2, Send, X } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { aggregateDailySummary, type DailySummary, type MacroMetric } from '@/lib/nutrition/daily-summary';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { EASE_EXPRESSIVE, isTestEnvironment, triggerHaptic } from '@/lib/motion';
import {
  dishGrams, dishSnapshot, fmtAmount, groupPlate, itemMeasure, itemSnapshot, plateEntries, scaleDish, setItemAmount,
  type PlateDish,
} from '@/lib/ai/plate';
import { foodEmoji } from '@/components/log/mf-hourly-timeline';
import { NutrientBreakdown } from '@/components/log/nutrient-breakdown';
import { MfPickerPanel, MfTimeSheet } from '@/components/log/mf-pickers';
import type { AiDraftItem } from '@/stores/logger-store';
import type { FoodLogEntry, UserGoals } from '@/types/nutrition';

const FALLBACK_GOALS: UserGoals = {
  id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], updatedAt: 0,
};
const noopSubscribe = () => () => {};
const r0 = (n: number) => Math.round(n || 0);

export interface MfAiPlateProps {
  items: AiDraftItem[];
  date: string;
  mealSlot: string;
  /** Initial log time (ms). */
  createdAt: number;
  onItemsChange: (items: AiDraftItem[]) => void;
  /** Logged: the entries are already saved. */
  onLogged: (entries: FoodLogEntry[]) => void;
  onClose: () => void;
  refine: { value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean; error: string | null };
}

type EditTarget = { kind: 'dish'; dish: PlateDish } | { kind: 'item'; item: AiDraftItem } | null;

function MacroLine({ s, grams }: { s: FoodLogEntry['nutritionSnapshot']; grams: number }) {
  return (
    <span className="block text-[12.8px] leading-[16px] mt-[3px] font-medium text-white tabular-nums truncate">
      <span>{r0(s.calories)}<Flame className="inline w-[10px] h-[11px] -mt-[2px] align-middle" aria-label="kcal" /></span>
      <span className="ml-[8.3px]">{r0(s.protein)}P</span>
      <span className="ml-[8.3px]">{r0(s.fat)}F</span>
      <span className="ml-[8.3px]">{r0(s.carbs)}C</span>
      <span className="ml-[8.3px]">•</span>
      <span className="ml-[8.3px]">{r0(grams)} g</span>
    </span>
  );
}

function AmountBox({ amount, unit, label, onClick }: { amount: number; unit: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={() => { triggerHaptic(6); onClick(); }}
      aria-label={label}
      className="w-[88px] h-[39.5px] shrink-0 rounded-[8px] bg-[#383838] flex flex-col items-center justify-center leading-none"
    >
      <span className="text-[13.6px] text-white tabular-nums">{fmtAmount(amount)}</span>
      <span className="text-[11.2px] text-[#9a9a9a] mt-[3px] max-w-[80px] truncate">{unit}</span>
    </button>
  );
}

function Row({ emoji, name, s, grams, amount, unit, label, onAmount, indent }: {
  emoji: string; name: string; s: FoodLogEntry['nutritionSnapshot']; grams: number; amount: number; unit: string; label: string;
  onAmount: () => void; indent?: boolean;
}) {
  return (
    <div className={`flex items-center gap-0 py-[14.5px] pr-[12.3px] ${indent ? 'pl-0' : 'pl-0'}`}>
      <span className="w-[64px] shrink-0 text-center text-[27px] leading-none" aria-hidden="true">{emoji}</span>
      <div className="flex-1 min-w-0 pr-3">
        <span className="block text-[12.8px] leading-[16px] font-medium text-white line-clamp-2">{name}</span>
        <MacroLine s={s} grams={grams} />
      </div>
      <AmountBox amount={amount} unit={unit} label={label} onClick={onAmount} />
    </div>
  );
}

function SummaryCard({ title, metric, unit, mode }: { title: string; metric: MacroMetric; unit: string; mode: 'plate' | 'day' }) {
  const max = metric.target > 0 ? metric.target / 0.58 : Math.max(metric.consumed, 1);
  return (
    <div className="rounded-[12px] bg-[#1f1f1f] px-4 pt-[14px] pb-[16px]">
      <div className="text-[14.4px] text-white">{title}</div>
      <div className="text-[12.8px] text-[#9a9a9a] mt-0.5 tabular-nums">
        {unit === 'kcal' ? r0(metric.consumed) : Math.round(metric.consumed * 10) / 10} {unit} {mode === 'plate' ? 'in plate' : 'in day'}
      </div>
      <div className="relative mt-[14px] h-[13px] bg-[#2a2a2a] overflow-hidden" aria-hidden="true">
        <span className="absolute inset-y-0 left-0" style={{ width: `${Math.min(100, (metric.consumed / max) * 100)}%`, backgroundColor: `var(--macro-${title === 'Calories' ? 'calories' : title.toLowerCase()})` }} />
        {metric.target > 0 && <span className="absolute top-1/2 -translate-y-1/2 w-[2px] h-[8px] bg-[#8a8a8a]" style={{ left: '58%' }} />}
      </div>
    </div>
  );
}

/** MacroFactor's AI plate: the dishes the AI found, their ingredients, and what logging them does. */
export function MfAiPlate(props: MfAiPlateProps) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(<PlateBody {...props} />, document.body);
}

function PlateBody({ items, date, mealSlot, createdAt, onItemsChange, onLogged, onClose, refine }: MfAiPlateProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(() => { const d = new Date(createdAt); return { hour: d.getHours(), minute: d.getMinutes() }; });
  const [timeOpen, setTimeOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [mode, setMode] = useState<'plate' | 'day'>('plate');
  const [showAll, setShowAll] = useState(true);
  const [edit, setEdit] = useState<EditTarget>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);

  const dishes = useMemo(() => groupPlate(items), [items]);
  const dayLogs = useLiveQuery(() => db.foodLogs.where('date').equals(date).toArray(), [date]);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const goals = useMemo(() => resolveGoalsForDate(userGoals ?? FALLBACK_GOALS, date), [userGoals, date]);

  const stamp = useMemo(() => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d, time.hour, time.minute).getTime();
  }, [date, time]);
  const entries = useMemo(() => plateEntries(dishes, date, stamp, mealSlot), [dishes, date, stamp, mealSlot]);
  const plate: DailySummary = useMemo(() => aggregateDailySummary(entries, goals), [entries, goals]);
  const day: DailySummary = useMemo(() => aggregateDailySummary([...(dayLogs ?? []), ...entries], goals), [dayLogs, entries, goals]);
  const shown = mode === 'plate' ? plate : day;

  const dayPct = day.calories.target > 0 ? Math.min(1, day.calories.consumed / day.calories.target) : 0;
  // Like MacroFactor, the pill names the hour; the wheel still sets minutes.
  const timeLabel = `${time.hour % 12 === 0 ? 12 : time.hour % 12} ${time.hour < 12 ? 'AM' : 'PM'}`;

  const openEdit = (t: EditTarget) => {
    if (!t) return;
    const amount = t.kind === 'dish' ? t.dish.quantity : itemMeasure(t.item).amount;
    setEditText(fmtAmount(amount));
    setEdit(t);
  };
  const applyEdit = () => {
    if (!edit) return;
    const v = Number(editText.replace(',', '.'));
    if (v > 0) onItemsChange(edit.kind === 'dish' ? scaleDish(items, edit.dish, v) : setItemAmount(items, edit.item.id, v));
    setEdit(null);
  };
  const removeEdit = () => {
    if (!edit) return;
    const ids = new Set(edit.kind === 'dish' ? edit.dish.items.map((i) => i.id) : [edit.item.id]);
    onItemsChange(items.filter((i) => !ids.has(i.id)));
    setEdit(null);
  };

  const log = async () => {
    if (busy || entries.length === 0) return;
    setBusy(true);
    try {
      await db.foodLogs.bulkAdd(entries);
      triggerHaptic(14);
      onLogged(entries);
    } catch (err) {
      console.error('Failed to log the plate:', err);
      setBusy(false);
    }
  };

  const isTest = isTestEnvironment();
  const R = 21, L = 2 * Math.PI * R;
  return (
    <motion.div
      initial={isTest ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_EXPRESSIVE }}
      className="fixed inset-0 z-[60] bg-[#141414] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="AI Plate"
      data-no-day-swipe
    >
      <div className="shrink-0 pt-[env(safe-area-inset-top)] pl-[8px] pr-[8px] pb-2 flex items-center gap-[8px] bg-[#141414]">
        <button type="button" onClick={onClose} aria-label="Close" className="w-12 h-12 rounded-full bg-[#333] flex items-center justify-center shrink-0">
          <X className="w-[22px] h-[22px]" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setTimeOpen(true)} aria-label={`Time ${timeLabel}`} className="h-12 min-w-[64px] px-4 rounded-full bg-[#333] text-[13.6px] text-white tabular-nums shrink-0">{timeLabel}</button>
        <div className="relative h-12 w-[101px] shrink-0 flex items-center justify-center" aria-label={`Day calories with this plate: ${r0(day.calories.consumed)} of ${r0(day.calories.target)}`}>
          <svg viewBox="0 0 100 48" className="absolute inset-0 w-full h-full" aria-hidden="true">
            <rect x="1.5" y="1.5" width="97" height="45" rx="22.5" fill="none" stroke="#333" strokeWidth="3" />
            <rect x="1.5" y="1.5" width="97" height="45" rx="22.5" fill="none" stroke="var(--macro-calories)" strokeWidth="3" pathLength={L} strokeDasharray={`${dayPct * L} ${L}`} strokeDashoffset={-L * 0.25} />
          </svg>
          <span className="relative text-[13.6px] text-white tabular-nums">{r0(day.calories.consumed)} / {r0(day.calories.target)}</span>
        </div>
        <div className="flex-1 min-w-0 h-12 rounded-full bg-[#333] flex items-center pl-4 gap-1 overflow-hidden">
          <span className="flex-1 min-w-0 truncate text-[22px] leading-none" aria-hidden="true">{dishes.map((d) => foodEmoji(d.name)).join('')}</span>
          <button type="button" onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top" className="w-12 h-12 rounded-full bg-[#444] flex items-center justify-center shrink-0">
            <ArrowUp className="w-[22px] h-[22px]" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <h2 className="px-4 mt-[26px] mb-[18px] text-[20.8px] font-semibold text-white">AI Plate</h2>
        <div className="mx-4 space-y-3">
          {dishes.map((d) => {
            const isOpen = !!expanded[d.key];
            const multi = d.items.length > 1 || !!d.items[0]?.dish;
            return (
              <div key={d.key} className="rounded-[12px] bg-[#1f1f1f] overflow-hidden" data-testid="ai-plate-dish">
                <Row
                  emoji={foodEmoji(d.name)}
                  name={d.name}
                  s={dishSnapshot(d)}
                  grams={dishGrams(d)}
                  amount={d.quantity}
                  unit={d.unit}
                  label={`Amount of ${d.name}`}
                  onAmount={() => openEdit(d.items.length === 1 && !d.items[0].dish ? { kind: 'item', item: d.items[0] } : { kind: 'dish', dish: d })}
                />
                {multi && (
                  <>
                    <button
                      type="button"
                      onClick={() => setExpanded((e) => ({ ...e, [d.key]: !isOpen }))}
                      aria-expanded={isOpen}
                      className="w-full h-[50.7px] border-t border-[#333] px-4 flex items-center justify-between text-[13.6px] font-medium text-white"
                    >
                      {isOpen ? 'Collapse Ingredients' : 'Expand Ingredients'}
                      <ChevronDown className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    {isOpen && (
                      <div className="border-t border-[#2a2a2a]">
                        {d.items.map((it, i) => {
                          const m = itemMeasure(it);
                          return (
                            <div key={it.id} className={i > 0 ? 'ml-[64px] border-t border-[#333]' : 'ml-[64px]'}>
                              <div className="-ml-[64px]">
                                <Row emoji={foodEmoji(it.name)} name={it.name} s={itemSnapshot(it)} grams={it.grams} amount={m.amount} unit={m.unit} label={`Amount of ${it.name}`} onAmount={() => openEdit({ kind: 'item', item: it })} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        <p className="px-4 mt-[14px] text-[11.5px] text-[#9a9a9a]">OpenFactor AI can make mistakes, so always verify its results.</p>

        <form className="mx-4 mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); refine.onSubmit(); }}>
          <input
            value={refine.value}
            onChange={(e) => refine.onChange(e.target.value)}
            placeholder="Tell AI what to change…"
            aria-label="Tell AI what to change"
            className="flex-1 min-w-0 h-11 rounded-full bg-[#2a2a2a] px-4 text-[15px] text-white placeholder:text-[#7a7a7a] outline-none"
          />
          <button type="submit" disabled={!refine.value.trim() || refine.busy} aria-label="Refine" className="w-11 h-11 rounded-full bg-[#333] flex items-center justify-center disabled:opacity-40">
            {refine.busy ? <Loader2 className="w-[18px] h-[18px] motion-safe:animate-spin" aria-hidden="true" /> : <Send className="w-[18px] h-[18px]" aria-hidden="true" />}
          </button>
        </form>
        {refine.error && <p role="alert" className="px-4 mt-2 text-[13px] text-[#e2607f]">{refine.error}</p>}

        <div className="px-4 mt-10 mb-4 flex items-center justify-between">
          <h2 className="text-[20.8px] font-semibold text-white">Nutrition</h2>
          <div role="radiogroup" aria-label="Show nutrition for" className="h-[40px] p-[4px] rounded-[10px] bg-[#333] flex">
            {(['plate', 'day'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`px-4 rounded-[8px] text-[13.6px] ${mode === m ? 'bg-white text-black' : 'text-white'}`}>
                {m === 'plate' ? 'Plate' : 'Day'}
              </button>
            ))}
          </div>
        </div>
        <div className="mx-4 grid grid-cols-2 gap-2">
          <SummaryCard title="Calories" metric={shown.calories} unit="kcal" mode={mode} />
          <SummaryCard title="Protein" metric={shown.protein} unit="g" mode={mode} />
          <SummaryCard title="Fat" metric={shown.fat} unit="g" mode={mode} />
          <SummaryCard title="Carbs" metric={shown.carbs} unit="g" mode={mode} />
        </div>
        <NutrientBreakdown summary={shown} showAll={showAll} carded />
        <label className="mx-4 mt-6 flex items-center justify-between text-[14.4px] text-white">
          Show all nutrients
          <input type="checkbox" role="switch" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="peer sr-only" />
          <span aria-hidden="true" className={`w-[52px] h-[30px] rounded-full p-[3px] transition-colors ${showAll ? 'bg-white' : 'bg-[#444]'}`}>
            <span className={`block w-[24px] h-[24px] rounded-full transition-transform ${showAll ? 'translate-x-[22px] bg-black' : 'bg-white'}`} />
          </span>
        </label>
      </div>

      <button
        type="button"
        onClick={() => void log()}
        disabled={busy || entries.length === 0}
        className="fixed right-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-[61] h-[48px] px-[16px] rounded-full bg-white text-black text-[15px] shadow-[0_6px_24px_rgba(0,0,0,0.45)] disabled:opacity-60"
      >
        {busy ? 'Logging…' : 'Log Foods'}
      </button>

      <MfTimeSheet open={timeOpen} initial={time} onClose={() => setTimeOpen(false)} onDone={(hour, minute) => { setTime({ hour, minute }); setTimeOpen(false); }} />
      <MfPickerPanel open={edit !== null} label="Change amount" onClose={() => setEdit(null)}>
        {edit && (
          <div className="px-4">
            <div className="text-[17px] text-white mb-3 truncate">{edit.kind === 'dish' ? edit.dish.name : edit.item.name}</div>
            <label className="h-[50px] rounded-[10px] bg-[#383838] flex items-center px-4 gap-3">
              <span className="sr-only">Amount</span>
              <input
                autoFocus
                inputMode="decimal"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') applyEdit(); }}
                aria-label="Amount"
                className="flex-1 min-w-0 bg-transparent text-[17px] text-white outline-none tabular-nums"
              />
              <span className="text-[16px] text-[#9a9a9a]">{edit.kind === 'dish' ? edit.dish.unit : itemMeasure(edit.item).unit}</span>
            </label>
            <div className="pt-4 space-y-1">
              <button type="button" onClick={applyEdit} className="w-full h-[55px] rounded-[10px] bg-white text-black text-[17px]">Done</button>
              <button type="button" onClick={removeEdit} className="w-full h-[50px] text-[17px] text-[#e2607f]">
                {edit.kind === 'dish' ? 'Remove Dish' : 'Remove Ingredient'}
              </button>
            </div>
          </div>
        )}
      </MfPickerPanel>
    </motion.div>
  );
}
