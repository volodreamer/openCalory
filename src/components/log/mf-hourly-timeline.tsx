'use client';

import React, { useMemo, useRef } from 'react';
import { Flame, Plus, StickyNote } from 'lucide-react';
import { triggerHaptic } from '@/lib/motion';
import type { FoodLogEntry } from '@/types/nutrition';
import { DEFAULT_LOG_PREFS, type LogDisplayPrefs } from '@/stores/log-ui-store';

/*
 * Sizes below are measured from MacroFactor on a 384pt-wide phone (720px screenshot at 1.875×),
 * so most values are fractional CSS pixels.
 */

const r0 = (n: number | undefined) => Math.round(Number(n) || 0);

export function hourLabel(h: number) {
  const suffix = h < 12 ? 'AM' : 'PM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr} ${suffix}`;
}

const EMOJI_RULES: [RegExp, string][] = [
  [/sushi|maki|nigiri|sashimi|philadelphia roll|california roll|\broll\b/i, '🍣'], [/banana/i, '🍌'], [/apple/i, '🍎'], [/berr/i, '🫐'], [/orange|citrus|mandarin/i, '🍊'], [/grape/i, '🍇'],
  [/egg/i, '🥚'], [/toast|bread|bagel|bun/i, '🍞'], [/oat|porridge|cereal|granola|muesli/i, '🥣'],
  [/yog(h)?urt|kefir|айран/i, '🥛'], [/milk|latte|cappuccino/i, '🥛'], [/coffee|espresso/i, '☕'], [/tea\b/i, '🍵'],
  [/cheese|cottage|curd/i, '🧀'], [/chicken|turkey/i, '🍗'], [/beef|steak|pork|meat/i, '🥩'],
  [/fish|salmon|tuna|cod/i, '🐟'], [/shrimp|prawn/i, '🦐'], [/rice|buckwheat|grain/i, '🍚'],
  [/pasta|spaghetti|noodle/i, '🍝'], [/pizza/i, '🍕'], [/burger/i, '🍔'], [/potato|fries/i, '🥔'],
  [/salad|lettuce|spinach|greens/i, '🥗'], [/tomato/i, '🍅'], [/cucumber/i, '🥒'], [/carrot/i, '🥕'],
  [/avocado/i, '🥑'], [/nut|almond|peanut|walnut|cashew/i, '🥜'], [/chocolate|candy|cookie|cake|dessert/i, '🍫'],
  [/soup|borscht|stew/i, '🍲'], [/protein|shake|whey/i, '🥤'], [/juice|soda|cola|drink/i, '🧃'],
  [/sandwich|wrap|shawarma/i, '🌯'], [/bean|lentil|chickpea/i, '🫘'],
];

export function foodEmoji(name: string) {
  for (const [re, e] of EMOJI_RULES) if (re.test(name)) return e;
  return '🍽️';
}

/** Filled pencil (MacroFactor's edit glyph). */
function EditGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
    </svg>
  );
}

/** Paste target: clipboard with an arrow into it. */
export function PasteGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="currentColor" d="M9 2.5h6a1 1 0 0 1 1 1V4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2v-.5a1 1 0 0 1 1-1z" />
      <rect x="9" y="3.5" width="6" height="2.5" rx="0.6" fill="#333" />
      <path fill="#333" d="M15.5 12.25H10.6l1.9-1.9-1.06-1.06L7.7 13l3.74 3.71 1.06-1.06-1.9-1.9h4.9z" />
    </svg>
  );
}

/** Move target: an arrow head pointing left. */
export function MoveGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="currentColor" d="M20.5 4.2 3.5 12l17 7.8-4.2-7.8z" />
    </svg>
  );
}

function TotalBadge({ value, children }: { value: number; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-[5.33px] tabular-nums">
      {value}
      <span className="w-[17px] h-[17px] rounded-full bg-[#333] text-[9.5px] font-bold leading-none flex items-center justify-center">{children}</span>
    </span>
  );
}

export interface MfEntryCardProps {
  entry: FoodLogEntry;
  isSelectMode: boolean;
  isSelected: boolean;
  hideDetails?: boolean;
  /** Tap: open the food (or toggle it while selecting). */
  onOpen: () => void;
  onToggleSelect: () => void;
  /** Long press starts selecting with this entry. */
  onLongPress?: () => void;
}

