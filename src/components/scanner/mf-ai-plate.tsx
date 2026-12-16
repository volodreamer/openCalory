'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUp, ChevronDown, Flame, Loader2, Minus, Plus, Send, X } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { aggregateDailySummary, type DailySummary, type MacroMetric } from '@/lib/nutrition/daily-summary';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { EASE_EXPRESSIVE, isTestEnvironment, triggerHaptic } from '@/lib/motion';
import {
  currentUnit, dishGrams, dishSnapshot, dishUnitOptions, fmtAmount, groupPlate, itemMeasure, itemSnapshot, parseAmount,
  plateEntries, setDishAmount, setItemUnitAmount, unitOptions,
  type UnitOption,
} from '@/lib/ai/plate';
import { MfAmountKeypad } from './mf-amount-keypad';
import { foodEmoji } from '@/components/log/mf-hourly-timeline';
import { NutrientBreakdown } from '@/components/log/nutrient-breakdown';
import { MfTimeSheet } from '@/components/log/mf-pickers';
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
  /** Estimates a food the AI missed and appends it to the plate. Resolves true on success. */
  addFood?: { onSubmit: (text: string) => Promise<boolean>; busy: boolean; error: string | null };
}

type EditTarget = { kind: 'dish'; key: string } | { kind: 'item'; key: string };
interface EditState {
  target: EditTarget;
  options: UnitOption[];
  unit: UnitOption;
  text: string;
  fresh: boolean;
}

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

function AmountBox({ amount, unit, label, onClick, editing }: {
  amount: number; unit: string; label: string; onClick: () => void;
  editing?: { text: string; fresh: boolean; unit: string } | null;
}) {
  return (
    <button
      type="button"
      onClick={() => { triggerHaptic(6); onClick(); }}
      aria-label={label}
      aria-pressed={!!editing}
      className={`w-[88px] h-[39.5px] shrink-0 rounded-[8px] flex flex-col items-center justify-center leading-none ${
        editing ? 'bg-[#141414] outline outline-2 outline-white' : 'bg-[#383838]'
      }`}
    >
      {editing ? (
        <span className="text-[13.6px] text-white tabular-nums whitespace-pre" data-testid="amount-edit-text">
          <span className={editing.fresh && editing.text ? 'bg-[#2f5f8f]' : ''}>{editing.text}</span>
          {!editing.fresh && <span className="inline-block w-px h-[13px] -mb-[2px] ml-px bg-white motion-safe:animate-pulse" aria-hidden="true" />}
        </span>
      ) : (
        <span className="text-[13.6px] text-white tabular-nums">{fmtAmount(amount)}</span>
      )}
      <span className="text-[11.2px] text-[#9a9a9a] mt-[3px] max-w-[80px] truncate">{editing ? editing.unit : unit}</span>
    </button>
  );
}

