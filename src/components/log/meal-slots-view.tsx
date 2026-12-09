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
import { MfEntryCard, MfHourlyTimeline } from './mf-hourly-timeline';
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
import { Plus, RotateCcw, Trash2, Check, CopyPlus, Calendar, ChefHat, X } from 'lucide-react';

const nowMs = () => Date.now();

export function MealSlotsView() {
  const activeDate = useLoggerStore((s) => s.activeDate);
  const openSheet = useLoggerStore((s) => s.openSheet);
  const openSheetAtHour = useLoggerStore((s) => s.openSheetAtHour);
  const setEditingEntry = useLoggerStore((s) => s.setEditingEntry);
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);

  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [isCopyDrawerOpen, setIsCopyDrawerOpen] = useState(false);
  const [diaryViewMode, setDiaryViewMode] = useDiaryViewMode();
  const [selectionState, setSelectionState] = useState<{ date: string; active: boolean; ids: string[] }>({
    date: activeDate, active: false, ids: [],
  });
  const [isCopyToDateOpen, setIsCopyToDateOpen] = useState(false);
  const [isOverviewOpen, setIsOverviewOpen] = useState(false);
  const logPrefs = useLogUiStore((s) => s.prefs);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const [copyTargetDate, setCopyTargetDate] = useState(() => offsetIsoDate(activeDate, 1));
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


  const isSelectMode = selectionState.date === activeDate && selectionState.active;
  const selectedIdSet = useMemo(
    () => new Set(selectionState.date === activeDate ? selectionState.ids : []),
    [selectionState, activeDate]
  );
  const activeSelectedEntries = useMemo(
    () => (isSelectMode ? sortedLogs.filter((entry) => selectedIdSet.has(entry.id)) : []),
    [isSelectMode, sortedLogs, selectedIdSet]
  );
  const selectedTotalCalories = useMemo(
    () => activeSelectedEntries.reduce((sum, e) => sum + (Number(e.nutritionSnapshot?.calories) || 0), 0),
    [activeSelectedEntries]
  );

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
    setIsCopyToDateOpen(false);
    setSelectionState((prev) => ({ date: activeDate, active: !(prev.date === activeDate && prev.active), ids: [] }));
  };

  const handleToggleEntrySelection = (entryId: string) => {
    triggerHaptic(6);
    setSelectionState((prev) => {
      const cur = prev.date === activeDate ? prev.ids : [];
      return {
        date: activeDate,
        active: true,
        ids: cur.includes(entryId) ? cur.filter((id) => id !== entryId) : [...cur, entryId],
      };
    });
  };

  const handleToggleSelectAll = () => {
    triggerHaptic(6);
    setSelectionState((prev) => {
      const cur = prev.date === activeDate ? prev.ids : [];
      const allChecked = sortedLogs.length > 0 && sortedLogs.every((e) => cur.includes(e.id));
      return { date: activeDate, active: true, ids: allChecked ? [] : sortedLogs.map((e) => e.id) };
    });
  };

  const handleSelectAllEntries = () => {
    triggerHaptic(6);
    setIsCopyToDateOpen(false);
    setSelectionState({ date: activeDate, active: true, ids: sortedLogs.map((e) => e.id) });
  };

  const handleCopyDayTo = () => {
    const todayIso = getTodayIsoDate();
    setCopyTargetDate(activeDate < todayIso ? todayIso : offsetIsoDate(activeDate, 1));
    setSelectionState({ date: activeDate, active: true, ids: sortedLogs.map((e) => e.id) });
    setIsCopyToDateOpen(true);
  };

  const handleClearDay = async () => {
    if (sortedLogs.length === 0) return;
    const snapshots = sortedLogs.map(cloneEntrySnapshot);
    try {
      await db.foodLogs.bulkDelete(snapshots.map((e) => e.id));
      triggerHaptic(12);
      setSelectionState({ date: activeDate, active: false, ids: [] });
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

  const handleCopySelectedToDate = async () => {
    if (activeSelectedEntries.length === 0 || !copyTargetDate.trim()) return;
    const target = copyTargetDate.trim();
    try {
      const { count, insertedIds } = await copyLogsFromDate(activeDate, target, activeSelectedEntries.map((e) => e.id));
      triggerHaptic(10);
      setIsCopyToDateOpen(false);
      setSelectionState({ date: activeDate, active: false, ids: [] });
      if (count > 0) {
        showCopyFeedback(`Copied ${count} to ${target}`);
        showUndoToast({
          message: `Copied ${count} ${count === 1 ? 'item' : 'items'} to ${target}`,
          onUndo: async () => {
            if (insertedIds.length > 0) await db.foodLogs.bulkDelete(insertedIds);
          },
        });
      }
    } catch (err) {
      console.error('Failed to copy selected entries to date:', err);
    }
  };

  const handleDeleteSelected = async () => {
    if (activeSelectedEntries.length === 0) return;
    const snapshots = activeSelectedEntries.map(cloneEntrySnapshot);
    try {
      await db.foodLogs.bulkDelete(snapshots.map((s) => s.id));
      triggerHaptic(12);
      setIsCopyToDateOpen(false);
      setSelectionState({ date: activeDate, active: false, ids: [] });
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
        {(isSelectMode || copyFeedback) && (
          <div data-no-day-swipe className="flex flex-wrap items-center gap-2">
            {copyFeedback && (
              <span className="animate-check-pop text-[0.8125rem] text-[var(--macro-carbs)] flex items-center gap-1 font-semibold">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                {copyFeedback}
              </span>
            )}
            {isSelectMode && (
              <>
                <span className="text-[0.9375rem] text-muted-foreground mr-auto">Tap entries to select</span>
                {sortedLogs.length > 0 && (
                  <button type="button" onClick={handleToggleSelectAll} className="touch-target tactile-press px-3.5 py-1.5 rounded-full bg-surface-sub text-[0.8125rem] text-foreground font-medium">
                    {activeSelectedEntries.length === sortedLogs.length ? 'Clear' : 'Select All'}
                  </button>
                )}
                <button type="button" onClick={handleToggleSelectMode} aria-pressed={isSelectMode} className="touch-target tactile-press inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-foreground text-background text-[0.8125rem] font-semibold">
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </>
            )}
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
              isSelectMode={isSelectMode}
              prefs={logPrefs}
              onAdd={(hour) => openSheetAtHour('search', hour)}
              renderEntry={(entry) => (
                <MfEntryCard
                  key={entry.id}
                  entry={entry}
                  isExpanded={!isSelectMode && expandedEntryId === entry.id}
                  isSelectMode={isSelectMode}
                  isSelected={isSelectMode && selectedIdSet.has(entry.id)}
                  hideDetails={logPrefs.hideFoodDetails}
                  onToggleExpand={() => setExpandedEntryId((prev) => (prev === entry.id ? null : entry.id))}
                  onToggleSelect={() => handleToggleEntrySelection(entry.id)}
                  onEdit={() => setEditingEntry(entry)}
                  onDuplicate={() => void handleDuplicateEntry(entry)}
                  onDelete={() => void handleDeleteEntry(entry)}
                />
              )}
            />
          </>
        ) : (
          <DiaryEntriesView
            entries={sortedLogs}
            viewMode={diaryViewMode}
            onAddForMeal={(mealId) => openSheet('search', mealId)}
            isSelectMode={isSelectMode}
            renderEntry={(entry, idx, { showMealPill }) => {
              const isExpanded = !isSelectMode && expandedEntryId === entry.id;
              return (
                <DiaryLogEntryRow
                  key={entry.id}
                  entry={entry}
                  index={idx}
                  showMealPill={showMealPill}
                  isExpanded={isExpanded}
                  isSelectMode={isSelectMode}
                  isSelected={isSelectMode && selectedIdSet.has(entry.id)}
                  variant="log"
                  onToggleExpand={() => setExpandedEntryId((prev) => (prev === entry.id ? null : entry.id))}
                  onToggleSelect={() => handleToggleEntrySelection(entry.id)}
                  onEdit={() => { triggerHaptic(8); setEditingEntry(entry); }}
                  onDuplicate={() => void handleDuplicateEntry(entry)}
                  onDelete={() => void handleDeleteEntry(entry)}
                  onTouchStart={(e) => { rowTouchStartX.current = e.touches[0]?.clientX ?? null; }}
                  onTouchEnd={(e) => {
                    if (isSelectMode || rowTouchStartX.current === null) return;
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

        {isSelectMode && activeSelectedEntries.length > 0 && (
          <div
            role="region"
            aria-label="Multi-select actions"
            data-testid="multi-select-action-bar"
            className="sticky bottom-[calc(8.75rem+env(safe-area-inset-bottom))] sm:bottom-[calc(9.25rem+env(safe-area-inset-bottom))] z-30 surface-elevated-sheet rounded-2xl p-3 sm:p-3.5 space-y-2.5 animate-sheet-in"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground tabular-nums">
                {activeSelectedEntries.length} selected ·{' '}
                <span className="text-[var(--macro-calories)]">{Math.round(selectedTotalCalories).toLocaleString()} kcal</span>
              </span>
              <button type="button" onClick={handleToggleSelectMode} className="tactile-press text-[11px] font-medium text-muted-foreground hover:text-foreground px-2 py-0.5 rounded-full">
                Cancel
              </button>
            </div>

            {isCopyToDateOpen && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-sub border border-border/60">
                <label htmlFor="multi-copy-target-date" className="text-[11px] font-semibold text-foreground shrink-0">Target Date</label>
                <div className="flex items-center gap-2 flex-1 justify-end">
                  <input
                    id="multi-copy-target-date"
                    aria-label="Target date"
                    type="date"
                    value={copyTargetDate}
                    onChange={(e) => setCopyTargetDate(e.target.value)}
                    className="px-2.5 py-1 text-base sm:text-xs font-medium tabular-nums rounded-lg bg-card border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopySelectedToDate()}
                    className="touch-target tactile-press px-3 py-1.5 rounded-full bg-foreground text-background text-[11px] font-semibold hover:opacity-90 tabular-nums shrink-0"
                  >
                    Confirm Copy ({activeSelectedEntries.length})
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleOpenSaveAsRecipe()}
                disabled={isPreparingRecipe}
                className="touch-target tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground text-background text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                <ChefHat className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save as Recipe</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  const todayIso = getTodayIsoDate();
                  setCopyTargetDate(activeDate < todayIso ? todayIso : offsetIsoDate(activeDate, 1));
                  setIsCopyToDateOpen((prev) => !prev);
                }}
                aria-expanded={isCopyToDateOpen}
                className="touch-target tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-sub border border-border/60 hover:bg-card text-foreground text-xs font-semibold"
              >
                <CopyPlus className="w-3.5 h-3.5 text-[var(--macro-calories)]" aria-hidden="true" />
                <span>Copy to Date...</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDeleteSelected()}
                className="touch-target tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-sub border border-border/60 hover:bg-card text-foreground text-xs font-semibold ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Delete Selected</span>
              </button>
            </div>
          </div>
        )}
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
          setSelectionState({ date: activeDate, active: false, ids: [] });
          setRecipeSeedIngredients(null);
          showCopyFeedback(`Saved "${saved.name}"`);
        }}
      />
    </div>
  );
}
