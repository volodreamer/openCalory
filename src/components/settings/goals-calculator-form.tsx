"use client";

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Calculator,
  Check,
  Flame,
  Dumbbell,
  Wheat,
  Droplets,
  Leaf,
  ChevronDown,
  CalendarRange,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { useLoggerStore } from '@/stores/logger-store';
import {
  DEFAULT_RDA_MICROS,
  WEEKDAY_KEYS,
  computeWeeklyScheduleAverage,
  buildCyclingPreset,
} from '@/lib/nutrition/goals';
import {
  RDA_MICRONUTRIENT_METADATA,
  EXTENDED_NUTRIENT_METADATA,
  DEFAULT_EXTENDED_TARGETS,
} from '@/lib/nutrition/daily-summary';
import {
  resolveUnitSystem,
  type UnitSystem,
} from '@/lib/nutrition/unit-conversion';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { triggerHaptic } from '@/lib/motion';
import type { DailyMacroTargets, UserGoals, WeekdayKey } from '@/types/nutrition';

const UNIT_SYSTEM_OPTIONS = [
  {
    value: 'metric' as const,
    label: (
      <span className="inline-flex items-baseline gap-1">
        <span>Metric</span>
        <span className="text-[10px] opacity-70 font-normal">kg/cm</span>
      </span>
    ),
  },
  {
    value: 'imperial' as const,
    label: (
      <span className="inline-flex items-baseline gap-1">
        <span>Imperial</span>
        <span className="text-[10px] opacity-70 font-normal">lb/ft</span>
      </span>
    ),
  },
] as const;

const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
};

const EXTENDED_BOUND_KEYS = ['saturatedFatG', 'addedSugarG', 'cholesterolMg', 'caffeineMg'] as const;

const SUMMARY_MACRO_CARDS: Array<{
  key: keyof DailyMacroTargets;
  label: string;
  colorCls: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  { key: 'proteinG', label: 'Protein', colorCls: 'text-[var(--macro-protein)]', Icon: Dumbbell },
  { key: 'fatG', label: 'Fat', colorCls: 'text-[var(--macro-fat)]', Icon: Droplets },
  { key: 'carbsG', label: 'Carbs', colorCls: 'text-[var(--macro-carbs)]', Icon: Wheat },
  { key: 'fiberG', label: 'Fiber', colorCls: 'text-[var(--macro-fiber)]', Icon: Leaf },
];

const CYCLING_PRESETS = [
  { id: 'even' as const, label: 'Even' },
  { id: 'weekend_plus_250' as const, label: 'Higher Weekend (+250 Fri/Sat)' },
  { id: 'training_split' as const, label: 'Training Split' },
];

const CYCLING_COLUMNS: Array<{ field: keyof DailyMacroTargets; suffix: string; header: string }> = [
  { field: 'calories', suffix: 'calories', header: 'kcal' },
  { field: 'proteinG', suffix: 'protein', header: 'P (g)' },
  { field: 'carbsG', suffix: 'carbs', header: 'C (g)' },
  { field: 'fatG', suffix: 'fat', header: 'F (g)' },
  { field: 'fiberG', suffix: 'fiber', header: 'Fib (g)' },
];

const MICRO_INPUT_CLS =
  'w-full h-9 px-2.5 text-xs tabular-nums rounded-xl bg-card border border-border/50 focus:outline-none focus:ring-1 focus:ring-ring text-foreground';
const DAY_INPUT_CLS =
  'w-full h-8 px-2 text-xs tabular-nums rounded-lg bg-card border border-border/50 text-foreground focus:outline-none focus:ring-1 focus:ring-ring';

const buildDefaultMicroTargets = (): Record<string, number> => ({
  ...DEFAULT_RDA_MICROS,
  saturatedFatG: DEFAULT_EXTENDED_TARGETS.saturatedFatG,
  addedSugarG: DEFAULT_EXTENDED_TARGETS.addedSugarG,
  cholesterolMg: DEFAULT_EXTENDED_TARGETS.cholesterolMg,
  caffeineMg: DEFAULT_EXTENDED_TARGETS.caffeineMg,
});

const toDailyMacroTargets = (t: {
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}): DailyMacroTargets => ({
  calories: t.dailyCalories,
  proteinG: t.proteinG,
  carbsG: t.carbsG,
  fatG: t.fatG,
  fiberG: t.fiberG,
});

