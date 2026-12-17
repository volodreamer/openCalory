'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, X } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { triggerHaptic } from '@/lib/motion';
import { useInsightsData } from '@/components/insights/insights-shared';
import { applyWeeklyCheckInToGoals, buildWeeklyCheckInProposal } from '@/lib/nutrition/adaptive-tdee';
import { applyDayReview, buildCheckInReview } from '@/lib/nutrition/check-in';
import { kgToLb } from '@/lib/nutrition/unit-conversion';
import type { UserGoals } from '@/types/nutrition';

const nowStamp = () => Date.now();
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DOW[dt.getDay()]}, ${MON[dt.getMonth()]} ${dt.getDate()}`;
};
const kcal = (n: number) => `${Math.round(n).toLocaleString('en-US')} kcal`;

type StepKey = 'break' | 'partial' | 'program';
const STEPS: Array<{ key: StepKey; title: string; blurb: string }> = [
  {
    key: 'break',
    title: 'Logging Break',
    blurb: 'You had days with nothing logged. See how OpenFactor treats them so your expenditure estimate stays honest.',
  },
  {
    key: 'partial',
    title: 'Partly Logged Days',
    blurb: 'Some days came in low. Tell OpenFactor which ones were complete and which were only partly logged.',
  },
  {
    key: 'program',
    title: 'New Targets',
    blurb: 'Review your updated expenditure and decide whether to take the new calorie and macro targets.',
  },
];

export default function CheckInPage() {
  return <CheckInContent />;
}

function CheckInContent() {
  const router = useRouter();
  const { loaded, goals, adaptive, unit, nowMs } = useInsightsData();
  const foodLogs = useFoodLogs();
  const review = useMemo(
    () => (loaded && foodLogs ? buildCheckInReview(goals, foodLogs, nowMs) : null),
    [loaded, goals, foodLogs, nowMs],
  );
  const proposal = useMemo(() => (loaded ? buildWeeklyCheckInProposal(goals, adaptive, nowMs) : null), [loaded, goals, adaptive, nowMs]);

  const [done, setDone] = useState<Record<StepKey, boolean>>({ break: false, partial: false, program: false });
  const [open, setOpen] = useState<StepKey | null>(null);
  const [answers, setAnswers] = useState<Record<string, 'complete' | 'partial'>>({});
  const [busy, setBusy] = useState(false);

  if (!loaded || !review) return <div className="fixed inset-0 bg-[#121212]" />;

  // A stage with nothing to ask about is already done.
  const needed: Record<StepKey, boolean> = {
    break: review.breakDays.length > 0,
    partial: review.partialCandidates.length > 0,
    program: true,
  };
  const isDone = (k: StepKey) => done[k] || !needed[k];
  const active = STEPS.find((s) => !isDone(s.key)) ?? STEPS[STEPS.length - 1];

  const finish = (k: StepKey) => {
    triggerHaptic(10);
    setDone((d) => ({ ...d, [k]: true }));
    setOpen(null);
  };
  const close = () => router.push('/goal');

  const saveDays = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const before = await db.userGoals.get('active');
      if (before && Object.keys(answers).length) {
        await db.userGoals.put({ ...applyDayReview(before, answers), updatedAt: nowStamp() });
      }
      finish('partial');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (accept: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const before = await db.userGoals.get('active');
      if (before) {
        const now = nowStamp();
        const next: UserGoals = accept && proposal
          ? applyWeeklyCheckInToGoals(before, proposal, now)
          : { ...before, lastCheckInDismissedAt: now, updatedAt: now };
        await db.userGoals.put(next);
      }
      triggerHaptic(14);
      router.push('/goal');
    } finally {
      setBusy(false);
    }
  };

  if (open) {
    return (
      <StepScreen title={STEPS.find((s) => s.key === open)!.title} onBack={() => setOpen(null)}>
        {open === 'break' && (
          <BreakStep breakDays={review.breakDays} adaptive={adaptive} onDone={() => finish('break')} />
        )}
        {open === 'partial' && (
          <PartialStep
            days={review.partialCandidates}
            answers={answers}
            onAnswer={(date, a) => { triggerHaptic(6); setAnswers((x) => ({ ...x, [date]: a })); }}
            onSave={saveDays}
            busy={busy}
          />
        )}
        {open === 'program' && (
          <ProgramStep goals={goals} adaptive={adaptive} proposal={proposal} unit={unit} busy={busy} onDecide={decide} />
        )}
      </StepScreen>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-[#1f1f1f] flex flex-col overflow-y-auto" role="dialog" aria-label="Check-in">
      <div className="relative shrink-0 h-[36vh] min-h-[220px]">
        <CheckInArt />
        <button
          type="button"
          onClick={close}
          aria-label="Close check-in"
          className="absolute left-4 top-[calc(env(safe-area-inset-top)+16px)] w-[48px] h-[48px] rounded-full bg-white text-black flex items-center justify-center"
        >
          <X className="w-6 h-6" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 px-4 pt-7 pb-[calc(110px+env(safe-area-inset-bottom))]">
        <h1 className="mf-display text-[2.4rem] leading-none text-white uppercase">Check-in</h1>
        <ol className="mt-7">
          {STEPS.map((s, i) => {
            const stepDone = isDone(s.key);
            const current = s.key === active.key && !stepDone;
            return (
              <li key={s.key} className="relative flex gap-4 pb-7 last:pb-0">
                {i < STEPS.length - 1 && <span className="absolute left-[23px] top-[48px] bottom-0 w-[2px] bg-[#333]" aria-hidden="true" />}
                <span
                  className={`relative z-[1] w-[48px] h-[48px] shrink-0 rounded-full flex items-center justify-center text-[1.05rem] ${
                    stepDone ? 'bg-[var(--mf-weigh-in,#5cba85)] text-black' : current ? 'bg-white text-black' : 'bg-[#333] text-[#bbb]'
                  }`}
                  aria-hidden="true"
                >
                  {stepDone ? <Check className="w-5 h-5" /> : i + 1}
                </span>
                <div className="min-w-0 flex-1 pt-[11px]">
                  <p className={`text-[1.05rem] ${current ? 'text-white font-medium' : stepDone ? 'text-white' : 'text-[#9a9a9a]'}`}>
                    {s.title}
                    {stepDone && !needed[s.key] && <span className="ml-2 text-[0.85rem] text-[#8a8a8a]">Nothing to review</span>}
                  </p>
                  {current && (
                    <>
                      <p className="mt-1 text-[0.95rem] leading-snug text-[#cfcfcf]">{s.blurb}</p>
                      {s.key !== 'program' && (
                        <button type="button" onClick={() => finish(s.key)} className="mt-3 h-11 px-5 rounded-full bg-[#333] text-white text-[0.95rem]">
                          Skip
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="fixed inset-x-0 bottom-0 px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] bg-gradient-to-t from-[#1f1f1f] via-[#1f1f1f] to-transparent">
        <button
          type="button"
          onClick={() => { triggerHaptic(8); setOpen(active.key); }}
          className="w-full h-[56px] rounded-[10px] bg-white text-black text-[1.05rem] font-medium"
        >
          Open {active.title}
        </button>
      </div>
    </div>
  );
}

function useFoodLogs() {
  return useLiveQuery(() => db.foodLogs.toArray(), []);
}

function StepScreen({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] bg-[#121212] flex flex-col" role="dialog" aria-label={title}>
      <div className="shrink-0 flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+16px)] pb-3">
        <button type="button" onClick={onBack} aria-label="Back to check-in" className="w-[48px] h-[48px] rounded-full bg-[#2a2a2a] text-white flex items-center justify-center">
          <X className="w-6 h-6" aria-hidden="true" />
        </button>
        <h2 className="mf-display text-[1.6rem] leading-none text-white">{title}</h2>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-[calc(110px+env(safe-area-inset-bottom))]">{children}</div>
    </div>
  );
}

function BottomButton({ children, onClick, disabled, secondary }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; secondary?: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] bg-gradient-to-t from-[#121212] via-[#121212] to-transparent flex flex-col gap-2">
      {secondary}
      <button type="button" onClick={onClick} disabled={disabled} className="w-full h-[56px] rounded-[10px] bg-white text-black text-[1.05rem] font-medium disabled:opacity-50">
        {children}
      </button>
    </div>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-[12px] bg-[#1f1f1f] p-4 ${className}`}>{children}</div>;
}

