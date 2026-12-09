'use client';

import React, { useMemo, useState } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { ChartLegend, TimeSeriesChart } from '@/components/insights/time-series-chart';
import {
  InsightsHeader,
  RangeTabs,
  StatTile,
  fmtInt,
  fmtSigned,
  rangeStart,
  useInsightsData,
  type RangeKey,
} from '@/components/insights/insights-shared';

const EXP_COLOR = 'var(--mf-expenditure, #ff8059)';
const INTAKE_COLOR = 'var(--macro-calories, #649eff)';

export default function ExpenditurePage() {
  const { loaded, today, adaptive, dailyIntake } = useInsightsData();
  const [range, setRange] = useState<RangeKey>('3M');
  const from = rangeStart(range, today);

  const expenditure = useMemo(
    () => adaptive.tdeeSeries.filter((p) => p.date >= from).map((p) => ({ date: p.date, value: p.observedTdee })),
    [adaptive.tdeeSeries, from],
  );
  const intake = useMemo(() => dailyIntake.filter((p) => p.date >= from && p.date <= today && p.value > 0), [dailyIntake, from, today]);

  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const avgExp = avg(expenditure.map((p) => p.value));
  const avgIntake = avg(intake.map((p) => p.value));
  const change = expenditure.length > 1 ? expenditure[expenditure.length - 1].value - expenditure[0].value : null;
  const expByDate = new Map(adaptive.tdeeSeries.map((p) => [p.date, p.observedTdee]));
  // Balance on days that have both an intake and an expenditure estimate.
  let lastExp: number | null = null;
  const balances: number[] = [];
  for (const p of dailyIntake) {
    if (expByDate.has(p.date)) lastExp = expByDate.get(p.date)!;
    if (p.date >= from && p.date <= today && p.value > 0 && lastExp !== null) balances.push(p.value - lastExp);
  }
  const avgBalance = avg(balances);

  const current = adaptive.observedTdee ?? (adaptive.tdeeSeries.at(-1)?.observedTdee ?? null);
  const calibrating = adaptive.status !== 'ready';

  return (
    <AppShell>
      <div className="pb-10">
        <InsightsHeader title="Expenditure" />
        <div className="px-4 sm:px-6 space-y-5 pt-6 max-w-3xl mx-auto">
          <section className="mf-card p-5 space-y-4" aria-label="Expenditure chart">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-sm text-muted-foreground">{calibrating ? 'Estimate (still calibrating)' : 'Current expenditure'}</div>
                <div className="mf-card-value text-foreground text-[2rem] leading-tight">
                  {current !== null ? fmtInt(current) : adaptive.mifflinEstimate !== null ? fmtInt(adaptive.mifflinEstimate) : '—'}
                  <span className="text-[1rem] font-normal text-muted-foreground ml-1">kcal</span>
                </div>
              </div>
              {change !== null && (
                <div className="text-right">
                  <div className="text-sm text-muted-foreground">Change ({range})</div>
                  <div className="text-[1.125rem] text-foreground">{fmtSigned(change, 0)} kcal</div>
                </div>
              )}
            </div>
            {loaded && (
              <TimeSeriesChart
                includeZero
                from={from || undefined}
                to={today}
                layers={[
                  { kind: 'bars', points: intake, color: INTAKE_COLOR, label: 'Calories eaten', opacity: 0.45 },
                  { kind: 'line', points: expenditure, color: EXP_COLOR, label: 'Expenditure' },
                ]}
              />
            )}
            <ChartLegend items={[
              { label: 'Expenditure', color: EXP_COLOR, kind: 'line' },
              { label: 'Calories eaten', color: INTAKE_COLOR, kind: 'bars' },
            ]} />
            <RangeTabs value={range} onChange={setRange} />
          </section>

          {calibrating && (
            <section className="mf-card p-5 space-y-2" aria-label="Calibration progress">
              <h2 className="mf-section-title text-foreground">Still calibrating</h2>
              <p className="text-sm text-muted-foreground">
                Expenditure is worked out from what you eat and how your weight trend moves. It needs a little more data in the last 3 weeks:
              </p>
              <ul className="text-sm text-foreground space-y-1">
                <li>Food logged: {adaptive.loggedFoodDays}/{adaptive.requiredFoodDays} days</li>
                <li>Weigh-ins: {adaptive.weighInDays}/{adaptive.requiredWeighInDays}</li>
                <li>Span between first and last weigh-in: {adaptive.spanDays}/{adaptive.requiredSpanDays} days</li>
              </ul>
            </section>
          )}

          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Avg expenditure" value={avgExp !== null ? fmtInt(avgExp) : '—'} unit="kcal" sub={range === 'All' ? 'All time' : `Last ${range}`} />
            <StatTile label="Avg eaten" value={avgIntake !== null ? fmtInt(avgIntake) : '—'} unit="kcal" sub={`${intake.length} logged days`} />
            <StatTile
              label="Avg energy balance"
              value={avgBalance !== null ? fmtSigned(avgBalance, 0) : '—'}
              unit="kcal"
              sub={avgBalance === null ? undefined : avgBalance < 0 ? 'Deficit per day' : 'Surplus per day'}
            />
            <StatTile
              label="Weight trend rate"
              value={adaptive.weeklyRateKg !== null ? fmtSigned(adaptive.weeklyRateKg, 2) : '—'}
              unit="kg/wk"
              sub="Last 3 weeks"
            />
          </div>

          <section className="space-y-2 px-0.5" aria-labelledby="exp-how">
            <h2 id="exp-how" className="mf-section-title text-foreground">How it works</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Every day OpenFactor looks back over the last 3 weeks: the calories you logged, and how much your weight trend moved.
              About 7,700 kcal of difference moves the trend by 1 kg, so intake minus that change gives what your body actually burned.
              Days with very little logged are left out so a missed day doesn’t pull the number down.
            </p>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
