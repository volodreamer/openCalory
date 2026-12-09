'use client';

import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Loader2 } from 'lucide-react';
import {
  applyMacroFactorImport,
  buildMacroFactorFoodImport,
  buildMacroFactorWeightImport,
  type MacroFactorFoodImport,
  type MacroFactorImportResult,
  type MacroFactorWeightImport,
} from '@/lib/import/macrofactor';
import { triggerHaptic } from '@/lib/motion';

const readText = (file: File): Promise<string> =>
  typeof file.text === 'function'
    ? file.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = () => reject(r.error);
        r.readAsText(file);
      });

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function summarise(r: MacroFactorImportResult): string[] {
  const lines: string[] = [];
  if (r.entriesAdded) lines.push(`${plural(r.entriesAdded, 'new food entry', 'new food entries')} added`);
  if (r.entriesEnriched) lines.push(`${plural(r.entriesEnriched, 'entry', 'entries')} got the full nutrient list`);
  if (r.entriesUnchanged) lines.push(`${plural(r.entriesUnchanged, 'entry', 'entries')} already up to date`);
  if (r.entriesSkippedDeleted) lines.push(`${plural(r.entriesSkippedDeleted, 'entry', 'entries')} you deleted here left out`);
  if (r.foodsAdded || r.foodsEnriched) lines.push(`${plural(r.foodsAdded + r.foodsEnriched, 'saved food')} added or updated`);
  if (r.weighInsAdded) lines.push(`${plural(r.weighInsAdded, 'weigh-in')} added`);
  if (r.bodyFatAdded) lines.push(`${plural(r.bodyFatAdded, 'body fat reading')} added`);
  if (lines.length === 0) lines.push('Everything was already here, nothing changed.');
  return lines;
}

/** Settings card: load MacroFactor's food log and scale weight exports into the app. */
export function MacroFactorImportCard() {
  const foodInput = useRef<HTMLInputElement | null>(null);
  const weightInput = useRef<HTMLInputElement | null>(null);
  const [food, setFood] = useState<{ name: string; data: MacroFactorFoodImport } | null>(null);
  const [weight, setWeight] = useState<{ name: string; data: MacroFactorWeightImport } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string[] | null>(null);

  const pick = async (kind: 'food' | 'weight', file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      const text = await readText(file);
      if (kind === 'food') setFood({ name: file.name, data: await buildMacroFactorFoodImport(text) });
      else setWeight({ name: file.name, data: buildMacroFactorWeightImport(text) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.');
    }
  };

  const run = async () => {
    if (busy || (!food && !weight)) return;
    triggerHaptic(10);
    setBusy(true);
    setError(null);
    try {
      const res = await applyMacroFactorImport(food?.data ?? null, weight?.data ?? null);
      setResult(summarise(res));
      setFood(null);
      setWeight(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  const fileRow = (
    label: string,
    hint: string,
    picked: string | null,
    detail: string | null,
    ref: React.RefObject<HTMLInputElement | null>,
    kind: 'food' | 'weight',
  ) => (
    <div className="bg-surface-sub rounded-xl p-3 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground">{label}</div>
        <div className="text-xs text-muted-foreground truncate">{picked ? `${picked} · ${detail}` : hint}</div>
      </div>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className="touch-target shrink-0 inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-2 text-xs font-semibold text-foreground border border-border/60"
      >
        <FileUp className="w-3.5 h-3.5" aria-hidden="true" /> {picked ? 'Change' : 'Choose file'}
      </button>
      <input
        ref={ref}
        type="file"
        accept=".tsv,.txt,.csv,text/tab-separated-values,text/plain"
        className="hidden"
        aria-label={`${label} file`}
        onChange={(e) => { void pick(kind, e.target.files?.[0]); e.target.value = ''; }}
      />
    </div>
  );

  return (
    <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4" aria-labelledby="mf-import-heading">
      <div>
        <h2 id="mf-import-heading" className="text-base font-bold text-foreground tracking-tight">Import from MacroFactor</h2>
        <p className="text-xs text-muted-foreground">
          In MacroFactor, export your data, then choose the files here. Foods come in with every nutrient MacroFactor tracks.
          Importing again is safe: entries already here only gain missing nutrients and keep your edits.
        </p>
      </div>

      {fileRow('Food log', 'The export with Food Name and Calories columns', food?.name ?? null,
        food ? `${food.data.foodLogs.length.toLocaleString()} entries, ${food.data.nutrientColumns} nutrients` : null, foodInput, 'food')}
      {fileRow('Scale weight (optional)', 'Date, Weight and Fat Percent columns', weight?.name ?? null,
        weight ? `${weight.data.weights.length} weigh-ins, ${weight.data.bodyFat.length} body fat` : null, weightInput, 'weight')}

      {error && (
        <p role="alert" className="flex items-start gap-2 text-xs text-[var(--macro-protein)]">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
      {result && (
        <div role="status" className="flex items-start gap-2 text-xs text-foreground">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--macro-carbs)]" aria-hidden="true" />
          <ul className="space-y-0.5">{result.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => void run()}
        disabled={busy || (!food && !weight)}
        className="w-full h-11 rounded-full bg-foreground text-background text-sm font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-2"
      >
        {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        {busy ? 'Importing…' : 'Import'}
      </button>
    </section>
  );
}
