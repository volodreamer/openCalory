'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FoldVertical, Plus, Scale, Target, UnfoldVertical } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { SCALE_DOT, TrendChart, WEIGHT_BAND, WEIGHT_LINE } from '@/components/insights/expenditure-chart';
import { ChangesCard, DataSources, InfoCards, MonthlyHistory, fmtSignedNum } from '@/components/insights/trend-sections';
import { InsightsHeader, RangeTabs, rangeStart, useInsightsData, type RangeKey } from '@/components/insights/insights-shared';
import { useLoggerStore } from '@/stores/logger-store';
import { localeTag } from '@/lib/i18n/locale';
import { triggerHaptic } from '@/lib/motion';
import { groupSeries, recentChanges, type Grouping } from '@/lib/nutrition/expenditure-view';
import { noiseHalfWidths, weightDaily, withDayChange } from '@/lib/nutrition/trend-history';

const GROUPINGS: Array<{ key: Grouping; label: string }> = [
  { key: 'D', label: 'Day' },
  { key: 'W', label: 'Week' },
  { key: 'M', label: 'Month' },
];
const KCAL_PER_KG = 7700;

const asDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
function dateRangeLabel(from: string, to: string): string {
  const fmt = new Intl.DateTimeFormat(localeTag(), { month: 'short', day: 'numeric', year: 'numeric' });
  const f = fmt as Intl.DateTimeFormat & { formatRange?: (x: Date, y: Date) => string };
  return typeof f.formatRange === 'function' ? f.formatRange(asDate(from), asDate(to)) : `${fmt.format(asDate(from))} – ${fmt.format(asDate(to))}`;
}

