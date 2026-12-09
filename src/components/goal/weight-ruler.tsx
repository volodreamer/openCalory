'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

const PX_PER_STEP = 9;
const STEP = 0.1;
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Horizontal ruler you drag to pick a weight, MacroFactor style. Ticks every 0.1,
 * a long tick every 1 and a number every 5. The band from `anchor` (current weight)
 * to the chosen value is shaded.
 */
export function WeightRuler({ value, onChange, min, max, anchor, unit }: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  anchor: number;
  unit: string;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [half, setHalf] = useState(180);
  const lo = Math.floor(min);
  const hi = Math.ceil(max);
  const steps = Math.round((hi - lo) / STEP);
  const width = steps * PX_PER_STEP;
  const toX = (v: number) => ((v - lo) / STEP) * PX_PER_STEP;
  const lastEmitted = useRef(value);

  useIsoLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setHalf(Math.round(el.clientWidth / 2));
    measure();
    el.scrollLeft = toX(value);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // Position once on mount; after that the user's scrolling drives the value.
  }, []);

  // Re-centre on the chosen value once the real width is known.
  useIsoLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = toX(lastEmitted.current);
  }, [half]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const v = Math.round((lo + (el.scrollLeft / PX_PER_STEP) * STEP) * 10) / 10;
    const clamped = Math.min(hi, Math.max(lo, v));
    if (clamped !== lastEmitted.current) {
      lastEmitted.current = clamped;
      onChange(clamped);
    }
  };

  const nudge = (dir: 1 | -1) => {
    const el = scrollRef.current;
    if (el) el.scrollLeft += dir * PX_PER_STEP;
  };

  const bandFrom = Math.min(toX(anchor), toX(value));
  const bandTo = Math.max(toX(anchor), toX(value));
  const labels: number[] = [];
  for (let v = Math.ceil(lo / 5) * 5; v <= hi; v += 5) labels.push(v);
  const majors: number[] = [];
  for (let v = lo; v <= hi; v += 1) majors.push(v);

  return (
    <div className="relative">
      <div className="text-center text-[1.75rem] font-semibold text-foreground tabular-nums mb-3" aria-live="polite">
        {value.toFixed(1)} {unit}
      </div>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        role="slider"
        tabIndex={0}
        aria-label={`Target weight (${unit})`}
        aria-valuemin={lo}
        aria-valuemax={hi}
        aria-valuenow={value}
        aria-valuetext={`${value.toFixed(1)} ${unit}`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); nudge(-1); }
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); nudge(1); }
        }}
        data-no-day-swipe
        className="relative overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-lg"
        style={{ WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)', maskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)' }}
      >
        <div className="relative h-[110px]" style={{ width: width + half * 2 }}>
          <div className="absolute top-0 bottom-0" style={{ left: half, width }}>
            <div className="absolute bottom-0 h-[44px] bg-[#57bc82]/30" style={{ left: bandFrom, width: bandTo - bandFrom }} />
            <div
              className="absolute bottom-0 left-0 right-0 h-[44px]"
              style={{ backgroundImage: `repeating-linear-gradient(90deg, #6b6b6b 0 1px, transparent 1px ${PX_PER_STEP}px)` }}
            />
            {majors.map((v) => (
              <div key={v} className="absolute bottom-0 w-px h-[60px] bg-[#9a9a9a]" style={{ left: toX(v) }} />
            ))}
            {labels.map((v) => (
              <span key={v} className="absolute bottom-[66px] -translate-x-1/2 text-xs text-muted-foreground tabular-nums" style={{ left: toX(v) }}>{v}</span>
            ))}
            <div className="absolute bottom-0 w-[2px] h-[44px] bg-[#57bc82]" style={{ left: toX(anchor) - 1 }} title="Current trend weight" />
          </div>
        </div>
      </div>
      {/* Fixed centre needle */}
      <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-0 w-[3px] h-[84px] rounded-full bg-[#57bc82]" />
    </div>
  );
}
