'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface SeriesPoint { date: string; value: number }
export interface ChartLayer {
  kind: 'line' | 'dots' | 'bars';
  points: SeriesPoint[];
  color: string;
  label: string;
  dashed?: boolean;
  opacity?: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]} ${d}`;
};
const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  // Keep adding ticks until the top one is at or above the highest value, so nothing is clipped.
  for (let v = start; ticks.length < 10; v += step) {
    ticks.push(Number(v.toFixed(4)));
    if (v >= max) break;
  }
  return ticks;
}

const fmtTick = (t: number) => (Math.abs(t) >= 1000 ? Math.round(t).toLocaleString('en-US') : String(Number(t.toFixed(1))));

/**
 * Dated chart with any mix of lines, hollow dots and bars on one value axis.
 * Bars start at the bottom of the axis; the axis includes zero only when a bar layer asks for it.
 */
export function TimeSeriesChart({ layers, height = 220, includeZero = false, from, to }: {
  layers: ChartLayer[];
  height?: number;
  includeZero?: boolean;
  /** Force the x range (ISO dates); otherwise it spans the data. */
  from?: string;
  to?: string;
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

  const all = layers.flatMap((l) => l.points);
  if (all.length === 0) {
    return <div ref={wrapRef} style={{ height }} className="flex items-center justify-center text-sm text-muted-foreground">No data in this range</div>;
  }

  const padL = 6, padR = 48, padT = 10, padB = 26;
  const values = all.map((p) => p.value);
  const ticks = niceTicks(includeZero ? 0 : Math.min(...values), Math.max(...values));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const dates = all.map((p) => p.date).sort();
  const x0 = dayNumber(from ?? dates[0]);
  const x1 = dayNumber(to ?? dates[dates.length - 1]);
  const span = Math.max(1, x1 - x0);
  const plotW = width - padL - padR;
  const sx = (iso: string) => padL + ((dayNumber(iso) - x0) / span) * plotW;
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin || 1)) * (height - padT - padB);
  const barW = Math.max(1.5, Math.min(10, (plotW / (span + 1)) * 0.7));
  const startIso = from ?? dates[0];
  const endIso = to ?? dates[dates.length - 1];
  const midIso = (() => {
    const mid = new Date((x0 + span / 2) * 86_400_000);
    return `${mid.getUTCFullYear()}-${String(mid.getUTCMonth() + 1).padStart(2, '0')}-${String(mid.getUTCDate()).padStart(2, '0')}`;
  })();
  const labels = span < 2 ? [startIso] : [startIso, midIso, endIso];

  return (
    <div ref={wrapRef} className="w-full">
      <svg width={width} height={height} role="img" aria-label={layers.map((l) => l.label).join(', ')} className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={sy(t)} y2={sy(t)} stroke="#333" strokeWidth={1} />
            <text x={width - padR + 8} y={sy(t) + 4} fontSize={12} fill="#8a8a8a">{fmtTick(t)}</text>
          </g>
        ))}
        {layers.map((layer) => {
          const pts = layer.points;
          if (layer.kind === 'bars') {
            return (
              <g key={layer.label} opacity={layer.opacity ?? 1}>
                {pts.map((p) => (
                  <rect key={p.date} x={sx(p.date) - barW / 2} y={sy(p.value)} width={barW} height={Math.max(0, sy(yMin) - sy(p.value))} rx={Math.min(2, barW / 2)} fill={layer.color} />
                ))}
              </g>
            );
          }
          if (layer.kind === 'dots') {
            return (
              <g key={layer.label} opacity={layer.opacity ?? 1}>
                {pts.map((p) => (
                  <circle key={p.date} cx={sx(p.date)} cy={sy(p.value)} r={pts.length > 60 ? 2.2 : 3.2} fill="var(--card)" stroke={layer.color} strokeWidth={1.6} />
                ))}
              </g>
            );
          }
          const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.date).toFixed(1)},${sy(p.value).toFixed(1)}`).join(' ');
          return pts.length > 1 ? (
            <path key={layer.label} d={d} fill="none" stroke={layer.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={layer.dashed ? '5 5' : undefined} opacity={layer.opacity ?? 1} />
          ) : (
            <circle key={layer.label} cx={sx(pts[0].date)} cy={sy(pts[0].value)} r={3.5} fill={layer.color} />
          );
        })}
        {labels.map((iso, i) => (
          <text key={`${iso}-${i}`} x={sx(iso)} y={height - 6} fontSize={12} fill="#8a8a8a" textAnchor={labels.length === 1 ? 'middle' : i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>
            {shortDate(iso)}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function ChartLegend({ items }: { items: Array<{ label: string; color: string; kind: ChartLayer['kind']; dashed?: boolean }> }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          {it.kind === 'bars' ? (
            <span className="w-2.5 h-2.5 rounded-[2px]" style={{ backgroundColor: it.color, opacity: 0.6 }} />
          ) : it.kind === 'dots' ? (
            <span className="w-2.5 h-2.5 rounded-full border-2" style={{ borderColor: it.color }} />
          ) : (
            <span className="w-4 h-0 border-t-2" style={{ borderColor: it.color, borderStyle: it.dashed ? 'dashed' : 'solid' }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}
