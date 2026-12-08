'use client';

import React, { useRef } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { SettingsHeaderLink } from '@/components/shell/settings-header-link';
import { MealSlotsView } from '@/components/log/meal-slots-view';
import { DatePickerPopover } from '@/components/log/date-picker-popover';
import { PageStagger, StaggerItem } from '@/components/motion/motion-primitives';
import { useLoggerStore } from '@/stores/logger-store';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { runViewTransition, triggerHaptic } from '@/lib/motion';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { MfLogWeekSummary } from '@/components/log/mf-log-header';

function getTodayIsoDate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(iso: string): { label: string; isToday: boolean } {
  const d = new Date();
  const todayY = d.getFullYear();
  const todayM = String(d.getMonth() + 1).padStart(2, '0');
  const todayD = String(d.getDate()).padStart(2, '0');
  const todayIso = `${todayY}-${todayM}-${todayD}`;

  const isToday = iso === todayIso;
  const parts = (iso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return { label: iso, isToday };
  }

  const [y, m, day] = parts;
  const dateObj = new Date(y, m - 1, day);
  const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
  const monthName = dateObj.toLocaleDateString('en-US', { month: 'short' });

  return {
    label: isToday ? `Today, ${monthName} ${day}` : `${dayName}, ${monthName} ${day}`,
    isToday,
  };
}

export default function LogPage() {
  const activeDate = useLoggerStore((s) => s.activeDate);
  const dateDirection = useLoggerStore((s) => s.dateDirection);
  const setActiveDate = useLoggerStore((s) => s.setActiveDate);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef(0);

  const { label, isToday } = formatDisplayDate(activeDate);

  const handlePrevDay = () => {
    triggerHaptic(8);
    runViewTransition(() => setActiveDate(offsetIsoDate(activeDate, -1)), {
      direction: 'backward',
    });
  };
  const handleNextDay = () => {
    triggerHaptic(8);
    runViewTransition(() => setActiveDate(offsetIsoDate(activeDate, 1)), {
      direction: 'forward',
    });
  };
  const handleToday = () => {
    triggerHaptic(8);
    const today = getTodayIsoDate();
    runViewTransition(() => setActiveDate(today), {
      direction: today > activeDate ? 'forward' : today < activeDate ? 'backward' : null,
    });
  };
  const handleSelectDate = (iso: string) => {
    triggerHaptic(8);
    runViewTransition(() => setActiveDate(iso), {
      direction: iso > activeDate ? 'forward' : iso < activeDate ? 'backward' : null,
    });
  };

  // Swipe anywhere on the page to change day, like MacroFactor. Only clearly sideways
  // swipes count, so vertical scrolling and horizontally scrolling rows are left alone.
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    const target = e.target as HTMLElement | null;
    if (!t || target?.closest('[data-no-day-swipe], input, textarea, select, [role="dialog"]')) {
      touchStartX.current = null;
      return;
    }
    touchStartX.current = t.clientX;
    touchStartY.current = t.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const end = e.changedTouches[0];
    const dx = (end?.clientX ?? touchStartX.current) - touchStartX.current;
    const dy = (end?.clientY ?? touchStartY.current) - touchStartY.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0) handlePrevDay();
    else handleNextDay();
  };

  const dateSlideClass =
    dateDirection === 'forward'
      ? 'slide-enter-right'
      : dateDirection === 'backward'
        ? 'slide-enter-left'
        : '';

  const titleText = isToday ? 'Today' : label.split(', ').slice(1).join(', ') || label;
  const roundBtn = 'touch-target w-12 h-12 rounded-full flex items-center justify-center bg-surface-sub text-foreground shrink-0';

  return (
    <AppShell>
      <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} className="min-h-[100dvh]">
      <PageStagger className="flex flex-col gap-4 px-4 sm:px-6 lg:px-8 pb-8">
        <StaggerItem>
          <div className="mf-hero-band -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-4 space-y-4">
            <header className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <DatePickerPopover
                  activeDate={activeDate}
                  onSelectDate={handleSelectDate}
                  align="left"
                  trigger={
                    <button type="button" title="Choose date" aria-label={`Choose date (${label})`} className="text-left max-w-full">
                      <h1 suppressHydrationWarning className="mf-display text-[1.875rem] leading-none text-foreground truncate">{titleText}</h1>
                    </button>
                  }
                />
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {!isToday && (
                  <button type="button" onClick={handleToday} aria-label="Today" className={roundBtn}>
                    <RotateCcw className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}
                <button type="button" onClick={handlePrevDay} aria-label="Previous day" className={roundBtn}>
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button type="button" onClick={handleNextDay} aria-label="Next day" className={roundBtn}>
                  <ChevronRight className="w-5 h-5" />
                </button>
                <SettingsHeaderLink className="!w-12 !h-12" />
              </div>
            </header>
            <MfLogWeekSummary activeDate={activeDate} onSelectDate={handleSelectDate} />
          </div>
        </StaggerItem>

        <StaggerItem
          key={`log-date-${activeDate}`}
          style={{ viewTransitionName: 'date-stage' }}
          className={dateSlideClass}
        >
          <MealSlotsView />
        </StaggerItem>
      </PageStagger>
      </div>
    </AppShell>
  );
}