type Adaptive = ReturnType<typeof useInsightsData>['adaptive'];

function DataNeeds({ adaptive }: { adaptive: Adaptive }) {
  if (adaptive.status === 'ready') return null;
  const rows = [
    { label: 'Days with food logged', have: adaptive.loggedFoodDays, need: adaptive.requiredFoodDays },
    { label: 'Weigh-ins', have: adaptive.weighInDays, need: adaptive.requiredWeighInDays },
    { label: 'Days between first and last weigh-in', have: adaptive.spanDays, need: adaptive.requiredSpanDays },
  ];
  return (
    <Card className="mt-3">
      <p className="text-white text-[1rem] font-medium">What the estimate still needs</p>
      <p className="mt-1 text-[0.9rem] text-[#aaa]">Over the last 3 weeks:</p>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between text-[0.95rem]">
            <span className="text-[#ddd]">{r.label}</span>
            <span className={r.have >= r.need ? 'text-[var(--mf-weigh-in,#5cba85)]' : 'text-white'}>
              {Math.min(r.have, r.need)} / {r.need}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BreakStep({ breakDays, adaptive, onDone }: { breakDays: string[]; adaptive: Adaptive; onDone: () => void }) {
  const first = breakDays[0];
  const last = breakDays[breakDays.length - 1];
  return (
    <>
      <Card>
        <p className="text-[0.85rem] uppercase tracking-wide text-[#9a9a9a]">Your break</p>
        <p className="mt-1 text-white text-[1.15rem]">
          {first === last ? dayLabel(first) : `${dayLabel(first)} – ${dayLabel(last)}`}
        </p>
        <p className="text-[#aaa] text-[0.95rem]">{breakDays.length} {breakDays.length === 1 ? 'day' : 'days'} with nothing logged</p>
      </Card>
      <div className="mt-4 space-y-3 text-[0.98rem] leading-relaxed text-[#d6d6d6]">
        <p>Days with no food logged are simply left out of your expenditure estimate. A blank day doesn&apos;t mean you ate nothing, so counting it would make your expenditure look far lower than it is.</p>
        <p>Weigh-ins from those days still count. They keep your weight trend accurate, and the estimate is rebuilt from the days you did log.</p>
        <p>To get updates moving again, log your food fully for a few days and keep weighing in.</p>
      </div>
      <DataNeeds adaptive={adaptive} />
      <BottomButton onClick={onDone}>Got It</BottomButton>
    </>
  );
}

function PartialStep({ days, answers, onAnswer, onSave, busy }: {
  days: ReturnType<typeof buildCheckInReview>['partialCandidates'];
  answers: Record<string, 'complete' | 'partial'>;
  onAnswer: (date: string, a: 'complete' | 'partial') => void;
  onSave: () => void;
  busy: boolean;
}) {
  return (
    <>
      <p className="text-[0.98rem] leading-relaxed text-[#d6d6d6]">
        These days came in well under your target. Mark each one as <span className="text-white">Complete</span> if that&apos;s really all you ate, or <span className="text-white">Partial</span> if some food never got logged. Partial days are left out of your expenditure estimate.
      </p>
      <ul className="mt-4 space-y-2">
        {days.map((d) => {
          const a = answers[d.date] ?? d.status;
          return (
            <li key={d.date}>
              <Card className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-white text-[1rem]">{dayLabel(d.date)}</p>
                  <p className="text-[#9a9a9a] text-[0.9rem]">{kcal(d.kcal)} of {kcal(d.target)}</p>
                </div>
                <div role="radiogroup" aria-label={`${dayLabel(d.date)} was`} className="h-[40px] p-[4px] rounded-[10px] bg-[#333] flex shrink-0">
                  {(['complete', 'partial'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      role="radio"
                      aria-checked={a === opt}
                      onClick={() => onAnswer(d.date, opt)}
                      className={`px-3 rounded-[8px] text-[0.85rem] ${a === opt ? 'bg-white text-black' : 'text-white'}`}
                    >
                      {opt === 'complete' ? 'Complete' : 'Partial'}
                    </button>
                  ))}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      <BottomButton onClick={onSave} disabled={busy}>Save</BottomButton>
    </>
  );
}

function ProgramStep({ goals, adaptive, proposal, unit, busy, onDecide }: {
  goals: UserGoals; adaptive: Adaptive; proposal: ReturnType<typeof buildWeeklyCheckInProposal>; unit: 'kg' | 'lb';
  busy: boolean; onDecide: (accept: boolean) => void;
}) {
  if (!proposal) {
    return (
      <>
        <p className="text-[0.98rem] leading-relaxed text-[#d6d6d6]">
          There isn&apos;t enough recent data to update your expenditure yet, so your current targets stay as they are. Keep logging and weighing in, and next week&apos;s check-in can update them.
        </p>
        <Card className="mt-4">
          <p className="text-[#9a9a9a] text-[0.9rem]">Current daily target</p>
          <p className="text-white text-[1.4rem]">{kcal(goals.dailyCalories)}</p>
        </Card>
        <DataNeeds adaptive={adaptive} />
        <BottomButton onClick={() => onDecide(false)} disabled={busy}>Keep Current Targets</BottomButton>
      </>
    );
  }
  const rate = unit === 'lb' ? kgToLb(proposal.weeklyRateKg) : proposal.weeklyRateKg;
  const cur = { calories: proposal.currentBaselineCalories, proteinG: goals.proteinG, fatG: goals.fatG, carbsG: goals.carbsG };
  const next = proposal.proposedMacros;
  const delta = Math.round(proposal.deltaCalories);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Card>
          <p className="text-[#9a9a9a] text-[0.85rem]">Expenditure</p>
          <p className="text-white text-[1.3rem]">{kcal(proposal.observedTdee)}</p>
        </Card>
        <Card>
          <p className="text-[#9a9a9a] text-[0.85rem]">Weight trend</p>
          <p className="text-white text-[1.3rem]">{rate > 0 ? '+' : ''}{rate.toFixed(2)} {unit}/wk</p>
        </Card>
      </div>
      <Card className="mt-3">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-5 gap-y-2 text-[0.95rem]">
          <span />
          <span className="text-[#9a9a9a] text-right">Now</span>
          <span className="text-[#9a9a9a] text-right">New</span>
          {([
            ['Calories', cur.calories, next.calories, ' kcal'],
            ['Protein', cur.proteinG, next.proteinG, ' g'],
            ['Fat', cur.fatG, next.fatG, ' g'],
            ['Carbs', cur.carbsG, next.carbsG, ' g'],
          ] as const).map(([label, a, b, u]) => (
            <React.Fragment key={label}>
              <span className="text-[#ddd]">{label}</span>
              <span className="text-[#aaa] text-right tabular-nums">{Math.round(a)}{u}</span>
              <span className="text-white text-right tabular-nums">{Math.round(b)}{u}</span>
            </React.Fragment>
          ))}
        </div>
      </Card>
      <p className="mt-4 text-[0.95rem] leading-relaxed text-[#cfcfcf]">
        {delta === 0
          ? 'Your expenditure matches your plan, so your targets stay the same.'
          : `Based on what you ate and how your weight trend moved, your daily calories ${delta > 0 ? 'go up' : 'go down'} by ${Math.abs(delta)} kcal to keep you on pace for your goal.`}
        {proposal.preservesCycling ? ' Your day-by-day schedule shifts by the same amount.' : ''}
      </p>
      <BottomButton
        onClick={() => onDecide(true)}
        disabled={busy}
        secondary={
          <button type="button" onClick={() => onDecide(false)} disabled={busy} className="w-full h-[48px] rounded-[10px] bg-[#2a2a2a] text-white text-[1rem]">
            Keep Current Targets
          </button>
        }
      >
        Accept New Targets
      </BottomButton>
    </>
  );
}

/** Original OpenFactor artwork: a dawn over rolling hills, with a flag on the summit. */
function CheckInArt() {
  return (
    <svg className="absolute inset-0 w-full h-full" viewBox="0 0 360 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="ci-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b2a4a" />
          <stop offset="0.55" stopColor="#6c5a8e" />
          <stop offset="1" stopColor="#f0a36b" />
        </linearGradient>
        <radialGradient id="ci-sun" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff4d6" />
          <stop offset="1" stopColor="#ffd38a" />
        </radialGradient>
      </defs>
      <rect width="360" height="320" fill="url(#ci-sky)" />
      <circle cx="250" cy="215" r="58" fill="#ffcf8f" opacity="0.25" />
      <circle cx="250" cy="215" r="40" fill="url(#ci-sun)" />
      <g fill="#fff" opacity="0.8">
        <circle cx="40" cy="40" r="1.4" /><circle cx="95" cy="70" r="1" /><circle cx="150" cy="30" r="1.2" />
        <circle cx="300" cy="50" r="1.3" /><circle cx="330" cy="95" r="0.9" /><circle cx="210" cy="60" r="0.9" />
      </g>
      <path d="M0 230 C60 200 120 205 180 225 C240 245 300 225 360 205 L360 320 L0 320 Z" fill="#3f6f7a" />
      <path d="M0 260 C50 240 110 235 160 250 C215 268 285 262 360 240 L360 320 L0 320 Z" fill="#2f5763" />
      <path d="M0 290 C70 270 140 272 200 288 C260 303 310 296 360 282 L360 320 L0 320 Z" fill="#20404b" />
      <path d="M118 220 C150 240 175 262 196 300" stroke="#e8d7b8" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" fill="none" opacity="0.8" />
      <line x1="118" y1="222" x2="118" y2="186" stroke="#f5f5f5" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M119 187 L142 195 L119 204 Z" fill="#5cba85" />
    </svg>
  );
}
