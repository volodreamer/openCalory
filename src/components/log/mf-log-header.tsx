'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Flame } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { DEFAULT_EXTENDED_TARGETS } from '@/lib/nutrition/daily-summary';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { getTodayIsoDate } from '@/stores/logger-store';
import type { UserGoals } from '@/types/nutrition';
import { useLogUiStore } from '@/stores/log-ui-store';

const FALLBACK_GOALS: UserGoals = {
  id: 'active',
  dailyCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS },
  mealSlots: [],
  updatedAt: 0,
};

export function mondayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return offsetIsoDate(iso, -((dow + 6) % 7));
}

const fmt = (n: number) => String(Math.round(n));

/*
 * A day capsule drawn in one SVG so shape and text scale together, matching MacroFactor's
 * proportions (74×113). The blue outline shows calorie progress, starting at the top centre
 * and running clockwise.
 */
const CAPSULE_PATH = 'M37 1.75 A35.25 35.25 0 0 1 72.25 37 V76 A35.25 35.25 0 0 1 1.75 76 V37 A35.25 35.25 0 0 1 37 1.75 Z';

export function DayCapsule({ iso, pct, selected, isToday, onSelect }: { iso: string; pct: number; selected: boolean; isToday: boolean; onSelect: () => void }) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
  const weekday = wd.charAt(0).toUpperCase() + wd.slice(1);
  const progress = Math.max(0, Math.min(100, pct));
  return (
    <button type="button" onClick={onSelect} aria-label={`Select ${iso}`} aria-pressed={selected} className="block w-full">
      <svg viewBox="0 0 74 113" className="block w-full h-auto overflow-visible" aria-hidden="true">
        <path d={CAPSULE_PATH} fill={selected ? '#4b4b4b' : 'none'} stroke={selected ? 'none' : '#4a4a4a'} strokeWidth="3.5" />
        {progress > 0 && (
          <path d={CAPSULE_PATH} fill="none" stroke="var(--macro-calories)" strokeWidth="3.5" strokeLinecap="round"
            pathLength={100} strokeDasharray={`${progress} 100`} className="transition-[stroke-dasharray] duration-500" />
        )}
        <text x="37" y="52" textAnchor="middle" fontSize="27" fill="#ffffff" className="tabular-nums">{d}</text>
        <text x="37" y="82" textAnchor="middle" fontSize="20" fill={selected ? '#cfcfcf' : '#a3a3a3'}>{weekday}</text>
        {isToday && <circle cx="37" cy="99" r="3.5" fill="#ffffff" />}
      </svg>
    </button>
  );
}

