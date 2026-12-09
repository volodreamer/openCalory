'use client';

import React, { useMemo } from 'react';
import { CopyPlus, Flame, Pencil, Plus, StickyNote, Trash2 } from 'lucide-react';
import { triggerHaptic } from '@/lib/motion';
import type { FoodLogEntry } from '@/types/nutrition';
import { DEFAULT_LOG_PREFS, type LogDisplayPrefs } from '@/stores/log-ui-store';

const r0 = (n: number | undefined) => Math.round(Number(n) || 0);

function hourLabel(h: number) {
  const suffix = h < 12 ? 'AM' : 'PM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr} ${suffix}`;
}

const EMOJI_RULES: [RegExp, string][] = [
  [/banana/i, '🍌'], [/apple/i, '🍎'], [/berr/i, '🫐'], [/orange|citrus|mandarin/i, '🍊'], [/grape/i, '🍇'],
  [/egg/i, '🥚'], [/toast|bread|bagel|bun/i, '🍞'], [/oat|porridge|cereal|granola|muesli/i, '🥣'],
  [/yog(h)?urt|kefir/i, '🥛'], [/milk|latte|cappuccino/i, '🥛'], [/coffee|espresso/i, '☕'], [/tea\b/i, '🍵'],
  [/cheese|cottage|curd/i, '🧀'], [/chicken|turkey/i, '🍗'], [/beef|steak|pork|meat/i, '🥩'],
  [/fish|salmon|tuna|cod/i, '🐟'], [/shrimp|prawn/i, '🦐'], [/rice|buckwheat|grain/i, '🍚'],
  [/pasta|spaghetti|noodle/i, '🍝'], [/pizza/i, '🍕'], [/burger/i, '🍔'], [/potato|fries/i, '🥔'],
  [/salad|lettuce|spinach|greens/i, '🥗'], [/tomato/i, '🍅'], [/cucumber/i, '🥒'], [/carrot/i, '🥕'],
  [/avocado/i, '🥑'], [/nut|almond|peanut|walnut|cashew/i, '🥜'], [/chocolate|candy|cookie|cake|dessert/i, '🍫'],
  [/soup|borscht|stew/i, '🍲'], [/protein|shake|whey/i, '🥤'], [/juice|soda|cola|drink/i, '🧃'],
  [/sandwich|wrap/i, '🥪'], [/bean|lentil|chickpea/i, '🫘'],
];

function foodEmoji(name: string) {
  for (const [re, e] of EMOJI_RULES) if (re.test(name)) return e;
  return '🍽️';
}

function MacroBadge({ value, letter }: { value: number; letter: string }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      {value}
      <span className="w-5 h-5 rounded-full bg-[#333] text-[0.625rem] font-bold flex items-center justify-center">{letter}</span>
    </span>
  );
}

