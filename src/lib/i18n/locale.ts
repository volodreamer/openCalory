import { useSyncExternalStore } from 'react';

export type Locale = 'en' | 'uk';
export const LOCALES: Array<{ id: Locale; label: string; native: string }> = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'uk', label: 'Ukrainian', native: 'Українська' },
];

export const LOCALE_STORAGE_KEY = 'openfactor-locale';

export function getLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY) === 'uk' ? 'uk' : 'en';
  } catch {
    return 'en';
  }
}

/** Saves the language and reloads, so every screen (and every date format) starts over in it. */
export function setLocale(next: Locale, reload = true): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    /* storage unavailable: nothing to persist */
  }
  if (reload) window.location.reload();
}

const subscribe = () => () => {};
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, () => 'en');
}

/** BCP-47 tag for Intl formatting. */
export function localeTag(locale: Locale = getLocale()): string {
  return locale === 'uk' ? 'uk-UA' : 'en-US';
}
