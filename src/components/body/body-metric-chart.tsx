'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface ChartPoint { date: string; value: number }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]} ${d}`;
};
const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};

function niceTicks(min: number, max: number, count = 4): number[] {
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

/** Line chart over time, MacroFactor style: dated x axis, value grid on the right. */
export function BodyMetricChart({ points, color, unit }: { points: ChartPoint[]; color: string; unit: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(340);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = 200;
  const padL = 8, padR = 44, padT = 12, padB = 26;

  if (points.length === 0) {
    return (
      <div ref={wrapRef} className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
        No entries in this range
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const x0 = dayNumber(points[0].date), x1 = dayNumber(points[points.length - 1].date);
  const xSpan = x1 - x0 || 1;
  const sx = (iso: string) => points.length === 1 ? (padL + width - padR) / 2 : padL + ((dayNumber(iso) - x0) / xSpan) * (width - padL - padR);
  const sy = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin || 1)) * (height - padT - padB);
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.date).toFixed(1)},${sy(p.value).toFixed(1)}`).join(' ');
  const labelDates = points.length === 1 ? [points[0].date] : [points[0].date, points[Math.floor((points.length - 1) / 2)].date, points[points.length - 1].date];

  return (
    <div ref={wrapRef} className="w-full">
      <svg width={width} height={height} role="img" aria-label={`Chart of ${points.length} entries`} className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={sy(t)} y2={sy(t)} stroke="#333" strokeWidth={1} />
            <text x={width - padR + 8} y={sy(t) + 4} fontSize={12} fill="#8a8a8a">{String(Number(t.toFixed(1)))}</text>
          </g>
        ))}
        {points.length > 1 && <path d={d} fill="none" stroke={color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />}
        {points.map((p) => (
          <circle key={p.date} cx={sx(p.date)} cy={sy(p.value)} r={points.length > 40 ? 2.5 : 4} fill="var(--card)" stroke={color} strokeWidth={2}>
            <title>{`${shortDate(p.date)}: ${Number(p.value.toFixed(1))} ${unit}`}</title>
          </circle>
        ))}
        {[...new Set(labelDates)].map((iso, i, arr) => (
          <text
            key={iso}
            x={sx(iso)}
            y={height - 6}
            fontSize={12}
            fill="#8a8a8a"
            textAnchor={arr.length === 1 ? 'middle' : i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle'}
          >
            {shortDate(iso)}
          </text>
        ))}
      </svg>
    </div>
  );
}
