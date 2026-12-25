'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS } from '@/lib/nutrition/goals';
import { computeAdaptiveTdee, toLocalIsoDate } from '@/lib/nutrition/adaptive-tdee';
import { kgToLb, resolveUnitSystem } from '@/lib/nutrition/unit-conversion';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { triggerHaptic } from '@/lib/motion';
import type { UserGoals } from '@/types/nutrition';

export const FALLBACK_GOALS: UserGoals = {
  id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], weightUnit: 'kg', updatedAt: 0,
};

const noopSubscribe = () => () => {};

/** Everything the insight screens need: all logs, adaptive expenditure and the user's units. */
export function useInsightsData() {
  const [nowMs] = useState(() => Date.now());
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const today = useMemo(() => toLocalIsoDate(nowMs), [nowMs]);
  const foodLogs = useLiveQuery(() => db.foodLogs.toArray(), []);
  const weightLogs = useLiveQuery(() => db.weightLogs.toArray(), []);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const goals = userGoals ?? FALLBACK_GOALS;
  const unit: 'kg' | 'lb' = resolveUnitSystem(goals) === 'imperial' ? 'lb' : 'kg';
  const adaptive = useMemo(
    () => computeAdaptiveTdee({ weights: weightLogs ?? [], foodLogs: foodLogs ?? [], goals, today }),
    [weightLogs, foodLogs, goals, today],
  );
  const dailyIntake = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of foodLogs ?? []) {
      const kcal = f?.nutritionSnapshot?.calories;
      if (typeof kcal === 'number' && Number.isFinite(kcal)) map.set(f.date, (map.get(f.date) ?? 0) + kcal);
    }
    return [...map.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
  }, [foodLogs]);
  return {
    loaded: isClient && foodLogs !== undefined && weightLogs !== undefined && userGoals !== undefined,
    today,
    nowMs,
    goals,
    hasGoals: Boolean(userGoals),
    unit,
    toUnit: (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg),
    adaptive,
    dailyIntake,
  };
}

export function InsightsHeader({ title, backHref = '/', backLabel = 'Back to Dashboard' }: { title: string; backHref?: string; backLabel?: string }) {
  return (
    <header data-ptr-pin className="mf-hero-band relative flex items-center justify-center h-16 px-4 pt-[env(safe-area-inset-top)] box-content">
      <Link href={backHref} aria-label={backLabel} className="absolute left-2 top-1/2 -translate-y-1/2 mt-[calc(env(safe-area-inset-top)/2)] p-2.5 text-foreground">
        <ChevronLeft className="w-7 h-7" aria-hidden="true" />
      </Link>
      <h1 className="text-[1.375rem] font-medium text-foreground">{title}</h1>
    </header>
  );
}

export const RANGES = [
  { key: '1W', days: 7 },
  { key: '1M', days: 30 },
  { key: '3M', days: 91 },
  { key: '6M', days: 182 },
  { key: '1Y', days: 365 },
  { key: 'All', days: null },
] as const;
export type RangeKey = (typeof RANGES)[number]['key'];

export function rangeStart(range: RangeKey, today: string): string {
  const days = RANGES.find((r) => r.key === range)?.days ?? null;
  return days === null ? '' : offsetIsoDate(today, -(days - 1));
}

export function RangeTabs({ value, onChange }: { value: RangeKey; onChange: (r: RangeKey) => void }) {
  return (
    <div role="radiogroup" aria-label="Chart range" className="flex justify-between gap-1 bg-[#141414] rounded-full p-1">
      {RANGES.map((r) => (
        <button
          key={r.key}
          type="button"
          role="radio"
          aria-checked={r.key === value}
          onClick={() => { triggerHaptic(6); onChange(r.key); }}
          className={`flex-1 py-1.5 rounded-full text-[0.9375rem] ${r.key === value ? 'bg-[#333] text-foreground font-medium' : 'text-muted-foreground'}`}
        >
          {r.key}
        </button>
      ))}
    </div>
  );
}

/** A label above a big number, used for the stat grids under each chart. */
export function StatTile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className="mf-card p-4 min-w-0">
      <div className="text-sm text-muted-foreground truncate">{label}</div>
      <div className="mf-card-value text-foreground text-[1.5rem] leading-tight mt-1 whitespace-nowrap">
        {value}
        {unit && <span className="text-[0.9375rem] font-normal text-muted-foreground ml-1">{unit}</span>}
      </div>
      {sub && <div className="text-xs text-muted-foreground mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

export const fmtSigned = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');