/** "+ Add Food": describe what the AI missed; only that gets estimated and added. */
function AddFoodRow({ addFood }: { addFood: NonNullable<MfAiPlateProps['addFood']> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const submit = async () => {
    const t = text.trim();
    if (!t || addFood.busy) return;
    if (await addFood.onSubmit(t)) { setText(''); setOpen(false); }
  };
  return (
    <div className="mx-4 mt-2 rounded-[12px] bg-[#1f1f1f] overflow-hidden" data-testid="ai-plate-add">
      {!open ? (
        <button
          type="button"
          onClick={() => { triggerHaptic(6); setOpen(true); }}
          className="w-full h-[52px] px-4 flex items-center gap-3 text-[14.4px] text-white"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          Add Food
        </button>
      ) : (
        <form className="p-[10px] flex gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={addFood.busy}
            placeholder="What's missing? e.g. 1 tbsp olive oil"
            aria-label="Food to add"
            className="flex-1 min-w-0 h-11 rounded-full bg-[#2a2a2a] px-4 text-[15px] text-white placeholder:text-[#7a7a7a] outline-none disabled:opacity-60"
          />
          <button type="submit" disabled={!text.trim() || addFood.busy} aria-label="Add to plate" className="w-11 h-11 rounded-full bg-white text-black flex items-center justify-center disabled:opacity-40">
            {addFood.busy ? <Loader2 className="w-[18px] h-[18px] motion-safe:animate-spin" aria-hidden="true" /> : <Plus className="w-5 h-5" aria-hidden="true" />}
          </button>
        </form>
      )}
      {addFood.busy && <p className="px-4 pb-3 text-[12.5px] text-[#9a9a9a]" role="status">Estimating… this keeps going if you lock your phone.</p>}
      {addFood.error && <p role="alert" className="px-4 pb-3 text-[13px] text-[#e2607f]">{addFood.error}</p>}
    </div>
  );
}

const SWIPE_OPEN = 88;

/** Swipe a row left to reveal MacroFactor's red remove button. */
function SwipeRow({ id, openId, setOpenId, onRemove, label, children }: {
  id: string; openId: string | null; setOpenId: (id: string | null) => void; onRemove: () => void; label: string;
  children: React.ReactNode;
}) {
  const open = openId === id;
  const [dx, setDx] = useState<number | null>(null);
  const start = useRef<{ x: number; y: number; base: number; horiz: boolean | null } | null>(null);
  const moved = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, base: open ? -SWIPE_OPEN : 0, horiz: null };
    moved.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const st = start.current;
    if (!st) return;
    const mx = e.clientX - st.x, my = e.clientY - st.y;
    if (st.horiz === null) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      st.horiz = Math.abs(mx) > Math.abs(my);
      if (!st.horiz) { start.current = null; return; }
    }
    moved.current = true;
    setDx(Math.max(-SWIPE_OPEN - 24, Math.min(0, st.base + mx)));
  };
  const onPointerUp = () => {
    const st = start.current;
    start.current = null;
    if (!st || !st.horiz || dx === null) { setDx(null); return; }
    const willOpen = dx < -SWIPE_OPEN / 2;
    if (willOpen && !open) triggerHaptic(8);
    setOpenId(willOpen ? id : open ? null : openId);
    setDx(null);
  };

  const x = dx ?? (open ? -SWIPE_OPEN : 0);
  return (
    <div className="relative overflow-hidden" data-testid="swipe-row">
      <div className="absolute inset-y-0 right-0 flex items-center justify-center bg-black" style={{ width: Math.max(0, -x) }} aria-hidden={!open}>
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          onClick={() => { triggerHaptic(12); onRemove(); setOpenId(null); }}
          aria-label={`Remove ${label}`}
          className="w-[52px] h-[52px] rounded-full bg-[#b23a3f] flex items-center justify-center shrink-0"
          style={{ opacity: Math.min(1, -x / SWIPE_OPEN) }}
        >
          <Minus className="w-6 h-6 text-white" aria-hidden="true" />
        </button>
      </div>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; return; }
          if (open) { e.stopPropagation(); e.preventDefault(); setOpenId(null); }
        }}
        className={`relative bg-[#1f1f1f] touch-pan-y ${dx === null ? 'transition-transform duration-200' : ''}`}
        style={{ transform: `translateX(${x}px)` }}
      >
        {children}
      </div>
    </div>
  );
}

