'use client';

import { fillDaily } from '@/lib/nutrition/daily-fill';
import { MfTitleBar, MF_TITLE_BUTTON_CLASS, MF_TITLE_CLASS } from '@/components/shell/mf-title-bar';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, generateId } from '@/lib/db/opencalory-db';
import { getTodayIsoDate, useLoggerStore } from '@/stores/logger-store';
import { useLocalOnlyConfig } from '@/lib/config/local-only';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import { aggregateDailySummary } from '@/lib/nutrition/daily-summary';
import { computeAdaptiveTdee } from '@/lib/nutrition/adaptive-tdee';
import { kgToLb, resolveUnitSystem } from '@/lib/nutrition/unit-conversion';
import { offsetIsoDate } from '@/lib/recipes/recipe-builder';
import { BODY_METRICS, displayUnitFor, formatMetricValue, metricColor, toDisplayValue } from '@/lib/body-metrics';
import type { DayNutritionPoint } from '@/components/dashboard/macro-bento-grid';
import type { LoggedDayDot } from '@/components/dashboard/habits-analytics-grid';
import { WeeklyNutritionHero, type EnergyDay } from '@/components/dashboard/mf/weekly-nutrition-hero';
import { MfHabitGrid, MfMetricCard, MfRowLink, MfSectionHeader, MfSparkline, MfTargetBar } from '@/components/dashboard/mf/mf-cards';
import { MicronutrientPanel } from '@/components/dashboard/micronutrient-panel';
import { AppShell } from '@/components/shell/app-shell';
import { ClassicHomePage } from '@/components/classic/classic-home-page';
import { useUiStyle } from '@/lib/ui-style';
import {
  DiaryEntriesView,
  DiaryLogEntryRow,
  DiaryViewToggle,
  EmptyDiaryPlateIcon,
  cloneEntrySnapshot,
  useDiaryViewMode,
} from '@/components/log/diary-entries-view';
import { FoodRowSkeleton } from '@/components/ui/skeleton';
import { PageStagger, StaggerItem } from '@/components/motion/motion-primitives';
import { SPRING_EXPRESSIVE, isTestEnvironment, triggerHaptic } from '@/lib/motion';
import type { FoodLogEntry, UserGoals } from '@/types/nutrition';
import { Plus, Settings, SlidersHorizontal, Sparkles, TrendingUp, X } from 'lucide-react';

const FALLBACK_GOALS: UserGoals = {
  id: 'active',
  dailyCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS },
  mealSlots: [],
  weightUnit: 'kg',
  updatedAt: 0,
};

const nowMs = () => Date.now();

function formatUpperHeaderDate(iso: string): { kicker: string; isToday: boolean } {
  const [y, m, d] = iso.split('-').map(Number);
  return {
    kicker: new Date(y, m - 1, d)
      .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
      .toUpperCase(),
    isToday: iso === getTodayIsoDate(),
  };
}

function computeRollingWeeklySummary(logs: FoodLogEntry[], goals: UserGoals) {
  const loggedDays = new Set(logs.map((l) => l.date)).size;
  if (loggedDays <= 1) return aggregateDailySummary(logs, goals);
  const factor = 1 / loggedDays;
  const scaled: FoodLogEntry[] = logs.map((l) => {
    const snap = l.nutritionSnapshot;
    const scaledMicros: Record<string, number> = {};
    if (snap?.micros) {
      for (const [k, v] of Object.entries(snap.micros)) {
        if (typeof v === 'number' && Number.isFinite(v)) scaledMicros[k] = v * factor;
      }
    }
    return {
      ...l,
      nutritionSnapshot: {
        calories: (snap?.calories ?? 0) * factor,
        protein: (snap?.protein ?? 0) * factor,
        carbs: (snap?.carbs ?? 0) * factor,
        fat: (snap?.fat ?? 0) * factor,
        fiber: (snap?.fiber ?? 0) * factor,
        micros: scaledMicros,
      },
    };
  });
  return aggregateDailySummary(scaled, goals);
}

export default function HomePage() {
  const [uiStyle] = useUiStyle();
  return uiStyle === 'classic' ? <ClassicHomePage /> : <MfHomePage />;
}