export default function WeightTrendPage() {
  const { loaded, today, adaptive, unit, toUnit, goals } = useInsightsData();
  const openSheet = useLoggerStore((s) => s.openSheet);
  const [range, setRange] = useState<RangeKey>('1W');
  const [grouping, setGrouping] = useState<Grouping>('D');
  const [fit, setFit] = useState(false);

  // Trend for every day (straight line between weigh-ins; holds after the latest one), in display units.
  const daily = useMemo(
    () => weightDaily(adaptive.weightSeries.map((p) => ({ date: p.date, value: p.trendKg })), today)
      .map((p) => ({ ...p, value: toUnit(p.value) })),
    [adaptive.weightSeries, today, toUnit],
  );
  const weighIns = useMemo(
    () => adaptive.weightSeries.map((p) => ({ date: p.date, scale: toUnit(p.scaleKg), trend: toUnit(p.trendKg) })),
    [adaptive.weightSeries, toUnit],
  );
  const noise = useMemo(() => noiseHalfWidths(weighIns, daily.map((p) => p.date), 14, unit === 'lb' ? 0.6 : 0.3), [weighIns, daily, unit]);

  const end = daily.length ? daily[daily.length - 1].date : today;
  const from = rangeStart(range, end);
  const inRange = useMemo(() => daily.filter((p) => p.date >= from && p.date <= end), [daily, from, end]);
  const chartPoints = useMemo(() => {
    if (grouping === 'D') {
      return inRange.map((p) => {
        const h = noise.get(p.date) ?? 0.3;
        return { date: p.date, value: p.value, low: p.value - h, high: p.value + h, holding: p.holding };
      });
    }
    return groupSeries(inRange, grouping).map((p) => {
      const h = noise.get(p.date) ?? 0.3;
      return { date: p.date, value: p.value, low: p.value - h, high: p.value + h };
    });
  }, [inRange, grouping, noise]);
  const scatter = useMemo(
    () => (grouping === 'D' ? weighIns.filter((w) => w.date >= from && w.date <= end).map((w) => ({ date: w.date, value: w.scale })) : []),
    [weighIns, grouping, from, end],
  );

  const changes = useMemo(() => recentChanges(daily, [3, 7, 14, 30, 90], unit === 'lb' ? 0.1 : 0.05, 1), [daily, unit]);
  const history = useMemo(() => withDayChange(daily), [daily]);
  const avg = inRange.length ? inRange.reduce((a, p) => a + p.value, 0) / inRange.length : null;
  const difference = inRange.length > 1 ? inRange[inRange.length - 1].value - inRange[0].value : null;
  const latest = daily.at(-1);
  const weeklyRateKg = adaptive.weeklyRateKg;
  const dailyBalance = weeklyRateKg !== null ? (weeklyRateKg * KCAL_PER_KG) / 7 : null;
  const goalKg = goals.goalWeightKg;

  return (
    <AppShell>
      <div className="pb-10">
        <InsightsHeader title="Weight Trend" />
        <div className="max-w-3xl mx-auto">
          <section className="mf-hero-band pt-5 pb-5" aria-label="Weight trend chart">
            <div className="px-4 flex items-start justify-between gap-3">
              <div className="flex gap-8 min-w-0">
                <div>
                  <div className="text-[1rem] text-muted-foreground">Average</div>
                  <div className="text-foreground text-[2.6rem] leading-none mt-1 tabular-nums">
                    {avg !== null ? avg.toFixed(1) : '—'}
                    <span className="text-[1.05rem] text-muted-foreground ml-1">{unit}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[1rem] text-muted-foreground">Difference</div>
                  <div className="text-foreground text-[2.6rem] leading-none mt-1 tabular-nums">
                    {difference !== null ? fmtSignedNum(difference, 1) : '—'}
                    <span className="text-[1.05rem] text-muted-foreground ml-1">{unit}</span>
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
              <div className="px-4 mt-2 text-[1.05rem] text-foreground">{dateRangeLabel(inRange[0].date, inRange[inRange.length - 1].date)}</div>
            )}
            <div className="mt-4">
              {loaded && (
                <TrendChart
                  points={chartPoints}
                  fit={fit}
                  grouping={grouping}
                  color={WEIGHT_LINE}
                  bandColor={WEIGHT_BAND}
                  scatter={scatter}
                  decimals={1}
                  minHalf={unit === 'lb' ? 3 : 1.5}
                  label="Trend weight with scale weigh-ins"
                />
              )}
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
            <div className="mf-card px-5 py-4 flex flex-wrap items-center gap-x-7 gap-y-2.5" aria-label="Legend">
              <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
                <span className="w-5 h-3 rounded-[3px]" style={{ backgroundColor: WEIGHT_BAND, border: `1px solid ${WEIGHT_LINE}` }} aria-hidden="true" />
                Daily noise
              </span>
              <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
                <svg width="22" height="12" aria-hidden="true"><line x1="0" x2="22" y1="6" y2="6" stroke={WEIGHT_LINE} strokeWidth="2.5" /><circle cx="11" cy="6" r="4" fill="#1f1f1f" stroke={WEIGHT_LINE} strokeWidth="2" /></svg>
                Trend weight
              </span>
              <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
                <span className="w-3 h-3 border-2" style={{ borderColor: WEIGHT_LINE }} aria-hidden="true" />
                Holding
              </span>
              <span className="inline-flex items-center gap-2 text-[0.95rem] text-foreground">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: SCALE_DOT }} aria-hidden="true" />
                Scale weight
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => { triggerHaptic(8); openSheet('weight'); }}
                className="h-12 rounded-full bg-white text-black text-[1rem] font-medium flex items-center justify-center gap-2"
              >
                <Plus className="w-5 h-5" aria-hidden="true" /> Log Weigh-In
              </button>
              <Link href="/goal" className="h-12 rounded-full bg-[#333] text-foreground text-[1rem] font-medium flex items-center justify-center gap-2">
                <Target className="w-5 h-5" aria-hidden="true" /> {goalKg !== undefined ? 'Edit Goal' : 'Set a Goal'}
              </Link>
            </div>

            <h2 className="mf-section-title text-foreground text-[1.5rem]">Insights &amp; Data</h2>
            <ChangesCard title="Weight Changes" rows={changes} unit={unit} decimals={1} color={WEIGHT_LINE} />

            <InfoCards
              items={[
                {
                  value: latest ? latest.value.toFixed(1) : '—',
                  unit,
                  title: 'Trend Weight',
                  text: 'Your weight with day-to-day water and food swings smoothed out.',
                },
                {
                  value: weeklyRateKg !== null ? fmtSignedNum(toUnit(weeklyRateKg), 2) : '—',
                  unit: `${unit} per week`,
                  title: 'Weekly Change',
                  text: 'How fast your trend has been moving over the last 5 weeks.',
                },
                {
                  value: dailyBalance !== null ? fmtSignedNum(dailyBalance, 0) : '—',
                  unit: 'kcal per day',
                  title: dailyBalance !== null && dailyBalance > 0 ? 'Energy Surplus' : 'Energy Deficit',
                  text: 'The daily calorie gap that matches that rate of change (about 7,700 kcal per kg).',
                },
                ...(goalKg !== undefined && latest
                  ? [{ value: fmtSignedNum(toUnit(goalKg) - latest.value, 1), unit, title: 'To Goal', text: `Distance from your trend to your goal of ${toUnit(goalKg).toFixed(1)} ${unit}.` }]
                  : []),
              ]}
            />

            <section className="space-y-2 px-0.5" aria-labelledby="trend-how">
              <h2 id="trend-how" className="mf-section-title text-foreground">Why a trend?</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Scale weight jumps around with water, salt and food in your stomach. The trend smooths those swings out,
                so it shows the real direction your weight is heading. Weigh in most mornings for the steadiest line.
              </p>
            </section>

            <DataSources links={[{ href: '/habits/weigh-in', title: 'Weigh-Ins', sub: 'Scale weight and body fat', icon: <Scale className="w-5 h-5" /> }]} />

            <MonthlyHistory items={history} unit={unit} decimals={1} color={WEIGHT_LINE} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
