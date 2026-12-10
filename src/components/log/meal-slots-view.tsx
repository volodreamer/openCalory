'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, generateId } from '@/lib/db/opencalory-db';
import { getTodayIsoDate, useLoggerStore } from '@/stores/logger-store';
import { copyLogsFromDate, foodLogEntriesToRecipeIngredients, offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { FoodRowSkeleton } from '@/components/ui/skeleton';
import { CopyFromDateDrawer } from './copy-from-date-drawer';
import {
  DiaryEntriesView,
  DiaryLogEntryRow,
  EmptyDiaryPlateIcon,
  cloneEntrySnapshot,
  useDiaryViewMode,
} from './diary-entries-view';
import { MfEntryCard, MfHourlyTimeline, type HourAction } from './mf-hourly-timeline';
import { MfSelectionBar, type SelectionBarAction, type SelectionMode } from './mf-selection-bar';
import { MfDateTimeSheet, MfDatesSheet, MfTimeSheet } from './mf-pickers';
import { copyEntries, entryTime, moveEntries, placementNow, type Placement } from '@/lib/log/entry-actions';
import { MfBottomSheet, MfLogMoreSheet } from './mf-log-more-sheet';
import { MicronutrientPanel } from '@/components/dashboard/micronutrient-panel';
import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { useLogUiStore } from '@/stores/log-ui-store';
import { RecipeBuilderModal } from '@/components/recipes/recipe-builder-modal';
import { triggerHaptic } from '@/lib/motion';
import type { CustomRecipe, CustomRecipeIngredient, FoodLogEntry, UserGoals } from '@/types/nutrition';

const OVERVIEW_FALLBACK_GOALS: UserGoals = {
  id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], updatedAt: 0,
};
import { Plus, RotateCcw, Check, Calendar } from 'lucide-react';

const nowMs = () => Date.now();

interface SelectionState {
  active: boolean;
  /** Day the selection was made on; plain selecting ends when the day changes. */
  date: string;
  ids: string[];
  mode: SelectionMode;
  /** Entries being copied or moved (kept while you swipe to other days). */
  clip: FoodLogEntry[];
  multiPaste: boolean;
}
const NO_SELECTION = (date: string): SelectionState => ({ active: false, date, ids: [], mode: 'select', clip: [], multiPaste: false });
type PickerState = null | 'time' | 'dates' | 'datetime';

