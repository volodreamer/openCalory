'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { MfMetricCard, MfSectionHeader, MfSparkline } from '@/components/dashboard/mf/mf-cards';
import { BodyMetricSheet } from '@/components/body/body-metric-sheet';
import { BodyMetricChart } from '@/components/body/body-metric-chart';
import { db } from '@/lib/db/opencalory-db';
import {
  BODY_METRICS,
  displayUnitFor,
  formatMetricValue,
  getBodyMetricDef,
  metricColor,
  toDisplayValue,
  type BodyMetricDef,
  type LengthUnit,
} from '@/lib/body-metrics';
import { kgToLb, resolveUnitSystem } from '@/lib/nutrition/unit-conversion';
import { useLoggerStore } from '@/stores/logger-store';
import { triggerHaptic } from '@/lib/motion';
import type { BodyMetricEntry } from '@/types/nutrition';


const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]} ${d}, ${y}`;
};
const isoDaysAgo = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const RANGES = [
  { key: '1M', days: 30 },
  { key: '3M', days: 91 },
  { key: '6M', days: 182 },
  { key: '1Y', days: 365 },
  { key: 'All', days: null },
] as const;
type RangeKey = (typeof RANGES)[number]['key'];

function useBodyData() {
  const goals = useLiveQuery(() => db.userGoals.get('active'), []);
  const metrics = useLiveQuery(() => db.bodyMetrics.orderBy('date').toArray(), []);
  const weights = useLiveQuery(() => db.weightLogs.orderBy('date').toArray(), []);
  const imperial = resolveUnitSystem(goals) === 'imperial';
  const lengthUnit: LengthUnit = imperial ? 'in' : 'cm';
  const byKind = useMemo(() => {
    const map = new Map<string, BodyMetricEntry[]>();
    for (const m of metrics ?? []) {
      if (!map.has(m.kind)) map.set(m.kind, []);
      map.get(m.kind)!.push(m);
    }
    return map;
  }, [metrics]);
  return { loaded: metrics !== undefined, byKind, weights: weights ?? [], imperial, lengthUnit };
}

function PageHeader({ title, backHref, backLabel }: { title: string; backHref: string; backLabel: string }) {
  return (
    <header data-ptr-pin className="mf-hero-band relative flex items-center justify-center h-16 px-4 pt-[env(safe-area-inset-top)] box-content">
      <Link href={backHref} aria-label={backLabel} className="absolute left-2 top-1/2 -translate-y-1/2 mt-[calc(env(safe-area-inset-top)/2)] p-2.5 text-foreground">
        <ChevronLeft className="w-7 h-7" aria-hidden="true" />
      </Link>
      <h1 className="text-[1.375rem] font-medium text-foreground">{title}</h1>
    </header>
  );
}

function Overview() {
  const { byKind, weights, imperial, lengthUnit } = useBodyData();
  const [sheet, setSheet] = useState<{ open: boolean; kind?: string }>({ open: false });
  const openSheet = useLoggerStore((s) => s.openSheet);
  const lastWeights = weights.slice(-7);
  const weightUnit = imperial ? 'lb' : 'kg';
  const tracked = BODY_METRICS.filter((m) => (byKind.get(m.kind)?.length ?? 0) > 0);
  const untracked = BODY_METRICS.filter((m) => (byKind.get(m.kind)?.length ?? 0) === 0);

  return (
    <div className="pb-10">
      <PageHeader title="Body Metrics" backHref="/" backLabel="Back to Dashboard" />
      <div className="px-4 sm:px-6 space-y-8 pt-6 max-w-3xl mx-auto">
        <section aria-labelledby="body-tracked" className="space-y-3">
          <MfSectionHeader id="body-tracked" title="Tracked" />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <MfMetricCard
              title="Scale Weight"
              subtitle="Last 7 Entries"
              value={lastWeights.length ? String(Number((imperial ? kgToLb(lastWeights[lastWeights.length - 1].weightKg) : lastWeights[lastWeights.length - 1].weightKg).toFixed(1))) : '—'}
              unit={weightUnit}
              href="/trends"
            >
              <MfSparkline values={lastWeights.map((w) => (imperial ? kgToLb(w.weightKg) : w.weightKg))} color="var(--mf-weigh-in, #5cba85)" emptyLabel="No weigh-ins yet" />
            </MfMetricCard>
            {tracked.map((def) => {
              const list = byKind.get(def.kind) ?? [];
              const last7 = list.slice(-7);
              const latest = list[list.length - 1];
              return (
                <MfMetricCard
                  key={def.kind}
                  title={def.label}
                  subtitle="Last 7 Entries"
                  value={formatMetricValue(def, latest.value, lengthUnit)}
                  unit={displayUnitFor(def, lengthUnit)}
                  href={`/body?metric=${def.kind}`}
                >
                  <MfSparkline values={last7.map((e) => toDisplayValue(def, e.value, lengthUnit))} color={metricColor(def)} />
                </MfMetricCard>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => { triggerHaptic(8); openSheet('weight'); }}
              className="h-12 rounded-full bg-[#333] text-foreground text-[1rem] font-medium flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" aria-hidden="true" /> Weigh-In
            </button>
            <button
              type="button"
              onClick={() => { triggerHaptic(8); setSheet({ open: true }); }}
              className="h-12 rounded-full bg-white text-black text-[1rem] font-semibold flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" aria-hidden="true" /> Body Metric
            </button>
          </div>
        </section>

        {untracked.length > 0 && (
          <section aria-labelledby="body-more" className="space-y-3">
            <MfSectionHeader id="body-more" title="Add a Measurement" />
            <div className="mf-card divide-y divide-[#333] overflow-hidden">
              {untracked.map((def) => (
                <button
                  key={def.kind}
                  type="button"
                  onClick={() => { triggerHaptic(6); setSheet({ open: true, kind: def.kind }); }}
                  className="w-full flex items-center gap-4 px-5 py-4 text-left"
                  aria-label={`Log ${def.label}`}
                >
                  <span className="flex-1 text-[1.0625rem] text-foreground">{def.label}</span>
                  <span className="text-sm text-muted-foreground">{displayUnitFor(def, lengthUnit)}</span>
                  <Plus className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <BodyMetricSheet open={sheet.open} kind={sheet.kind} lengthUnit={lengthUnit} onClose={() => setSheet({ open: false })} />
    </div>
  );
}

function MetricDetail({ def }: { def: BodyMetricDef }) {
  const { byKind, lengthUnit, loaded } = useBodyData();
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);
  const [range, setRange] = useState<RangeKey>('3M');
  const [sheet, setSheet] = useState<{ open: boolean; date?: string; value?: number }>({ open: false });
  const all = byKind.get(def.kind) ?? [];
  const unit = displayUnitFor(def, lengthUnit);
  const days = RANGES.find((r) => r.key === range)?.days ?? null;
  const from = days === null ? '' : isoDaysAgo(days);
  const inRange = all.filter((e) => e.date >= from);
  const latest = all[all.length - 1];
  const change = inRange.length > 1 ? toDisplayValue(def, inRange[inRange.length - 1].value - inRange[0].value, lengthUnit) : null;

  const remove = async (entry: BodyMetricEntry) => {
    triggerHaptic(8);
    await db.bodyMetrics.delete(entry.id);
    showUndoToast({
      message: `Deleted ${def.label.toLowerCase()} for ${longDate(entry.date)}`,
      onUndo: async () => { await db.bodyMetrics.put(entry); },
    });
  };

  return (
    <div className="pb-10">
      <PageHeader title={def.label} backHref="/body" backLabel="Back to Body Metrics" />
      <div className="px-4 sm:px-6 space-y-6 pt-6 max-w-3xl mx-auto">
        <section className="mf-card p-5 space-y-4" aria-label={`${def.label} chart`}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-sm text-muted-foreground">{latest ? `Latest · ${longDate(latest.date)}` : 'No entries yet'}</div>
              <div className="mf-card-value text-foreground text-[2rem] leading-tight">
                {latest ? formatMetricValue(def, latest.value, lengthUnit) : '—'}
                <span className="text-[1rem] font-normal text-muted-foreground ml-1">{unit}</span>
              </div>
            </div>
            {change !== null && (
              <div className="text-right">
                <div className="text-sm text-muted-foreground">Change ({range})</div>
                <div className="text-[1.125rem] text-foreground">{change > 0 ? '+' : ''}{Number(change.toFixed(1))} {unit}</div>
              </div>
            )}
          </div>
          <BodyMetricChart
            points={inRange.map((e) => ({ date: e.date, value: toDisplayValue(def, e.value, lengthUnit) }))}
            color={metricColor(def)}
            unit={unit}
          />
          <div role="radiogroup" aria-label="Chart range" className="flex justify-between gap-1 bg-[#141414] rounded-full p-1">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                role="radio"
                aria-checked={r.key === range}
                onClick={() => { triggerHaptic(6); setRange(r.key); }}
                className={`flex-1 py-1.5 rounded-full text-[0.9375rem] ${r.key === range ? 'bg-[#333] text-foreground font-medium' : 'text-muted-foreground'}`}
              >
                {r.key}
              </button>
            ))}
          </div>
        </section>

        <button
          type="button"
          onClick={() => { triggerHaptic(8); setSheet({ open: true }); }}
          className="w-full h-12 rounded-full bg-white text-black text-[1rem] font-semibold flex items-center justify-center gap-2"
        >
          <Plus className="w-5 h-5" aria-hidden="true" /> Log {def.label}
        </button>

        <section aria-labelledby="metric-history" className="space-y-3">
          <MfSectionHeader id="metric-history" title="History" />
          {loaded && all.length === 0 ? (
            <p className="text-muted-foreground px-0.5">Nothing logged yet.</p>
          ) : (
            <ul className="mf-card divide-y divide-[#333] overflow-hidden">
              {[...all].reverse().map((e) => (
                <li key={e.id} className="flex items-center gap-2 pl-5 pr-2 py-3">
                  <span className="flex-1 text-[1rem] text-foreground">{longDate(e.date)}</span>
                  <span className="text-[1.0625rem] text-foreground tabular-nums">{formatMetricValue(def, e.value, lengthUnit)} <span className="text-muted-foreground text-sm">{unit}</span></span>
                  <button type="button" aria-label={`Edit ${longDate(e.date)}`} onClick={() => setSheet({ open: true, date: e.date, value: e.value })} className="p-2.5 text-muted-foreground">
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Delete ${longDate(e.date)}`} onClick={() => void remove(e)} className="p-2.5 text-muted-foreground">
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <BodyMetricSheet
        open={sheet.open}
        kind={def.kind}
        initialDate={sheet.date}
        initialValue={sheet.value}
        lengthUnit={lengthUnit}
        onClose={() => setSheet({ open: false })}
      />
    </div>
  );
}

function BodyMetricsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const kind = params.get('metric');
  const def = kind ? getBodyMetricDef(kind) : undefined;
  const unknown = Boolean(kind && !def);
  useEffect(() => { if (unknown) router.replace('/body'); }, [unknown, router]);
  if (unknown) return null;
  return def ? <MetricDetail def={def} /> : <Overview />;
}

export default function BodyMetricsPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <BodyMetricsContent />
      </Suspense>
    </AppShell>
  );
}

