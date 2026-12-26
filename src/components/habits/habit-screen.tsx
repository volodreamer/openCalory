'use client';

import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { InsightsHeader } from '@/components/insights/insights-shared';
import { db, generateId } from '@/lib/db/opencalory-db';
import { localeTag } from '@/lib/i18n/locale';
import { triggerHaptic } from '@/lib/motion';
import { getTodayIsoDate } from '@/stores/logger-store';
import { logTimestamp } from '@/lib/nutrition/log-time';
import { kgToLb, lbToKg, resolveUnitSystem } from '@/lib/nutrition/unit-conversion';
import { saveBodyMetric } from '@/lib/body-metrics';
import type { FoodLogEntry, UserGoals, WeightLogEntry } from '@/types/nutrition';

export type HabitKind = 'weigh-in' | 'food';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const asDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const addDays = (iso: string, n: number) => {
  const d = asDate(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d.getFullYear(), d.getMonth(), d.getDate());
};

/** Hand-entered daily totals are Quick Add entries with this id prefix, so they can be edited later. */
export const DAY_ENTRY_PREFIX = 'day-entry-';

export type DayState = 'tracked' | 'fasting' | 'untracked';

/** Consecutive tracked days ending today, or yesterday if today isn't tracked yet. */
export function habitStreak(tracked: Set<string>, today: string): number {
  let day = tracked.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (tracked.has(day)) { n++; day = addDays(day, -1); }
  return n;
}

/** Monday-first month grid, always 6 weeks, with days from the neighbouring months. */
export function monthGrid(year: number, month: number): Array<{ iso: string; inMonth: boolean }> {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const start = isoOf(year, month, 1);
  return Array.from({ length: 42 }, (_, i) => {
    const iso = addDays(start, i - lead);
    return { iso, inMonth: asDate(iso).getMonth() === month };
  });
}