function MfHomePage() {
  const activeDate = useLoggerStore((s) => s.activeDate);
  const setActiveDate = useLoggerStore((s) => s.setActiveDate);
  const openSheet = useLoggerStore((s) => s.openSheet);
  const openOnboarding = useLoggerStore((s) => s.openOnboarding);
  const setEditingEntry = useLoggerStore((s) => s.setEditingEntry);
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);
  const { isLocalOnly } = useLocalOnlyConfig();
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [diaryViewMode, setDiaryViewMode] = useDiaryViewMode();

  const windowStartDate = useMemo(() => offsetIsoDate(activeDate, -29), [activeDate]);
  const rangeLogs = useLiveQuery(async () => {
    const rows = await db.foodLogs.where('date').between(windowStartDate, activeDate, true, true).toArray();
    setHasLoadedOnce(true);
    return rows;
  }, [windowStartDate, activeDate]);
  const userGoals = useLiveQuery(() => db.userGoals.get('active'), []);
  const bodyMetrics = useLiveQuery(() => db.bodyMetrics.orderBy('date').toArray(), []);
  const weightLogs = useLiveQuery(() => db.weightLogs.toArray(), []);

  const [targetsPromptDismissed, setTargetsPromptDismissed] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('opencalory-onboard-targets-dismissed') === '1';
    } catch {
      return false;
    }
  });

  const showFirstRunTargetsCard =
    !targetsPromptDismissed &&
    userGoals !== undefined &&
    Boolean(userGoals?.onboardingDismissedAt) &&
    !userGoals?.onboardingCompletedAt &&
    !userGoals?.profile &&
    userGoals?.targetMode !== 'custom';

  const activeGoals = userGoals ?? FALLBACK_GOALS;
  const weightUnit: 'kg' | 'lb' = resolveUnitSystem(activeGoals) === 'imperial' ? 'lb' : 'kg';
  const resolvedActiveGoals = useMemo(() => resolveGoalsForDate(activeGoals, activeDate), [activeGoals, activeDate]);
  const safeRangeLogs = useMemo(() => rangeLogs ?? [], [rangeLogs]);
  const safeWeightLogs = useMemo(() => weightLogs ?? [], [weightLogs]);

  const adaptive = useMemo(
    () => computeAdaptiveTdee({ weights: safeWeightLogs, foodLogs: safeRangeLogs, goals: activeGoals, today: activeDate }),
    [safeWeightLogs, safeRangeLogs, activeGoals, activeDate]
  );

  const weekStartDate = useMemo(() => offsetIsoDate(activeDate, -6), [activeDate]);
  const logsByDate = useMemo(() => {
    const grouped = new Map<string, FoodLogEntry[]>();
    for (const entry of safeRangeLogs) {
      const bucket = grouped.get(entry.date);
      if (bucket) bucket.push(entry);
      else grouped.set(entry.date, [entry]);
    }
    return grouped;
  }, [safeRangeLogs]);

  const activeLogs = useMemo(() => logsByDate.get(activeDate) ?? [], [logsByDate, activeDate]);
  const weeklyLogs = useMemo(
    () => safeRangeLogs.filter((l) => l.date >= weekStartDate && l.date <= activeDate),
    [safeRangeLogs, weekStartDate, activeDate]
  );
  const summary = useMemo(() => aggregateDailySummary(activeLogs, resolvedActiveGoals), [activeLogs, resolvedActiveGoals]);

  const weeklyMicroSummary = useMemo(() => computeRollingWeeklySummary(weeklyLogs, activeGoals), [weeklyLogs, activeGoals]);

  // Monday–Sunday week containing the selected day, like MacroFactor's weekly chart.
  const calendarWeekStart = useMemo(() => {
    const [y, m, d] = activeDate.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    return offsetIsoDate(activeDate, -((dow + 6) % 7));
  }, [activeDate]);
  const calendarWeekEnd = useMemo(() => offsetIsoDate(calendarWeekStart, 6), [calendarWeekStart]);
  const calendarWeekLogs = useLiveQuery(
    () => db.foodLogs.where('date').between(calendarWeekStart, calendarWeekEnd, true, true).toArray(),
    [calendarWeekStart, calendarWeekEnd]
  );
  const calendarWeekDays: DayNutritionPoint[] = useMemo(() => {
    const byDate = new Map<string, FoodLogEntry[]>();
    for (const e of calendarWeekLogs ?? []) {
      const bucket = byDate.get(e.date);
      if (bucket) bucket.push(e);
      else byDate.set(e.date, [e]);
    }
    const days: DayNutritionPoint[] = [];
    for (let i = 0; i < 7; i++) {
      const iso = offsetIsoDate(calendarWeekStart, i);
      const dayGoals = resolveGoalsForDate(activeGoals, iso);
      const [y, m, d] = iso.split('-').map(Number);
      let cal = 0, pro = 0, fat = 0, carbs = 0;
      for (const e of byDate.get(iso) ?? []) {
        cal += Number(e.nutritionSnapshot?.calories) || 0;
        pro += Number(e.nutritionSnapshot?.protein) || 0;
        fat += Number(e.nutritionSnapshot?.fat) || 0;
        carbs += Number(e.nutritionSnapshot?.carbs) || 0;
      }
      days.push({
        date: iso,
        dayLetter: new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'narrow' }).toUpperCase(),
        calories: Math.round(cal),
        protein: Math.round(pro),
        fat: Math.round(fat),
        carbs: Math.round(carbs),
        caloriesTarget: dayGoals.dailyCalories,
        proteinTarget: dayGoals.proteinG,
        fatTarget: dayGoals.fatG,
        carbsTarget: dayGoals.carbsG,
        isSelected: iso === activeDate,
      });
    }
    return days;
  }, [calendarWeekLogs, calendarWeekStart, activeGoals, activeDate]);

  const thirtyDayDots: LoggedDayDot[] = useMemo(() => {
    const dots: LoggedDayDot[] = [];
    for (let i = -29; i <= 0; i++) {
      const iso = offsetIsoDate(activeDate, i);
      const entries = logsByDate.get(iso) ?? [];
      const dayTarget = resolveGoalsForDate(activeGoals, iso).dailyCalories;
      const cal = entries.reduce((sum, e) => sum + (Number(e.nutritionSnapshot?.calories) || 0), 0);
      dots.push({
        date: iso,
        hasLogs: entries.length > 0,
        intensity: entries.length === 0 ? 'none' : dayTarget > 0 && cal < dayTarget * 0.5 ? 'partial' : 'logged',
        calories: Math.round(cal),
        targetCalories: dayTarget,
      });
    }
    return dots;
  }, [activeDate, logsByDate, activeGoals]);

  const sortedLogs = useMemo(() => [...activeLogs].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)), [activeLogs]);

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

  // Change day in place (no page-snapshot transition), like MacroFactor's dashboard.
  // The direction argument is kept for call sites; the store derives direction itself.
  const navigateDate = (iso: string, _direction?: 'forward' | 'backward' | null) => {
    void _direction;
    triggerHaptic(8);
    setActiveDate(iso);
  };

  const dateInfo = formatUpperHeaderDate(activeDate);

  const toUnit = (kg: number) => (weightUnit === 'lb' ? kgToLb(kg) : kg);
  const inWeek = (iso: string) => iso >= weekStartDate && iso <= activeDate;
  // One point per day: the trend and expenditure are only worked out on weigh-in days.
  const trendValues = fillDaily(adaptive.weightSeries.map((p) => ({ date: p.date, value: p.trendKg })), activeDate)
    .filter((p) => inWeek(p.date)).map((p) => toUnit(p.value));
  const expenditureValues = fillDaily(adaptive.tdeeSeries.map((p) => ({ date: p.date, value: p.observedTdee })), activeDate)
    .filter((p) => inWeek(p.date)).map((p) => p.value);
  const expenditureValue = adaptive.observedTdee ?? adaptive.mifflinEstimate;
  const scaleEntries = [...safeWeightLogs]
    .filter((w) => w.date <= activeDate)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 0) - (b.createdAt ?? 0))
    .slice(-7);
  const tdeeByDate = new Map(adaptive.tdeeSeries.map((p) => [p.date, p.observedTdee]));
  const lengthUnit = weightUnit === 'lb' ? 'in' : 'cm';
  // Body fat and tape measurements up to the selected day, two at most on the dashboard.
  const bodyCards = BODY_METRICS
    .map((def) => ({ def, list: (bodyMetrics ?? []).filter((m) => m.kind === def.kind && m.date <= activeDate) }))
    .filter((c) => c.list.length > 0)
    .slice(0, 2);
  const energyDays: EnergyDay[] = thirtyDayDots.map((d) => ({
    date: d.date,
    calories: d.calories ?? 0,
    logged: d.hasLogs,
    target: d.targetCalories ?? 0,
    expenditure: tdeeByDate.get(d.date) ?? null,
  }));
  const weighInDates = new Set(safeWeightLogs.map((w) => w.date));
  const weighInGrid = thirtyDayDots.map((d) => ({ date: d.date, level: (weighInDates.has(d.date) ? 2 : 0) as 0 | 1 | 2 }));
  const fastingDays = new Set(userGoals?.fastingDays ?? []);
  const foodLogGrid = thirtyDayDots.map((d) => ({
    date: d.date,
    // A fasting day counts as tracked.
    level: (fastingDays.has(d.date) && !d.hasLogs ? 2 : !d.hasLogs ? 0 : d.intensity === 'partial' ? 1 : 2) as 0 | 1 | 2,
  }));
  const weighInsThisWeek = weighInGrid.slice(-7).filter((d) => d.level > 0).length;
  const loggedThisWeek = foodLogGrid.slice(-7).filter((d) => d.level > 0).length;
  const fmt1 = (n: number) => n.toFixed(1);
  const fmt0 = (n: number) => String(Math.round(n));

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-[19.5px] px-4 sm:px-6 lg:px-8 pb-8">
        <StaggerItem>
          <div className="mf-hero-band -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-0 sm:pt-6 pb-0 space-y-3">
            <MfTitleBar
              title={<h1 className={MF_TITLE_CLASS}>Dashboard</h1>}
              actions={
                <Link href="/settings" aria-label="Settings" onClick={() => triggerHaptic(8)} className={`${MF_TITLE_BUTTON_CLASS} bg-surface-sub text-foreground`}>
                  <Settings className="w-[18px] h-[18px]" aria-hidden="true" />
                </Link>
              }
            />

            <div>
              <WeeklyNutritionHero summary={summary} weeklyDays={calendarWeekDays} energyDays={energyDays} onSelectDate={(iso) => navigateDate(iso)} />
            </div>
          </div>
        </StaggerItem>

        <AnimatePresence>
          {showFirstRunTargetsCard && (
            <motion.div
              key="first-run-targets-banner"
              initial={isTestEnvironment() ? false : { opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={isTestEnvironment() ? undefined : { opacity: 0, y: -10, scale: 0.96 }}
              transition={SPRING_EXPRESSIVE}
              data-testid="first-run-targets-banner"
              className="bg-card border border-border rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-full liquid-pill-glass flex items-center justify-center text-foreground shrink-0">
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground">Personalize your daily targets</p>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    You&apos;re starting on the 2,000 kcal default. Take 30 seconds for a guided plan tailored to you.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => { triggerHaptic(8); openOnboarding(); }}
                  className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
                >
                  Set My Targets
                </button>
                <button
                  type="button"
                  aria-label="Dismiss target calibration prompt"
                  onClick={() => {
                    triggerHaptic(6);
                    setTargetsPromptDismissed(true);
                    try { window.localStorage?.setItem('opencalory-onboard-targets-dismissed', '1'); } catch {}
                  }}
                  className="touch-target tactile-press w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-sub"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="insights-heading" className="space-y-[14.3px]">
            <MfSectionHeader id="insights-heading" title="Insights & Analytics" href="/trends" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-[17px]">
              <MfMetricCard
                title="Expenditure"
                subtitle={adaptive.status === 'ready' ? 'Last 7 Days' : 'Estimate'}
                value={expenditureValue !== null ? fmt0(expenditureValue) : '—'}
                unit="kcal"
                href="/insights/expenditure"
              >
                <MfSparkline values={expenditureValues} color="var(--mf-expenditure)" band emptyLabel="Calibrating…" />
              </MfMetricCard>
              <MfMetricCard
                title="Weight Trend"
                subtitle="Last 7 Days"
                value={adaptive.latestTrendKg !== null ? fmt1(toUnit(adaptive.latestTrendKg)) : '—'}
                unit={weightUnit}
                href="/insights/weight"
              >
                <MfSparkline values={trendValues} color="var(--mf-weight)" emptyLabel="No weigh-ins yet" />
              </MfMetricCard>
            </div>
          </section>

          <section aria-labelledby="habits-heading" className="space-y-[14.3px]">
            <MfSectionHeader id="habits-heading" title="Habits" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-[17px]">
              <MfMetricCard title="Weigh-In" subtitle="Last 30 Days" value={`${weighInsThisWeek}/7`} unit="this week" href="/habits/weigh-in">
                <MfHabitGrid days={weighInGrid} color="var(--mf-weigh-in)" label="Weigh-ins over the last 30 days" onSelectDate={(iso) => navigateDate(iso)} />
              </MfMetricCard>
              <MfMetricCard title="Food Logging" subtitle="Last 30 Days" value={`${loggedThisWeek}/7`} unit="this week" href="/habits/food-logging">
                <MfHabitGrid days={foodLogGrid} color="var(--macro-calories)" label="Food logging over the last 30 days" onSelectDate={(iso) => navigateDate(iso)} />
              </MfMetricCard>
            </div>
          </section>

          <section aria-labelledby="body-heading" className="space-y-[14.3px]">
            <MfSectionHeader id="body-heading" title="Body Metrics" href="/body" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-[17px]">
              <MfMetricCard
                title="Scale Weight"
                subtitle="Last 7 Entries"
                value={scaleEntries.length > 0 ? fmt1(toUnit(scaleEntries[scaleEntries.length - 1].weightKg)) : '—'}
                unit={weightUnit}
                href="/insights/weight"
              >
                <MfSparkline values={scaleEntries.map((w) => toUnit(w.weightKg))} color="var(--mf-weigh-in)" emptyLabel="No weigh-ins yet" />
              </MfMetricCard>
              {bodyCards.map(({ def, list }) => (
                <MfMetricCard
                  key={def.kind}
                  title={def.label}
                  subtitle="Last 7 Entries"
                  value={formatMetricValue(def, list[list.length - 1].value, lengthUnit)}
                  unit={displayUnitFor(def, lengthUnit)}
                  href={`/body?metric=${def.kind}`}
                >
                  <MfSparkline values={list.slice(-7).map((m) => toDisplayValue(def, m.value, lengthUnit))} color={metricColor(def)} />
                </MfMetricCard>
              ))}
              <MfMetricCard title="Log Weight" subtitle="Add a weigh-in" value="Add" onClick={() => openSheet('weight')} ariaLabel="Log weigh-in">
                <span className="w-10 h-10 rounded-full bg-surface-sub flex items-center justify-center text-foreground">
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </span>
              </MfMetricCard>
            </div>
          </section>

          <section aria-labelledby="nutrition-heading" className="space-y-[14.3px]">
            <MfSectionHeader id="nutrition-heading" title="Nutrition" href="/log" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-[17px]">
              <MfMetricCard title="Calories" subtitle={dateInfo.isToday ? 'Today' : 'Selected Day'} value={fmt0(summary.calories.consumed)} unit="kcal" href="/log">
                <MfTargetBar value={summary.calories.consumed} target={summary.calories.target} color="var(--macro-calories)" />
              </MfMetricCard>
              <MfMetricCard title="Protein" subtitle={dateInfo.isToday ? 'Today' : 'Selected Day'} value={fmt1(summary.protein.consumed)} unit="g" href="/log">
                <MfTargetBar value={summary.protein.consumed} target={summary.protein.target} color="var(--macro-protein)" />
              </MfMetricCard>
              <MfMetricCard title="Fat" subtitle={dateInfo.isToday ? 'Today' : 'Selected Day'} value={fmt1(summary.fat.consumed)} unit="g" href="/log">
                <MfTargetBar value={summary.fat.consumed} target={summary.fat.target} color="var(--macro-fat)" />
              </MfMetricCard>
              <MfMetricCard title="Carbs" subtitle={dateInfo.isToday ? 'Today' : 'Selected Day'} value={fmt1(summary.carbs.consumed)} unit="g" href="/log">
                <MfTargetBar value={summary.carbs.consumed} target={summary.carbs.target} color="var(--macro-carbs)" />
              </MfMetricCard>
            </div>
          </section>

          <section aria-labelledby="logged-entries-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex items-baseline gap-2">
                <h2 id="logged-entries-heading" className="mf-section-title text-foreground">Logged Entries</h2>
                {sortedLogs.length > 0 && (
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {sortedLogs.length} {sortedLogs.length === 1 ? 'item' : 'items'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 sm:gap-2.5">
                <DiaryViewToggle value={diaryViewMode} onChange={setDiaryViewMode} />
                <button
                  type="button"
                  onClick={() => openSheet('search')}
                  aria-label="Add food"
                  className="touch-target flex items-center gap-1 px-3 py-1 rounded-full liquid-pill-glass text-xs font-semibold text-foreground"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
                <Link href="/log" className="touch-target py-1 px-1.5 -mr-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
                  See All
                </Link>
              </div>
            </div>

            {hasLoadedOnce && rangeLogs === undefined ? (
              <FoodRowSkeleton count={3} />
            ) : (
              <DiaryEntriesView
                entries={sortedLogs}
                viewMode={diaryViewMode}
                onAddForMeal={(mealId) => openSheet('search', mealId)}
                renderEntry={(log, idx, { showMealPill }) => (
                  <DiaryLogEntryRow
                    key={log.id}
                    entry={log}
                    index={idx}
                    showMealPill={showMealPill}
                    isExpanded={expandedEntryId === log.id}
                    variant="home"
                    onToggleExpand={() => setExpandedEntryId((prev) => (prev === log.id ? null : log.id))}
                    onEdit={() => { triggerHaptic(8); setEditingEntry(log); }}
                    onDuplicate={() => void handleDuplicateEntry(log)}
                    onDelete={() => void handleDeleteEntry(log)}
                  />
                )}
                emptyState={
                  <div className="mf-card p-6 sm:p-8 text-center">
                    <EmptyDiaryPlateIcon />
                    <p className="text-sm font-semibold text-foreground">No entries logged yet</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-[34ch] mx-auto">
                      Search offline staples, scan a barcode, or snap a meal photo to log your day.
                    </p>
                    <button
                      type="button"
                      onClick={() => openSheet('search')}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Log Food</span>
                    </button>
                  </div>
                }
              />
            )}
          </section>

          <section aria-label="Micronutrients">
            <MicronutrientPanel
              micros={summary.micros}
              weeklyMicros={weeklyMicroSummary.micros}
              netCarbsG={summary.netCarbsG}
              weeklyNetCarbsG={weeklyMicroSummary.netCarbsG}
              potassiumSodiumRatio={summary.potassiumSodiumRatio}
              weeklyPotassiumSodiumRatio={weeklyMicroSummary.potassiumSodiumRatio}
              todayLogs={activeLogs}
              weeklyLogs={weeklyLogs}
            />
          </section>

          <section aria-labelledby="more-heading" className="space-y-3">
            <MfSectionHeader id="more-heading" title="More" />
            <div className="space-y-3">
              {!isLocalOnly && (
                <MfRowLink
                  icon={Sparkles}
                  label="AI Meal Ideas"
                  sublabel={summary.calories.remaining > 0 ? `${fmt0(summary.calories.remaining)} kcal left` : 'Fill remaining macros'}
                  onClick={() => openSheet('meal-ideas')}
                />
              )}
              <MfRowLink icon={TrendingUp} label="Trends & Check-ins" href="/trends" />
            </div>
          </section>
        </div>
      </PageStagger>
    </AppShell>
  );
}
