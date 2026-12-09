import { db } from '@/lib/db/opencalory-db';
import type { BodyMetricEntry, WeightLogEntry } from '@/types/nutrition';

export type BodyMetricUnit = 'percent' | 'length';

export interface BodyMetricDef {
  kind: string;
  label: string;
  unit: BodyMetricUnit;
  /** Sensible bounds in stored units (% or cm). */
  min: number;
  max: number;
}

/** Body fat first, then tape measurements in the order MacroFactor lists them. */
export const BODY_METRICS: BodyMetricDef[] = [
  { kind: 'bodyFat', label: 'Body Fat', unit: 'percent', min: 1, max: 75 },
  { kind: 'waist', label: 'Waist', unit: 'length', min: 30, max: 250 },
  { kind: 'hips', label: 'Hips', unit: 'length', min: 30, max: 250 },
  { kind: 'chest', label: 'Chest', unit: 'length', min: 30, max: 250 },
  { kind: 'neck', label: 'Neck', unit: 'length', min: 15, max: 80 },
  { kind: 'shoulders', label: 'Shoulders', unit: 'length', min: 50, max: 250 },
  { kind: 'leftArm', label: 'Left Arm', unit: 'length', min: 10, max: 80 },
  { kind: 'rightArm', label: 'Right Arm', unit: 'length', min: 10, max: 80 },
  { kind: 'leftThigh', label: 'Left Thigh', unit: 'length', min: 20, max: 120 },
  { kind: 'rightThigh', label: 'Right Thigh', unit: 'length', min: 20, max: 120 },
  { kind: 'leftCalf', label: 'Left Calf', unit: 'length', min: 15, max: 80 },
  { kind: 'rightCalf', label: 'Right Calf', unit: 'length', min: 15, max: 80 },
];

export const CM_PER_INCH = 2.54;

/** Chart colour: pink for body fat, teal for tape measurements. */
export const metricColor = (def: BodyMetricDef): string =>
  def.unit === 'percent' ? 'var(--mf-body-fat, #f472b6)' : 'var(--mf-measurement, #4fc3d9)';

export function getBodyMetricDef(kind: string): BodyMetricDef | undefined {
  return BODY_METRICS.find((m) => m.kind === kind);
}

/** One entry per metric per day, so logging twice on a day replaces the first value. */
export const bodyMetricId = (kind: string, date: string): string => `bm-${kind}-${date}`;

export type LengthUnit = 'cm' | 'in';

export function displayUnitFor(def: BodyMetricDef, lengthUnit: LengthUnit): string {
  return def.unit === 'percent' ? '%' : lengthUnit;
}

/** Stored value (% or cm) → the number shown to the user. */
export function toDisplayValue(def: BodyMetricDef, value: number, lengthUnit: LengthUnit): number {
  return def.unit === 'length' && lengthUnit === 'in' ? value / CM_PER_INCH : value;
}

/** Number typed by the user → stored value (% or cm). */
export function fromDisplayValue(def: BodyMetricDef, value: number, lengthUnit: LengthUnit): number {
  return def.unit === 'length' && lengthUnit === 'in' ? value * CM_PER_INCH : value;
}

export function formatMetricValue(def: BodyMetricDef, value: number, lengthUnit: LengthUnit): string {
  const shown = toDisplayValue(def, value, lengthUnit);
  return String(Number(shown.toFixed(1)));
}

/** Checks a typed value; returns an error message, or null when it is fine. */
export function validateMetricInput(def: BodyMetricDef, raw: string, lengthUnit: LengthUnit): string | null {
  const n = parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return `Enter a ${def.label.toLowerCase()} value greater than 0.`;
  const stored = fromDisplayValue(def, n, lengthUnit);
  if (stored < def.min || stored > def.max) {
    const lo = formatMetricValue(def, def.min, lengthUnit);
    const hi = formatMetricValue(def, def.max, lengthUnit);
    return `${def.label} should be between ${lo} and ${hi} ${displayUnitFor(def, lengthUnit)}.`;
  }
  return null;
}

export async function saveBodyMetric(kind: string, date: string, storedValue: number, now = Date.now()): Promise<BodyMetricEntry> {
  const id = bodyMetricId(kind, date);
  const existing = await db.bodyMetrics.get(id);
  const entry: BodyMetricEntry = {
    id,
    date,
    kind,
    value: Math.round(storedValue * 100) / 100,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await db.bodyMetrics.put(entry);
  return entry;
}

/**
 * Body fat used to be kept inside weigh-in notes: "Body fat 23.3% (MacroFactor)" from the
 * MacroFactor import, or "BF: 23.3%" from the weigh-in form. Returns the value and the note
 * with that part removed.
 */
export function extractBodyFatFromNote(note: string | undefined): { bodyFat: number; rest: string } | null {
  if (!note) return null;
  const patterns = [
    /\s*\(?\bBF:\s*([\d.]+)\s*%\)?/i,
    /\s*\bBody fat\s+([\d.]+)\s*%\s*(\(MacroFactor\))?/i,
  ];
  for (const re of patterns) {
    const m = re.exec(note);
    if (!m) continue;
    const bodyFat = parseFloat(m[1]);
    if (!Number.isFinite(bodyFat) || bodyFat <= 0 || bodyFat >= 100) return null;
    let rest = (note.slice(0, m.index) + note.slice(m.index + m[0].length)).trim();
    if (m[2]) rest = rest ? rest : 'Imported from MacroFactor';
    return { bodyFat, rest };
  }
  return null;
}

/**
 * Moves body fat values out of weigh-in notes into their own Body Fat entries.
 * Safe to run on every start: a weigh-in is only touched while its note still holds a value.
 * An existing Body Fat entry for that day is kept as it is.
 */
export async function migrateBodyFatFromWeightNotes(): Promise<number> {
  const weights: WeightLogEntry[] = await db.weightLogs.toArray();
  const candidates = weights
    .map((w) => ({ w, parsed: extractBodyFatFromNote(w.note) }))
    .filter((c): c is { w: WeightLogEntry; parsed: { bodyFat: number; rest: string } } => c.parsed !== null);
  if (candidates.length === 0) return 0;

  const now = Date.now();
  const ids = candidates.map((c) => bodyMetricId('bodyFat', c.w.date));
  const existing = await db.bodyMetrics.bulkGet(ids);
  const newMetrics: BodyMetricEntry[] = [];
  candidates.forEach((c, i) => {
    if (existing[i]) return;
    if (newMetrics.some((m) => m.id === ids[i])) return;
    newMetrics.push({ id: ids[i], date: c.w.date, kind: 'bodyFat', value: c.parsed.bodyFat, createdAt: c.w.createdAt, updatedAt: now });
  });
  const updatedWeights: WeightLogEntry[] = candidates.map(({ w, parsed }) => {
    const next: WeightLogEntry = { ...w, updatedAt: now };
    if (parsed.rest) next.note = parsed.rest;
    else delete next.note;
    return next;
  });

  await db.transaction('rw', db.bodyMetrics, db.weightLogs, async () => {
    if (newMetrics.length) await db.bodyMetrics.bulkPut(newMetrics);
    await db.weightLogs.bulkPut(updatedWeights);
  });
  return newMetrics.length;
}

let migrationPromise: Promise<number> | null = null;
/** Runs the note migration once per page load. */
export function runBodyFatMigrationOnce(): Promise<number> {
  if (!migrationPromise) {
    migrationPromise = migrateBodyFatFromWeightNotes().catch((err) => {
      migrationPromise = null;
      console.error('Body fat migration failed:', err);
      return 0;
    });
  }
  return migrationPromise;
}