export function MfEntryCard({ entry, isSelectMode, isSelected, hideDetails = false, onOpen, onToggleSelect, onLongPress }: MfEntryCardProps) {
  const s = entry.nutritionSnapshot;
  const amount = Number.isFinite(entry.amount) ? String(Number(entry.amount.toFixed(2))) : '0';
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = () => {
    fired.current = false;
    if (!onLongPress) return;
    timer.current = setTimeout(() => { fired.current = true; triggerHaptic(14); onLongPress(); }, 450);
  };
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const tap = () => {
    if (fired.current) { fired.current = false; return; }
    if (isSelectMode) onToggleSelect();
    else { triggerHaptic(6); onOpen(); }
  };

  return (
    <li data-testid={`mf-entry-${entry.id}`} className="relative">
      {isSelectMode && (
        <button
          type="button"
          role="checkbox"
          aria-checked={isSelected}
          aria-label={`Select ${entry.name}`}
          onClick={() => { triggerHaptic(6); onToggleSelect(); }}
          className="absolute -left-[42.7px] top-[20.8px] w-[20.8px] h-[20.8px] rounded-full flex items-center justify-center bg-background"
        >
          <svg viewBox="0 0 22 22" className="w-full h-full" aria-hidden="true">
            <circle cx="11" cy="11" r="9.9" fill="none" stroke="#fff" strokeWidth="2.2" />
            {isSelected && <path d="M6.6 11.3l3 3 5.9-6.2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
        </button>
      )}
      <div
        className="h-[62.4px] rounded-[12.3px] bg-[#1f1f1f] flex items-center select-none [-webkit-touch-callout:none]"
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => { if (onLongPress) e.preventDefault(); }}
      >
        <span className="w-[63.4px] shrink-0 flex items-center justify-center text-[24px] leading-none" aria-hidden="true">{foodEmoji(entry.name)}</span>
        <button
          type="button"
          onClick={tap}
          aria-label={isSelectMode ? undefined : `Open ${entry.name}`}
          className="flex-1 min-w-0 self-stretch text-left flex flex-col justify-center pr-2"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="block text-[12.8px] leading-[16px] font-medium text-foreground truncate">{entry.name}</span>
            {entry.note?.trim() && <StickyNote className="w-3 h-3 text-muted-foreground shrink-0" aria-hidden="true" />}
          </span>
          {!hideDetails && (
            <span className="block text-[12.8px] leading-[16px] mt-[2.7px] font-medium text-foreground tabular-nums truncate">
              <span>{r0(s?.calories)}<Flame className="inline w-[10px] h-[11px] -mt-[2px] align-middle" aria-label="kcal" /></span>
              <span className="ml-[8.3px]">{r0(s?.protein)}P</span>
              <span className="ml-[8.3px]">{r0(s?.fat)}F</span>
              <span className="ml-[8.3px]">{r0(s?.carbs)}C</span>
              <span className="ml-[8.3px]">•</span>
              <span className="ml-[8.3px]">{amount} {entry.unit}</span>
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => { if (isSelectMode) onToggleSelect(); else { triggerHaptic(8); onOpen(); } }}
          aria-label={`Edit ${entry.name}`}
          className="mr-[12.3px] w-[27.7px] h-[27.7px] rounded-full bg-[#2a2a2a] flex items-center justify-center text-[#575757] shrink-0"
        >
          <EditGlyph className="w-[11.2px] h-[11.2px]" />
        </button>
      </div>
    </li>
  );
}

export type HourAction = 'add' | 'paste' | 'move';

export interface MfHourlyTimelineProps {
  entries: FoodLogEntry[];
  /** Called with the hour (0-23) whose round button was tapped (+, paste or move, per hourAction). */
  onAdd: (hour: number) => void;
  renderEntry: (entry: FoodLogEntry) => React.ReactNode;
  isSelectMode?: boolean;
  hourAction?: HourAction;
  prefs?: LogDisplayPrefs;
}

/** MacroFactor-style day timeline: one row per hour, entries listed under the hour they were logged. */
export function MfHourlyTimeline({ entries, onAdd, renderEntry, isSelectMode = false, hourAction = 'add', prefs = DEFAULT_LOG_PREFS }: MfHourlyTimelineProps) {
  const byHour = useMemo(() => {
    const map = new Map<number, FoodLogEntry[]>();
    for (const e of entries) {
      const h = Number.isFinite(e.createdAt) && e.createdAt > 0 ? new Date(e.createdAt).getHours() : 12;
      const list = map.get(h);
      if (list) list.push(e);
      else map.set(h, [e]);
    }
    for (const list of map.values()) list.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    return map;
  }, [entries]);

  const hours = useMemo(() => {
    const logged = [...byHour.keys()];
    const first = Math.min(prefs.hourStart, ...logged);
    const last = Math.max(prefs.hourEnd, ...logged);
    const all = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
    return prefs.hideEmptyHours ? all.filter((h) => byHour.has(h)) : all;
  }, [byHour, prefs.hourStart, prefs.hourEnd, prefs.hideEmptyHours]);

  const showButton = hourAction !== 'add' || prefs.showAddButtons;
  const nowHour = new Date().getHours();

  return (
    <div data-testid="diary-timeline-list" className="relative -mx-4 sm:mx-0 -mt-[3.73px]">
      <div aria-hidden="true" className="absolute left-[31.2px] top-3 bottom-0 w-[1.6px] bg-[#333]" />
      {hours.map((h) => {
        const list = byHour.get(h) ?? [];
        const tot = list.reduce(
          (acc, e) => ({
            cal: acc.cal + (Number(e.nutritionSnapshot?.calories) || 0),
            p: acc.p + (Number(e.nutritionSnapshot?.protein) || 0),
            f: acc.f + (Number(e.nutritionSnapshot?.fat) || 0),
            c: acc.c + (Number(e.nutritionSnapshot?.carbs) || 0),
          }),
          { cal: 0, p: 0, f: 0, c: 0 }
        );
        const firstTime = list[0]?.createdAt
          ? (() => { const t = new Date(list[0].createdAt); return `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`; })()
          : null;
        const label = hourLabel(h);
        const actionLabel = hourAction === 'paste' ? `Paste at ${label}` : hourAction === 'move' ? `Move to ${label}` : `Log food at ${label}`;
        return (
          <section key={h} aria-label={label} className={`relative ${list.length > 0 ? 'pb-[22.4px]' : 'pb-[28.05px]'}`}>
            <div className="relative flex items-center h-6 pl-[5.87px] pr-[14.93px]">
              <span className="relative w-[53.87px] h-6 rounded-full bg-[#333] flex items-center justify-center text-[11.4px] text-foreground shrink-0 whitespace-nowrap">
                {label}
                {h === nowHour && <span aria-hidden="true" className="ml-[3.5px] w-[3.7px] h-[3.7px] rounded-full bg-white" />}
              </span>
              {showButton && (
                <button
                  type="button"
                  onClick={() => { triggerHaptic(8); onAdd(h); }}
                  aria-label={actionLabel}
                  className={`ml-[13.3px] w-6 h-6 rounded-full bg-[#333] flex items-center justify-center shrink-0 ${hourAction === 'add' ? 'text-[#9a9a9a]' : 'text-white'}`}
                >
                  {hourAction === 'paste' ? <PasteGlyph className="w-[14px] h-[14px]" />
                    : hourAction === 'move' ? <MoveGlyph className="w-[13px] h-[13px]" />
                    : <Plus className="w-[11px] h-[11px] stroke-[2.6]" aria-hidden="true" />}
                </button>
              )}
              {list.length > 0 && prefs.showHourlyTotals && (
                <div className="ml-auto flex items-center gap-[19.7px] text-[12.8px] font-medium text-foreground min-w-0">
                  <TotalBadge value={r0(tot.cal)}><Flame className="w-[9px] h-[9px]" aria-label="kcal" /></TotalBadge>
                  <TotalBadge value={r0(tot.p)}>P</TotalBadge>
                  <TotalBadge value={r0(tot.f)}>F</TotalBadge>
                  <TotalBadge value={r0(tot.c)}>C</TotalBadge>
                </div>
              )}
            </div>
            {list.length > 0 && (
              <div className="relative pl-[65.07px] pr-[14.93px] pt-[12.8px]">
                {firstTime && prefs.showTimestamps && !isSelectMode && (
                  <span className="absolute left-[31.9px] -translate-x-1/2 top-[34px] px-0.5 py-0.5 bg-background text-[10.5px] text-[#9a9a9a] tabular-nums">
                    {firstTime}
                  </span>
                )}
                <ul className="space-y-[7.47px]">{list.map((e) => renderEntry(e))}</ul>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
