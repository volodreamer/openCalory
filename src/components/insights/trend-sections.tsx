'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import { localeTag } from '@/lib/i18n/locale';
import type { RecentChange } from '@/lib/nutrition/expenditure-view';

const asDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const fmtNum = (v: number, decimals: number) =>
  v.toLocaleString(localeTag(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const fmtSignedNum = (v: number, decimals: number) => {
  const r = Number(v.toFixed(decimals));
  const s = fmtNum(Math.abs(r), decimals);
  return r > 0 ? `+${s}` : r < 0 ? `−${s}` : s;
};

/** A tiny area chart for a change row. */
function MiniArea({ values, color }: { values: number[]; color: string }) {
  const w = 56, h = 22;
  if (values.length < 2) return <svg width={w} height={h} aria-hidden="true" />;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i * w) / (values.length - 1), max === min ? 2 : 2 + (1 - (v - min) / span) * (h - 4)] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} aria-hidden="true" className="shrink-0">
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={color} fillOpacity={0.25} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
    </svg>
  );
}

/** "Recent changes" table: span, small chart, change, direction. */
export function ChangesCard({ title, rows, unit, decimals = 0, color }: {
  title: string; rows: RecentChange[]; unit: string; decimals?: number; color: string;
}) {
  return (
    <section aria-label={title} className="mf-card px-5 py-4">
      <h2 className="text-foreground text-[1.25rem] mb-2">{title}</h2>
      <div className="divide-y divide-[#2c2c2c]">
        {rows.map((c) => (
          <div key={c.days} className="py-3 grid grid-cols-[64px_56px_1fr_auto] items-center gap-3">
            <span className="text-[0.95rem] text-muted-foreground">{`${c.days}-day`}</span>
            <MiniArea values={c.series} color={color} />
            <span className="text-[0.95rem] text-foreground tabular-nums">
              {c.delta === null ? '—' : `${fmtSignedNum(c.delta, decimals)} ${unit}`}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[0.9rem] text-muted-foreground">
              {c.direction === 'up' ? <ArrowUpRight className="w-4 h-4" style={{ color }} aria-hidden="true" />
                : c.direction === 'down' ? <ArrowDownRight className="w-4 h-4" style={{ color }} aria-hidden="true" />
                : <ArrowRight className="w-4 h-4" style={{ color }} aria-hidden="true" />}
              {c.delta === null ? 'Not enough data' : c.direction === 'up' ? 'Up' : c.direction === 'down' ? 'Down' : 'No change'}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Big value on the left, explanation on the right. */
export function InfoCards({ items }: { items: Array<{ value: string; unit?: string; title: string; text: string }> }) {
  return (
    <section className="mf-card p-4 space-y-4">
      {items.map((it) => (
        <div key={it.title} className="grid grid-cols-[112px_1fr] gap-4 items-start">
          <div className="rounded-[6px] bg-[#333] min-h-[92px] flex flex-col items-center justify-center px-2 text-center">
            <span className="text-foreground text-[1.6rem] leading-tight tabular-nums">{it.value}</span>
            {it.unit && <span className="text-muted-foreground text-[0.85rem] mt-0.5">{it.unit}</span>}
          </div>
          <div className="min-w-0">
            <h3 className="text-foreground text-[1.1rem]">{it.title}</h3>
            <p className="text-muted-foreground text-[0.9rem] leading-snug mt-1">{it.text}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Links to where the underlying data is managed. */
export function DataSources({ links }: { links: Array<{ href: string; title: string; sub: string; icon: React.ReactNode }> }) {
  return (
    <section aria-labelledby="data-sources" className="space-y-3">
      <h2 id="data-sources" className="mf-section-title text-foreground text-[1.4rem]">Data Sources</h2>
      <div className="mf-card divide-y divide-[#2c2c2c]">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center gap-4 px-5 py-4">
            <span className="w-7 h-7 flex items-center justify-center text-foreground" aria-hidden="true">{l.icon}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-foreground text-[1.05rem]">{l.title}</span>
              <span className="block text-muted-foreground text-[0.9rem]">{l.sub}</span>
            </span>
            <ChevronRight className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

export interface HistoryItem { date: string; value: number; holding: boolean; change: number | null }

/** Day-by-day values grouped by month, newest first. Shows 60 days, then more on request. */
export function MonthlyHistory({ items, unit, decimals = 0, color, holdingAware = true }: {
  items: HistoryItem[]; unit: string; decimals?: number; color: string; holdingAware?: boolean;
}) {
  const [limit, setLimit] = useState(60);
  const newestFirst = useMemo(() => [...items].reverse(), [items]);
  const shown = newestFirst.slice(0, limit);
  const months: Array<{ key: string; label: string; rows: HistoryItem[] }> = [];
  for (const it of shown) {
    const key = it.date.slice(0, 7);
    let m = months[months.length - 1];
    if (!m || m.key !== key) {
      m = { key, label: asDate(it.date).toLocaleDateString(localeTag(), { month: 'long', year: 'numeric' }), rows: [] };
      months.push(m);
    }
    m.rows.push(it);
  }
  const threshold = decimals > 0 ? 0.05 : 1;
  return (
    <div className="space-y-6" data-testid="monthly-history">
      {months.map((m) => (
        <section key={m.key} aria-label={m.label} className="space-y-3">
          <h2 className="mf-section-title text-foreground text-[1.4rem] capitalize">{m.label}</h2>
          <ul className="mf-card divide-y divide-[#2c2c2c]">
            {m.rows.map((r) => {
              const flat = r.change === null || Math.abs(r.change) < threshold;
              return (
                <li key={r.date} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="text-foreground text-[1.05rem] tabular-nums">{`${fmtNum(r.value, decimals)} ${unit}`}</div>
                    <div className="text-muted-foreground text-[0.9rem]">
                      {asDate(r.date).toLocaleDateString(localeTag(), { weekday: 'short', month: 'short', day: 'numeric' })}
                    </div>
                  </div>
                  {holdingAware && r.holding ? (
                    <span className="inline-flex items-center gap-2 text-[0.92rem] text-muted-foreground">
                      <span className="w-3 h-3 border-2" style={{ borderColor: color }} aria-hidden="true" />
                      Holding
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-[0.92rem] text-muted-foreground tabular-nums">
                      {flat ? <ArrowRight className="w-4 h-4" style={{ color }} aria-hidden="true" />
                        : r.change! > 0 ? <ArrowUpRight className="w-4 h-4" style={{ color }} aria-hidden="true" />
                        : <ArrowDownRight className="w-4 h-4" style={{ color }} aria-hidden="true" />}
                      {flat ? 'No change' : `${fmtSignedNum(r.change!, decimals)} ${unit}`}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {newestFirst.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + 90)} className="w-full h-12 rounded-full bg-[#2a2a2a] text-foreground text-[0.95rem]">
          Show older days
        </button>
      )}
    </div>
  );
}