export function HabitScreen({ kind }: { kind: HabitKind }) {
  const today = getTodayIsoDate();
  const weights = useLiveQuery(() => db.weightLogs.toArray(), []);
  const foodLogs = useLiveQuery(() => db.foodLogs.toArray(), []);
  const goals = useLiveQuery(() => db.userGoals.get('active'), []);
  const unit = goals ? (resolveUnitSystem(goals) === 'imperial' ? 'lb' : 'kg') : 'kg';
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [openDay, setOpenDay] = useState<string | null>(null);

  const kcalByDate = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of foodLogs ?? []) m.set(f.date, (m.get(f.date) ?? 0) + (f.nutritionSnapshot?.calories ?? 0));
    return m;
  }, [foodLogs]);
  const weightByDate = useMemo(() => {
    const m = new Map<string, WeightLogEntry>();
    for (const w of [...(weights ?? [])].sort((a, b) => a.createdAt - b.createdAt)) m.set(w.date, w);
    return m;
  }, [weights]);
  const fasting = useMemo(() => new Set(goals?.fastingDays ?? []), [goals]);

  const stateOf = (iso: string): DayState => {
    if (kind === 'weigh-in') return weightByDate.has(iso) ? 'tracked' : 'untracked';
    if ((kcalByDate.get(iso) ?? 0) > 0) return 'tracked';
    return fasting.has(iso) ? 'fasting' : 'untracked';
  };
  const trackedSet = useMemo(() => {
    const s = new Set<string>();
    if (kind === 'weigh-in') for (const d of weightByDate.keys()) s.add(d);
    else { for (const [d, k] of kcalByDate) if (k > 0) s.add(d); for (const d of fasting) s.add(d); }
    return s;
  }, [kind, weightByDate, kcalByDate, fasting]);

  const color = kind === 'weigh-in' ? 'var(--mf-weigh-in, #5cba85)' : '#5b9bff';
  const title = kind === 'weigh-in' ? 'Weigh-In' : 'Food Logging';
  const todayWeight = weightByDate.get(today);
  const todayValue = kind === 'weigh-in'
    ? (todayWeight ? (unit === 'lb' ? kgToLb(todayWeight.weightKg) : todayWeight.weightKg).toFixed(1) : '--')
    : ((kcalByDate.get(today) ?? 0) > 0 ? String(Math.round(kcalByDate.get(today)!)) : '--');
  const streak = habitStreak(trackedSet, today);
  const tag = localeTag();
  const weekdayNames = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(tag, { weekday: 'short' }));
  const monthNames = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString(tag, { month: 'long' }));
  const years = useMemo(() => {
    const ys = new Set<number>([new Date().getFullYear()]);
    for (const d of trackedSet) ys.add(Number(d.slice(0, 4)));
    return [...ys].sort((a, b) => a - b);
  }, [trackedSet]);

  const shift = (n: number) => {
    triggerHaptic(5);
    setCursor(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  };

  return (
    <AppShell>
      <div className="pb-10">
        <InsightsHeader title={title} />
        <div className="max-w-3xl mx-auto">
          <section className="mf-hero-band px-4 pt-5 pb-6" aria-label={`${title} calendar`}>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-[1rem] text-muted-foreground">Today</div>
                <div className="text-foreground text-[2.4rem] leading-none mt-1 tabular-nums" data-testid="habit-today">
                  {todayValue}<span className="text-[1.05rem] text-muted-foreground ml-1">{kind === 'weigh-in' ? unit : 'kcal'}</span>
                </div>
              </div>
              <div>
                <div className="text-[1rem] text-muted-foreground">Streak</div>
                <div className="text-foreground text-[2.4rem] leading-none mt-1 tabular-nums" data-testid="habit-streak">
                  {streak}<span className="text-[1.05rem] text-muted-foreground ml-1">days</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-x-2 gap-y-3 mt-6" role="grid" aria-label={`${monthNames[cursor.m]} ${cursor.y}`}>
              {monthGrid(cursor.y, cursor.m).map(({ iso, inMonth }) => {
                const st = stateOf(iso);
                const future = iso > today;
                const day = Number(iso.slice(8));
                const label = asDate(iso).toLocaleDateString(tag, { weekday: 'long', month: 'long', day: 'numeric' });
                if (!inMonth) {
                  return <span key={iso} className="aspect-square flex items-center justify-center text-[1.05rem] text-[#666]" aria-hidden="true">{day}</span>;
                }
                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={future}
                    onClick={() => { triggerHaptic(6); setOpenDay(iso); }}
                    aria-label={`${label}: ${st === 'tracked' ? 'tracked' : st === 'fasting' ? 'fasting' : 'not tracked'}`}
                    className="relative aspect-square rounded-full flex items-center justify-center text-[1.05rem] text-foreground disabled:text-[#777] border-[2.5px]"
                    style={{
                      borderColor: st === 'untracked' ? '#3c3c3c' : color,
                      borderStyle: st === 'fasting' ? 'dashed' : 'solid',
                    }}
                    data-state={st}
                  >
                    {day}
                    {iso === today && <span className="absolute bottom-[14%] w-1.5 h-1.5 rounded-full bg-foreground" aria-hidden="true" />}
                  </button>
                );
              })}
              {weekdayNames.map((n) => (
                <span key={n} className="text-center text-[0.9rem] text-muted-foreground">{n}</span>
              ))}
            </div>

            <div className="mt-5 flex items-center gap-2">
              <div className="flex items-center h-11 rounded-full bg-[#2b2b2b] px-1">
                <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="w-10 h-10 flex items-center justify-center text-foreground"><ChevronLeft className="w-5 h-5" aria-hidden="true" /></button>
                <button type="button" onClick={() => shift(1)} aria-label="Next month" className="w-10 h-10 flex items-center justify-center text-foreground"><ChevronRight className="w-5 h-5" aria-hidden="true" /></button>
              </div>
              <label className="relative flex-1">
                <span className="sr-only">Month</span>
                <select
                  value={cursor.m}
                  onChange={(e) => setCursor((c) => ({ ...c, m: Number(e.target.value) }))}
                  aria-label="Month"
                  className="appearance-none w-full h-11 rounded-full bg-[#2b2b2b] pl-5 pr-9 text-foreground text-[1rem] capitalize"
                >
                  {monthNames.map((n, i) => <option key={n} value={i}>{n}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              </label>
              <label className="relative">
                <span className="sr-only">Year</span>
                <select
                  value={cursor.y}
                  onChange={(e) => setCursor((c) => ({ ...c, y: Number(e.target.value) }))}
                  aria-label="Year"
                  className="appearance-none h-11 rounded-full bg-[#2b2b2b] pl-5 pr-9 text-foreground text-[1rem]"
                >
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              </label>
            </div>
          </section>

          <div className="px-4 sm:px-6 space-y-5 pt-5">
            <div className="mf-card px-5 py-4 flex flex-wrap justify-center gap-x-8 gap-y-2" aria-label="Legend">
              <LegendDot color={color} label="Tracked" />
              {kind === 'food' && <LegendDot color={color} dashed label="Fasting" />}
              <LegendDot color="#555" label="Untracked" />
            </div>

            <YearGrid year={cursor.y} tracked={trackedSet} color={color} />
          </div>
        </div>
      </div>

      {openDay && (
        kind === 'weigh-in' ? (
          <WeighInDaySheet date={openDay} unit={unit} existing={weightByDate.get(openDay)} onClose={() => setOpenDay(null)} />
        ) : (
          <FoodDaySheet
            date={openDay}
            goals={goals}
            loggedKcal={kcalByDate.get(openDay) ?? 0}
            dayEntry={(foodLogs ?? []).find((f) => f.date === openDay && f.foodId.startsWith(DAY_ENTRY_PREFIX))}
            onClose={() => setOpenDay(null)}
          />
        )
      )}
    </AppShell>
  );
}

function LegendDot({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
      <span className="w-5 h-5 rounded-full border-[2.5px]" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} aria-hidden="true" />
      {label}
    </span>
  );
}

