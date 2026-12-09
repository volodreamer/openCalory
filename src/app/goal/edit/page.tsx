'use client';

import React, { Suspense, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronsRight, X } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { GoalArt, GoalTypeIcon } from '@/components/goal/goal-art';
import { WeightRuler } from '@/components/goal/weight-ruler';
import { fmtInt, useInsightsData } from '@/components/insights/insights-shared';
import { db } from '@/lib/db/opencalory-db';
import {
  MIN_DAILY_CALORIES,
  applyGoalPlanToGoals,
  buildGoalPlan,
  currentGoalAsHistory,
  directionFor,
  rateLabel,
  resolveExpenditure,
  type GoalDirection,
} from '@/lib/nutrition/goal-plan';
import { toLocalIsoDate } from '@/lib/nutrition/adaptive-tdee';
import { kgToLb, lbToKg } from '@/lib/nutrition/unit-conversion';
import { useLoggerStore } from '@/stores/logger-store';
import { triggerHaptic } from '@/lib/motion';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m || 1) - 1]} ${d}, ${y}`;
};
const DIRECTION_TITLE: Record<GoalDirection, string> = { lose: 'Weight Loss', maintain: 'Maintenance', gain: 'Weight Gain' };
const RATE_LIMITS: Record<'lose' | 'gain', { min: number; max: number; standard: number }> = {
  lose: { min: 0.1, max: 1.25, standard: 0.5 },
  gain: { min: 0.05, max: 0.75, standard: 0.25 },
};

const noopSubscribe = () => () => {};
/** Full-screen layer on <body>, above the app's navigation bar (which lives in its own stacking context). */
function FullScreen({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(<div className="fixed inset-0 z-[60] bg-[#1f1f1f] flex flex-col">{children}</div>, document.body);
}

/** Save time, kept outside the component so render stays pure. */
const nowStamp = () => Date.now();

type Step = 'intro' | 'type' | 'params' | 'summary';

export default function GoalWizardPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <WizardGate />
      </Suspense>
    </AppShell>
  );
}

function WizardGate() {
  const data = useInsightsData();
  const wantsNew = useSearchParams().get('new') === '1';
  if (!data.loaded) return null;
  const hasGoal = data.goals.goalWeightKg !== undefined;
  return <GoalWizard data={data} mode={wantsNew || !hasGoal ? 'new' : 'edit'} />;
}

function GoalWizard({ data, mode }: { data: ReturnType<typeof useInsightsData>; mode: 'new' | 'edit' }) {
  const { today, adaptive, goals, unit, hasGoals } = data;
  const router = useRouter();
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);
  const toUnit = (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg);
  const fromUnit = (v: number) => (unit === 'lb' ? lbToKg(v) : v);
  const r1 = (v: number) => Math.round(v * 10) / 10;

  const currentKg = adaptive.latestTrendKg ?? goals.profile?.weightKg ?? null;
  const expenditure = resolveExpenditure(adaptive, goals);
  const savedDirection: GoalDirection | null = goals.goalWeightKg !== undefined && currentKg !== null ? directionFor(currentKg, goals.goalWeightKg) : null;

  const [step, setStep] = useState<Step>('intro');
  const [direction, setDirection] = useState<GoalDirection | null>(mode === 'edit' ? savedDirection : null);
  const [goalDisplay, setGoalDisplay] = useState<number>(() => {
    if (mode === 'edit' && goals.goalWeightKg !== undefined) return r1(toUnit(goals.goalWeightKg));
    return currentKg !== null ? r1(toUnit(currentKg)) : 0;
  });
  const [ratePct, setRatePct] = useState<number>(() => (mode === 'edit' && goals.goalRatePctPerWeek ? goals.goalRatePctPerWeek : 0.5));

  if (currentKg === null) {
    return (
      <Shell title={mode === 'new' ? 'Set New Goal' : 'Edit Goal'} onBack={() => router.push('/goal')} progress={0}>
        <p className="text-muted-foreground px-5 pt-6">Log a weigh-in first so the planner knows where you’re starting from.</p>
      </Shell>
    );
  }

  const currentDisplay = r1(toUnit(currentKg));
  const effectiveDirection: GoalDirection = direction ?? 'lose';
  const rateDir = effectiveDirection === 'gain' ? 'gain' : 'lose';
  const limits = RATE_LIMITS[rateDir];
  const goalKg = effectiveDirection === 'maintain' ? currentKg : fromUnit(goalDisplay);
  const plan = buildGoalPlan({ currentKg, goalKg, ratePct: effectiveDirection === 'maintain' ? 0 : ratePct, expenditure: expenditure.kcal, today });

  const chooseType = (d: GoalDirection) => {
    triggerHaptic(6);
    setDirection(d);
    if (d === 'maintain') return;
    const lim = RATE_LIMITS[d];
    setRatePct(lim.standard);
    const target = d === 'lose' ? currentDisplay * 0.95 : currentDisplay * 1.05;
    setGoalDisplay(r1(target));
  };

  // Ruler range: below current for loss, above for gain, both ways when editing.
  const rulerMin = effectiveDirection === 'gain' && mode === 'new' ? currentDisplay : Math.floor(currentDisplay * 0.6);
  const rulerMax = effectiveDirection === 'lose' && mode === 'new' ? Math.ceil(currentDisplay) : Math.ceil(currentDisplay * 1.4);

  const steps: Step[] = mode === 'new' ? ['type', 'params', 'summary'] : ['params', 'summary'];
  const progress = step === 'intro' ? 0 : (steps.indexOf(step) + 1) / steps.length;
  const back = () => {
    const i = steps.indexOf(step as Step);
    if (step === 'intro') router.push('/goal');
    else setStep(i <= 0 ? 'intro' : steps[i - 1]);
  };

  const save = async () => {
    if (!hasGoals) return;
    triggerHaptic(12);
    const before = await db.userGoals.get('active');
    if (!before) return;
    const setDay = before.goalSetAt !== undefined ? toLocalIsoDate(before.goalSetAt) : null;
    const legacyStart = setDay ? [...adaptive.weightSeries].reverse().find((p) => p.date <= setDay)?.trendKg : undefined;
    await db.userGoals.put(applyGoalPlanToGoals(before, plan, nowStamp(), { mode, legacyStartKg: legacyStart }));
    showUndoToast({
      message: `${mode === 'new' ? 'New goal' : 'Goal updated'}: ${fmtInt(plan.dailyCalories)} kcal a day`,
      onUndo: async () => { await db.userGoals.put(before); },
    });
    router.push('/goal');
  };

  if (step === 'intro') {
    return (
      <FullScreen>
        <div className="relative h-[42vh] min-h-[220px] shrink-0 overflow-hidden">
          <GoalArt variant={mode} />
          <Link href="/goal" aria-label="Close" className="absolute top-[calc(env(safe-area-inset-top)+16px)] left-4 w-14 h-14 rounded-full bg-white text-black flex items-center justify-center shadow">
            <X className="w-7 h-7" aria-hidden="true" />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pt-8">
          <h1 className="mf-display text-[2.25rem] leading-none text-foreground">{mode === 'new' ? 'New Goal' : 'Edit Goal'}</h1>
          <ol className="mt-7 relative">
            <span className="absolute left-[19px] top-10 h-[calc(100%-5rem)] w-px bg-[#444]" aria-hidden="true" />
            <li className="flex gap-4 items-start">
              <span className="w-10 h-10 shrink-0 rounded-full bg-white text-black flex items-center justify-center text-lg">1</span>
              <div className="pt-0.5">
                <div className="text-[1.0625rem] font-medium text-foreground">{mode === 'new' ? 'Set new goal' : 'Edit goal'}</div>
                <div className="text-muted-foreground">{mode === 'new' ? 'Choose goal weight and rate of change' : 'Change goal weight and rate of weight change'}</div>
              </div>
            </li>
            <li className="flex gap-4 items-center mt-8">
              <span className="w-10 h-10 shrink-0 rounded-full bg-[#333] text-muted-foreground flex items-center justify-center text-lg">2</span>
              <div className="text-[1.0625rem] text-muted-foreground">Set new targets</div>
            </li>
          </ol>
        </div>
        <Footer label={mode === 'new' ? 'Set New Goal' : 'Edit Goal Parameters'} onClick={() => setStep(steps[0])} />
      </FullScreen>
    );
  }

  const title = mode === 'new' ? 'Set New Goal' : 'Edit Goal';

  if (step === 'type') {
    const options: Array<{ d: GoalDirection; label: string }> = [
      { d: 'lose', label: 'Lose Weight' },
      { d: 'maintain', label: 'Maintain Weight' },
      { d: 'gain', label: 'Gain Weight' },
    ];
    return (
      <Shell title={title} onBack={back} progress={progress} footer={<Footer label="Next" disabled={!direction} onClick={() => setStep('params')} />}>
        <h2 className="text-[1.625rem] font-semibold text-foreground px-5 pt-6">What is your goal?</h2>
        <div role="radiogroup" aria-label="Goal type" className="px-5 pt-5 space-y-3">
          {options.map((o) => (
            <button
              key={o.d}
              type="button"
              role="radio"
              aria-checked={direction === o.d}
              onClick={() => chooseType(o.d)}
              className={`w-full flex items-center gap-4 rounded-2xl border-2 px-5 py-6 text-left ${direction === o.d ? 'border-white' : 'border-[#3a3a3a]'}`}
            >
              <span className="text-foreground"><GoalTypeIcon type={o.d} /></span>
              <span className="flex-1 text-[1.125rem] text-foreground">{o.label}</span>
              <span className={`w-7 h-7 rounded-full border-2 flex items-center justify-center ${direction === o.d ? 'border-white' : 'border-[#666]'}`}>
                {direction === o.d && <span className="w-3.5 h-3.5 rounded-full bg-white" />}
              </span>
            </button>
          ))}
        </div>
      </Shell>
    );
  }

  if (step === 'params') {
    return (
      <Shell title={title} onBack={back} progress={progress} footer={<Footer label="Next" onClick={() => setStep('summary')} />}>
        <div className="grid grid-cols-2 gap-3 px-5 pt-5">
          <div className="rounded-xl bg-[#1d3a2b] p-4">
            <div className="text-[1.25rem] font-semibold text-foreground">{fmtInt(plan.dailyCalories)} kcal</div>
            <div className="text-sm text-muted-foreground">initial daily budget</div>
          </div>
          <div className="rounded-xl bg-[#333] p-4">
            <div className="text-[1.25rem] font-semibold text-foreground">{plan.targetDate ? longDate(plan.targetDate) : 'Ongoing'}</div>
            <div className="text-sm text-muted-foreground">projected end date</div>
          </div>
        </div>

        {effectiveDirection === 'maintain' ? (
          <p className="px-5 pt-8 text-muted-foreground">
            You’ll aim to stay around <span className="text-foreground">{currentDisplay.toFixed(1)} {unit}</span>. Calories are set to what you burn,
            and weekly check-ins keep them there as your expenditure changes.
          </p>
        ) : (
          <>
            <h2 className="text-[1.5rem] font-semibold text-foreground px-5 pt-8 pb-4">What is your target weight?</h2>
            <WeightRuler
              value={goalDisplay}
              onChange={setGoalDisplay}
              min={rulerMin}
              max={rulerMax}
              anchor={currentDisplay}
              unit={unit}
            />
            {mode === 'edit' && direction !== null && directionFor(currentKg, goalKg) !== direction && (
              <p className="px-5 pt-3 text-sm text-[var(--macro-fat)]">
                This target turns the goal into {DIRECTION_TITLE[directionFor(currentKg, goalKg)].toLowerCase()}. Use New Goal if that’s what you want.
              </p>
            )}
            <h2 className="text-[1.5rem] font-semibold text-foreground px-5 pt-8">What is your target goal rate?</h2>
            <RateControls
              ratePct={ratePct}
              onChange={setRatePct}
              min={limits.min}
              max={limits.max}
              label={rateLabel(rateDir, ratePct)}
              bodyKg={currentKg}
              toUnit={toUnit}
              fromUnit={fromUnit}
              unit={unit}
              sign={rateDir === 'lose' ? '−' : '+'}
            />
            {plan.flooredAtMinimum && (
              <p className="px-5 pt-4 text-sm text-[var(--macro-fat)]">
                This pace would need under {fmtInt(MIN_DAILY_CALORIES)} kcal a day, so the budget stops at {fmtInt(MIN_DAILY_CALORIES)} and the goal will take longer. A slower pace is safer.
              </p>
            )}
          </>
        )}
      </Shell>
    );
  }

  // Summary
  const savedGoalKg = goals.goalWeightKg;
  const savedRate = goals.goalRatePctPerWeek;
  const openEntry = (goals.goalHistory ?? currentGoalAsHistory(goals)).find((h) => h.endedAt === undefined);
  const startShown = mode === 'edit' && openEntry ? toUnit(openEntry.startKg) : currentDisplay;
  const weightChanged = mode === 'edit' && savedGoalKg !== undefined && Math.abs(savedGoalKg - plan.goalKg) >= 0.05;
  const rateChanged = mode === 'edit' && savedRate !== undefined && Math.abs(savedRate - plan.ratePct) > 0.001;
  const signedRate = plan.direction === 'lose' ? -plan.ratePct : plan.ratePct;

  return (
    <Shell title={title} onBack={back} progress={1} footer={<Footer label="Done" onClick={() => void save()} disabled={!hasGoals} />}>
      <h2 className="text-[1.625rem] font-semibold text-foreground px-5 pt-6">{mode === 'new' ? 'Goal summary' : 'Edits to your goal'}</h2>
      <div className="px-5 pt-5 space-y-4 pb-6">
        <SummaryRow
          highlight
          label={DIRECTION_TITLE[plan.direction]}
          value={plan.direction === 'maintain'
            ? `${currentDisplay.toFixed(1)} ${unit}`
            : <span className="inline-flex items-center gap-2">{startShown.toFixed(1)} {unit} <ChevronsRight className="w-5 h-5" aria-label="to" /> {toUnit(plan.goalKg).toFixed(1)} {unit}</span>}
        >
          {mode === 'edit' ? (weightChanged ? `Changed from ${toUnit(savedGoalKg!).toFixed(1)} ${unit}` : 'No Change') : null}
        </SummaryRow>
        {plan.direction !== 'maintain' && (
          <SummaryRow label="Goal Rate" value={`${signedRate > 0 ? '+' : '−'}${Math.abs(signedRate)}% BW per week`}>
            {mode === 'edit'
              ? (rateChanged ? `Changed from ${plan.direction === 'lose' ? '−' : '+'}${savedRate}% BW per week` : 'No Change')
              : `Targets will keep adjusting so you ${plan.direction === 'lose' ? 'lose' : 'gain'} about ${plan.ratePct}% of your body weight a week. As your weight changes, so does the amount that is in ${unit}.`}
          </SummaryRow>
        )}
        <SummaryRow label="Initial Daily Budget" value={`${fmtInt(plan.dailyCalories)} kcal`}>
          This starting budget comes from what you burn now{expenditure.source === 'observed' ? '' : ' (estimated until there is enough data)'}.
          Expenditure shifts with your diet, activity and more, so each weekly check-in adjusts your targets to keep you on pace.
        </SummaryRow>
        {plan.targetDate && (
          <SummaryRow label="Estimated End Date" value={longDate(plan.targetDate)}>
            The best case: it assumes expenditure stays the same and you hit your targets every day. Real life is bumpier, so expect it to take a few weeks longer, and that’s fine.
          </SummaryRow>
        )}
      </div>
    </Shell>
  );
}

function Shell({ title, onBack, progress, footer, children }: { title: string; onBack: () => void; progress: number; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <FullScreen>
      <header className="shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="relative h-14 flex items-center justify-center">
          <button type="button" onClick={onBack} aria-label="Back" className="absolute left-2 p-2.5 text-foreground">
            <ChevronLeft className="w-7 h-7" aria-hidden="true" />
          </button>
          <h1 className="text-[1.25rem] font-medium text-foreground">{title}</h1>
        </div>
        <div className="mx-5 h-1 rounded-full bg-[#444] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <div className="h-full bg-white transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      </header>
      <div className="flex-1 overflow-y-auto">{children}</div>
      {footer}
    </FullScreen>
  );
}

function Footer({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <div className="shrink-0 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)] bg-[#1f1f1f]">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="w-full h-14 rounded-xl bg-white text-black text-[1.125rem] font-medium disabled:bg-[#333] disabled:text-[#777]"
      >
        {label}
      </button>
    </div>
  );
}

function SummaryRow({ label, value, highlight, children }: { label: string; value: React.ReactNode; highlight?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`rounded-xl overflow-hidden border-2 ${highlight ? 'border-[#1d3a2b]' : 'border-[#333]'}`}>
      <div className={`flex items-center justify-between gap-3 px-5 py-4 ${highlight ? 'bg-[#1d3a2b]' : 'bg-[#333]'}`}>
        <span className="text-[1.125rem] font-semibold text-foreground/90">{label}</span>
        <span className="text-[1.0625rem] text-foreground text-right">{value}</span>
      </div>
      {children && <div className="px-5 py-4 text-[0.9375rem] text-foreground/90 leading-relaxed">{children}</div>}
    </div>
  );
}

/** Pace slider with linked kg / % fields per week and per month (a month counted as 4 weeks). */
function RateControls({ ratePct, onChange, min, max, label, bodyKg, toUnit, fromUnit, unit, sign }: {
  ratePct: number;
  onChange: (pct: number) => void;
  min: number;
  max: number;
  label: string;
  bodyKg: number;
  toUnit: (kg: number) => number;
  fromUnit: (v: number) => number;
  unit: string;
  sign: string;
}) {
  const [editing, setEditing] = useState<{ field: string; text: string } | null>(null);
  const clamp = (p: number) => Math.min(max, Math.max(min, Math.round(p * 100) / 100));
  const kgWeek = (ratePct / 100) * bodyKg;
  const fields = useMemo(() => [
    { id: 'kgw', label: unit, value: toUnit(kgWeek), toPct: (v: number) => (fromUnit(v) / bodyKg) * 100, row: 'week' },
    { id: 'pw', label: '% BW', value: ratePct, toPct: (v: number) => v, row: 'week' },
    { id: 'kgm', label: unit, value: toUnit(kgWeek * 4), toPct: (v: number) => (fromUnit(v / 4) / bodyKg) * 100, row: 'month' },
    { id: 'pm', label: '% BW', value: ratePct * 4, toPct: (v: number) => v / 4, row: 'month' },
  ], [ratePct, kgWeek, bodyKg, toUnit, fromUnit, unit]);
  const show = (v: number) => String(Number(v.toFixed(2)));
  const pctOfTrack = (p: number) => ((p - min) / (max - min)) * 100;

  return (
    <div className="px-5 pt-4 space-y-5">
      <div className="flex justify-center">
        <span className="rounded-md bg-[#1d3a2b] px-4 py-2 text-[1rem] font-semibold text-foreground">{label}</span>
      </div>
      <div className="relative h-8 flex items-center">
        <div className="absolute left-0 right-0 h-[3px] rounded-full bg-[#444]" />
        <div className="absolute h-[3px] rounded-full bg-[#57bc82]/70" style={{ left: `${pctOfTrack(Math.max(min, sign === '−' ? 0.2 : 0.1))}%`, right: `${100 - pctOfTrack(Math.min(max, sign === '−' ? 0.75 : 0.4))}%` }} />
        <input
          type="range"
          aria-label="Goal rate, % of body weight per week"
          min={min}
          max={max}
          step={0.01}
          value={ratePct}
          onChange={(e) => { setEditing(null); onChange(clamp(parseFloat(e.target.value))); }}
          className="relative w-full appearance-none bg-transparent h-8 cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-8 [&::-webkit-slider-thumb]:h-8 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:w-8 [&::-moz-range-thumb]:h-8 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
        />
      </div>
      {(['week', 'month'] as const).map((row) => (
        <div key={row} className="grid grid-cols-[auto_1fr_1fr_auto] items-center gap-2.5">
          <span className="text-muted-foreground w-3 text-center">{sign}</span>
          {fields.filter((f) => f.row === row).map((f) => (
            <label key={f.id} className="flex items-center rounded-lg border border-[#444] px-3 h-12 focus-within:border-white">
              <input
                inputMode="decimal"
                aria-label={`${f.label} per ${row}`}
                value={editing?.field === f.id ? editing.text : show(f.value)}
                onChange={(e) => {
                  const text = e.target.value;
                  setEditing({ field: f.id, text });
                  const v = parseFloat(text.replace(',', '.'));
                  if (Number.isFinite(v) && v > 0) onChange(clamp(f.toPct(v)));
                }}
                onBlur={() => setEditing(null)}
                className="w-full min-w-0 bg-transparent text-foreground text-[1.0625rem] outline-none"
              />
              <span className="text-muted-foreground text-sm whitespace-nowrap">{f.label}</span>
            </label>
          ))}
          <span className="text-foreground/90 text-[0.9375rem] w-[5.5rem]">Per {row === 'week' ? 'Week' : 'Month'}</span>
        </div>
      ))}
    </div>
  );
}