export function MfLogWeekSummary({ activeDate, onSelectDate }: { activeDate: string; onSelectDate: (iso: string) => void }) {
  const start = useMemo(() => mondayOf(activeDate), [activeDate]);
  const end = useMemo(() => offsetIsoDate(start, 6), [start]);
  const weekLogs = useLiveQuery(() => db.foodLogs.where('date').between(start, end, true, true).toArray(), [start, end]);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const today = getTodayIsoDate();
  const showWeekBanner = useLogUiStore((s) => s.prefs.showWeekBanner);

  const days = useMemo(() => {
    const goals = userGoals ?? FALLBACK_GOALS;
    return Array.from({ length: 7 }, (_, i) => {
      const iso = offsetIsoDate(start, i);
      const g = resolveGoalsForDate(goals, iso);
      let cal = 0, p = 0, f = 0, c = 0, fiber = 0;
      const micros: Record<string, number> = {};
      for (const e of weekLogs ?? []) {
        if (e.date !== iso) continue;
        cal += Number(e.nutritionSnapshot?.calories) || 0;
        p += Number(e.nutritionSnapshot?.protein) || 0;
        f += Number(e.nutritionSnapshot?.fat) || 0;
        c += Number(e.nutritionSnapshot?.carbs) || 0;
        fiber += Number(e.nutritionSnapshot?.fiber) || 0;
        for (const [k, v] of Object.entries(e.nutritionSnapshot?.micros ?? {})) micros[k] = (micros[k] ?? 0) + (Number(v) || 0);
      }
      return { iso, cal, p, f, c, fiber, micros, g };
    });
  }, [weekLogs, userGoals, start]);

  const sel = days.find((d) => d.iso === activeDate) ?? days[0];
  const macros = [
    { key: 'cal', value: sel.cal, target: sel.g.dailyCalories, color: 'var(--macro-calories)', label: null },
    { key: 'p', value: sel.p, target: sel.g.proteinG, color: 'var(--macro-protein)', label: 'P' },
    { key: 'f', value: sel.f, target: sel.g.fatG, color: 'var(--macro-fat)', label: 'F' },
    { key: 'c', value: sel.c, target: sel.g.carbsG, color: 'var(--macro-carbs)', label: 'C' },
  ];
  const microTarget = (k: string) => sel.g.micronutrientTargets?.[k] ?? DEFAULT_RDA_MICROS[k] ?? DEFAULT_EXTENDED_TARGETS[k] ?? 0;
  const extras = [
    { key: 'fib', value: sel.fiber, target: sel.g.fiberG ?? 30, color: 'var(--macro-carbs)', label: 'Fib' },
    { key: 'sat', value: sel.micros.saturatedFatG ?? 0, target: microTarget('saturatedFatG'), color: 'var(--macro-fat)', label: 'SFA' },
    { key: 'na', value: sel.micros.sodiumMg ?? 0, target: microTarget('sodiumMg'), color: '#e2607f', label: 'Na' },
    { key: 'k', value: sel.micros.potassiumMg ?? 0, target: microTarget('potassiumMg'), color: '#e2607f', label: 'K' },
  ];

  return (
    <div className="-mt-[15.5px]">
      {showWeekBanner && (
      <div className="grid grid-cols-7 gap-3">
        {days.map((d) => (
          <DayCapsule
            key={d.iso}
            iso={d.iso}
            pct={d.g.dailyCalories > 0 ? (d.cal / d.g.dailyCalories) * 100 : 0}
            selected={d.iso === activeDate}
            isToday={d.iso === today}
            onSelect={() => onSelectDate(d.iso)}
          />
        ))}
      </div>
      )}
      <TotalsPager pages={[macros, extras]} />
    </div>
  );
}

type TotalItem = { key: string; value: number; target: number; color: string; label: string | null };

function TotalsRow({ items, ariaLabel }: { items: TotalItem[]; ariaLabel: string }) {
  return (
    <div className="w-full shrink-0 snap-start grid grid-cols-4 gap-[10.1px]" aria-label={ariaLabel}>
      {items.map((m) => (
        <div key={m.key} className="min-w-0">
          <div className="text-[0.8125rem] leading-[16px] text-foreground tabular-nums whitespace-nowrap">
            {m.label ? <span className="font-bold mr-1">{m.label}</span> : <Flame className="inline w-3.5 h-3.5 mr-0.5 -mt-0.5 align-middle" aria-label="calories" />}
            {fmt(m.value)} / {fmt(m.target)}
          </div>
          <div className="mt-[2.4px] h-[4.27px] bg-surface-sub overflow-hidden">
            <div className="h-full transition-[width] duration-500" style={{ width: `${m.target > 0 ? Math.min(100, (m.value / m.target) * 100) : 0}%`, backgroundColor: m.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The totals row swipes sideways to a second page of nutrients; dots show which page is up. */
function TotalsPager({ pages }: { pages: TotalItem[][] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  return (
    <div className="mt-[5.7px]">
      <div
        ref={ref}
        data-no-day-swipe
        onScroll={() => { const el = ref.current; if (el && el.clientWidth > 0) setPage(Math.round(el.scrollLeft / el.clientWidth)); }}
        className="flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {pages.map((items, i) => <TotalsRow key={i} items={items} ariaLabel={i === 0 ? 'Selected day totals' : 'More nutrients'} />)}
      </div>
      <div className="mt-[10.1px] flex justify-center gap-[7.9px]" aria-hidden="true">
        {pages.map((_, i) => <span key={i} className={`w-[6px] h-[6px] rounded-full ${i === page ? 'bg-white' : 'bg-[#4a4a4a]'}`} />)}
      </div>
    </div>
  );
}
