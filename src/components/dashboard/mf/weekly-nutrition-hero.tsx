'use client';

import React, { useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import type { DailySummary, MacroMetric } from '@/lib/nutrition/daily-summary';
import type { DayNutritionPoint } from '@/components/dashboard/macro-bento-grid';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { triggerHaptic } from '@/lib/motion';
import { remainingFor, useLogUiStore } from '@/stores/log-ui-store';

type Mode = 'consumed' | 'remaining';
type Comparison = 'expenditure' | 'targets';

export interface EnergyDay {
  date: string;
  calories: number;
  logged: boolean;
  target: number;
  expenditure: number | null;
}

const ROWS = [
  { key: 'calories', target: 'caloriesTarget', color: 'var(--macro-calories)', unit: 'cal' },
  { key: 'protein', target: 'proteinTarget', color: 'var(--macro-protein)', unit: 'P' },
  { key: 'fat', target: 'fatTarget', color: 'var(--macro-fat)', unit: 'F' },
  { key: 'carbs', target: 'carbsTarget', color: 'var(--macro-carbs)', unit: 'C' },
] as const;

/** Bars are scaled so the target sits at 80% of the bar height, leaving room to show going over. */
const TARGET_LEVEL = 0.83;

// No thousands separator, as in MacroFactor (1567, not 1,567).
const fmt = (n: number) => String(Math.round(n));

/** MacroFactor-style day bar: a 19.5×32 grey block with a 5.5px coloured bar rising inside it.
 * The target is a small dash near the top, white once the day reaches it. */
function DayBar({ value, target, color }: { value: number; target: number; color: string }) {
  const ratio = target > 0 ? value / target : 0;
  const fillPct = Math.min(100, ratio * TARGET_LEVEL * 100);
  const reached = ratio >= 1;
  return (
    <div className="relative w-[20.8px] h-[34.13px] shrink-0 rounded-[1.6px] bg-surface-sub">
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[5.87px] transition-[height] duration-500" style={{ height: `${fillPct}%`, backgroundColor: color }} />
      <div aria-hidden="true" className={`absolute left-1/2 -translate-x-1/2 w-[7.5px] h-[2.13px] rounded-full ${reached ? 'bg-white' : 'bg-[#8a8a8a]'}`} style={{ bottom: `calc(${TARGET_LEVEL * 100}% - 1.07px)` }} />
    </div>
  );
}

function ModeToggle({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <SegmentedControl
      role="group"
      ariaLabel="Show consumed or remaining"
      value={mode}
      onChange={(next) => { triggerHaptic(6); onChange(next); }}
      className="bg-surface-sub py-[4.35px] px-0"
      buttonClassName="px-[16.3px] h-[28.8px] !min-h-0 text-[14px]"
      options={[
        { value: 'consumed', label: 'Consumed' },
        { value: 'remaining', label: 'Remaining' },
      ]}
    />
  );
}

/* ---------- Page 1: Weekly Nutrition ---------- */

function WeeklyPage({ weeklyDays, mode, onSelectDate }: { weeklyDays: DayNutritionPoint[]; mode: Mode; onSelectDate: (iso: string) => void }) {
  const overages = useLogUiStore((s) => s.prefs.overages);
  const selected = weeklyDays.find((d) => d.isSelected) ?? weeklyDays[weeklyDays.length - 1];
  return (
    // Measured from MacroFactor on a 360pt screen: columns 36.5 wide starting 6.5 into the page margin,
    // blocks 32 tall on a 49.67 pitch, divider 8.5 below each block, numbers column from x=273.
    <div className="flex items-start -ml-[5.87px]">
      <div className="relative grid grid-cols-7 w-[272.5px] shrink-0">
        {[0, 1, 2].map((k) => (
          <div key={k} aria-hidden="true" className="absolute left-[9.07px] right-[9.07px] h-px bg-[#333]" style={{ top: 9.6 + 34.13 + 9.07 + k * 52.98 }} />
        ))}
        {weeklyDays.map((day) => (
          <button
            key={day.date}
            type="button"
            onClick={() => onSelectDate(day.date)}
            aria-label={`Select ${day.date}`}
            aria-pressed={day.isSelected}
            className={`relative flex flex-col items-center gap-[18.85px] pt-[7.6px] pb-[6px] !min-h-0 rounded-[8px] border-2 transition-colors ${day.isSelected ? 'border-foreground' : 'border-transparent'}`}
          >
            {ROWS.map((row) => (
              <DayBar key={row.key} value={day[row.key]} target={day[row.target]} color={row.color} />
            ))}
            <span className={`text-[13px] leading-[19px] -mt-[6.45px] ${day.isSelected ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{day.dayLetter}</span>
          </button>
        ))}
      </div>
      <div className="flex-1 min-w-0 pl-[8.57px] flex flex-col gap-[18.85px] pt-[9.6px] tabular-nums">
        {selected &&
          ROWS.map((row) => {
            const value = selected[row.key];
            const target = selected[row.target];
            return (
              <div key={row.key} className="h-[34.13px] flex flex-col justify-between">
                <span className="text-[16px] font-medium text-foreground whitespace-nowrap leading-none [text-box:trim-both_cap_alphabetic]">
                  {fmt(mode === 'consumed' ? value : remainingFor(target, value, overages))}
                  {row.unit === 'cal' ? (
                    <Flame className="inline w-3.5 h-3.5 ml-0.5 -mt-1 align-middle" aria-label="calories" />
                  ) : (
                    <span className="ml-1">{row.unit}</span>
                  )}
                </span>
                <span className="text-[12px] text-muted-foreground whitespace-nowrap leading-none [text-box:trim-both_cap_alphabetic]">of {fmt(target)}</span>
              </div>
            );
          })}
      </div>
    </div>
  );
}

/* ---------- Page 2: Energy Balance ---------- */

function EnergyBalancePage({ days, comparison }: { days: EnergyDay[]; comparison: Comparison }) {
  const lineColor = comparison === 'targets' ? 'var(--macro-fat)' : 'var(--mf-expenditure)';
  const lineOf = (d: EnergyDay) => (comparison === 'targets' ? d.target : d.expenditure);

  const logged = days.filter((d) => d.logged);
  const avgNutrition = logged.length ? logged.reduce((s, d) => s + d.calories, 0) / logged.length : 0;
  const compared = logged.map(lineOf).filter((v): v is number => v !== null && v > 0);
  const avgCompared = compared.length ? compared.reduce((s, v) => s + v, 0) / compared.length : null;

  const w = 320, h = 160, gap = 3;
  const maxVal = Math.max(1, ...days.map((d) => d.calories), ...days.map((d) => lineOf(d) ?? 0)) * 1.08;
  const slot = w / Math.max(1, days.length);
  const barW = Math.max(2, slot - gap);
  const y = (v: number) => h - (v / maxVal) * h;

  const linePts = days
    .map((d, i) => ({ v: lineOf(d), x: i * slot + slot / 2 }))
    .filter((p): p is { v: number; x: number } => p.v !== null && p.v > 0);
  const linePath = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');

  const label = comparison === 'targets' ? 'Targets' : 'Expenditure';
  return (
    <div className="space-y-4">
      <div>
        <svg viewBox={`0 0 ${w} ${h + 1}`} className="w-full h-28" preserveAspectRatio="none" aria-label={`Calories eaten versus ${label.toLowerCase()} over the last 30 days`}>
          {days.map((d, i) =>
            d.logged && d.calories > 0 ? (
              <rect key={d.date} x={i * slot + gap / 2} y={y(d.calories)} width={barW} height={h - y(d.calories)} fill="var(--macro-calories)" />
            ) : null
          )}
          <line x1="0" x2={w} y1={h + 0.5} y2={h + 0.5} stroke="#4a4a4a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          {linePts.length > 1 && (
            <path d={linePath} fill="none" stroke={lineColor} strokeWidth="2.5" strokeDasharray="0.1 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <div className="text-right text-[0.8125rem] text-muted-foreground mt-2">Last 30 Days</div>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-start text-center tabular-nums gap-x-1">
        <div>
          <div className="text-[1.125rem] font-medium text-foreground">{logged.length ? fmt(avgNutrition) : '—'}</div>
          <div className="text-[0.8125rem] text-muted-foreground mt-1 inline-flex items-center gap-1.5">
            <svg viewBox="0 0 12 12" className="w-3.5 h-3.5" aria-hidden="true"><rect x="0" y="5" width="3" height="7" fill="var(--macro-calories)" /><rect x="4.5" y="1" width="3" height="11" fill="var(--macro-calories)" /><rect x="9" y="4" width="3" height="8" fill="var(--macro-calories)" /></svg>
            Nutrition
          </div>
        </div>
        <div className="text-[1.125rem] text-foreground pt-0">−</div>
        <div>
          <div className="text-[1.125rem] font-medium text-foreground">{avgCompared !== null ? fmt(avgCompared) : '—'}</div>
          <div className="text-[0.8125rem] text-muted-foreground mt-1 inline-flex items-center gap-1.5">
            <svg viewBox="0 0 14 8" className="w-4 h-2.5" aria-hidden="true"><path d="M1 2 Q5 9 13 1" fill="none" stroke={lineColor} strokeWidth="2" strokeLinecap="round" /></svg>
            {label}
          </div>
        </div>
        <div className="text-[1.125rem] text-foreground">=</div>
        <div>
          <div className="text-[1.125rem] font-medium text-foreground">
            {logged.length && avgCompared !== null ? fmt(avgNutrition - avgCompared) : '—'}
          </div>
          <div className="text-[0.8125rem] text-muted-foreground mt-1">Difference</div>
        </div>
      </div>
      {comparison === 'expenditure' && avgCompared === null && (
        <p className="text-xs text-muted-foreground text-center">Expenditure appears after about 10 days of logging and weigh-ins.</p>
      )}
    </div>
  );
}

/* ---------- Page 3: Daily Nutrition ---------- */

function DailyPage({ summary, mode }: { summary: DailySummary; mode: Mode }) {
  const overages = useLogUiStore((s) => s.prefs.overages);
  const { calories, protein, fat, carbs } = summary;
  const size = 200, cx = 100, cy = 100, r = 86, stroke = 7;
  const circ = 2 * Math.PI * r;
  const arc = circ * (260 / 360);
  const active = arc * (Math.min(100, Math.max(0, calories.percent)) / 100);
  const remainingLabel = 'Remaining';
  const remainingValue = remainingFor(calories.target, calories.consumed, overages);

  const macro = (label: string, m: MacroMetric, color: string) => (
    <div key={label} className="flex flex-col items-center gap-1.5 min-w-0">
      <span className="text-[0.875rem] text-muted-foreground">{label}</span>
      <div className="w-full h-1.5 bg-surface-sub overflow-hidden">
        <div className="h-full transition-[width] duration-500" style={{ width: `${Math.min(100, m.percent)}%`, backgroundColor: color }} />
      </div>
      <span className="text-[1rem] font-medium text-foreground tabular-nums whitespace-nowrap">
        {fmt(mode === 'consumed' ? m.consumed : remainingFor(m.target, m.consumed, overages))} / {fmt(m.target)}g
      </span>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
        <div className="text-center min-w-0">
          <div className="text-[1.125rem] font-semibold text-foreground tabular-nums">{fmt(remainingValue)}</div>
          <div className="text-[0.875rem] text-muted-foreground">{remainingLabel}</div>
        </div>
        <div className="relative w-36 h-36 shrink-0">
          <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full" aria-label={`${fmt(calories.consumed)} of ${fmt(calories.target)} kcal`}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="#333333" strokeWidth={stroke} strokeLinecap="round"
              strokeDasharray={`${arc} ${circ}`} transform={`rotate(140 ${cx} ${cy})`} />
            {active > 0 && (
              <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--macro-calories)" strokeWidth={stroke} strokeLinecap="round"
                strokeDasharray={`${active} ${circ}`} transform={`rotate(140 ${cx} ${cy})`} className="transition-[stroke-dasharray] duration-500" />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
            <span className="text-[2rem] font-semibold text-foreground leading-none">
              {fmt(mode === 'consumed' ? calories.consumed : remainingValue)}
            </span>
            <span className="text-[0.875rem] text-muted-foreground mt-1.5">{mode === 'consumed' ? 'Consumed' : remainingLabel}</span>
          </div>
        </div>
        <div className="text-center min-w-0">
          <div className="text-[1.125rem] font-semibold text-foreground tabular-nums">{fmt(calories.target)}</div>
          <div className="text-[0.875rem] text-muted-foreground">Target</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4">
        {macro('Protein', protein, 'var(--macro-protein)')}
        {macro('Fat', fat, 'var(--macro-fat)')}
        {macro('Carbs', carbs, 'var(--macro-carbs)')}
      </div>
    </div>
  );
}

/* ---------- Carousel ---------- */

export interface WeeklyNutritionHeroProps {
  summary: DailySummary;
  weeklyDays: DayNutritionPoint[];
  energyDays: EnergyDay[];
  onSelectDate: (iso: string) => void;
}

const PAGES = ['Weekly Nutrition', 'Energy Balance', 'Daily Nutrition'] as const;

export function WeeklyNutritionHero({ summary, weeklyDays, energyDays, onSelectDate }: WeeklyNutritionHeroProps) {
  const [mode, setMode] = useState<Mode>('consumed');
  const hasExpenditure = energyDays.some((d) => d.expenditure !== null && d.expenditure > 0);
  const [comparison, setComparison] = useState<Comparison>(hasExpenditure ? 'expenditure' : 'targets');
  const [page, setPage] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);

  const goTo = (i: number) => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <section aria-label="Nutrition overview" className="space-y-[15.5px]">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          const next = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          if (next !== page) { setPage(next); triggerHaptic(6); }
        }}
        className="flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {PAGES.map((title, i) => (
          <div key={title} className="w-full shrink-0 snap-start flex flex-col" aria-hidden={page !== i} inert={page !== i ? true : undefined}>
            <h2 className="mf-section-title text-foreground mb-[16px]">{title}</h2>
            <div className="flex-1">
              {i === 0 && <WeeklyPage weeklyDays={weeklyDays} mode={mode} onSelectDate={onSelectDate} />}
              {i === 1 && <EnergyBalancePage days={energyDays} comparison={comparison} />}
              {i === 2 && <DailyPage summary={summary} mode={mode} />}
            </div>
            <div className="flex justify-center pt-[16.6px]">
              {i === 1 ? (
                <SegmentedControl
                  role="group"
                  ariaLabel="Compare nutrition with"
                  value={comparison}
                  onChange={(next) => { triggerHaptic(6); setComparison(next); }}
                  className="bg-surface-sub py-[4.35px] px-0"
                  buttonClassName="px-[16.3px] h-[28.8px] !min-h-0 text-[14px]"
                  options={[
                    { value: 'expenditure', label: 'Expenditure' },
                    { value: 'targets', label: 'Targets' },
                  ]}
                />
              ) : (
                <ModeToggle mode={mode} onChange={setMode} />
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Page dots sit just below the hero band, on the page background. */}
      <div className="flex justify-center gap-2.5 -mx-4 sm:-mx-6 lg:-mx-8 pt-[17px] bg-background" role="tablist" aria-label="Overview pages">
        {PAGES.map((title, i) => (
          <button
            key={title}
            type="button"
            role="tab"
            aria-selected={page === i}
            aria-label={title}
            onClick={() => goTo(i)}
            className={`touch-target w-[5.3px] h-[5.3px] !min-h-0 rounded-full ${page === i ? 'bg-foreground' : 'bg-[#555]'}`}
          />
        ))}
      </div>
    </section>
  );
}
