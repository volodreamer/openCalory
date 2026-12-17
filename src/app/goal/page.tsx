'use client';

import { useLocale } from '@/lib/i18n/locale';

import { MfTitleBar, MF_TITLE_BUTTON_CLASS, MF_TITLE_CLASS } from '@/components/shell/mf-title-bar';
import React, { useState } from 'react';
import Link from 'next/link';
import { Activity, CalendarCheck, Check, CheckCircle2, Hourglass, MoreVertical, Pencil, Plus, RotateCcw, Scale, Target, TrendingUp } from 'lucide-react';
import { MfBottomSheet } from '@/components/log/mf-log-more-sheet';
import { db } from '@/lib/db/opencalory-db';
import { triggerHaptic } from '@/lib/motion';
import { AppShell } from '@/components/shell/app-shell';
import { MfRowLink, MfSectionHeader } from '@/components/dashboard/mf/mf-cards';
import { fmtSigned, useInsightsData } from '@/components/insights/insights-shared';
import { checkInCountdown, currentGoalAsHistory, previousGoal, reopenPreviousGoal, resolveExpenditure } from '@/lib/nutrition/goal-plan';
import { DEFAULT_CHECK_IN_WEEKDAY, toLocalIsoDate } from '@/lib/nutrition/adaptive-tdee';
import { kgToLb } from '@/lib/nutrition/unit-conversion';
import { syncReminderWeekday } from '@/lib/push/client';
import { WEEKDAY_KEYS } from '@/lib/nutrition/goals';
import type { DailyMacroTargets, GoalHistoryEntry, UserGoals } from '@/types/nutrition';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = (ms: number) => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
const longDay = (ms: number) => { const d = new Date(ms); return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
/** Save time, outside components so render stays pure. */
const nowStamp = () => Date.now();
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DIRECTION_TITLE = { lose: 'Weight Loss Goal', gain: 'Weight Gain Goal', maintain: 'Maintenance Goal' } as const;
const DIRECTION_WORD = { lose: 'Loss', gain: 'Gain', maintain: 'Maintain' } as const;

const pillBtn = 'inline-flex items-center gap-2 h-11 px-5 rounded-full bg-[#333] text-foreground text-[0.9375rem] font-medium whitespace-nowrap';

export default function StrategyPage() {
  return (
    <AppShell>
      <StrategyContent />
    </AppShell>
  );
}

function StrategyContent() {
  const { loaded, goals, adaptive, unit, nowMs, today } = useInsightsData();
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const checkInDay = goals.checkInWeekday ?? DEFAULT_CHECK_IN_WEEKDAY;
  const setCheckInDay = async (weekday: number) => {
    triggerHaptic(8);
    const before = await db.userGoals.get('active');
    if (before) await db.userGoals.put({ ...before, checkInWeekday: weekday, updatedAt: nowStamp() });
    setOptionsOpen(false);
    void syncReminderWeekday(weekday);
  };
  const toUnit = (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg);
  const countdown = checkInCountdown(goals, nowMs);

  // Goals set before history existed: start weight = trend on the day the goal was set.
  const trendOn = (ms: number) => {
    const iso = toLocalIsoDate(ms);
    const s = adaptive.weightSeries;
    let best: number | undefined;
    for (const p of s) { if (p.date <= iso) best = p.trendKg; else break; }
    return best ?? s[0]?.trendKg;
  };
  const history: GoalHistoryEntry[] = goals.goalHistory ?? currentGoalAsHistory(goals, goals.goalSetAt ? trendOn(goals.goalSetAt) : undefined);
  const current = history.find((h) => h.endedAt === undefined) ?? null;
  const previous = current ? previousGoal(history) : null;

  const reopen = async () => {
    const before = await db.userGoals.get('active');
    const currentKg = adaptive.latestTrendKg ?? before?.profile?.weightKg;
    if (!before || currentKg === undefined || currentKg === null) return;
    const next = reopenPreviousGoal(before, currentKg, resolveExpenditure(adaptive, before).kcal, today, nowStamp());
    if (next) {
      triggerHaptic(12);
      await db.userGoals.put(next);
    }
    setConfirmReopen(false);
  };

  return (
    <div className="pb-10">
      <div className="mf-hero-band px-4 sm:px-6 lg:px-8 pt-0 sm:pt-6 pb-6">
        <MfTitleBar
          title={<h1 className={MF_TITLE_CLASS}>Strategy</h1>}
          actions={
            <button
              type="button"
              onClick={() => { triggerHaptic(6); setOptionsOpen(true); }}
              aria-label="Strategy options"
              className={`${MF_TITLE_BUTTON_CLASS} bg-surface-sub text-foreground`}
            >
              <MoreVertical className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          }
        />
        <CheckInRing daysLeft={countdown.daysLeft} progress={countdown.progress} dayProgress={countdown.dayProgress} due={countdown.due} />
        <div className="flex items-center justify-center gap-8 mt-2">
          <Link href={current ? '/goal/edit' : '/goal/edit?new=1'} className="inline-flex items-center gap-2 text-[1.0625rem] text-foreground py-2">
            <Target className="w-6 h-6 text-[var(--mf-weigh-in,#5cba85)]" aria-hidden="true" /> Goal
          </Link>
          <Link href="/trends" className="inline-flex items-center gap-2 text-[1.0625rem] text-foreground py-2">
            <CalendarCheck className="w-6 h-6" aria-hidden="true" /> Check-In
          </Link>
        </div>
      </div>

      {loaded && (
        <div className="px-4 sm:px-6 space-y-8 pt-6 max-w-3xl mx-auto">
          <section aria-labelledby="in-progress" className="space-y-3">
            <MfSectionHeader id="in-progress" title="In Progress" />
            <ProgramCard goals={goals} />
            {current ? (
              <div className="mf-card overflow-hidden">
                <div className="p-5 pb-4">
                  <h2 className="text-[1.25rem] text-foreground">{DIRECTION_TITLE[current.direction]}</h2>
                  <div className="text-muted-foreground">{shortDay(current.startedAt)} – Now</div>
                  <div className="grid grid-cols-3 gap-2 mt-5">
                    <GoalStat value={toUnit(current.goalKg).toFixed(1)} unit={unit} label="Goal Weight" />
                    <GoalStat value={fmtSigned(toUnit(signedKgPerWeek(current)), 2)} unit={unit} label="Goal Rate" />
                    <GoalStat value={fmtSigned(signedPct(current), Number.isInteger(current.ratePct * 10) ? 1 : 2)} unit="%" label="Goal Rate" />
                  </div>
                </div>
                <div className="border-t border-[#333] px-5 py-4 flex gap-3 overflow-x-auto [scrollbar-width:none]">
                  <Link href="/goal/edit?new=1" className={pillBtn}><Plus className="w-5 h-5" aria-hidden="true" /> New Goal</Link>
                  <Link href="/goal/edit" className={pillBtn}><Pencil className="w-4 h-4" aria-hidden="true" /> Edit Goal</Link>
                  {previous && (
                    <button type="button" onClick={() => setConfirmReopen(true)} className={pillBtn}>
                      <RotateCcw className="w-4 h-4" aria-hidden="true" /> Reopen Previous
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mf-card p-5 space-y-3">
                <h2 className="text-[1.25rem] text-foreground">No goal yet</h2>
                <p className="text-sm text-muted-foreground">Set a goal weight and pace, and your calorie targets will follow it.</p>
                <Link href="/goal/edit?new=1" className={pillBtn}><Plus className="w-5 h-5" aria-hidden="true" /> New Goal</Link>
              </div>
            )}
          </section>

          {history.length > 0 && (
            <section aria-labelledby="goal-history" className="space-y-3">
              <MfSectionHeader id="goal-history" title="Goal History" />
              {[...history].reverse().map((h) => (
                <div key={h.startedAt} className="mf-card px-5 py-4 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-muted-foreground">{longDay(h.startedAt)} – {h.endedAt !== undefined ? longDay(h.endedAt) : 'Now'}</div>
                    <div className="text-[1.25rem] text-foreground mt-0.5">
                      {toUnit(h.startKg).toFixed(1)} {unit}
                      {h.endKg !== undefined && <><span className="text-muted-foreground text-base mx-2">to</span>{toUnit(h.endKg).toFixed(1)} {unit}</>}
                    </div>
                  </div>
                  <span className="text-muted-foreground">{DIRECTION_WORD[h.direction]}</span>
                  {h.endedAt === undefined
                    ? <Hourglass className="w-6 h-6 text-foreground" aria-label="In progress" />
                    : <CheckCircle2 className="w-6 h-6 text-foreground" aria-label="Finished" />}
                </div>
              ))}
            </section>
          )}

          <MfBottomSheet open={optionsOpen} title="Check-In Day" onClose={() => setOptionsOpen(false)} testId="check-in-day-sheet">
            <div className="px-5 pt-1 pb-6">
              <p className="text-sm text-muted-foreground pb-3">Your weekly check-in opens on this day and stays open until you do it.</p>
              <div role="radiogroup" aria-label="Check-in day" className="divide-y divide-[#333]">
                {[1, 2, 3, 4, 5, 6, 0].map((wd) => ({ name: WEEKDAY_NAMES[wd], wd })).map(({ name, wd }) => (
                  <button
                    key={name}
                    type="button"
                    role="radio"
                    aria-checked={wd === checkInDay}
                    onClick={() => void setCheckInDay(wd)}
                    className="w-full flex items-center justify-between py-3.5 text-[1.0625rem] text-foreground"
                  >
                    {name}
                    {wd === checkInDay && <Check className="w-5 h-5" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </div>
          </MfBottomSheet>

          <MfBottomSheet open={confirmReopen} title="Delete Goal & Reopen Previous" onClose={() => setConfirmReopen(false)} testId="reopen-goal-sheet">
            <div className="px-5 pt-2 pb-6 space-y-5">
              <p className="text-[1.0625rem] text-foreground/90 leading-relaxed">
                This deletes your active goal and makes the goal you had before it current again
                {previous ? ` (${toUnit(previous.goalKg).toFixed(1)} ${unit})` : ''}, with targets to match. It can’t be undone. Continue?
              </p>
              <button type="button" onClick={() => void reopen()} className="w-full h-14 rounded-xl bg-white text-black text-[1.125rem] font-medium">Reopen Previous</button>
              <button type="button" onClick={() => setConfirmReopen(false)} className="w-full h-12 text-foreground text-[1.125rem]">Go Back</button>
            </div>
          </MfBottomSheet>

          <section aria-labelledby="strategy-insights" className="space-y-3">
            <MfSectionHeader id="strategy-insights" title="Insights" />
            <MfRowLink icon={Scale} label="Weight Trend" sublabel="Trend, rate and weigh-ins" href="/insights/weight" />
            <MfRowLink icon={Activity} label="Expenditure" sublabel="Calories burned, worked out from your data" href="/insights/expenditure" />
            <MfRowLink icon={TrendingUp} label="Trends & Check-ins" sublabel="Weekly check-ins and nutrition history" href="/trends" />
          </section>
        </div>
      )}
    </div>
  );
}

const signedKgPerWeek = (h: GoalHistoryEntry) => (h.direction === 'lose' ? -1 : h.direction === 'gain' ? 1 : 0) * (h.ratePct / 100) * h.startKg;
const signedPct = (h: GoalHistoryEntry) => (h.direction === 'lose' ? -1 : h.direction === 'gain' ? 1 : 0) * h.ratePct;

function GoalStat({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <div className="min-w-0">
      <div className="text-foreground text-[1.875rem] leading-tight whitespace-nowrap">
        {value}<span className="text-[1rem] text-muted-foreground ml-1">{unit}</span>
      </div>
      <div className="text-muted-foreground text-[0.9375rem]">{label}</div>
    </div>
  );
}

/** Countdown ring to the next weekly check-in: two thin concentric arcs on faint tracks. */
function CheckInRing({ daysLeft, progress, dayProgress, due }: { daysLeft: number; progress: number; dayProgress: number; due: boolean }) {
  const size = 196, stroke = 4;
  const outer = size / 2 - stroke, inner = outer - 11;
  const arc = (r: number, p: number) => {
    const c = 2 * Math.PI * r;
    return `${c * p} ${c}`;
  };
  const TRACK = '#2c2c2c';
  if (due) {
    return (
      <Link
        href="/checkin"
        onClick={() => triggerHaptic(10)}
        aria-label="Start check-in"
        className="relative mx-auto mt-8 mb-4 flex flex-col items-center justify-center rounded-full bg-white text-black active:scale-[0.97] transition-transform"
        style={{ width: size, height: size }}
      >
        <span className="mf-display text-[1.7rem] leading-none uppercase">Check-in</span>
        <span className="mt-2 text-[1rem] text-[#444]">Tap to start</span>
      </Link>
    );
  }
  return (
    <div className="relative mx-auto mt-8 mb-4" style={{ width: size, height: size }} role="img" aria-label={`${daysLeft} days until check-in`}>
      {/* Arcs start at 3 o'clock and run clockwise, as in MacroFactor. */}
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={outer} fill="none" stroke={TRACK} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={inner} fill="none" stroke={TRACK} strokeWidth={stroke} />
        {progress > 0.015 && (
          <circle cx={size / 2} cy={size / 2} r={outer} fill="none" stroke="var(--mf-weigh-in,#5cba85)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={arc(outer, progress)} />
        )}
        {dayProgress > 0.015 && (
          <circle cx={size / 2} cy={size / 2} r={inner} fill="none" stroke="#f5f5f5" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={arc(inner, dayProgress)} />
        )}
      </svg>
      {/* Day count sits on the exact centre; the caption hangs just below it. */}
      <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 text-center mf-display text-[1.875rem] leading-none text-foreground">
        {due ? 'Ready' : `${daysLeft} ${daysLeft === 1 ? 'Day' : 'Days'}`}
      </div>
      <div className="absolute left-0 right-0 top-1/2 mt-[1.05rem] text-center text-muted-foreground text-[1rem]">
        {due ? 'for check-in' : 'until check-in'}
      </div>
    </div>
  );
}

const DAY_LETTERS = { en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'], uk: ['П', 'В', 'С', 'Ч', 'П', 'С', 'Н'] };

/** The week's targets as stacked protein / fat / carb blocks, sized by calories. */
function ProgramCard({ goals }: { goals: UserGoals }) {
  const locale = useLocale();
  const daily: DailyMacroTargets = { calories: goals.dailyCalories, proteinG: goals.proteinG, carbsG: goals.carbsG, fatG: goals.fatG, fiberG: goals.fiberG };
  const cycling = !!goals.weeklyCyclingEnabled && !!goals.weeklySchedule;
  const days = WEEKDAY_KEYS.map((k) => (cycling ? goals.weeklySchedule?.[k] ?? daily : daily));
  const maxKcal = Math.max(...days.map((d) => d.proteinG * 4 + d.fatG * 9 + d.carbsG * 4), 1);
  const since = goals.lastCheckInAt ?? goals.goalSetAt ?? (goals.updatedAt || undefined);
  const STACK = 220;

  return (
    <div className="mf-card overflow-hidden">
      <div className="p-5 pb-3">
        <h2 className="text-[1.25rem] text-foreground">{goals.targetMode === 'custom' ? 'Manual Program' : 'Coached Program'}</h2>
        {since && <div className="text-muted-foreground">{shortDay(since)} – Now</div>}
        <div className="grid grid-cols-7 gap-1.5 mt-4" role="list" aria-label="Daily targets this week">
          {days.map((d, i) => {
            const kcal = d.proteinG * 4 + d.fatG * 9 + d.carbsG * 4;
            const h = (STACK * kcal) / maxKcal;
            const parts = [
              { g: d.proteinG, k: d.proteinG * 4, letter: 'P', bg: 'var(--macro-protein,#ff8059)' },
              { g: d.fatG, k: d.fatG * 9, letter: 'F', bg: 'var(--macro-fat,#ffcf67)' },
              { g: d.carbsG, k: d.carbsG * 4, letter: 'C', bg: 'var(--macro-carbs,#57bc82)' },
            ];
            return (
              <div key={WEEKDAY_KEYS[i]} role="listitem" aria-label={`${WEEKDAY_KEYS[i]}: ${d.calories} kcal, ${d.proteinG} g protein, ${d.fatG} g fat, ${d.carbsG} g carbs`} className="flex flex-col items-center gap-1 min-w-0">
                <span className="w-full text-center rounded-full bg-[var(--macro-calories,#649eff)] text-black text-[0.75rem] font-medium py-1 tabular-nums">{d.calories}</span>
                <div className="w-full flex flex-col justify-end gap-1" style={{ height: STACK }}>
                  {parts.map((p) => (
                    <div key={p.letter} className="w-full rounded-md flex items-center justify-center text-black text-[0.75rem] overflow-hidden" style={{ height: Math.max(22, (h * p.k) / (kcal || 1)), backgroundColor: p.bg }}>
                      {p.g} {p.letter}
                    </div>
                  ))}
                </div>
                <span translate="no" className="text-muted-foreground text-[1rem] mt-1">{DAY_LETTERS[locale][i]}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="border-t border-[#333] px-5 py-4 flex gap-3">
        <Link href="/settings" className={pillBtn}><Pencil className="w-4 h-4" aria-hidden="true" /> Edit Program</Link>
      </div>
    </div>
  );
}
