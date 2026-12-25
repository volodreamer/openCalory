'use client';

import { fillDaily } from '@/lib/nutrition/daily-fill';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Target } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { ChartLegend, TimeSeriesChart, type ChartLayer } from '@/components/insights/time-series-chart';
import {
  InsightsHeader,
  RangeTabs,
  StatTile,
  fmtSigned,
  rangeStart,
  useInsightsData,
  type RangeKey,
} from '@/components/insights/insights-shared';
import { useLoggerStore } from '@/stores/logger-store';
import { triggerHaptic } from '@/lib/motion';

const TREND_COLOR = 'var(--mf-weight, #a78bfa)';
const SCALE_COLOR = 'var(--mf-weigh-in, #5cba85)';
const GOAL_COLOR = '#8a8a8a';

export default function WeightTrendPage() {
  const { loaded, today, adaptive, unit, toUnit, goals } = useInsightsData();
  const openSheet = useLoggerStore((s) => s.openSheet);
  const [range, setRange] = useState<RangeKey>('3M');
  const from = rangeStart(range, today);

  const inRange = useMemo(() => adaptive.weightSeries.filter((p) => p.date >= from), [adaptive.weightSeries, from]);
  const trend = useMemo(
    () => fillDaily(adaptive.weightSeries.map((p) => ({ date: p.date, value: p.trendKg })), today)
      .filter((p) => p.date >= from)
      .map((p) => ({ date: p.date, value: toUnit(p.value) })),
    [adaptive.weightSeries, today, from, toUnit],
  );
  const scale = inRange.map((p) => ({ date: p.date, value: toUnit(p.scaleKg) }));
  const latest = adaptive.weightSeries.at(-1);
  const change = inRange.length > 1 ? toUnit(inRange[inRange.length - 1].trendKg) - toUnit(inRange[0].trendKg) : null;
  const trendVals = trend.map((p) => p.value);
  const goalKg = goals.goalWeightKg;
  const toGo = goalKg !== undefined && latest ? toUnit(goalKg) - toUnit(latest.trendKg) : null;

  // 3-week rate from the trend itself, so it shows even before expenditure is calibrated.
  const rate = useMemo(() => {
    if (adaptive.weeklyRateKg !== null) return toUnit(adaptive.weeklyRateKg);
    const s = adaptive.weightSeries;
    if (s.length < 2) return null;
    const last = s[s.length - 1];
    const lastDay = Date.parse(`${last.date}T00:00:00Z`);
    const first = s.find((p) => lastDay - Date.parse(`${p.date}T00:00:00Z`) <= 21 * 86_400_000) ?? s[0];
    const days = (lastDay - Date.parse(`${first.date}T00:00:00Z`)) / 86_400_000;
    return days > 0 ? toUnit(((last.trendKg - first.trendKg) / days) * 7) : null;
  }, [adaptive, toUnit]);

  const layers: ChartLayer[] = [
    { kind: 'dots', points: scale, color: SCALE_COLOR, label: 'Scale weight', opacity: 0.7 },
    { kind: 'line', points: trend, color: TREND_COLOR, label: 'Trend weight' },
  ];
  if (goalKg !== undefined && trend.length > 0) {
    layers.push({ kind: 'line', dashed: true, color: GOAL_COLOR, label: 'Goal', points: [{ date: from || trend[0].date, value: toUnit(goalKg) }, { date: today, value: toUnit(goalKg) }] });
  }

  return (
    <AppShell>
      <div className="pb-10">
        <InsightsHeader title="Weight Trend" />
        <div className="px-4 sm:px-6 space-y-5 pt-6 max-w-3xl mx-auto">
          <section className="mf-card p-5 space-y-4" aria-label="Weight trend chart">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-sm text-muted-foreground">Trend weight</div>
                <div className="mf-card-value text-foreground text-[2rem] leading-tight">
                  {latest ? toUnit(latest.trendKg).toFixed(1) : '—'}
                  <span className="text-[1rem] font-normal text-muted-foreground ml-1">{unit}</span>
                </div>
              </div>
              {change !== null && (
                <div className="text-right">
                  <div className="text-sm text-muted-foreground">Change ({range})</div>
                  <div className="text-[1.125rem] text-foreground">{fmtSigned(change)} {unit}</div>
                </div>
              )}
            </div>
            {loaded && <TimeSeriesChart layers={layers} from={from || undefined} to={today} />}
            <ChartLegend items={[
              { label: 'Trend weight', color: TREND_COLOR, kind: 'line' },
              { label: 'Scale weight', color: SCALE_COLOR, kind: 'dots' },
              ...(goalKg !== undefined ? [{ label: 'Goal', color: GOAL_COLOR, kind: 'line' as const, dashed: true }] : []),
            ]} />
            <RangeTabs value={range} onChange={setRange} />
          </section>

          <div className="grid grid-cols-2 gap-3">
            <StatTile label="Weekly rate" value={rate !== null ? fmtSigned(rate, 2) : '—'} unit={`${unit}/wk`} sub="Last 5 weeks of trend" />
            <StatTile label="Latest weigh-in" value={latest ? toUnit(latest.scaleKg).toFixed(1) : '—'} unit={unit} sub={latest?.date} />
            <StatTile
              label="Range low / high"
              value={trendVals.length ? `${Math.min(...trendVals).toFixed(1)} / ${Math.max(...trendVals).toFixed(1)}` : '—'}
              unit={unit}
              sub="Trend weight"
            />
            <StatTile
              label={toGo !== null ? 'To goal' : 'Weigh-ins'}
              value={toGo !== null ? fmtSigned(toGo) : String(inRange.length)}
              unit={toGo !== null ? unit : undefined}
              sub={toGo !== null ? `Goal ${toUnit(goalKg!).toFixed(1)} ${unit}` : range === 'All' ? 'All time' : `Last ${range}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => { triggerHaptic(8); openSheet('weight'); }}
              className="h-12 rounded-full bg-white text-black text-[1rem] font-semibold flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" aria-hidden="true" /> Weigh-In
            </button>
            <Link href="/goal" className="h-12 rounded-full bg-[#333] text-foreground text-[1rem] font-medium flex items-center justify-center gap-2">
              <Target className="w-5 h-5" aria-hidden="true" /> {goalKg !== undefined ? 'Edit Goal' : 'Set a Goal'}
            </Link>
          </div>

          <section className="space-y-2 px-0.5" aria-labelledby="trend-how">
            <h2 id="trend-how" className="mf-section-title text-foreground">Why a trend?</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Scale weight jumps around with water, salt and food in your stomach. The trend smooths those swings out,
              so it shows the real direction your weight is heading. Weigh in most mornings for the steadiest line.
            </p>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
