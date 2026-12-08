'use client';

import React, { useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import type { DailySummary } from '@/lib/nutrition/daily-summary';
import type { DayNutritionPoint } from '@/components/dashboard/macro-bento-grid';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { triggerHaptic } from '@/lib/motion';

type Mode = 'consumed' | 'remaining';

const ROWS = [
  { key: 'calories', target: 'caloriesTarget', color: 'var(--macro-calories)', unit: 'cal' },
  { key: 'protein', target: 'proteinTarget', color: 'var(--macro-protein)', unit: 'P' },
  { key: 'fat', target: 'fatTarget', color: 'var(--macro-fat)', unit: 'F' },
  { key: 'carbs', target: 'carbsTarget', color: 'var(--macro-carbs)', unit: 'C' },
] as const;

/** Bars are scaled so the target sits at 80% of the bar height, leaving room to show going over. */
const TARGET_LEVEL = 0.8;

function DayBar({ value, target, color }: { value: number; target: number; color: string }) {
  const ratio = target > 0 ? value / target : 0;
  const fillPct = Math.min(100, ratio * TARGET_LEVEL * 100);
  return (
    <div className="relative w-3.5 h-11 rounded-[3px] bg-surface-sub overflow-hidden">
      <div
        className="absolute bottom-0 left-0 right-0 rounded-[3px] transition-[height] duration-500"
        style={{ height: `${fillPct}%`, backgroundColor: color }}
      />
      <div aria-hidden="true" className="absolute left-[3px] right-[3px] h-[2px] bg-[#9a9a9a]" style={{ bottom: `${TARGET_LEVEL * 100}%` }} />
    </div>
  );
}

function fmt(n: number) {
  return Math.round(n).toLocaleString('en-US');
}

export interface WeeklyNutritionHeroProps {
  summary: DailySummary;
  weeklyDays: DayNutritionPoint[];
  onSelectDate: (iso: string) => void;
}

export function WeeklyNutritionHero({ summary, weeklyDays, onSelectDate }: WeeklyNutritionHeroProps) {
  const [mode, setMode] = useState<Mode>('consumed');
  const [page, setPage] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  const selected = weeklyDays.find((d) => d.isSelected) ?? weeklyDays[weeklyDays.length - 1];

  const goTo = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  const { calories, protein, fat, carbs } = summary;
  const ringPct = Math.min(100, Math.max(0, calories.percent));
  const r = 70, c = 2 * Math.PI * r;

  return (
    <section aria-label="Nutrition overview" className="space-y-4">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          const next = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          if (next !== page) { setPage(next); triggerHaptic(6); }
        }}
        className="flex overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Page 1: weekly bars */}
        <div className="w-full shrink-0 snap-start">
          <h2 className="mf-section-title text-foreground mb-4">Weekly Nutrition</h2>
          <div className="flex items-stretch gap-3">
            <div className="flex-1 grid grid-cols-7 min-w-0">
              {weeklyDays.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => onSelectDate(day.date)}
                  aria-label={`Select ${day.date}`}
                  aria-pressed={day.isSelected}
                  className={`flex flex-col items-center gap-2.5 pt-2 pb-2 rounded-[10px] border-2 transition-colors ${
                    day.isSelected ? 'border-foreground' : 'border-transparent'
                  }`}
                >
                  {ROWS.map((row) => (
                    <DayBar key={row.key} value={day[row.key]} target={day[row.target]} color={row.color} />
                  ))}
                  <span className={`text-[0.9375rem] mt-0.5 ${day.isSelected ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>
                    {day.dayLetter}
                  </span>
                </button>
              ))}
            </div>
            <div className="w-[4.75rem] shrink-0 flex flex-col pt-2 pb-9 justify-between tabular-nums">
              {selected &&
                ROWS.map((row) => {
                  const value = selected[row.key];
                  const target = selected[row.target];
                  const shown = mode === 'consumed' ? value : target - value;
                  return (
                    <div key={row.key} className="h-11 flex flex-col justify-center leading-tight">
                      <span className="text-[1.25rem] font-semibold text-foreground whitespace-nowrap">
                        {fmt(shown)}
                        {row.unit === 'cal' ? (
                          <Flame className="inline w-4 h-4 ml-0.5 -mt-1 align-middle" aria-label="calories" />
                        ) : (
                          <span className="ml-1">{row.unit}</span>
                        )}
                      </span>
                      <span className="text-[0.9375rem] text-muted-foreground whitespace-nowrap">of {fmt(target)}</span>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Page 2: selected day ring */}
        <div className="w-full shrink-0 snap-start">
          <h2 className="mf-section-title text-foreground mb-4">Daily Nutrition</h2>
          <div className="flex items-center gap-5">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" aria-label={`${fmt(calories.consumed)} of ${fmt(calories.target)} kcal`}>
                <circle cx="80" cy="80" r={r} fill="none" stroke="var(--surface-sub)" strokeWidth="12" />
                <circle cx="80" cy="80" r={r} fill="none" stroke="var(--macro-calories)" strokeWidth="12" strokeLinecap="round"
                  strokeDasharray={`${(ringPct / 100) * c} ${c}`} className="transition-[stroke-dasharray] duration-500" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                <span className="text-[1.75rem] font-bold text-foreground leading-none">
                  {fmt(mode === 'consumed' ? calories.consumed : calories.overTarget ? calories.delta : calories.remaining)}
                </span>
                <span className="text-sm text-muted-foreground mt-1">
                  {mode === 'consumed' ? 'consumed' : calories.overTarget ? 'over' : 'remaining'}
                </span>
              </div>
            </div>
            <div className="flex-1 min-w-0 space-y-3.5">
              {[
                { label: 'Protein', m: protein, color: 'var(--macro-protein)' },
                { label: 'Fat', m: fat, color: 'var(--macro-fat)' },
                { label: 'Carbs', m: carbs, color: 'var(--macro-carbs)' },
              ].map(({ label, m, color }) => (
                <div key={label} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm tabular-nums">
                    <span className="font-medium text-foreground">{label}</span>
                    <span className="text-muted-foreground">
                      {fmt(mode === 'consumed' ? m.consumed : m.remaining)} / {fmt(m.target)}g
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-sub overflow-hidden">
                    <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, m.percent)}%`, backgroundColor: color }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-center">
        <SegmentedControl
          role="group"
          ariaLabel="Show consumed or remaining"
          value={mode}
          onChange={(next) => { triggerHaptic(6); setMode(next); }}
          className="bg-surface-sub p-1"
          buttonClassName="px-5 py-2 text-[1.0625rem]"
          options={[
            { value: 'consumed', label: 'Consumed' },
            { value: 'remaining', label: 'Remaining' },
          ]}
        />
      </div>

      <div className="flex justify-center gap-2" role="tablist" aria-label="Overview pages">
        {[0, 1].map((i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={page === i}
            aria-label={i === 0 ? 'Weekly view' : 'Daily view'}
            onClick={() => goTo(i)}
            className={`touch-target w-1.5 h-1.5 rounded-full ${page === i ? 'bg-foreground' : 'bg-[#555]'}`}
          />
        ))}
      </div>
    </section>
  );
}