export function MealSlotsView() {
  const activeDate = useLoggerStore((s) => s.activeDate);
  const openSheet = useLoggerStore((s) => s.openSheet);
  const openSheetAtHour = useLoggerStore((s) => s.openSheetAtHour);
  const setEditingEntry = useLoggerStore((s) => s.setEditingEntry);
  const setViewingEntry = useLoggerStore((s) => s.setViewingEntry);
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);

  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [isCopyDrawerOpen, setIsCopyDrawerOpen] = useState(false);
  const [diaryViewMode, setDiaryViewMode] = useDiaryViewMode();
  const [sel, setSel] = useState<SelectionState>(() => NO_SELECTION(activeDate));
  const [picker, setPicker] = useState<PickerState>(null);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const logPrefs = useLogUiStore((s) => s.prefs);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const [recipeSeedIngredients, setRecipeSeedIngredients] = useState<CustomRecipeIngredient[] | null>(null);
  const [isPreparingRecipe, setIsPreparingRecipe] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rowTouchStartX = useRef<number | null>(null);

  useEffect(() => () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
  }, []);

  const dateDirection = useLoggerStore((s) => s.dateDirection);
  // Tag results with their date: while a new day loads, the previous result is still returned,
  // and the slide animation should only start once the new day's entries have arrived.
  const dayQuery = useLiveQuery(
    async () => ({ date: activeDate, logs: await db.foodLogs.where('date').equals(activeDate).toArray() }),
    [activeDate]
  );
  const todayLogs = dayQuery?.logs;
  const shownDate = dayQuery?.date;
  const daySlideClass =
    dateDirection === 'forward' ? 'mf-day-in-right' : dateDirection === 'backward' ? 'mf-day-in-left' : '';
  const yesterdayDate = offsetIsoDate(activeDate, -1);
  const yesterdayLogs = useLiveQuery(() => db.foodLogs.where('date').equals(yesterdayDate).toArray(), [yesterdayDate]);

  const logs = useMemo(() => todayLogs ?? [], [todayLogs]);
  const sortedLogs = useMemo(() => [...logs].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)), [logs]);
  const yesterdayEntries = yesterdayLogs ?? [];
  const daySummary = useMemo(
    () => aggregateDailySummary(logs, resolveGoalsForDate(userGoals ?? OVERVIEW_FALLBACK_GOALS, activeDate)),
    [logs, userGoals, activeDate]
  );


  // Copy and Move keep going across days; plain selecting belongs to the day it started on.
  const isSelectMode = sel.active && (sel.mode !== 'select' || sel.date === activeDate);
  const isPicking = isSelectMode && sel.mode === 'select';
  const selectedIdSet = useMemo(() => new Set(isPicking ? sel.ids : []), [isPicking, sel.ids]);
  const activeSelectedEntries = useMemo(
    () => (isPicking ? sortedLogs.filter((entry) => selectedIdSet.has(entry.id)) : []),
    [isPicking, sortedLogs, selectedIdSet]
  );
  const exitSelection = () => { setSel(NO_SELECTION(activeDate)); setPicker(null); };

  const showCopyFeedback = (msg: string) => {
    setCopyFeedback(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setCopyFeedback(null);
      feedbackTimerRef.current = null;
    }, 2500);
  };

  const handleCopyYesterday = async () => {
    try {
      const { count, insertedIds } = await copyLogsFromDate(yesterdayDate, activeDate);
      if (count > 0) {
        triggerHaptic(10);
        showCopyFeedback(`Copied ${count} ${count === 1 ? 'item' : 'items'}`);
        showUndoToast({
          message: `Copied ${count} ${count === 1 ? 'item' : 'items'} from yesterday`,
          onUndo: async () => {
            if (insertedIds.length > 0) await db.foodLogs.bulkDelete(insertedIds);
          },
        });
      }
    } catch (err) {
      console.error("Failed to copy yesterday's logs:", err);
    }
  };

  const handleToggleSelectMode = () => {
    triggerHaptic(6);
    setPicker(null);
    setSel((prev) => (prev.active && prev.date === activeDate ? NO_SELECTION(activeDate) : { ...NO_SELECTION(activeDate), active: true }));
  };

  const handleToggleEntrySelection = (entryId: string) => {
    triggerHaptic(6);
    setSel((prev) => {
      const cur = prev.active && prev.date === activeDate ? prev.ids : [];
      return {
        ...NO_SELECTION(activeDate),
        active: true,
        ids: cur.includes(entryId) ? cur.filter((id) => id !== entryId) : [...cur, entryId],
      };
    });
  };

  const handleSelectAllEntries = () => {
    triggerHaptic(6);
    setSel({ ...NO_SELECTION(activeDate), active: true, ids: sortedLogs.map((e) => e.id) });
  };

  const handleCopyDayTo = () => {
    if (sortedLogs.length === 0) return;
    setSel({ ...NO_SELECTION(activeDate), active: true, ids: sortedLogs.map((e) => e.id), mode: 'copy', clip: sortedLogs.map(cloneEntrySnapshot) });
  };

  const plural = (n: number) => `${n} ${n === 1 ? 'food' : 'foods'}`;
  const dayName = (iso: string) => {
    const today = getTodayIsoDate();
    if (iso === today) return 'today';
    if (iso === offsetIsoDate(today, 1)) return 'tomorrow';
    if (iso === offsetIsoDate(today, -1)) return 'yesterday';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const doCopy = async (placements: Placement[], stay = false) => {
    const clip = sel.clip;
    if (clip.length === 0 || placements.length === 0) return;
    try {
      const ids = await copyEntries(clip, placements);
      triggerHaptic(10);
      const where = placements.length === 1 ? dayName(placements[0].date) : `${placements.length} days`;
      showCopyFeedback(`Copied ${plural(clip.length)} to ${where}`);
      showUndoToast({ message: `Copied ${plural(clip.length)} to ${where}`, onUndo: async () => { await db.foodLogs.bulkDelete(ids); } });
      if (!stay) exitSelection();
      else setPicker(null);
    } catch (err) {
      console.error('Failed to copy entries:', err);
    }
  };

  const doMove = async (entries: FoodLogEntry[], placement: Placement, verb = 'Moved') => {
    if (entries.length === 0) return;
    try {
      const before = await moveEntries(entries, placement);
      triggerHaptic(10);
      const msg = verb === 'Moved' ? `Moved ${plural(entries.length)} to ${dayName(placement.date)}` : `${verb} ${plural(entries.length)}`;
      showUndoToast({ message: msg, onUndo: async () => { await db.foodLogs.bulkPut(before); } });
      exitSelection();
    } catch (err) {
      console.error('Failed to move entries:', err);
    }
  };

  const handleHourAction = (hour: number) => {
    if (isSelectMode && sel.mode === 'copy') {
      void doCopy([{ date: activeDate, kind: 'at', hour }], sel.multiPaste);
    } else if (isSelectMode && sel.mode === 'move') {
      void doMove(sel.clip, { date: activeDate, kind: 'at', hour });
    } else {
      openSheetAtHour('search', hour);
    }
  };
  const hourAction: HourAction = isSelectMode && sel.mode === 'copy' ? 'paste' : isSelectMode && sel.mode === 'move' ? 'move' : 'add';

  const startMode = (mode: 'copy' | 'move') => {
    if (activeSelectedEntries.length === 0) return;
    setSel((prev) => ({ ...prev, mode, clip: activeSelectedEntries.map(cloneEntrySnapshot), multiPaste: false }));
  };

  const firstTime = (() => {
    const list = isPicking ? activeSelectedEntries : sel.clip;
    if (list.length === 0) return { hour: new Date().getHours(), minute: new Date().getMinutes() };
    const d = new Date(Math.min(...list.map(entryTime)));
    return { hour: d.getHours(), minute: d.getMinutes() };
  })();

  const todayIso = getTodayIsoDate();
  const n = activeSelectedEntries.length;
  const barActions: SelectionBarAction[] =
    sel.mode === 'copy'
      ? [
          { label: 'To Now', onClick: () => void doCopy([placementNow()]) },
          { label: 'To Today', onClick: () => void doCopy([{ date: todayIso, kind: 'keep' }]) },
          { label: 'To Tomorrow', onClick: () => void doCopy([{ date: offsetIsoDate(todayIso, 1), kind: 'keep' }]) },
          { label: 'To Dates', onClick: () => setPicker('dates') },
          { label: 'To Date & Time', onClick: () => setPicker('datetime') },
          { label: 'Paste Inline', active: !sel.multiPaste, onClick: () => setSel((p) => ({ ...p, multiPaste: false })) },
          { label: 'Multi-Paste Inline', active: sel.multiPaste, onClick: () => setSel((p) => ({ ...p, multiPaste: true })) },
        ]
      : sel.mode === 'move'
        ? [
            { label: 'To Today', onClick: () => void doMove(sel.clip, { date: todayIso, kind: 'keep' }) },
            { label: 'To Tomorrow', onClick: () => void doMove(sel.clip, { date: offsetIsoDate(todayIso, 1), kind: 'keep' }) },
            { label: 'To Date & Time', onClick: () => setPicker('datetime') },
          ]
        : [
            { label: 'Edit', disabled: n !== 1, onClick: () => { const e = activeSelectedEntries[0]; exitSelection(); if (e) setViewingEntry(e); } },
            { label: 'Copy', disabled: n === 0, onClick: () => startMode('copy') },
            { label: 'Move', disabled: n === 0, onClick: () => startMode('move') },
            { label: 'Remove', disabled: n === 0, onClick: () => void handleDeleteSelected() },
            { label: 'Modify Timestamp', disabled: n === 0, onClick: () => setPicker('time') },
            { label: 'Save as Recipe', disabled: n === 0 || isPreparingRecipe, onClick: () => void handleOpenSaveAsRecipe() },
          ];
  const barCount = sel.mode === 'select' ? n : sel.clip.length;

  const handleClearDay = async () => {
    if (sortedLogs.length === 0) return;
    const snapshots = sortedLogs.map(cloneEntrySnapshot);
    try {
      await db.foodLogs.bulkDelete(snapshots.map((e) => e.id));
      triggerHaptic(12);
      exitSelection();
      showUndoToast({
        message: `Cleared ${snapshots.length} ${snapshots.length === 1 ? 'entry' : 'entries'}`,
        onUndo: async () => {
          await db.foodLogs.bulkPut(snapshots);
        },
      });
    } catch (err) {
      console.error('Failed to clear day:', err);
    }
  };

  const handleOpenSaveAsRecipe = async () => {
    if (activeSelectedEntries.length === 0 || isPreparingRecipe) return;
    setIsPreparingRecipe(true);
    triggerHaptic(8);
    try {
      setRecipeSeedIngredients(await foodLogEntriesToRecipeIngredients(activeSelectedEntries));
    } catch (err) {
      console.error('Failed to prepare recipe ingredients:', err);
    } finally {
      setIsPreparingRecipe(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (activeSelectedEntries.length === 0) return;
    const snapshots = activeSelectedEntries.map(cloneEntrySnapshot);
    try {
      await db.foodLogs.bulkDelete(snapshots.map((s) => s.id));
      triggerHaptic(12);
      exitSelection();
      showUndoToast({
        message: `Removed ${snapshots.length} ${snapshots.length === 1 ? 'entry' : 'entries'}`,
        onUndo: async () => {
          await db.foodLogs.bulkPut(snapshots);
        },
      });
    } catch (err) {
      console.error('Failed to delete selected entries:', err);
    }
  };

  const handleDeleteEntry = async (entry: FoodLogEntry) => {
    const snapshot = cloneEntrySnapshot(entry);
    try {
      await db.foodLogs.delete(entry.id);
      triggerHaptic(12);
      setExpandedEntryId((prev) => (prev === entry.id ? null : prev));
      showUndoToast({
        message: `Removed ${entry.name}`,
        onUndo: async () => {
          await db.foodLogs.put(snapshot);
        },
      });
    } catch (err) {
      console.error('Failed to delete log entry:', err);
    }
  };

  const handleDuplicateEntry = async (entry: FoodLogEntry) => {
    try {
      await db.foodLogs.add({ ...entry, id: generateId(), date: activeDate, createdAt: nowMs() });
      triggerHaptic(10);
    } catch (err) {
      console.error('Failed to duplicate log entry:', err);
    }
  };



  return (
    <div className="space-y-3">

      <section aria-labelledby="food-log-entries-heading" className="space-y-3">
        <h2 id="food-log-entries-heading" className="sr-only">Logged Entries</h2>
        {copyFeedback && (
          <div data-no-day-swipe className="flex items-center gap-2">
            <span className="animate-check-pop text-[0.8125rem] text-[var(--macro-carbs)] flex items-center gap-1 font-semibold">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              {copyFeedback}
            </span>
          </div>
        )}

        <div key={shownDate ?? 'loading'} className={`space-y-3 ${daySlideClass}`}>
        {todayLogs === undefined ? (
          <FoodRowSkeleton count={3} />
        ) : diaryViewMode === 'timeline' ? (
          <>
            {sortedLogs.length === 0 && (
              <div className="mf-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">No entries yet. Tap + next to an hour or search below.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { triggerHaptic(6); setIsCopyDrawerOpen(true); }}
                    className="touch-target tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-sub text-xs font-semibold text-foreground"
                  >
                    <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy From Date</span>
                  </button>
                  {yesterdayEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyYesterday}
                      aria-label="Copy Yesterday"
                      className="touch-target tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-sub text-xs font-semibold text-foreground"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Yesterday ({yesterdayEntries.length})</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            <MfHourlyTimeline
              entries={sortedLogs}
              isSelectMode={isPicking}
              hourAction={hourAction}
              prefs={logPrefs}
              onAdd={handleHourAction}
              renderEntry={(entry) => (
                <MfEntryCard
                  key={entry.id}
                  entry={entry}
                  isSelectMode={isPicking}
                  isSelected={isPicking && selectedIdSet.has(entry.id)}
                  hideDetails={logPrefs.hideFoodDetails}
                  onOpen={() => setViewingEntry(entry)}
                  onToggleSelect={() => handleToggleEntrySelection(entry.id)}
                  onLongPress={() => { if (!isSelectMode) setSel({ ...NO_SELECTION(activeDate), active: true, ids: [entry.id] }); }}
                />
              )}
            />
          </>
        ) : (
          <DiaryEntriesView
            entries={sortedLogs}
            viewMode={diaryViewMode}
            onAddForMeal={(mealId) => openSheet('search', mealId)}
            isSelectMode={isPicking}
            renderEntry={(entry, idx, { showMealPill }) => {
              const isExpanded = !isPicking && expandedEntryId === entry.id;
              return (
                <DiaryLogEntryRow
                  key={entry.id}
                  entry={entry}
                  index={idx}
                  showMealPill={showMealPill}
                  isExpanded={isExpanded}
                  isSelectMode={isPicking}
                  isSelected={isPicking && selectedIdSet.has(entry.id)}
                  variant="log"
                  onToggleExpand={() => setExpandedEntryId((prev) => (prev === entry.id ? null : entry.id))}
                  onToggleSelect={() => handleToggleEntrySelection(entry.id)}
                  onEdit={() => { triggerHaptic(8); setEditingEntry(entry); }}
                  onDuplicate={() => void handleDuplicateEntry(entry)}
                  onDelete={() => void handleDeleteEntry(entry)}
                  onTouchStart={(e) => { rowTouchStartX.current = e.touches[0]?.clientX ?? null; }}
                  onTouchEnd={(e) => {
                    if (isPicking || rowTouchStartX.current === null) return;
                    const dx = (e.changedTouches[0]?.clientX ?? rowTouchStartX.current) - rowTouchStartX.current;
                    rowTouchStartX.current = null;
                    if (dx < -48) setExpandedEntryId(entry.id);
                    else if (dx > 48 && isExpanded) setExpandedEntryId(null);
                  }}
                />
              );
            }}
            emptyState={
              <div className="rounded-2xl bg-card border border-border/50 p-6 sm:p-8 text-center">
                <EmptyDiaryPlateIcon />
                <p className="text-sm font-semibold text-foreground">No entries logged yet</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-[36ch] mx-auto">
                  Search offline staples, scan a barcode, or copy yesterday&apos;s entries to build your log.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => { triggerHaptic(6); setIsCopyDrawerOpen(true); }}
                    className="touch-target tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-sub hover:bg-surface-elevated text-xs font-semibold text-foreground"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[var(--macro-calories)]" aria-hidden="true" />
                    <span>Copy From Date</span>
                  </button>
                  {yesterdayEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyYesterday}
                      aria-label="Copy Yesterday"
                      className="touch-target tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-sub hover:bg-surface-elevated text-xs font-semibold text-foreground"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[var(--macro-calories)]" aria-hidden="true" />
                      <span>Copy Yesterday ({yesterdayEntries.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openSheet('search')}
                    className="touch-target tactile-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-foreground text-background text-xs font-semibold hover:opacity-90"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Log Food</span>
                  </button>
                </div>
              </div>
            }
          />
        )}

        </div>

        {isSelectMode && (
          <MfSelectionBar
            mode={sel.mode}
            count={barCount}
            actions={barActions}
            onBack={() => (sel.mode === 'select' ? exitSelection() : setSel((p) => ({ ...p, mode: 'select', clip: [], multiPaste: false, date: p.date })))}
          />
        )}
        <MfTimeSheet
          open={picker === 'time'}
          initial={firstTime}
          label="Modify timestamp"
          onClose={() => setPicker(null)}
          onDone={(hour, minute) => void doMove(activeSelectedEntries, { date: activeDate, kind: 'at', hour, minute }, 'Retimed')}
        />
        <MfDatesSheet open={picker === 'dates'} onClose={() => setPicker(null)} onDone={(dates) => void doCopy(dates.map((date) => ({ date, kind: 'keep' as const })))} />
        <MfDateTimeSheet
          open={picker === 'datetime'}
          initialDate={activeDate}
          initialTime={firstTime}
          onClose={() => setPicker(null)}
          onDone={(date, hour, minute) => {
            const placement: Placement = { date, kind: 'at', hour, minute };
            if (sel.mode === 'move') void doMove(sel.clip, placement);
            else void doCopy([placement]);
          }}
        />
      </section>

      <MfLogMoreSheet
        hasEntries={sortedLogs.length > 0}
        yesterdayCount={yesterdayEntries.length}
        viewMode={diaryViewMode}
        onViewMode={setDiaryViewMode}
        onNutritionOverview={() => setIsOverviewOpen(true)}
        onCopyDayTo={handleCopyDayTo}
        onCopyFromDate={() => setIsCopyDrawerOpen(true)}
        onCopyYesterday={() => void handleCopyYesterday()}
        onSelect={() => { if (!isSelectMode) handleToggleSelectMode(); }}
        onSelectAll={handleSelectAllEntries}
        onClearDay={() => void handleClearDay()}
      />

      <MfBottomSheet open={isOverviewOpen} title="Nutrition Overview" onClose={() => setIsOverviewOpen(false)} testId="nutrition-overview-sheet">
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
            {[
              { label: 'Calories', m: daySummary.calories, unit: '', color: 'var(--macro-calories)' },
              { label: 'Protein', m: daySummary.protein, unit: 'g', color: 'var(--macro-protein)' },
              { label: 'Fat', m: daySummary.fat, unit: 'g', color: 'var(--macro-fat)' },
              { label: 'Carbs', m: daySummary.carbs, unit: 'g', color: 'var(--macro-carbs)' },
            ].map(({ label, m, unit, color }) => (
              <div key={label} className="mf-card p-2.5 space-y-1">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-[1.0625rem] font-semibold text-foreground">{Math.round(m.consumed)}{unit}</div>
                <div className="h-1 bg-surface-sub"><div className="h-full" style={{ width: `${Math.min(100, m.percent)}%`, backgroundColor: color }} /></div>
                <div className="text-[0.6875rem] text-muted-foreground">of {Math.round(m.target)}{unit}</div>
              </div>
            ))}
          </div>
          <MicronutrientPanel
            micros={daySummary.micros}
            netCarbsG={daySummary.netCarbsG}
            potassiumSodiumRatio={daySummary.potassiumSodiumRatio}
            todayLogs={logs}
            defaultWindow="today"
          />
        </div>
      </MfBottomSheet>

      <CopyFromDateDrawer open={isCopyDrawerOpen} targetDate={activeDate} onClose={() => setIsCopyDrawerOpen(false)} />

      <RecipeBuilderModal
        isOpen={Boolean(recipeSeedIngredients)}
        initialIngredients={recipeSeedIngredients}
        onClose={() => setRecipeSeedIngredients(null)}
        onSaved={(saved: CustomRecipe) => {
          exitSelection();
          setRecipeSeedIngredients(null);
          showCopyFeedback(`Saved "${saved.name}"`);
        }}
      />
    </div>
  );
}