export function GoalsCalculatorForm() {
  const isOnboardingOpen = useLoggerStore((s) => s.isOnboardingOpen);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('metric');
  const weightUnit: 'kg' | 'lb' = unitSystem === 'imperial' ? 'lb' : 'kg';

  const [hasSavedGoals, setHasSavedGoals] = useState(false);
  const [lastCheckInAt, setLastCheckInAt] = useState<number | undefined>(undefined);
  const [activeTargets, setActiveTargets] = useState<DailyMacroTargets>({
    calories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30,
  });

  const [cyclingExpanded, setCyclingExpanded] = useState(false);
  const [weeklyCyclingEnabled, setWeeklyCyclingEnabled] = useState(false);
  const [weeklySchedule, setWeeklySchedule] = useState<Record<WeekdayKey, DailyMacroTargets> | null>(null);
  const [microsExpanded, setMicrosExpanded] = useState(false);
  const [microTargets, setMicroTargets] = useState<Record<string, number>>(buildDefaultMicroTargets);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOnboardingOpen) return;
    (async () => {
      try {
        const goals = await db.userGoals.get('active');
        if (!goals) return;
        if (goals.updatedAt === 0 && !goals.profile && !goals.lastCheckInAt) {
          setHasSavedGoals(false);
          setLastCheckInAt(undefined);
          return;
        }
        setHasSavedGoals(true);
        setLastCheckInAt(goals.lastCheckInAt);
        setUnitSystem(resolveUnitSystem(goals));

        const loadedActive: DailyMacroTargets = {
          calories: goals.dailyCalories,
          proteinG: goals.proteinG,
          carbsG: goals.carbsG,
          fatG: goals.fatG,
          fiberG: goals.fiberG,
        };
        const cyclingEnabled = Boolean(goals.weeklyCyclingEnabled);
        const loadedSchedule =
          goals.weeklySchedule ?? (cyclingEnabled ? buildCyclingPreset(loadedActive, 'even') : null);
        setActiveTargets(
          cyclingEnabled && loadedSchedule ? computeWeeklyScheduleAverage(loadedSchedule) : loadedActive
        );
        setWeeklyCyclingEnabled(cyclingEnabled);
        setWeeklySchedule(loadedSchedule);
        setMicroTargets({ ...buildDefaultMicroTargets(), ...(goals.micronutrientTargets ?? {}) });
      } catch (err) {
        console.error('Failed to load user goals profile:', err);
      }
    })();
  }, [isOnboardingOpen]);

  const baseTargets = activeTargets;
  const resolvedWeeklySchedule = useMemo(
    () => weeklySchedule ?? buildCyclingPreset(baseTargets, 'even'),
    [weeklySchedule, baseTargets]
  );
  const weeklyAverage = useMemo(
    () => computeWeeklyScheduleAverage(resolvedWeeklySchedule),
    [resolvedWeeklySchedule]
  );
  const effectiveTargets = weeklyCyclingEnabled ? weeklyAverage : baseTargets;

  const handleUnitSystemChange = (nextUnitSystem: UnitSystem) => {
    if (nextUnitSystem === unitSystem) return;
    setUnitSystem(nextUnitSystem);
    triggerHaptic(6);
  };

  const handleToggleCycling = (enabled: boolean) => {
    setWeeklyCyclingEnabled(enabled);
    if (enabled) {
      const nextSchedule = weeklySchedule ?? buildCyclingPreset(baseTargets, 'even');
      setWeeklySchedule(nextSchedule);
      setActiveTargets(computeWeeklyScheduleAverage(nextSchedule));
    }
    triggerHaptic(6);
  };

  const handleApplyCyclingPreset = (preset: 'even' | 'weekend_plus_250' | 'training_split') => {
    const nextSchedule = buildCyclingPreset(effectiveTargets, preset);
    setWeeklySchedule(nextSchedule);
    setWeeklyCyclingEnabled(true);
    setActiveTargets(computeWeeklyScheduleAverage(nextSchedule));
    triggerHaptic(8);
  };

  const handleUpdateDayField = (day: WeekdayKey, field: keyof DailyMacroTargets, rawValue: string) => {
    const parsed = Math.max(0, Math.round(parseFloat(rawValue) || 0));
    const baseSchedule = weeklySchedule ?? buildCyclingPreset(baseTargets, 'even');
    const nextSchedule = { ...baseSchedule, [day]: { ...baseSchedule[day], [field]: parsed } };
    setWeeklySchedule(nextSchedule);
    if (weeklyCyclingEnabled) setActiveTargets(computeWeeklyScheduleAverage(nextSchedule));
  };

  const handleUpdateMicroTarget = (key: string, rawValue: string) => {
    setMicroTargets((prev) => ({ ...prev, [key]: Math.max(0, parseFloat(rawValue) || 0) }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setSavedSuccess(false);
    try {
      const existing = await db.userGoals.get('active');
      // Calorie and macro targets are set in Strategy and by check-ins. Settings only saves
      // units, the weekly cycling schedule and micronutrient targets.
      const base: UserGoals = existing ?? {
        id: 'active',
        dailyCalories: activeTargets.calories,
        proteinG: activeTargets.proteinG,
        carbsG: activeTargets.carbsG,
        fatG: activeTargets.fatG,
        fiberG: activeTargets.fiberG,
        micronutrientTargets: {},
        mealSlots: [],
        targetMode: 'custom',
        updatedAt: 0,
      };
      const cyclingTargets = weeklyCyclingEnabled
        ? {
            dailyCalories: Math.max(0, Math.round(weeklyAverage.calories)),
            proteinG: Math.max(0, Math.round(weeklyAverage.proteinG)),
            carbsG: Math.max(0, Math.round(weeklyAverage.carbsG)),
            fatG: Math.max(0, Math.round(weeklyAverage.fatG)),
            fiberG: Math.max(0, Math.round(weeklyAverage.fiberG)),
          }
        : {};
      const updatedGoals: UserGoals = {
        ...base,
        id: 'active',
        ...cyclingTargets,
        micronutrientTargets: { ...microTargets },
        mealSlots: existing?.mealSlots ?? [],
        unitSystem,
        weightUnit,
        weeklyCyclingEnabled,
        weeklySchedule: weeklyCyclingEnabled ? resolvedWeeklySchedule : existing?.weeklySchedule,
        updatedAt: Date.now(),
      };
      await db.userGoals.put(updatedGoals);
      setHasSavedGoals(true);
      setActiveTargets(toDailyMacroTargets(updatedGoals));
      triggerHaptic(10);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to save user goals:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const renderMicroInput = (key: string, name: string, unit: string, fallback: number) => (
    <div key={key}>
      <label htmlFor={`micro-target-${key}`} className="block text-[11px] font-medium text-muted-foreground mb-1">
        {name} ({unit})
      </label>
      <input
        id={`micro-target-${key}`}
        aria-label={`${name} (${unit})`}
        type="number"
        step="any"
        min={0}
        value={microTargets[key] ?? fallback}
        onChange={(e) => handleUpdateMicroTarget(key, e.target.value)}
        className={MICRO_INPUT_CLS}
      />
    </div>
  );

  return (
    <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[var(--macro-calories)]/15 flex items-center justify-center text-[var(--macro-calories)] shrink-0">
            <Calculator className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground tracking-tight">Targets</h2>
            <p className="text-xs text-muted-foreground">Units, weekly cycling &amp; micronutrient targets</p>
          </div>
        </div>

      </div>

      <div className="bg-surface-sub rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Active Daily Targets
            </span>
            {hasSavedGoals && lastCheckInAt && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--macro-calories)]/15 text-[var(--macro-calories)]">
                Coached
              </span>
            )}
            {weeklyCyclingEnabled && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-card text-muted-foreground border border-border/50">
                Cycling
              </span>
            )}
          </div>
          <span
            data-testid="active-targets-calories"
            className="inline-flex items-center gap-1 text-sm font-bold text-foreground tabular-nums"
          >
            <Flame className="w-3.5 h-3.5 text-[var(--macro-calories)]" aria-hidden="true" />
            {effectiveTargets.calories.toLocaleString()} kcal
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {SUMMARY_MACRO_CARDS.map(({ key, label, colorCls, Icon }) => (
            <div key={key} className="p-2.5 rounded-xl bg-card text-center">
              <div className={`flex items-center justify-center gap-1 text-[11px] ${colorCls} font-semibold`}>
                <Icon className="w-3 h-3" aria-hidden={true} />
                <span>{label}</span>
              </div>
              <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">{effectiveTargets[key]}g</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Calories and macros are set in{' '}
          <Link href="/goal" className="font-semibold text-foreground underline underline-offset-2">Strategy</Link>{' '}
          and updated by your weekly check-in.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-surface-sub/60 border border-border/40 rounded-2xl p-3.5">
          <div className="sm:col-span-12 space-y-2">
            <span className="block text-xs font-medium text-muted-foreground">Unit System</span>
            <SegmentedControl
              role="group"
              ariaLabel="Unit system"
              value={unitSystem}
              onChange={handleUnitSystemChange}
              className="w-full p-1 bg-card border border-border/50"
              buttonClassName="flex-1 px-2.5 py-1.5 text-xs"
              options={UNIT_SYSTEM_OPTIONS}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-border/50 bg-surface-sub/40 overflow-hidden">
          <button
            type="button"
            aria-expanded={cyclingExpanded}
            onClick={() => setCyclingExpanded((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left hover:bg-surface-sub/70 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <CalendarRange className="w-4 h-4 text-[var(--macro-calories)] shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs font-semibold text-foreground">Weekly Calorie Cycling</span>
                <span className="block text-[11px] text-muted-foreground tabular-nums">
                  {weeklyCyclingEnabled
                    ? `Enabled · 7-day avg ${weeklyAverage.calories.toLocaleString()} kcal`
                    : 'Optional Mon–Sun daily target schedule'}
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-muted-foreground transition-transform duration-150 ${cyclingExpanded ? 'rotate-180 text-foreground' : ''}`}
              aria-hidden="true"
            />
          </button>

          {cyclingExpanded && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-border/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    id="goals-weekly-cycling"
                    type="checkbox"
                    checked={weeklyCyclingEnabled}
                    onChange={(e) => handleToggleCycling(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--macro-calories)] cursor-pointer"
                  />
                  <span>Enable Weekly Calorie Cycling</span>
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {CYCLING_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleApplyCyclingPreset(p.id)}
                      className="px-2.5 py-1 rounded-full bg-card border border-border/50 hover:bg-surface-elevated text-[11px] font-medium text-foreground"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-card border border-border/40 text-xs tabular-nums">
                <span className="font-medium text-muted-foreground">Weekly Average</span>
                <div className="flex flex-wrap items-center gap-2.5 font-semibold">
                  <span className="text-[var(--macro-calories)]">{weeklyAverage.calories.toLocaleString()} kcal</span>
                  <span className="text-[var(--macro-protein)]">{weeklyAverage.proteinG}P</span>
                  <span className="text-[var(--macro-carbs)]">{weeklyAverage.carbsG}C</span>
                  <span className="text-[var(--macro-fat)]">{weeklyAverage.fatG}F</span>
                  <span className="text-[var(--macro-fiber)]">{weeklyAverage.fiberG}g fib</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="grid grid-cols-6 gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span>Day</span>
                  {CYCLING_COLUMNS.map((col) => (
                    <span key={col.field}>{col.header}</span>
                  ))}
                </div>
                {WEEKDAY_KEYS.map((day) => {
                  const row = resolvedWeeklySchedule[day];
                  const label = WEEKDAY_LABELS[day];
                  return (
                    <div key={day} className="grid grid-cols-6 gap-1.5 items-center">
                      <span className="text-xs font-semibold text-foreground px-1">{label}</span>
                      {CYCLING_COLUMNS.map((col) => (
                        <input
                          key={col.field}
                          type="number"
                          aria-label={`${label} ${col.suffix}`}
                          min={0}
                          value={row[col.field]}
                          onChange={(e) => handleUpdateDayField(day, col.field, e.target.value)}
                          className={DAY_INPUT_CLS}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border/50 bg-surface-sub/40 overflow-hidden">
          <button
            type="button"
            aria-expanded={microsExpanded}
            onClick={() => setMicrosExpanded((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left hover:bg-surface-sub/70 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-[var(--macro-fiber)] shrink-0" aria-hidden="true" />
              <div>
                <span className="text-xs font-semibold text-foreground">Custom Micronutrient Targets</span>
                <span className="block text-[11px] text-muted-foreground">
                  12 Adult RDAs + 4 extended reference bounds
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-muted-foreground transition-transform duration-150 ${microsExpanded ? 'rotate-180 text-foreground' : ''}`}
              aria-hidden="true"
            />
          </button>

          {microsExpanded && (
            <div className="px-3.5 pb-3.5 pt-2.5 border-t border-border/40 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Core Vitamins &amp; Minerals (12 RDAs)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMicroTargets(buildDefaultMicroTargets());
                    triggerHaptic(8);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-card border border-border/50 hover:bg-surface-elevated text-[11px] font-medium text-foreground"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset to Adult RDA Defaults</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {Object.values(RDA_MICRONUTRIENT_METADATA).map((meta) =>
                  renderMicroInput(meta.key, meta.name, meta.unit, DEFAULT_RDA_MICROS[meta.key] ?? 0)
                )}
              </div>

              <div className="pt-2 border-t border-border/40 space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Extended Nutrient Reference Bounds
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {EXTENDED_BOUND_KEYS.map((key) => {
                    const meta = EXTENDED_NUTRIENT_METADATA[key];
                    return renderMicroInput(key, meta.name, meta.unit, DEFAULT_EXTENDED_TARGETS[key] ?? 0);
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="tactile-press w-full h-11 px-4 rounded-full bg-foreground text-background font-semibold text-sm hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-xs"
        >
          {savedSuccess ? (
            <span className="animate-check-pop inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[var(--macro-carbs)]" aria-hidden="true" />
              <span>Goals &amp; Preferences Saved!</span>
            </span>
          ) : (
            <span>Save Nutrition Goals &amp; Preferences</span>
          )}
        </button>
      </form>
    </section>
  );
}
