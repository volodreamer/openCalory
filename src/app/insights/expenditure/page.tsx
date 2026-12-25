'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronDown, FoldVertical, UnfoldVertical } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { EXP_BAND, EXP_LINE, ExpenditureChart } from '@/components/insights/expenditure-chart';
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
import { localeTag } from '@/lib/i18n/locale';
import { triggerHaptic } from '@/lib/motion';
import { groupSeries, likelyBand, recentChanges, type Grouping } from '@/lib/nutrition/expenditure-view';
import { fillDaily } from '@/lib/nutrition/daily-fill';

const GROUPINGS: Array<{ key: Grouping; label: string }> = [
  { key: 'D', label: 'Day' },
  { key: 'W', label: 'Week' },
  { key: 'M', label: 'Month' },
];

const asDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** "Dec 1 – 7, 2026" (or "1–7 груд. 2026 р."), in the app's language. */
function dateRangeLabel(from: string, to: string): string {
  const fmt = new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric', year: 'numeric' });
  const a = asDate(from), b = asDate(to);
  const f = fmt as Intl.DateTimeFormat & { formatRange?: (x: Date, y: Date) => string };
  return typeof f.formatRange === 'function' ? f.formatRange(a, b) : `${fmt.format(a)} – ${fmt.format(b)}`;
}