/** One small square per day of the year, weeks as columns. */
function YearGrid({ year, tracked, color }: { year: number; tracked: Set<string>; color: string }) {
  const start = isoOf(year, 0, 1);
  const lead = (asDate(start).getDay() + 6) % 7;
  const daysInYear = (asDate(isoOf(year + 1, 0, 1)).getTime() - asDate(start).getTime()) / 86_400_000;
  const cells = Array.from({ length: lead + Math.round(daysInYear) }, (_, i) => (i < lead ? null : addDays(start, i - lead)));
  const weeks = Math.ceil(cells.length / 7);
  const tag = localeTag();
  return (
    <section aria-label={`${year}`} className="space-y-3">
      <h2 className="mf-section-title text-foreground text-[1.5rem]">{year}</h2>
      <div className="mf-card p-4">
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`, gridAutoFlow: 'column', gridTemplateRows: 'repeat(7, minmax(0, 1fr))' }}>
          {cells.map((iso, i) => (
            <span
              key={iso ?? `lead-${i}`}
              className="aspect-square rounded-[1px]"
              style={{ backgroundColor: iso === null ? 'transparent' : tracked.has(iso) ? color : '#2e2e2e' }}
            />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-12 text-center text-[0.75rem] text-muted-foreground">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className="whitespace-nowrap overflow-hidden">
              {new Date(year, i, 1).toLocaleDateString(tag, { month: 'short' }).replace('.', '').slice(0, 3)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function Sheet({ date, subtitle, onClose, onDelete, children }: {
  date: string; subtitle: string; onClose: () => void; onDelete?: () => void; children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end" role="dialog" aria-modal="true" aria-label={subtitle}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full rounded-t-[18px] bg-[#1f1f1f] pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="mx-auto mt-2 w-10 h-1 rounded-full bg-[#555]" aria-hidden="true" />
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#333]">
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 flex items-center justify-center text-foreground"><X className="w-6 h-6" aria-hidden="true" /></button>
          <div className="text-center">
            <div className="text-foreground text-[1.15rem] font-semibold">{asDate(date).toLocaleDateString(localeTag(), { day: 'numeric', month: 'short', year: 'numeric' })}</div>
            <div className="text-muted-foreground text-[0.92rem]">{subtitle}</div>
          </div>
          {onDelete ? (
            <button type="button" onClick={onDelete} aria-label="Delete" className="w-10 h-10 flex items-center justify-center text-muted-foreground"><Trash2 className="w-5 h-5" aria-hidden="true" /></button>
          ) : <span className="w-10" />}
        </div>
        <div className="px-4 pt-4 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function NumberField({ label, value, onChange, suffix, autoFocus }: { label: string; value: string; onChange: (v: string) => void; suffix: string; autoFocus?: boolean }) {
  return (
    <label className="block">
      <span className="block text-foreground text-[0.95rem] font-semibold mb-1.5">{label}</span>
      <span className="flex items-center h-12 rounded-[8px] bg-[#333] px-3 focus-within:outline focus-within:outline-2 focus-within:outline-white">
        <input
          inputMode="decimal"
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(',', '.'))}
          aria-label={label}
          className="flex-1 min-w-0 bg-transparent text-foreground text-[1.05rem] outline-none"
        />
        <span className="text-foreground text-[1rem] ml-2">{suffix}</span>
      </span>
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 py-1">
      <span className="text-foreground text-[1rem]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => { triggerHaptic(5); onChange(!checked); }}
        className={`relative w-[52px] h-[30px] rounded-full transition-colors ${checked ? 'bg-white' : 'bg-[#444]'}`}
      >
        <span className={`absolute top-[3px] w-6 h-6 rounded-full transition-all ${checked ? 'left-[25px] bg-black' : 'left-[3px] bg-[#bbb]'}`} />
      </button>
    </label>
  );
}

const num = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) ? n : NaN; };

function WeighInDaySheet({ date, unit, existing, onClose }: { date: string; unit: 'kg' | 'lb'; existing?: WeightLogEntry; onClose: () => void }) {
  const [weight, setWeight] = useState(existing ? (unit === 'lb' ? kgToLb(existing.weightKg) : existing.weightKg).toFixed(1) : '');
  const [bodyFat, setBodyFat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const w = num(weight);
    if (!(w > 0) || w > (unit === 'lb' ? 1100 : 500)) { setError('Enter a weight.'); return; }
    const bf = bodyFat.trim() ? num(bodyFat) : null;
    if (bf !== null && !(bf > 0 && bf < 100)) { setError('Body fat must be between 0.1 and 99.9 %.'); return; }
    const now = Date.now();
    const entry: WeightLogEntry = {
      id: existing?.id ?? `w_${generateId()}`,
      date,
      weightKg: unit === 'lb' ? lbToKg(w) : w,
      source: existing?.source ?? 'manual',
      recordedAt: existing?.recordedAt ?? new Date(`${date}T08:00:00`).toISOString(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await db.weightLogs.put(entry);
    if (bf !== null) await saveBodyMetric('bodyFat', date, Number(bf.toFixed(1)), now);
    triggerHaptic(10);
    onClose();
  };
  const remove = existing ? async () => {
    await db.weightLogs.where('date').equals(date).delete();
    triggerHaptic(10);
    onClose();
  } : undefined;
  return (
    <Sheet date={date} subtitle="Scale Weight" onClose={onClose} onDelete={remove}>
      <div className="grid grid-cols-[1fr_120px] gap-3">
        <NumberField label="Weight" value={weight} onChange={setWeight} suffix={unit} autoFocus />
        <NumberField label="Body Fat" value={bodyFat} onChange={setBodyFat} suffix="%" />
      </div>
      {error && <p role="alert" className="text-[#e2607f] text-[0.9rem]">{error}</p>}
      <button type="button" onClick={() => void save()} className="w-full h-[52px] rounded-[10px] bg-white text-black text-[1.05rem] font-medium">Save</button>
    </Sheet>
  );
}

function FoodDaySheet({ date, goals, loggedKcal, dayEntry, onClose }: {
  date: string; goals?: UserGoals; loggedKcal: number; dayEntry?: FoodLogEntry; onClose: () => void;
}) {
  const s = dayEntry?.nutritionSnapshot;
  const [kcal, setKcal] = useState(s ? String(Math.round(s.calories)) : '');
  const [protein, setProtein] = useState(s ? String(Math.round(s.protein)) : '');
  const [fat, setFat] = useState(s ? String(Math.round(s.fat)) : '');
  const [carbs, setCarbs] = useState(s ? String(Math.round(s.carbs)) : '');
  const [isFasting, setFasting] = useState(Boolean(goals?.fastingDays?.includes(date)));
  const [incomplete, setIncomplete] = useState(Boolean(goals?.tdeeExcludedDays?.includes(date)));
  const [error, setError] = useState<string | null>(null);
  const otherKcal = loggedKcal - (s?.calories ?? 0);

  const saveFlags = async (fastingOn: boolean, incompleteOn: boolean) => {
    const g = await db.userGoals.get('active');
    if (!g) return;
    const toggle = (list: string[] | undefined, on: boolean) => {
      const set = new Set(list ?? []);
      if (on) set.add(date); else set.delete(date);
      return [...set].sort().slice(-400);
    };
    const complete = new Set(g.tdeeCompleteDays ?? []);
    if (incompleteOn) complete.delete(date);
    await db.userGoals.put({
      ...g,
      fastingDays: toggle(g.fastingDays, fastingOn),
      tdeeExcludedDays: toggle(g.tdeeExcludedDays, incompleteOn),
      tdeeCompleteDays: [...complete].sort(),
      updatedAt: Date.now(),
    });
  };

  const save = async () => {
    const k = kcal.trim() ? num(kcal) : 0;
    const p = protein.trim() ? num(protein) : 0, f = fat.trim() ? num(fat) : 0, c = carbs.trim() ? num(carbs) : 0;
    if ([k, p, f, c].some((v) => Number.isNaN(v) || v < 0)) { setError('Enter numbers only.'); return; }
    if (isFasting && k > 0) { setError('A fasting day has no calories. Turn fasting off to enter food.'); return; }
    if (k > 0 || p > 0 || f > 0 || c > 0) {
      const entry: FoodLogEntry = {
        id: dayEntry?.id ?? generateId(),
        date,
        mealSlot: dayEntry?.mealSlot,
        foodId: dayEntry?.foodId ?? `${DAY_ENTRY_PREFIX}${generateId()}`,
        name: 'Daily total',
        source: 'quick_add',
        amount: 1,
        unit: 'serving',
        nutritionSnapshot: { calories: k, protein: p, carbs: c, fat: f, fiber: 0, micros: {} },
        createdAt: dayEntry?.createdAt ?? logTimestamp(date),
      };
      await db.foodLogs.put(entry);
    } else if (dayEntry) {
      await db.foodLogs.delete(dayEntry.id);
    }
    await saveFlags(isFasting, incomplete);
    triggerHaptic(10);
    onClose();
  };
  const remove = async () => {
    if (dayEntry) await db.foodLogs.delete(dayEntry.id);
    await saveFlags(false, false);
    triggerHaptic(10);
    onClose();
  };
  return (
    <Sheet date={date} subtitle="Nutrition" onClose={onClose} onDelete={dayEntry || isFasting || incomplete ? remove : undefined}>
      {otherKcal > 0 && (
        <p className="text-muted-foreground text-[0.9rem]">{`Already in your food log: ${Math.round(otherKcal)} kcal. What you enter here is added on top.`}</p>
      )}
      <NumberField label="Energy" value={kcal} onChange={setKcal} suffix="kcal" autoFocus />
      <div className="grid grid-cols-3 gap-3">
        <NumberField label="Protein" value={protein} onChange={setProtein} suffix="g" />
        <NumberField label="Fat" value={fat} onChange={setFat} suffix="g" />
        <NumberField label="Carbs" value={carbs} onChange={setCarbs} suffix="g" />
      </div>
      <Toggle label="Fasting day" checked={isFasting} onChange={setFasting} />
      <Toggle label="Not fully logged" checked={incomplete} onChange={setIncomplete} />
      {error && <p role="alert" className="text-[#e2607f] text-[0.9rem]">{error}</p>}
      <button type="button" onClick={() => void save()} className="w-full h-[52px] rounded-[10px] bg-white text-black text-[1.05rem] font-medium">Save</button>
    </Sheet>
  );
}
