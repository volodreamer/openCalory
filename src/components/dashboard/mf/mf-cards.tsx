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
  const body = (
    <>
      <div className="min-w-0">
        <div className="mf-card-title text-foreground truncate">{title}</div>
        <div className="mf-card-subtitle truncate mt-0.5">{subtitle}</div>
      </div>
      <div className="h-11 flex items-center min-w-0">{children}</div>
      <div className="mf-divider pt-2.5 flex items-center justify-between gap-1 min-w-0">
        <span className="mf-card-value text-foreground whitespace-nowrap truncate">
          {value}
          {unit && <span className="text-[0.9375rem] font-normal text-muted-foreground ml-1">{unit}</span>}
        </span>
        <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" aria-hidden="true" />
      </div>
    </>
  );
  const cls = 'mf-card p-3.5 sm:p-5 flex flex-col gap-2.5 min-w-0 text-left tactile-press';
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

/** Line chart with hollow circle markers, like MacroFactor's trend cards. */
export function MfSparkline({ values, color, band = false, emptyLabel = 'No data yet' }: { values: number[]; color: string; band?: boolean; emptyLabel?: string }) {
  if (values.length === 0) {
    return <span className="text-xs text-muted-foreground">{emptyLabel}</span>;
  }
  const w = 180, h = 40, pad = 5;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? w - pad : pad + (i * (w - pad * 2)) / (values.length - 1);
    const y = max === min ? h / 2 : pad + (1 - (v - min) / span) * (h - pad * 2);
    return [x, y] as const;
  });
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-10 overflow-visible" aria-hidden="true" preserveAspectRatio="none">
      {band && pts.length > 1 && <path d={d} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      {pts.length > 1 && <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      {pts.map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx={3.4} ry={3.4} fill="var(--card)" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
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
export function MfHabitGrid({ days, color, label, onSelectDate }: { days: { date: string; level: 0 | 1 | 2 }[]; color: string; label: string; onSelectDate?: (iso: string) => void }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-10 gap-[3px] w-full">
      {days.map((d) => (
        <button
          key={d.date}
          type="button"
          tabIndex={-1}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onSelectDate?.(d.date); }}
          title={d.date}
          aria-label={`${d.date}${d.level ? ' logged' : ' not logged'}`}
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