export default function ExpenditurePage() {
  const { loaded, today, adaptive, dailyIntake } = useInsightsData();
  const [range, setRange] = useState<RangeKey>('1W');
  const [grouping, setGrouping] = useState<Grouping>('D');
  const [fit, setFit] = useState(false);
  // One point per day (the estimate itself is only worked out on weigh-in days).
  const daily = useMemo(
    () => fillDaily(adaptive.tdeeSeries.map((p) => ({ date: p.date, value: p.observedTdee })), today),
    [adaptive.tdeeSeries, today],
  );
  // Ranges end on the latest day with an estimate, so a gap in logging never leaves the chart empty;
  // the date line above the chart says which days are shown.
  const lastDate = daily.length ? daily[daily.length - 1].date : today;
  const end = lastDate < today ? lastDate : today;
  const from = rangeStart(range, end);
  // The band is worked out on the daily series, then cut to the range and grouped.
  const inRange = useMemo(() => daily.filter((p) => p.date >= from && p.date <= end), [daily, from, end]);
  const chartPoints = useMemo(() => {
    if (grouping === 'D') return likelyBand(daily).filter((p) => p.date >= from && p.date <= end);
    return likelyBand(groupSeries(inRange, grouping), 4);
  }, [daily, inRange, grouping, from, end]);
  const changes = useMemo(() => recentChanges(daily), [daily]);

  const intake = useMemo(() => dailyIntake.filter((p) => p.date >= from && p.date <= end && p.value > 0), [dailyIntake, from, end]);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const avgExp = avg(inRange.map((p) => p.value));
  const avgIntake = avg(intake.map((p) => p.value));
  const difference = inRange.length > 1 ? inRange[inRange.length - 1].value - inRange[0].value : null;
  const expByDate = new Map(adaptive.tdeeSeries.map((p) => [p.date, p.observedTdee]));
  // Balance on days that have both an intake and an expenditure estimate.
  let lastExp: number | null = null;
  const balances: number[] = [];
  for (const p of dailyIntake) {
    if (expByDate.has(p.date)) lastExp = expByDate.get(p.date)!;
    if (p.date >= from && p.date <= end && p.value > 0 && lastExp !== null) balances.push(p.value - lastExp);
  }
  const avgBalance = avg(balances);
  const calibrating = adaptive.status !== 'ready';
  const fallback = adaptive.observedTdee ?? adaptive.mifflinEstimate;

  return (
    <AppShell>
      <div className="pb-10">
        <InsightsHeader title="Expenditure" />
        <div className="max-w-3xl mx-auto">
          <section className="mf-hero-band pt-5 pb-5" aria-label="Expenditure chart">
            <div className="px-4 flex items-start justify-between gap-3">
              <div className="flex gap-8 min-w-0">
                <div>
                  <div className="text-[1rem] text-muted-foreground">Average</div>
                  <div className="text-foreground text-[2.6rem] leading-none mt-1 tabular-nums">
                    {avgExp !== null ? Math.round(avgExp) : fallback !== null ? Math.round(fallback) : '—'}
                    <span className="text-[1.05rem] text-muted-foreground ml-1">kcal</span>
                  </div>
                </div>
                <div>
                  <div className="text-[1rem] text-muted-foreground">Difference</div>
                  <div className="text-foreground text-[2.6rem] leading-none mt-1 tabular-nums">
                    {difference !== null ? Math.round(difference).toString().replace('-', '−') : '—'}
                    <span className="text-[1.05rem] text-muted-foreground ml-1">kcal</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { triggerHaptic(6); setFit((v) => !v); }}
                aria-pressed={fit}
                aria-label={fit ? 'Show wider scale' : 'Fit chart to data'}
                className={`shrink-0 w-[56px] h-[56px] rounded-full flex items-center justify-center ${fit ? 'bg-white text-black' : 'bg-[#333] text-white'}`}
              >
                {fit ? <FoldVertical className="w-6 h-6" aria-hidden="true" /> : <UnfoldVertical className="w-6 h-6" aria-hidden="true" />}
              </button>
            </div>
            {inRange.length > 0 && (
              <div className="px-4 mt-2 text-[1.05rem] text-foreground" data-testid="expenditure-range-label">
                {dateRangeLabel(inRange[0].date, inRange[inRange.length - 1].date)}
              </div>
            )}

            <div className="mt-4 pl-0">
              {loaded && <ExpenditureChart points={chartPoints} fit={fit} grouping={grouping} />}
            </div>

            <div className="px-4 mt-4 flex items-center gap-2">
              <div className="flex-1 min-w-0"><RangeTabs value={range} onChange={setRange} /></div>
              <label className="relative shrink-0">
                <span className="sr-only">Group by</span>
                <select
                  value={grouping}
                  onChange={(e) => { triggerHaptic(6); setGrouping(e.target.value as Grouping); }}
                  aria-label="Group by"
                  className="appearance-none h-[40px] pl-4 pr-9 rounded-full bg-[#141414] text-foreground text-[0.9375rem]"
                >
                  {GROUPINGS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              </label>
            </div>
          </section>

          <div className="px-4 sm:px-6 space-y-5 pt-5">
            <div className="mf-card px-5 py-4 flex flex-wrap items-center gap-x-8 gap-y-2" aria-label="Legend">
              <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
                <span className="w-5 h-3 rounded-[3px]" style={{ backgroundColor: EXP_BAND, border: `1px solid ${EXP_LINE}` }} aria-hidden="true" />
                Likely range
              </span>
              <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
                <svg width="22" height="12" aria-hidden="true"><line x1="0" x2="22" y1="6" y2="6" stroke={EXP_LINE} strokeWidth="2.5" /><circle cx="11" cy="6" r="4" fill="#1f1f1f" stroke={EXP_LINE} strokeWidth="2" /></svg>
                Expenditure
              </span>
            </div>

            {calibrating && (
              <section className="mf-card p-5 space-y-2" aria-label="Calibration progress">
                <h2 className="mf-section-title text-foreground">Still calibrating</h2>
                <p className="text-sm text-muted-foreground">
                  Expenditure is worked out from what you eat and how your weight trend moves. It needs a little more data in the last 5 weeks:
                </p>
                <ul className="text-sm text-foreground space-y-1">
                  <li>Food logged: {adaptive.loggedFoodDays}/{adaptive.requiredFoodDays} days</li>
                  <li>Weigh-ins: {adaptive.weighInDays}/{adaptive.requiredWeighInDays}</li>
                  <li>Span between first and last weigh-in: {adaptive.spanDays}/{adaptive.requiredSpanDays} days</li>
                </ul>
              </section>
            )}

            <section aria-labelledby="exp-changes" className="space-y-3">
              <h2 id="exp-changes" className="mf-section-title text-foreground text-[1.5rem]">Recent Changes</h2>
              <div className="mf-card divide-y divide-[#2c2c2c]">
                {changes.map((c) => (
                  <div key={c.days} className="px-5 py-3.5 grid grid-cols-[1fr_auto_auto] items-center gap-4">
                    <span className="text-[1rem] text-muted-foreground">{`${c.days}-day`}</span>
                    <span className="text-[1rem] text-foreground tabular-nums text-right">
                      {c.delta === null ? '—' : `${c.delta > 0 ? '+' : c.delta < 0 ? '−' : ''}${Math.abs(c.delta)} kcal`}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[0.95rem] text-muted-foreground w-[112px]">
                      {c.direction === 'up' ? <ArrowUpRight className="w-4 h-4 text-[var(--mf-weigh-in,#5cba85)]" aria-hidden="true" />
                        : c.direction === 'down' ? <ArrowDownRight className="w-4 h-4 text-[#e2607f]" aria-hidden="true" />
                        : <ArrowRight className="w-4 h-4" style={{ color: EXP_LINE }} aria-hidden="true" />}
                      {c.delta === null ? 'Not enough data' : c.direction === 'up' ? 'Up' : c.direction === 'down' ? 'Down' : 'No change'}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-2 gap-3">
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
                sub="Last 5 weeks"
              />
            </div>

            <section className="space-y-2 px-0.5" aria-labelledby="exp-how">
              <h2 id="exp-how" className="mf-section-title text-foreground">How it works</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Every day OpenFactor looks back over the last 5 weeks: the calories you logged, and how much your weight trend moved.
                About 7,700 kcal of difference moves the trend by 1 kg, so intake minus that change gives what your body actually burned.
                Days with very little logged are left out so a missed day doesn’t pull the number down.
              </p>
              <p className="text-sm text-muted-foreground leading-relaxed">
                The likely range shows how much the estimate has been moving over the last two weeks: a narrow band means it has settled.
              </p>
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
