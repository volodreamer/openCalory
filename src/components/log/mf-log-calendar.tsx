'use client';

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { getTodayIsoDate } from '@/stores/logger-store';
import type { UserGoals } from '@/types/nutrition';
import { DayCapsule, mondayOf } from './mf-log-header';

const WEEKS_BEFORE = 26;
const WEEKS_AFTER = 26;
const SHADE_A = '#1f1f1f';
const SHADE_B = '#141414';

const FALLBACK_GOALS: UserGoals = {
  id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], updatedAt: 0,
};

const monthIndex = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return y * 12 + (m - 1);
};

function monthTag(iso: string) {
  const [y, m] = iso.split('-').map(Number);
  const name = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' });
  return `${name} '${String(y).slice(2)}`;
}

/**
 * MacroFactor-style expanded calendar: week rows of day capsules, months shaded in alternating
 * tones with rounded corners where one month steps into the next, and a tag on each 1st.
 */
export function MfLogCalendar({ activeDate, onSelectDate }: { activeDate: string; onSelectDate: (iso: string) => void }) {
  const selectedMonday = useMemo(() => mondayOf(activeDate), [activeDate]);
  const start = useMemo(() => offsetIsoDate(selectedMonday, -7 * WEEKS_BEFORE), [selectedMonday]);
  const end = useMemo(() => offsetIsoDate(selectedMonday, 7 * (WEEKS_AFTER + 1) - 1), [selectedMonday]);
  const logs = useLiveQuery(() => db.foodLogs.where('date').between(start, end, true, true).toArray(), [start, end]);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const today = getTodayIsoDate();
  const scroller = useRef<HTMLDivElement>(null);
  const selectedRow = useRef<HTMLDivElement>(null);

  const calByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of logs ?? []) map.set(e.date, (map.get(e.date) ?? 0) + (Number(e.nutritionSnapshot?.calories) || 0));
    return map;
  }, [logs]);

  const weeks = useMemo(
    () =>
      Array.from({ length: WEEKS_BEFORE + WEEKS_AFTER + 1 }, (_, w) =>
        Array.from({ length: 7 }, (_, d) => offsetIsoDate(start, w * 7 + d))
      ),
    [start]
  );

  useLayoutEffect(() => {
    const el = scroller.current;
    const row = selectedRow.current;
    if (el && row) el.scrollTop = row.offsetTop;
  }, []);

  const goals = userGoals ?? FALLBACK_GOALS;
  // The selected day's month gets the lighter tone, then months alternate.
  const anchorMonth = monthIndex(activeDate);
  const shadeOf = (iso: string) => (Math.abs(monthIndex(iso) - anchorMonth) % 2 === 0 ? SHADE_A : SHADE_B);

  return (
    <div
      ref={scroller}
      data-no-day-swipe
      data-testid="log-calendar"
      className="relative -mx-4 sm:-mx-6 lg:-mx-8 overflow-y-auto overscroll-contain h-[calc(100dvh-9rem-env(safe-area-inset-bottom))]"
      style={{ backgroundColor: SHADE_B }}
    >
      {weeks.map((week, w) => {
        const isSelectedWeek = week[0] === selectedMonday;
        return (
          <div
            key={week[0]}
            ref={isSelectedWeek ? selectedRow : undefined}
            className="grid grid-cols-[1rem_repeat(7,minmax(0,1fr))_1rem] sm:grid-cols-[1.5rem_repeat(7,minmax(0,1fr))_1.5rem]"
          >
            <div style={{ backgroundColor: shadeOf(week[0]) }} />
            {week.map((iso, d) => {
              const m = monthIndex(iso);
              const differs = (other?: string) => other !== undefined && monthIndex(other) !== m;
              const left = week[d - 1];
              const right = week[d + 1];
              const up = weeks[w - 1]?.[d];
              const down = weeks[w + 1]?.[d];
              const radius = '14px';
              const g = resolveGoalsForDate(goals, iso);
              const pct = g.dailyCalories > 0 ? ((calByDate.get(iso) ?? 0) / g.dailyCalories) * 100 : 0;
              const isFirst = iso.endsWith('-01');
              return (
                <div
                  key={iso}
                  className="relative px-[12%] py-[22%] min-w-0"
                  style={{
                    backgroundColor: shadeOf(iso),
                    borderTopLeftRadius: differs(left) && differs(up) ? radius : undefined,
                    borderTopRightRadius: differs(right) && differs(up) ? radius : undefined,
                    borderBottomLeftRadius: differs(left) && differs(down) ? radius : undefined,
                    borderBottomRightRadius: differs(right) && differs(down) ? radius : undefined,
                  }}
                >
                  {isFirst && (
                    <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 z-10 px-2 py-[3px] rounded-full border border-[#555] bg-[#1f1f1f] text-[0.6875rem] leading-none text-foreground whitespace-nowrap">
                      {monthTag(iso)}
                    </span>
                  )}
                  <DayCapsule iso={iso} pct={pct} selected={iso === activeDate} isToday={iso === today} onSelect={() => onSelectDate(iso)} />
                </div>
              );
            })}
            <div style={{ backgroundColor: shadeOf(week[6]) }} />
          </div>
        );
      })}
    </div>
  );
}
