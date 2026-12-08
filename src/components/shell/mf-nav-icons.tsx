import React from 'react';

/** MacroFactor-style tab icons: outlined when idle, solid when the tab is active. */
export interface MfNavIconProps {
  className?: string;
  active?: boolean;
}

const base = (active?: boolean) => ({
  fill: active ? 'currentColor' : 'none',
  stroke: 'currentColor',
  strokeWidth: active ? 0 : 1.75,
  strokeLinejoin: 'round' as const,
});

export function DashboardNavIcon({ className, active }: MfNavIconProps) {
  const p = base(active);
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3" y="3" width="8" height="10" rx="1" {...p} />
      <rect x="13" y="3" width="8" height="6" rx="1" {...p} />
      <rect x="3" y="15" width="8" height="6" rx="1" {...p} />
      <rect x="13" y="11" width="8" height="10" rx="1" {...p} />
    </svg>
  );
}

export function FoodLogNavIcon({ className, active }: MfNavIconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 7.5c-1.4-1.1-3.1-1.5-4.6-1-2.6.8-3.9 3.6-3.3 7 .7 3.9 3.3 7.5 5.6 7.5 1 0 1.5-.5 2.3-.5s1.3.5 2.3.5c2.3 0 4.9-3.6 5.6-7.5.6-3.4-.7-6.2-3.3-7-1.5-.5-3.2-.1-4.6 1Z" />
      <path d="M12 7.5c0-2 1-3.6 2.8-4.5" fill="none" />
    </svg>
  );
}

export function StrategyNavIcon({ className, active }: MfNavIconProps) {
  const p = { fill: active ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 1.75 };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="6.5" r="3.25" {...p} />
      <circle cx="6.5" cy="16.5" r="3.25" {...p} />
      <circle cx="17.5" cy="16.5" r="3.25" {...p} />
    </svg>
  );
}

export function MoreNavIcon({ className, active }: MfNavIconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9.25" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.75} />
      {[7.75, 12, 16.25].map((x) => (
        <circle key={x} cx={x} cy="12" r="1.35" fill={active ? 'var(--background)' : 'currentColor'} />
      ))}
    </svg>
  );
}