function Row({ emoji, name, s, grams, amount, unit, label, onAmount, indent, editing }: {
  emoji: string; name: string; s: FoodLogEntry['nutritionSnapshot']; grams: number; amount: number; unit: string; label: string;
  onAmount: () => void; indent?: boolean; editing?: { text: string; fresh: boolean; unit: string } | null;
}) {
  return (
    <div className={`flex items-center gap-0 py-[14.5px] pr-[12.3px] ${indent ? 'pl-0' : 'pl-0'}`}>
      <span className="w-[64px] shrink-0 text-center text-[27px] leading-none" aria-hidden="true">{emoji}</span>
      <div className="flex-1 min-w-0 pr-3">
        <span className="block text-[12.8px] leading-[16px] font-medium text-white line-clamp-2">{name}</span>
        <MacroLine s={s} grams={grams} />
      </div>
      <AmountBox amount={amount} unit={unit} label={label} onClick={onAmount} editing={editing} />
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

function PlateBody({ items, date, mealSlot, createdAt, onItemsChange, onLogged, onClose, refine, addFood }: MfAiPlateProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(() => { const d = new Date(createdAt); return { hour: d.getHours(), minute: d.getMinutes() }; });
  const [timeOpen, setTimeOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [mode, setMode] = useState<'plate' | 'day'>('plate');
  const [showAll, setShowAll] = useState(true);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [swipeOpen, setSwipeOpen] = useState<string | null>(null);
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

  /** Applies keypad text and unit to the plate; returns the new items. */
  const commit = (e: EditState | null, base = items): AiDraftItem[] => {
    if (!e) return base;
    const v = parseAmount(e.text);
    if (!(v > 0)) return base;
    if (e.target.kind === 'item') return setItemUnitAmount(base, e.target.key, v, e.unit);
    const dish = groupPlate(base).find((d) => d.key === e.target.key);
    return dish ? setDishAmount(base, dish, v, e.unit) : base;
  };
  const openEdit = (t: EditTarget) => {
    setSwipeOpen(null);
    // Tapping another box first saves the one being edited.
    const base = edit ? commit(edit) : items;
    if (edit && base !== items) onItemsChange(base);
    if (t.kind === 'item') {
      const it = base.find((i) => i.id === t.key);
      if (!it) return;
      const options = unitOptions(it);
      setEdit({ target: t, options, unit: currentUnit(it, options), text: fmtAmount(itemMeasure(it).amount), fresh: true });
    } else {
      const d = groupPlate(base).find((x) => x.key === t.key);
      if (!d) return;
      const options = dishUnitOptions(d);
      const unit = options.find((o) => o.unit === d.unit) ?? { unit: d.unit, grams: dishGrams(d) / (d.quantity || 1) };
      setEdit({ target: t, options, unit, text: fmtAmount(d.quantity), fresh: true });
    }
  };
  const applyEdit = () => {
    const next = commit(edit);
    if (next !== items) onItemsChange(next);
    setEdit(null);
  };
  const removeIds = (ids: string[]) => {
    const drop = new Set(ids);
    onItemsChange(items.filter((i) => !drop.has(i.id)));
    if (edit && (drop.has(edit.target.key) || edit.target.kind === 'dish')) setEdit(null);
  };
  const editingFor = (kind: EditTarget['kind'], key: string) =>
    edit && edit.target.kind === kind && edit.target.key === key ? { text: edit.text, fresh: edit.fresh, unit: edit.unit.unit } : null;

  // Keep the box being edited above the keypad.
  useEffect(() => {
    if (!edit) return;
    const el = scrollRef.current?.querySelector<HTMLElement>('[aria-pressed="true"][aria-label^="Amount of"]');
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [edit?.target.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const log = async (finalEntries = entries) => {
    if (busy || finalEntries.length === 0) return;
    setBusy(true);
    try {
      await db.foodLogs.bulkAdd(finalEntries);
      triggerHaptic(14);
      onLogged(finalEntries);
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

      <div ref={scrollRef} className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${edit ? 'pb-[360px]' : 'pb-[calc(7rem+env(safe-area-inset-bottom))]'}`}>
        <h2 className="px-4 mt-[26px] mb-[18px] text-[20.8px] font-semibold text-white">AI Plate</h2>
        <div className="mx-4 space-y-3">
          {dishes.map((d) => {
            const isOpen = !!expanded[d.key];
            const multi = d.items.length > 1 || !!d.items[0]?.dish;
            return (
              <div key={d.key} className="rounded-[12px] bg-[#1f1f1f] overflow-hidden" data-testid="ai-plate-dish">
                {(() => {
                  const solo = d.items.length === 1 && !d.items[0].dish;
                  const target: EditTarget = solo ? { kind: 'item', key: d.items[0].id } : { kind: 'dish', key: d.key };
                  return (
                    <SwipeRow id={`dish:${d.key}`} openId={swipeOpen} setOpenId={setSwipeOpen} label={d.name} onRemove={() => removeIds(d.items.map((i) => i.id))}>
                      <Row
                        emoji={foodEmoji(d.name)}
                        name={d.name}
                        s={dishSnapshot(d)}
                        grams={dishGrams(d)}
                        amount={d.quantity}
                        unit={d.unit}
                        label={`Amount of ${d.name}`}
                        editing={editingFor(target.kind, target.key)}
                        onAmount={() => openEdit(target)}
                      />
                    </SwipeRow>
                  );
                })()}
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
                            <SwipeRow key={it.id} id={`item:${it.id}`} openId={swipeOpen} setOpenId={setSwipeOpen} label={it.name} onRemove={() => removeIds([it.id])}>
                              <div className={i > 0 ? 'ml-[64px] border-t border-[#333]' : 'ml-[64px]'}>
                                <div className="-ml-[64px]">
                                  <Row emoji={foodEmoji(it.name)} name={it.name} s={itemSnapshot(it)} grams={it.grams} amount={m.amount} unit={m.unit} label={`Amount of ${it.name}`} editing={editingFor('item', it.id)} onAmount={() => openEdit({ kind: 'item', key: it.id })} />
                                </div>
                              </div>
                            </SwipeRow>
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
        {addFood && <AddFoodRow addFood={addFood} />}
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

      {!edit && <button
        type="button"
        onClick={() => void log()}
        disabled={busy || entries.length === 0}
        className="fixed right-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-[61] h-[48px] px-[16px] rounded-full bg-white text-black text-[15px] shadow-[0_6px_24px_rgba(0,0,0,0.45)] disabled:opacity-60"
      >
        {busy ? 'Logging…' : 'Log Foods'}
      </button>}

      <MfTimeSheet open={timeOpen} initial={time} onClose={() => setTimeOpen(false)} onDone={(hour, minute) => { setTime({ hour, minute }); setTimeOpen(false); }} />
      {edit && (
        <MfAmountKeypad
          text={edit.text}
          fresh={edit.fresh}
          onText={(text, fresh) => setEdit((e) => (e ? { ...e, text, fresh } : e))}
          options={edit.options}
          unit={edit.unit.unit}
          onUnit={(unit) => setEdit((e) => (e ? { ...e, unit, fresh: false } : e))}
          onDone={applyEdit}
          onLog={() => {
            const next = commit(edit);
            setEdit(null);
            if (next !== items) onItemsChange(next);
            void log(plateEntries(groupPlate(next), date, stamp, mealSlot));
          }}
        />
      )}
    </motion.div>
  );
}
