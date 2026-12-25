'use client';

import React, { useEffect, useRef, useState } from 'react';
import { localeTag } from '@/lib/i18n/locale';
import { axisBounds, type BandPoint, type Grouping } from '@/lib/nutrition/expenditure-view';
import { niceTicks } from './time-series-chart';

export const EXP_LINE = 'var(--mf-expenditure, #ff8059)';
export const EXP_BAND = 'rgba(255, 128, 89, 0.28)';

const dayNum = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};
const asDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Expenditure line with a likely-range band; y axis tight to the data or wider. */
export function ExpenditureChart({ points, fit, grouping, height = 300 }: {
  points: BandPoint[];
  fit: boolean;
  grouping: Grouping;
  height?: number;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(340);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (points.length === 0) {
    return <div ref={wrapRef} style={{ height }} className="flex items-center justify-center text-sm text-muted-foreground">No data in this range</div>;
  }

  const [lo, hi] = axisBounds(points, fit);
  const ticks = niceTicks(lo, hi, 4);
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const padL = 0, padR = 52, padT = 8, padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const x0 = dayNum(points[0].date);
  const x1 = dayNum(points[points.length - 1].date);
  const span = Math.max(1, x1 - x0);
  // Leave half a step of room at each end so the first and last dots aren't cut in half.
  const inset = points.length > 1 ? Math.min(18, plotW / (points.length * 2)) : plotW / 2;
  const sx = (iso: string) => padL + inset + ((dayNum(iso) - x0) / span) * (plotW - inset * 2);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.date).toFixed(1)},${sy(p.value).toFixed(1)}`).join(' ');
  const band =
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.date).toFixed(1)},${sy(p.high).toFixed(1)}`).join(' ') +
    ' ' +
    [...points].reverse().map((p) => `L${sx(p.date).toFixed(1)},${sy(p.low).toFixed(1)}`).join(' ') +
    ' Z';
  const showDots = points.length <= 35;

  // X labels: weekdays for a week of days, otherwise three dates (or months for monthly points).
  const tag = localeTag();
  const weekdays = grouping === 'D' && points.length <= 8;
  const labelIdx = weekdays
    ? points.map((_, i) => i)
    : points.length <= 2 ? points.map((_, i) => i) : [0, Math.floor((points.length - 1) / 2), points.length - 1];
  const label = (iso: string) =>
    weekdays
      ? asDate(iso).toLocaleDateString(tag, { weekday: 'short' })
      : grouping === 'M'
        ? asDate(iso).toLocaleDateString(tag, { month: 'short', year: '2-digit' })
        : asDate(iso).toLocaleDateString(tag, { month: 'short', day: 'numeric' });

  return (
    <div ref={wrapRef} className="w-full" data-testid="expenditure-chart">
      <svg width={width} height={height} role="img" aria-label="Expenditure with likely range" className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR + 4} y1={sy(t)} y2={sy(t)} stroke="#3a3a3a" strokeWidth={1} strokeDasharray="4 4" />
            <text x={width - padR + 10} y={sy(t) + 5} fontSize={13} fill="#bdbdbd">{Math.round(t).toLocaleString(tag)}</text>
          </g>
        ))}
        <path d={band} fill={EXP_BAND} stroke="none" />
        {points.length > 1 && (
          <path d={line} fill="none" stroke={EXP_LINE} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {(showDots || points.length === 1) && points.map((p) => (
          <circle key={p.date} cx={sx(p.date)} cy={sy(p.value)} r={4.5} fill="#1f1f1f" stroke={EXP_LINE} strokeWidth={2.2} />
        ))}
        <line x1={padL} x2={width - padR + 4} y1={height - padB} y2={height - padB} stroke="#555" strokeWidth={1} />
        {labelIdx.map((i, k) => {
          const x = sx(points[i].date);
          const anchor = labelIdx.length === 3 && !weekdays ? (k === 0 ? 'start' : k === 2 ? 'end' : 'middle') : 'middle';
          return (
            <g key={points[i].date}>
              <line x1={x} x2={x} y1={height - padB} y2={height - padB + 5} stroke="#555" />
              <text x={x} y={height - 8} fontSize={13} fill="#bdbdbd" textAnchor={anchor}>{label(points[i].date)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