export interface MfEntryCardProps {
  entry: FoodLogEntry;
  isExpanded: boolean;
  isSelectMode: boolean;
  isSelected: boolean;
  hideDetails?: boolean;
  onToggleExpand: () => void;
  onToggleSelect: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function MfEntryCard({ entry, isExpanded, isSelectMode, isSelected, hideDetails = false, onToggleExpand, onToggleSelect, onEdit, onDuplicate, onDelete }: MfEntryCardProps) {
  const s = entry.nutritionSnapshot;
  const amount = Number.isFinite(entry.amount) ? String(Number(entry.amount.toFixed(1))) : '0';
  return (
    <li data-testid={`mf-entry-${entry.id}`} className={`rounded-2xl transition-colors ${isSelected ? 'bg-[#333]' : 'bg-[#232323]'}`}>
      <div className="flex items-center gap-3 pl-3.5 pr-3 py-3.5">
        <span className="text-[1.75rem] leading-none shrink-0 w-9 text-center" aria-hidden="true">{foodEmoji(entry.name)}</span>
        <button
          type="button"
          onClick={isSelectMode ? onToggleSelect : onToggleExpand}
          aria-expanded={isSelectMode ? undefined : isExpanded}
          className="flex-1 min-w-0 text-left"
        >
          <span className="flex items-center gap-1.5">
            <span className="block text-[1.0625rem] font-medium text-foreground truncate">{entry.name}</span>
            {entry.note?.trim() && <StickyNote className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />}
          </span>
          {!hideDetails && <span className="block text-[0.875rem] text-foreground/85 tabular-nums truncate mt-0.5">
            {r0(s?.calories)}
            <Flame className="inline w-3.5 h-3.5 -mt-0.5 align-middle" aria-label="kcal" /> {r0(s?.protein)}P {r0(s?.fat)}F {r0(s?.carbs)}C
            <span className="text-muted-foreground"> • {amount} {entry.unit}</span>
          </span>}
        </button>
        {isSelectMode ? (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            aria-label={`Select ${entry.name}`}
            className="w-5 h-5 rounded accent-[var(--macro-calories)] shrink-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => { triggerHaptic(8); onEdit(); }}
            aria-label={`Edit ${entry.name}`}
            className="touch-target w-10 h-10 rounded-full bg-[#333] flex items-center justify-center text-foreground shrink-0"
          >
            <Pencil className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="accordion-grid" data-open={isExpanded ? 'true' : 'false'} aria-hidden={!isExpanded}>
        <div className="accordion-inner">
          <div className="px-4 pb-3.5 flex flex-wrap items-center gap-2">
            {entry.note?.trim() && <p className="w-full text-xs text-muted-foreground whitespace-pre-wrap">{entry.note.trim()}</p>}
            <button type="button" tabIndex={isExpanded ? 0 : -1} onClick={() => { triggerHaptic(8); onEdit(); }} className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#333] text-xs font-medium text-foreground">
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
            <button type="button" tabIndex={isExpanded ? 0 : -1} onClick={onDuplicate} className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#333] text-xs font-medium text-foreground">
              <CopyPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Log Again</span>
            </button>
            <button type="button" tabIndex={isExpanded ? 0 : -1} onClick={onDelete} aria-label={`Delete ${entry.name}`} className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#333] text-xs font-medium text-foreground">
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

export interface MfHourlyTimelineProps {
  entries: FoodLogEntry[];
  /** Called with the hour (0-23) whose "+" was tapped. */
  onAdd: (hour: number) => void;
  renderEntry: (entry: FoodLogEntry) => React.ReactNode;
  isSelectMode?: boolean;
  prefs?: LogDisplayPrefs;
}

/** MacroFactor-style day timeline: one row per hour, entries listed under the hour they were logged. */
export function MfHourlyTimeline({ entries, onAdd, renderEntry, isSelectMode = false, prefs = DEFAULT_LOG_PREFS }: MfHourlyTimelineProps) {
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

  return (
    <div data-testid="diary-timeline-list" className="relative">
      <div aria-hidden="true" className="absolute left-[1.875rem] top-3 bottom-3 w-px bg-[#3a3a3a]" />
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
        return (
          <section key={h} aria-label={hourLabel(h)} className="relative">
            <div className="flex items-center gap-3 py-2">
              <span className="relative w-[3.75rem] h-9 rounded-full bg-[#2a2a2a] flex items-center justify-center text-[0.9375rem] text-foreground shrink-0 whitespace-nowrap">
                {hourLabel(h)}
              </span>
              {!isSelectMode && prefs.showAddButtons && (
                <button
                  type="button"
                  onClick={() => { triggerHaptic(8); onAdd(h); }}
                  aria-label={`Log food at ${hourLabel(h)}`}
                  className="touch-target w-9 h-9 rounded-full bg-[#2a2a2a] flex items-center justify-center text-foreground shrink-0"
                >
                  <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
              )}
              {list.length > 0 && prefs.showHourlyTotals && (
                <div className="ml-auto flex items-center gap-2.5 text-[0.9375rem] text-foreground min-w-0">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    {r0(tot.cal)}
                    <span className="w-5 h-5 rounded-full bg-[#333] flex items-center justify-center">
                      <Flame className="w-3 h-3" aria-label="kcal" />
                    </span>
                  </span>
                  <MacroBadge value={r0(tot.p)} letter="P" />
                  <MacroBadge value={r0(tot.f)} letter="F" />
                  <MacroBadge value={r0(tot.c)} letter="C" />
                </div>
              )}
            </div>
            {list.length > 0 && (
              <div className="relative pl-[3.75rem] pb-2">
                {firstTime && prefs.showTimestamps && (
                  <span className="absolute left-[1.875rem] -translate-x-1/2 top-4 px-1 py-0.5 bg-background text-[0.8125rem] text-foreground tabular-nums">
                    {firstTime}
                  </span>
                )}
                <ul className="space-y-3">{list.map((e) => renderEntry(e))}</ul>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
