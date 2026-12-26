'use client';

import React, { useCallback, useRef, useState } from 'react';
import { localeTag } from '@/lib/i18n/locale';
import { axisBounds, type BandPoint, type Grouping } from '@/lib/nutrition/expenditure-view';
import { niceTicks } from './time-series-chart';

export const EXP_LINE = 'var(--mf-expenditure, #ff8059)';
export const EXP_BAND = 'rgba(255, 128, 89, 0.28)';
export const WEIGHT_LINE = 'var(--mf-weight, #a98bf5)';
export const WEIGHT_BAND = 'rgba(169, 139, 245, 0.22)';
export const SCALE_DOT = '#7d5fd1';

export type TrendChartPoint = BandPoint & { holding?: boolean };

const dayNum = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};
const asDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/**
 * Trend line with a shaded band. Holding days are drawn as hollow squares; `scatter` adds
 * small filled dots (scale weigh-ins). The y axis is tight to the data or wider.
 */
export function TrendChart({
  points, fit, grouping, color = EXP_LINE, bandColor = EXP_BAND, scatter = [], scatterColor = SCALE_DOT,
  decimals = 0, minHalf = 150, label = 'Expenditure with likely range', height = 300,
}: {
  points: TrendChartPoint[];
  fit: boolean;
  grouping: Grouping;
  color?: string;
  bandColor?: string;
  scatter?: Array<{ date: string; value: number }>;
  scatterColor?: string;
  decimals?: number;
  minHalf?: number;
  label?: string;
  height?: number;
}) {
  const [width, setWidth] = useState(340);
  const roRef = useRef<ResizeObserver | null>(null);
  const wrapRef = useCallback((el: HTMLDivElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    setWidth(Math.max(200, Math.round(el.getBoundingClientRect().width)) || 340);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    ro.observe(el);
    roRef.current = ro;
  }, []);

  if (points.length === 0) {
    return <div ref={wrapRef} style={{ height }} className="flex items-center justify-center text-sm text-muted-foreground">No data in this range</div>;
  }

  const x0 = dayNum(points[0].date);
  const x1 = dayNum(points[points.length - 1].date);
  const visibleScatter = scatter.filter((s) => dayNum(s.date) >= x0 && dayNum(s.date) <= x1);
  const boundsInput: BandPoint[] = [
    ...points,
    ...visibleScatter.map((s) => ({ date: s.date, value: s.value, low: s.value, high: s.value })),
  ];
  const [lo, hi] = axisBounds(boundsInput, fit, minHalf);
  const ticks = niceTicks(lo, hi, 4);
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const padL = 0, padR = 52, padT = 8, padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const span = Math.max(1, x1 - x0);
  const inset = points.length > 1 ? Math.min(18, plotW / (points.length * 2)) : plotW / 2;
  const sx = (iso: string) => padL + inset + ((dayNum(iso) - x0) / span) * (plotW - inset * 2);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.date).toFixed(1)},${sy(p.value).toFixed(1)}`).join(' ');
  const band =
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.date).toFixed(1)},${sy(p.high).toFixed(1)}`).join(' ') +
    ' ' + [...points].reverse().map((p) => `L${sx(p.date).toFixed(1)},${sy(p.low).toFixed(1)}`).join(' ') + ' Z';
  const showMarkers = points.length <= 35;

  const tag = localeTag();
  const weekdays = grouping === 'D' && points.length <= 8;
  const labelIdx = weekdays
    ? points.map((_, i) => i)
    : points.length <= 2 ? points.map((_, i) => i) : [0, Math.floor((points.length - 1) / 2), points.length - 1];
  const xLabel = (iso: string) =>
    weekdays
      ? asDate(iso).toLocaleDateString(tag, { weekday: 'short' })
      : grouping === 'M'
        ? asDate(iso).toLocaleDateString(tag, { month: 'short', year: '2-digit' })
        : asDate(iso).toLocaleDateString(tag, { month: 'short', day: 'numeric' });
  const tickText = (t: number) => (decimals > 0 ? t.toLocaleString(tag, { maximumFractionDigits: decimals }) : Math.round(t).toLocaleString(tag));

  return (
    <div ref={wrapRef} className="relative w-full min-w-0" style={{ height }} data-testid="trend-chart">
      <svg width={width} height={height} role="img" aria-label={label} className="absolute inset-0 block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR + 4} y1={sy(t)} y2={sy(t)} stroke="#3a3a3a" strokeWidth={1} strokeDasharray="4 4" />
            <text x={width - padR + 10} y={sy(t) + 5} fontSize={13} fill="#bdbdbd">{tickText(t)}</text>
          </g>
        ))}
        <path d={band} fill={bandColor} stroke="none" />
        {visibleScatter.map((s) => (
          <circle key={`s-${s.date}-${s.value}`} cx={sx(s.date)} cy={sy(s.value)} r={3.4} fill={scatterColor} />
        ))}
        {points.length > 1 && (
          <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        )}
        {(showMarkers || points.length === 1) && points.map((p) =>
          p.holding ? (
            <rect key={p.date} x={sx(p.date) - 4.5} y={sy(p.value) - 4.5} width={9} height={9} fill="#1f1f1f" stroke={color} strokeWidth={2} data-holding="true" />
          ) : (
            <circle key={p.date} cx={sx(p.date)} cy={sy(p.value)} r={4.5} fill="#1f1f1f" stroke={color} strokeWidth={2.2} />
          ),
        )}
        <line x1={padL} x2={width - padR + 4} y1={height - padB} y2={height - padB} stroke="#555" strokeWidth={1} />
        {labelIdx.map((i, k) => {
          const x = sx(points[i].date);
          const anchor = labelIdx.length === 3 && !weekdays ? (k === 0 ? 'start' : k === 2 ? 'end' : 'middle') : 'middle';
          return (
            <g key={points[i].date}>
              <line x1={x} x2={x} y1={height - padB} y2={height - padB + 5} stroke="#555" />
              <text x={x} y={height - 8} fontSize={13} fill="#bdbdbd" textAnchor={anchor}>{xLabel(points[i].date)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Kept for the Expenditure page's existing import. */
export function ExpenditureChart(props: { points: TrendChartPoint[]; fit: boolean; grouping: Grouping; height?: number }) {
  return <TrendChart {...props} />;
}
