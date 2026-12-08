'use client';

import React, { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Flame } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { getTodayIsoDate } from '@/stores/logger-store';
import type { UserGoals } from '@/types/nutrition';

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

function mondayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return offsetIsoDate(iso, -((dow + 6) % 7));
}

const fmt = (n: number) => String(Math.round(n));

/** A day capsule whose outline fills up like MacroFactor's calorie progress ring. */
function DayPill({ iso, pct, selected, isToday, onSelect }: { iso: string; pct: number; selected: boolean; isToday: boolean; onSelect: () => void }) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`Select ${iso}`}
      aria-pressed={selected}
      className="relative w-full h-[3.9rem] flex flex-col items-center justify-center"
    >
      <svg viewBox="0 0 40 62" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <rect x="1.25" y="1.25" width="37.5" height="59.5" rx="18.75" fill={selected ? '#4a4a4a' : 'transparent'} stroke="#4a4a4a" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        {pct > 0 && (
          <rect x="1.25" y="1.25" width="37.5" height="59.5" rx="18.75" fill="none" stroke="var(--macro-calories)" strokeWidth="2.5"
            pathLength={100} strokeDasharray={`${Math.min(100, pct)} 100`} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <span className="relative text-[1.125rem] leading-none text-foreground tabular-nums">{d}</span>
      <span className={`relative text-[0.875rem] mt-1 ${selected ? 'text-foreground' : 'text-muted-foreground'}`}>{weekday}</span>
      <span className={`relative w-1 h-1 rounded-full mt-0.5 ${isToday ? 'bg-foreground' : 'bg-transparent'}`} aria-hidden="true" />
    </button>
  );
}

export function MfLogWeekSummary({ activeDate, onSelectDate }: { activeDate: string; onSelectDate: (iso: string) => void }) {
  const start = useMemo(() => mondayOf(activeDate), [activeDate]);
  const end = useMemo(() => offsetIsoDate(start, 6), [start]);
  const weekLogs = useLiveQuery(() => db.foodLogs.where('date').between(start, end, true, true).toArray(), [start, end]);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const today = getTodayIsoDate();

  const days = useMemo(() => {
    const goals = userGoals ?? FALLBACK_GOALS;
    return Array.from({ length: 7 }, (_, i) => {
      const iso = offsetIsoDate(start, i);
      const g = resolveGoalsForDate(goals, iso);
      let cal = 0, p = 0, f = 0, c = 0;
      for (const e of weekLogs ?? []) {
        if (e.date !== iso) continue;
        cal += Number(e.nutritionSnapshot?.calories) || 0;
        p += Number(e.nutritionSnapshot?.protein) || 0;
        f += Number(e.nutritionSnapshot?.fat) || 0;
        c += Number(e.nutritionSnapshot?.carbs) || 0;
      }
      return { iso, cal, p, f, c, g };
    });
  }, [weekLogs, userGoals, start]);

  const sel = days.find((d) => d.iso === activeDate) ?? days[0];
  const macros = [
    { key: 'cal', value: sel.cal, target: sel.g.dailyCalories, color: 'var(--macro-calories)', label: null },
    { key: 'p', value: sel.p, target: sel.g.proteinG, color: 'var(--macro-protein)', label: 'P' },
    { key: 'f', value: sel.f, target: sel.g.fatG, color: 'var(--macro-fat)', label: 'F' },
    { key: 'c', value: sel.c, target: sel.g.carbsG, color: 'var(--macro-carbs)', label: 'C' },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-7 gap-2.5">
        {days.map((d) => (
          <DayPill
            key={d.iso}
            iso={d.iso}
            pct={d.g.dailyCalories > 0 ? (d.cal / d.g.dailyCalories) * 100 : 0}
            selected={d.iso === activeDate}
            isToday={d.iso === today}
            onSelect={() => onSelectDate(d.iso)}
          />
        ))}
      </div>
      <div className="grid grid-cols-[1.3fr_1fr_1fr_1fr] gap-2" aria-label="Selected day totals">
        {macros.map((m) => (
          <div key={m.key} className="min-w-0 space-y-1.5">
            <div className="text-[0.8125rem] text-foreground tabular-nums whitespace-nowrap">
              {m.label ? <span className="font-bold mr-0.5">{m.label}</span> : <Flame className="inline w-3.5 h-3.5 mr-0.5 -mt-0.5 align-middle" aria-label="calories" />}
              {fmt(m.value)} / {fmt(m.target)}
            </div>
            <div className="h-1.5 bg-surface-sub overflow-hidden">
              <div className="h-full transition-[width] duration-500" style={{ width: `${m.target > 0 ? Math.min(100, (m.value / m.target) * 100) : 0}%`, backgroundColor: m.color }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
