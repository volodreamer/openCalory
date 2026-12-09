'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { useLogUiStore, type LogDisplayPrefs } from '@/stores/log-ui-store';
import { triggerHaptic } from '@/lib/motion';

const hourName = (h: number) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);

function Radio({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden="true" className={`w-[1.875rem] h-[1.875rem] rounded-full flex items-center justify-center shrink-0 ${checked ? 'bg-white' : 'border-[3px] border-[#555]'}`}>
      {checked && <span className="w-2.5 h-2.5 rounded-full bg-black" />}
    </span>
  );
}

function OptionRow({ title, subtitle, checked, onSelect }: { title: string; subtitle: string; checked: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={() => { triggerHaptic(6); onSelect(); }}
      className="w-full flex items-center gap-4 px-5 py-4 text-left"
    >
      <span className="flex-1 min-w-0">
        <span className="block text-[1.1875rem] text-foreground">{title}</span>
        <span className="block text-[1rem] text-muted-foreground leading-snug mt-0.5">{subtitle}</span>
      </span>
      <Radio checked={checked} />
    </button>
  );
}

/** A setting row with an Edit button that opens its choices inline. */
function EditRow({ title, value, children }: { title: string; value: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-4 px-5 py-4">
        <div className="flex-1 min-w-0">
          <div className="text-[1.1875rem] text-foreground">{title}</div>
          <div className="text-[1rem] text-muted-foreground">{value}</div>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`Edit ${title}`}
          onClick={() => { triggerHaptic(6); setOpen((o) => !o); }}
          className={`touch-target px-5 py-2.5 rounded-full text-[1.0625rem] shrink-0 ${open ? 'bg-white text-black' : 'bg-[#333] text-foreground'}`}
        >
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && <div className="px-5 pb-4 -mt-1">{children}</div>}
    </div>
  );
}

function Choices<T extends string | boolean>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => { triggerHaptic(6); onChange(o.value); }}
          className={`px-4 py-2 rounded-full text-[0.9375rem] ${o.value === value ? 'bg-white text-black font-medium' : 'bg-[#333] text-foreground'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function HourSelect({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (h: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-[1rem] text-foreground">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="bg-[#333] text-foreground rounded-full px-4 py-2 text-[1rem]"
      >
        {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((h) => (
          <option key={h} value={h}>{hourName(h)}</option>
        ))}
      </select>
    </label>
  );
}

const showHide = [
  { value: true, label: 'Show' },
  { value: false, label: 'Hide' },
];

export default function FoodLogSettingsPage() {
  const prefs = useLogUiStore((s) => s.prefs);
  const setPref = useLogUiStore((s) => s.setPref);
  const set = <K extends keyof LogDisplayPrefs>(k: K) => (v: LogDisplayPrefs[K]) => setPref(k, v);

  return (
    <AppShell>
      <div className="pb-10">
        <header data-ptr-pin className="mf-hero-band relative flex items-center justify-center h-16 px-4 pt-[env(safe-area-inset-top)] box-content">
          <Link href="/log" aria-label="Back to Food Log" className="absolute left-2 top-1/2 -translate-y-1/2 mt-[calc(env(safe-area-inset-top)/2)] p-2.5 text-foreground">
            <ChevronLeft className="w-7 h-7" aria-hidden="true" />
          </Link>
          <h1 className="text-[1.375rem] font-medium text-foreground">Food Log</h1>
        </header>

        <div className="px-4 sm:px-6 space-y-8 pt-6 max-w-2xl mx-auto">
          <section aria-labelledby="nutrient-reporting" className="space-y-3">
            <h2 id="nutrient-reporting" className="mf-section-title text-foreground px-0.5">Nutrient Reporting</h2>
            <div role="radiogroup" aria-labelledby="nutrient-reporting" className="mf-card divide-y divide-[#333] overflow-hidden">
              <OptionRow
                title="No Overages"
                subtitle="No negative numbers will be used if you exceed a nutrient target"
                checked={prefs.overages === 'hide'}
                onSelect={() => setPref('overages', 'hide')}
              />
              <OptionRow
                title="Show Overages"
                subtitle="Negative numbers will be used in nutrient remaining views if you exceed your target"
                checked={prefs.overages === 'show'}
                onSelect={() => setPref('overages', 'show')}
              />
            </div>
          </section>

          <section aria-labelledby="timeline-options" className="space-y-3">
            <h2 id="timeline-options" className="mf-section-title text-foreground px-0.5">Timeline Options</h2>
            <div className="mf-card divide-y divide-[#333] overflow-hidden">
              <EditRow title="Hour Range" value={`${hourName(prefs.hourStart)} - ${hourName(prefs.hourEnd)}`}>
                <div className="space-y-2.5">
                  <HourSelect label="Starts at" value={prefs.hourStart} min={0} max={prefs.hourEnd} onChange={set('hourStart')} />
                  <HourSelect label="Ends at" value={prefs.hourEnd} min={prefs.hourStart} max={23} onChange={set('hourEnd')} />
                  <p className="text-xs text-muted-foreground">Hours with food outside this range are still shown.</p>
                </div>
              </EditRow>
              <EditRow title="Add Foods to Hour" value={prefs.showAddButtons ? 'Plus icon next to each hour' : 'Hidden'}>
                <Choices
                  value={prefs.showAddButtons}
                  onChange={set('showAddButtons')}
                  options={[{ value: true, label: 'Plus icon next to each hour' }, { value: false, label: 'Hidden' }]}
                />
              </EditRow>
              <EditRow title="Food Timestamps" value={prefs.showTimestamps ? 'Show timestamps' : 'Hide timestamps'}>
                <Choices value={prefs.showTimestamps} onChange={set('showTimestamps')} options={showHide} />
              </EditRow>
              <EditRow title="Hourly Macro Totals" value={prefs.showHourlyTotals ? 'Show' : 'Hide'}>
                <Choices value={prefs.showHourlyTotals} onChange={set('showHourlyTotals')} options={showHide} />
              </EditRow>
              <EditRow title="Calendar Week Banner" value={prefs.showWeekBanner ? 'Show' : 'Hide'}>
                <Choices value={prefs.showWeekBanner} onChange={set('showWeekBanner')} options={showHide} />
              </EditRow>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
