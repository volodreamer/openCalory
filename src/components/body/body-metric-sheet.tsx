'use client';

import React, { useState } from 'react';
import { MfBottomSheet } from '@/components/log/mf-log-more-sheet';
import {
  BODY_METRICS,
  bodyMetricId,
  displayUnitFor,
  formatMetricValue,
  fromDisplayValue,
  getBodyMetricDef,
  saveBodyMetric,
  validateMetricInput,
  type LengthUnit,
} from '@/lib/body-metrics';
import { db } from '@/lib/db/opencalory-db';
import { useLoggerStore } from '@/stores/logger-store';
import { triggerHaptic } from '@/lib/motion';

const todayIso = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface BodyMetricSheetProps {
  open: boolean;
  onClose: () => void;
  lengthUnit: LengthUnit;
  /** Fix the sheet to one metric; otherwise the user picks it. */
  kind?: string;
  /** Pre-fill for editing an existing day. */
  initialDate?: string;
  initialValue?: number;
}

/** Bottom sheet to log or edit one body measurement for a day. */
export function BodyMetricSheet(props: BodyMetricSheetProps) {
  // Remount the form each time the sheet opens so it starts fresh.
  return (
    <MfBottomSheet open={props.open} title={props.kind ? `Log ${getBodyMetricDef(props.kind)?.label ?? 'Body Metric'}` : 'Log Body Metric'} onClose={props.onClose} testId="body-metric-sheet">
      {props.open && <BodyMetricForm key={`${props.kind ?? ''}-${props.initialDate ?? ''}`} {...props} />}
    </MfBottomSheet>
  );
}

function BodyMetricForm({ onClose, lengthUnit, kind: fixedKind, initialDate, initialValue }: BodyMetricSheetProps) {
  const showUndoToast = useLoggerStore((s) => s.showUndoToast);
  const [kind, setKind] = useState(fixedKind ?? 'bodyFat');
  const def = getBodyMetricDef(kind) ?? BODY_METRICS[0];
  const [date, setDate] = useState(initialDate ?? todayIso());
  const [valueStr, setValueStr] = useState(initialValue !== undefined ? formatMetricValue(def, initialValue, lengthUnit) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const unitLabel = displayUnitFor(def, lengthUnit);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = validateMetricInput(def, valueStr, lengthUnit);
    if (problem) { setError(problem); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setError('Choose a date.'); return; }
    setSaving(true);
    try {
      const previous = await db.bodyMetrics.get(bodyMetricId(def.kind, date));
      const stored = fromDisplayValue(def, parseFloat(valueStr.replace(',', '.')), lengthUnit);
      const entry = await saveBodyMetric(def.kind, date, stored);
      triggerHaptic(10);
      showUndoToast({
        message: `Logged ${def.label.toLowerCase()} (${formatMetricValue(def, entry.value, lengthUnit)} ${unitLabel})`,
        onUndo: async () => {
          if (previous) await db.bodyMetrics.put(previous);
          else await db.bodyMetrics.delete(entry.id);
        },
      });
      onClose();
    } catch (err) {
      console.error('Failed to save body metric:', err);
      setError('Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="px-5 pt-4 pb-6 space-y-5 overflow-y-auto">
      {!fixedKind && (
        <div className="space-y-2">
          <div id="body-metric-kind-label" className="text-sm text-muted-foreground">Metric</div>
          <div role="radiogroup" aria-labelledby="body-metric-kind-label" className="flex flex-wrap gap-2">
            {BODY_METRICS.map((m) => (
              <button
                key={m.kind}
                type="button"
                role="radio"
                aria-checked={m.kind === kind}
                onClick={() => { triggerHaptic(6); setKind(m.kind); setError(null); }}
                className={`px-4 py-2 rounded-full text-[0.9375rem] ${m.kind === kind ? 'bg-white text-black font-medium' : 'bg-[#333] text-foreground'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-2">
          <span className="block text-sm text-muted-foreground">{def.label} ({unitLabel})</span>
          <input
            aria-label={`${def.label} (${unitLabel})`}
            inputMode="decimal"
            autoFocus
            value={valueStr}
            onChange={(e) => { setValueStr(e.target.value); setError(null); }}
            placeholder={def.unit === 'percent' ? '20.0' : lengthUnit === 'in' ? '32.0' : '80.0'}
            className="w-full h-14 rounded-2xl bg-[#333] px-4 text-[1.375rem] text-foreground outline-none focus:ring-2 focus:ring-white/60"
          />
        </label>
        <label className="block space-y-2">
          <span className="block text-sm text-muted-foreground">Date</span>
          <input
            aria-label="Date"
            type="date"
            value={date}
            max={todayIso()}
            onChange={(e) => { setDate(e.target.value); setError(null); }}
            className="w-full h-14 rounded-2xl bg-[#333] px-4 text-[1.0625rem] text-foreground outline-none focus:ring-2 focus:ring-white/60 [color-scheme:dark]"
          />
        </label>
      </div>

      {error && <p role="alert" className="text-sm text-[#ff8059]">{error}</p>}

      <button
        type="submit"
        disabled={saving}
        className="w-full h-14 rounded-full bg-white text-black text-[1.0625rem] font-semibold disabled:opacity-60"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
