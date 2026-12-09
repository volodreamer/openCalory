import React from 'react';

/** Big uppercase page title, the same size and place on every main tab (MacroFactor style). */
export const MF_TITLE_CLASS = 'mf-display text-[1.875rem] leading-none text-foreground truncate';

/** Round 42px header button used on the right of the title bar. */
export const MF_TITLE_BUTTON_CLASS = 'w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 transition-colors';

/**
 * Title bar for the four main tabs: one 44px row, title on the left, round buttons on
 * the right, both vertically centred. Marked `data-ptr-pin` so it stays put during
 * pull-to-refresh.
 */
export function MfTitleBar({ title, actions }: { title: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header data-ptr-pin className="flex items-center justify-between gap-3 h-11">
      <div className="min-w-0 flex-1 flex items-center">{title}</div>
      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </header>
  );
}
