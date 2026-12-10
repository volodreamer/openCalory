'use client';

import { getLocale } from '@/lib/i18n/locale';

import { MfTitleBar, MF_TITLE_BUTTON_CLASS, MF_TITLE_CLASS } from '@/components/shell/mf-title-bar';
import React, { useEffect, useRef } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { ClassicLogPage } from '@/components/classic/classic-log-page';
import { useUiStyle } from '@/lib/ui-style';
import Link from 'next/link';
import { MealSlotsView } from '@/components/log/meal-slots-view';
import { DatePickerPopover } from '@/components/log/date-picker-popover';
import { PageStagger, StaggerItem } from '@/components/motion/motion-primitives';
import { useLoggerStore } from '@/stores/logger-store';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { triggerHaptic } from '@/lib/motion';
import { CalendarDays, EllipsisVertical, SlidersHorizontal } from 'lucide-react';
import { MfLogCalendar } from '@/components/log/mf-log-calendar';
import { useLogUiStore } from '@/stores/log-ui-store';
import { MfLogWeekSummary } from '@/components/log/mf-log-header';

function getTodayIsoDate(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Title for a day other than today: Yesterday / Tomorrow, else "Mon, Dec 7", short enough for the title bar. */
function shortTitle(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  if (getLocale() === 'uk') return date.toLocaleDateString('uk-UA', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${SHORT_DAYS[date.getDay()]}, ${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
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
  const [uiStyle] = useUiStyle();
  return uiStyle === 'classic' ? <ClassicLogPage /> : <MfLogPage />;
}

function MfLogPage() {
  const activeDate = useLoggerStore((s) => s.activeDate);
  const setActiveDate = useLoggerStore((s) => s.setActiveDate);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef(0);

  const { label, isToday } = formatDisplayDate(activeDate);
  const calendarOpen = useLogUiStore((s) => s.calendarOpen);
  const setCalendarOpen = useLogUiStore((s) => s.setCalendarOpen);
  const setMoreSheetOpen = useLogUiStore((s) => s.setMoreSheetOpen);
  // The expanded calendar is per-visit: close it when leaving the Food Log.
  useEffect(() => () => setCalendarOpen(false), [setCalendarOpen]);

  const handlePrevDay = () => {
    triggerHaptic(8);
    setActiveDate(offsetIsoDate(activeDate, -1));
  };
  const handleNextDay = () => {
    triggerHaptic(8);
    setActiveDate(offsetIsoDate(activeDate, 1));
  };
  const handleToday = () => {
    triggerHaptic(8);
    const today = getTodayIsoDate();
    setActiveDate(today);
  };
  const handleSelectDate = (iso: string) => {
    triggerHaptic(8);
    setActiveDate(iso);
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


  const titleText = isToday ? 'Today' : shortTitle(activeDate);
  const roundBtn = MF_TITLE_BUTTON_CLASS;

  return (
    <AppShell>
      <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} className="min-h-[100dvh]">
      <PageStagger className="flex flex-col gap-4 px-4 sm:px-6 lg:px-8 pb-8">
        <StaggerItem>
          <div className={`mf-hero-band -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-0 sm:pt-6 ${calendarOpen ? 'pb-0' : 'pb-[9.6px]'} space-y-4`}>
            <MfTitleBar
              title={
                <DatePickerPopover
                  activeDate={activeDate}
                  onSelectDate={handleSelectDate}
                  align="left"
                  trigger={
                    <button type="button" title="Choose date" aria-label={`Choose date (${label})`} className="text-left max-w-full min-w-0">
                      <h1 suppressHydrationWarning className={MF_TITLE_CLASS}>{titleText}</h1>
                    </button>
                  }
                />
              }
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => { triggerHaptic(8); setCalendarOpen(!calendarOpen); }}
                    aria-label="Calendar"
                    aria-pressed={calendarOpen}
                    className={`${roundBtn} ${calendarOpen ? 'bg-white text-black' : 'bg-surface-sub text-foreground'}`}
                  >
                    <CalendarDays className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>
                  <Link href="/log/settings" aria-label="Food Log settings" onClick={() => triggerHaptic(8)} className={`${roundBtn} bg-surface-sub text-foreground`}>
                    <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => { triggerHaptic(8); setMoreSheetOpen(true); }}
                    aria-label="More options"
                    className={`${roundBtn} bg-surface-sub text-foreground`}
                  >
                    <EllipsisVertical className="w-[18px] h-[18px]" aria-hidden="true" />
                  </button>
                  {/* Day stepping for keyboards and screen readers; on touch, swipe the page. */}
                  <button type="button" onClick={handlePrevDay} aria-label="Previous day" className="sr-only focus:not-sr-only">Previous day</button>
                  <button type="button" onClick={handleNextDay} aria-label="Next day" className="sr-only focus:not-sr-only">Next day</button>
                  {!isToday && <button type="button" onClick={handleToday} className="sr-only focus:not-sr-only">Today</button>}
                </>
              }
            />
            {calendarOpen ? (
              <MfLogCalendar
                activeDate={activeDate}
                onSelectDate={(iso) => { handleSelectDate(iso); setCalendarOpen(false); }}
              />
            ) : (
              <MfLogWeekSummary activeDate={activeDate} onSelectDate={handleSelectDate} />
            )}
          </div>
        </StaggerItem>

        <StaggerItem className={calendarOpen ? 'hidden' : undefined}>
          <MealSlotsView />
        </StaggerItem>
      </PageStagger>
      </div>
    </AppShell>
  );
}
