'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { triggerHaptic } from '@/lib/motion';

/** Section header: bold title with an underlined "See All" link on the right. */
export function MfSectionHeader({ id, title, href, linkLabel = 'See All' }: { id?: string; title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-0.5">
      <h2 id={id} className="mf-section-title text-foreground">{title}</h2>
      {href && (
        <Link href={href} onClick={() => triggerHaptic(6)} className="touch-target mf-see-all text-foreground shrink-0">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

export interface MfMetricCardProps {
  title: string;
  subtitle: string;
  value: React.ReactNode;
  unit?: string;
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
  children?: React.ReactNode;
}

/** MacroFactor-style 2-up card: title, subtitle, small visual, divider, value + chevron. */
export function MfMetricCard({ title, subtitle, value, unit, href, onClick, ariaLabel, children }: MfMetricCardProps) {
  // Layout measured from MacroFactor (384pt screen): title cap 20.8 from the top, subtitle cap 43.2,
  // chart centred 88.3 down, divider at 114.9, value cap at 129.1, card 154.1 tall.
  const body = (
    <>
      <div className="min-w-0 pt-[20.8px]">
        <div className="mf-card-title text-foreground truncate-x leading-none [text-box:trim-both_cap_alphabetic]">{title}</div>
        <div className="pt-[9.4px]"><div className="mf-card-subtitle truncate-x leading-none [text-box:trim-both_cap_alphabetic]">{subtitle}</div></div>
      </div>
      <div className="h-[42.7px] mt-[13.65px] flex items-center min-w-0">{children}</div>
      <div className="mt-[5.25px] border-t border-[#333] pt-[13.2px] flex items-center justify-between gap-1 min-w-0">
        <span className="mf-card-value text-foreground truncate-x leading-none [text-box:trim-both_cap_alphabetic]">
          {value}
          {unit && <span className="text-[14px] font-normal text-muted-foreground ml-1">{unit}</span>}
        </span>
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 -my-1" aria-hidden="true" />
      </div>
    </>
  );
  const cls = 'mf-card px-[15px] pb-3 h-[154.1px] flex flex-col min-w-0 text-left tactile-press';
  if (href) {
    return (
      <Link href={href} aria-label={ariaLabel} onClick={() => triggerHaptic(6)} className={cls}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={ariaLabel} onClick={() => { triggerHaptic(6); onClick?.(); }} className={cls}>
      {body}
    </button>
  );
}

/** Line chart with hollow circle markers. Drawn at the card's real width so the dots stay round. */
export function MfSparkline({ values, color, band = false, emptyLabel = 'No data yet' }: { values: number[]; color: string; band?: boolean; emptyLabel?: string }) {
  const [w, setW] = React.useState(180);
  // A callback ref, so measuring starts whenever the chart appears (cards can mount empty first).
  const roRef = React.useRef<ResizeObserver | null>(null);
  const wrapRef = React.useCallback((el: HTMLDivElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    setW(Math.max(60, Math.round(el.getBoundingClientRect().width)) || 180);
    const ro = new ResizeObserver(([entry]) => setW(Math.max(60, Math.round(entry.contentRect.width))));
    ro.observe(el);
    roRef.current = ro;
  }, []);
  if (values.length === 0) {
    return <span className="text-xs text-muted-foreground">{emptyLabel}</span>;
  }
  const h = 40, padX = 6, padY = 6;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? w - padX : padX + (i * (w - padX * 2)) / (values.length - 1);
    const y = max === min ? h / 2 : padY + (1 - (v - min) / span) * (h - padY * 2);
    return [x, y] as const;
  });
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <div ref={wrapRef} className="relative w-full min-w-0 h-10" data-testid="mf-sparkline">
      {/* Absolutely placed so the chart never widens its card; it follows the card's width instead. */}
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 block overflow-visible" aria-hidden="true">
        {band && pts.length > 1 && <path d={d} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />}
        {pts.length > 1 && <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />}
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={3.6} fill="var(--card)" stroke={color} strokeWidth={2} />
        ))}
      </svg>
    </div>
  );
}

/** Horizontal progress bar with a target tick, used by the Nutrition "Today" cards. */
export function MfTargetBar({ value, target, color }: { value: number; target: number; color: string }) {
  const axis = Math.max(target * 1.2, value, 1);
  const fill = Math.min(100, (value / axis) * 100);
  const tick = Math.min(98, (target / axis) * 100);
  return (
    <div className="relative w-full h-3.5 rounded-[3px] bg-surface-sub overflow-hidden">
      <div className="h-full rounded-[3px] transition-[width] duration-500" style={{ width: `${fill}%`, backgroundColor: color }} />
      <div aria-hidden="true" className="absolute top-1 bottom-1 w-[2px] bg-[#8a8a8a]" style={{ left: `${tick}%` }} />
    </div>
  );
}

/** 3×10 grid of squares for the last 30 days (habit heatmaps). */
/** 30-day habit grid. The squares are plain cells (the whole card is the tap target), so no button sits inside another. */
export function MfHabitGrid({ days, color, label }: { days: { date: string; level: 0 | 1 | 2 }[]; color: string; label: string; onSelectDate?: (iso: string) => void }) {
  const done = days.filter((d) => d.level > 0).length;
  return (
    <div role="img" aria-label={`${label}: ${done} of ${days.length} days`} className="grid grid-cols-10 gap-[3px] w-full">
      {days.map((d) => (
        <span
          key={d.date}
          title={d.date}
          className="aspect-square w-full rounded-[2px]"
          style={{ backgroundColor: d.level === 0 ? 'var(--surface-sub)' : color, opacity: d.level === 1 ? 0.45 : 1 }}
        />
      ))}
    </div>
  );
}

/** Full-width row link, like MacroFactor's "Nutrition Data Manager" entry. */
export function MfRowLink({ icon: Icon, label, sublabel, href, onClick }: { icon: React.ComponentType<{ className?: string }>; label: string; sublabel?: string; href?: string; onClick?: () => void }) {
  const inner = (
    <>
      <Icon className="w-6 h-6 text-foreground shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">
        <span className="block text-[1.0625rem] font-medium text-foreground truncate">{label}</span>
        {sublabel && <span className="block text-xs text-muted-foreground truncate">{sublabel}</span>}
      </span>
      <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" aria-hidden="true" />
    </>
  );
  const cls = 'mf-card w-full px-5 py-4 flex items-center gap-4 text-left tactile-press';
  return href ? (
    <Link href={href} className={cls}>{inner}</Link>
  ) : (
    <button type="button" onClick={() => { triggerHaptic(8); onClick?.(); }} className={cls}>{inner}</button>
  );
}
