'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

/** Which interface to show: the MacroFactor-style screens or the original ("classic") openCalory ones. */
export type UiStyle = 'macrofactor' | 'classic';

import { UI_STYLE_STORAGE_KEY } from './ui-style-shared';

export { UI_STYLE_STORAGE_KEY };
const UI_STYLE_EVENT = 'opencalory:ui-style-change';
export const DEFAULT_UI_STYLE: UiStyle = 'macrofactor';

let memoryFallback: UiStyle = DEFAULT_UI_STYLE;

const parse = (raw: string | null): UiStyle => (raw === 'classic' ? 'classic' : 'macrofactor');

function read(): UiStyle {
  if (typeof window === 'undefined') return DEFAULT_UI_STYLE;
  try {
    const raw = window.localStorage.getItem(UI_STYLE_STORAGE_KEY);
    return raw === null ? memoryFallback : parse(raw);
  } catch {
    return memoryFallback;
  }
}

function subscribe(cb: () => void) {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => { if (e.key === null || e.key === UI_STYLE_STORAGE_KEY) cb(); };
  window.addEventListener(UI_STYLE_EVENT, cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(UI_STYLE_EVENT, cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function setUiStyle(style: UiStyle) {
  memoryFallback = style;
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(UI_STYLE_STORAGE_KEY, style); } catch {}
  document.documentElement.dataset.ui = style === 'classic' ? 'classic' : 'mf';
  window.dispatchEvent(new Event(UI_STYLE_EVENT));
}

export function useUiStyle(): [UiStyle, (style: UiStyle) => void] {
  const style = useSyncExternalStore(subscribe, read, () => DEFAULT_UI_STYLE);
  const set = useCallback((s: UiStyle) => setUiStyle(s), []);
  return [style, set];
}

/** Keeps <html data-ui> in step with the saved choice (the MacroFactor skin CSS keys off it). */
export function useSyncUiStyleAttribute() {
  const [style] = useUiStyle();
  useEffect(() => {
    document.documentElement.dataset.ui = style === 'classic' ? 'classic' : 'mf';
  }, [style]);
}
