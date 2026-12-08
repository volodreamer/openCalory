'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Display-only Food Log preferences (MacroFactor-style "Food Log" settings and ⋮ toggles). */
export interface LogDisplayPrefs {
  /** 'hide': remaining values stop at 0; 'show': negative numbers when over a target. */
  overages: 'hide' | 'show';
  hourStart: number;
  hourEnd: number;
  showAddButtons: boolean;
  showTimestamps: boolean;
  showHourlyTotals: boolean;
  showWeekBanner: boolean;
  hideFoodDetails: boolean;
  hideEmptyHours: boolean;
}

export const DEFAULT_LOG_PREFS: LogDisplayPrefs = {
  overages: 'hide',
  hourStart: 6,
  hourEnd: 23,
  showAddButtons: true,
  showTimestamps: true,
  showHourlyTotals: true,
  showWeekBanner: true,
  hideFoodDetails: false,
  hideEmptyHours: false,
};

interface LogUiState {
  prefs: LogDisplayPrefs;
  setPref: <K extends keyof LogDisplayPrefs>(key: K, value: LogDisplayPrefs[K]) => void;
  /** Transient UI (not persisted). */
  calendarOpen: boolean;
  moreSheetOpen: boolean;
  setCalendarOpen: (open: boolean) => void;
  setMoreSheetOpen: (open: boolean) => void;
}

const safeStorage = createJSONStorage(() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {}
  const mem = new Map<string, string>();
  return {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});

export const useLogUiStore = create<LogUiState>()(
  persist(
    (set) => ({
      prefs: DEFAULT_LOG_PREFS,
      setPref: (key, value) => set((s) => ({ prefs: { ...s.prefs, [key]: value } })),
      calendarOpen: false,
      moreSheetOpen: false,
      setCalendarOpen: (calendarOpen) => set({ calendarOpen }),
      setMoreSheetOpen: (moreSheetOpen) => set({ moreSheetOpen }),
    }),
    {
      name: 'opencalory:log-display-prefs',
      storage: safeStorage,
      partialize: (s) => ({ prefs: s.prefs }),
      merge: (persisted, current) => ({
        ...current,
        prefs: { ...DEFAULT_LOG_PREFS, ...((persisted as { prefs?: Partial<LogDisplayPrefs> } | undefined)?.prefs ?? {}) },
      }),
    }
  )
);

/** Remaining amount respecting the "No Overages" preference. */
export function remainingFor(target: number, consumed: number, overages: LogDisplayPrefs['overages']) {
  const r = target - consumed;
  return overages === 'show' ? r : Math.max(0, r);
}
