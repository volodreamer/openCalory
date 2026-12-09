'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell/app-shell';
import { ChartLegend, TimeSeriesChart } from '@/components/insights/time-series-chart';
import { InsightsHeader, fmtInt, useInsightsData } from '@/components/insights/insights-shared';
import { db } from '@/lib/db/opencalory-db';
import {
  GAIN_RATES,
  LOSS_RATES,
  MIN_DAILY_CALORIES,
  applyGoalPlanToGoals,
  buildGoalPlan,
  directionFor,
  projectGoalPath,
  resolveExpenditure,
} from '@/lib/nutrition/goal-plan';
import { kgToLb, lbToKg } from '@/lib/nutrition/unit-conversion';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { toLocalIsoDate } from '@/lib/nutrition/adaptive-tdee';
import { useLoggerStore } from '@/stores/logger-store';
import { triggerHaptic } from '@/lib/motion';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]} ${d}, ${y}`;
};
const SOURCE_LABEL = {
  observed: 'your measured expenditure',
  estimated: 'an estimate from your profile (still calibrating)',
  targets: 'your current calorie target',
} as const;

export default function EditGoalPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <EditGoalContent />
      </Suspense>
    </AppShell>
  );
}

function EditGoalContent() {
  const data = useInsightsData();
  const isNew = useSearchParams().get('new') === '1' || data.goals.goalWeightKg === undefined;
  return (
    <div className="pb-10">
      <InsightsHeader title={isNew ? 'New Goal' : 'Edit Goal'} backHref="/goal" backLabel="Back to Strategy" />
      {data.loaded ? <GoalPlanner data={data} isNew={isNew} /> : null}
    </div>
  );
}

function GoalPlanner({ data, isNew }: { data: ReturnType<typeof useInsightsData>; isNew: boolean }) {
  const { today, adaptive, goals, unit, hasGoals } = data;
  const router = useRouter();
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);
  const toUnit = (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg);
  const fromUnit = (v: number) => (unit === 'lb' ? lbToKg(v) : v);

  const currentKg = adaptive.latestTrendKg ?? goals.profile?.weightKg ?? null;
  const expenditure = resolveExpenditure(adaptive, goals);

  const [goalStr, setGoalStr] = useState(() => {
    const kg = isNew ? null : goals.goalWeightKg ?? null;
    return kg !== null ? toUnit(kg).toFixed(1) : '';
  });
  const goalKg = (() => {
    const v = parseFloat(goalStr.replace(',', '.'));
    return Number.isFinite(v) && v > 0 ? fromUnit(v) : null;
  })();
  const direction = currentKg !== null && goalKg !== null ? directionFor(currentKg, goalKg) : 'maintain';
  const rates = direction === 'gain' ? GAIN_RATES : LOSS_RATES;
  const [ratePick, setRatePick] = useState<number | null>(isNew ? null : goals.goalRatePctPerWeek ?? null);
  const ratePct = ratePick !== null && rates.some((r) => r.pct === ratePick) ? ratePick : rates[1].pct;

  const plan = useMemo(
    () => (currentKg !== null && goalKg !== null ? buildGoalPlan({ currentKg, goalKg, ratePct, expenditure: expenditure.kcal, today }) : null),
    [currentKg, goalKg, ratePct, expenditure.kcal, today],
  );

  const history = adaptive.weightSeries.filter((p) => p.date >= offsetIsoDate(today, -60)).map((p) => ({ date: p.date, value: toUnit(p.trendKg) }));
  const path = plan ? projectGoalPath(plan, today).map((p) => ({ date: p.date, value: toUnit(p.kg) })) : [];

  const savedGoal = goals.goalWeightKg;
  const unchanged = plan !== null && savedGoal !== undefined && Math.abs(savedGoal - plan.goalKg) < 0.05 && goals.goalRatePctPerWeek === plan.ratePct && goals.dailyCalories === plan.dailyCalories;

  const save = async () => {
    if (!plan || !hasGoals) return;
    triggerHaptic(12);
    const before = await db.userGoals.get('active');
    if (!before) return;
    // A goal saved before history was kept started at the trend weight on the day it was set.
    const setDay = before.goalSetAt !== undefined ? toLocalIsoDate(before.goalSetAt) : null;
    const legacyStart = setDay ? [...adaptive.weightSeries].reverse().find((p) => p.date <= setDay)?.trendKg : undefined;
    await db.userGoals.put(applyGoalPlanToGoals(before, plan, Date.now(), legacyStart));
    showUndoToast({
      message: `Goal set: ${toUnit(plan.goalKg).toFixed(1)} ${unit}, ${fmtInt(plan.dailyCalories)} kcal a day`,
      onUndo: async () => { await db.userGoals.put(before); },
    });
    router.push('/goal');
  };

  if (currentKg === null) {
    return (
      <div className="px-4 sm:px-6 pt-6 max-w-3xl mx-auto space-y-4">
        <p className="text-muted-foreground">Log a weigh-in first so the planner knows where you’re starting from.</p>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 space-y-6 pt-6 max-w-3xl mx-auto">
      <section aria-label="Goal planner" className="space-y-3">
        <div className="mf-card p-5 space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-sm text-muted-foreground">Trend weight now</div>
              <div className="h-14 flex items-center text-[1.375rem] text-foreground">{toUnit(currentKg).toFixed(1)} <span className="text-base text-muted-foreground ml-1">{unit}</span></div>
            </div>
            <label className="block">
              <span className="block text-sm text-muted-foreground">Goal weight ({unit})</span>
              <input
                aria-label={`Goal weight (${unit})`}
                inputMode="decimal"
                value={goalStr}
                onChange={(e) => setGoalStr(e.target.value)}
                placeholder={toUnit(currentKg).toFixed(1)}
                autoFocus={isNew}
                className="mt-0.5 w-full h-14 rounded-2xl bg-[#333] px-4 text-[1.375rem] text-foreground outline-none focus:ring-2 focus:ring-white/60"
              />
            </label>
          </div>

          {direction !== 'maintain' && (
            <div className="space-y-2">
              <div id="rate-label" className="text-sm text-muted-foreground">{direction === 'lose' ? 'How fast to lose' : 'How fast to gain'} (per week)</div>
              <div role="radiogroup" aria-labelledby="rate-label" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {rates.map((r) => (
                  <button
                    key={r.pct}
                    type="button"
                    role="radio"
                    aria-checked={r.pct === ratePct}
                    onClick={() => { triggerHaptic(6); setRatePick(r.pct); }}
                    className={`rounded-2xl px-3 py-2.5 text-left ${r.pct === ratePct ? 'bg-white text-black' : 'bg-[#333] text-foreground'}`}
                  >
                    <span className="block text-[0.9375rem] font-semibold">{r.label}</span>
                    <span className={`block text-xs ${r.pct === ratePct ? 'text-black/70' : 'text-muted-foreground'}`}>
                      {r.pct}% · {toUnit((r.pct / 100) * currentKg).toFixed(2)} {unit}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {plan && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#141414] p-4 space-y-1" role="status" aria-live="polite">
                <div className="text-[1.125rem] text-foreground font-medium">
                  {plan.targetDate
                    ? `Reach ${toUnit(plan.goalKg).toFixed(1)} ${unit} around ${longDate(plan.targetDate)}`
                    : 'Maintain your current weight'}
                </div>
                <div className="text-sm text-muted-foreground">
                  {plan.weeks !== null ? `About ${Math.ceil(plan.weeks)} weeks. ` : ''}
                  Eat about <span className="text-foreground font-semibold">{fmtInt(plan.dailyCalories)} kcal</span> a day:
                  {' '}{fmtInt(plan.expenditure)} kcal burned {plan.deltaKcal < 0 ? '−' : '+'} {fmtInt(Math.abs(plan.deltaKcal))} kcal, based on {SOURCE_LABEL[expenditure.source]}.
                </div>
                {plan.flooredAtMinimum && (
                  <p className="text-sm text-[var(--macro-fat)] pt-1">
                    This rate would mean eating under {fmtInt(MIN_DAILY_CALORIES)} kcal a day, so the target stops at {fmtInt(MIN_DAILY_CALORIES)}. The goal will take longer than shown; a slower rate is the safer choice.
                  </p>
                )}
              </div>

              <TimeSeriesChart
                height={180}
                layers={[
                  { kind: 'line', points: history, color: 'var(--mf-weight, #a78bfa)', label: 'Trend so far' },
                  { kind: 'line', points: path, color: '#e5e5e5', label: 'Plan', dashed: true },
                ]}
              />
              <ChartLegend items={[
                { label: 'Trend so far', color: 'var(--mf-weight, #a78bfa)', kind: 'line' },
                { label: 'Plan', color: '#e5e5e5', kind: 'line', dashed: true },
              ]} />

              <button
                type="button"
                onClick={() => void save()}
                disabled={!hasGoals || unchanged}
                className="w-full h-14 rounded-full bg-white text-black text-[1.0625rem] font-semibold disabled:opacity-40"
              >
                {unchanged ? 'This is your current goal' : 'Set Goal'}
              </button>
              <p className="text-xs text-muted-foreground">
                Setting a goal updates your daily calorie and macro targets now. Weekly check-ins then keep adjusting calories
                as your expenditure becomes clearer.
              </p>
            </div>
          )}
        </div>
      </section>

    </div>
  );
}
