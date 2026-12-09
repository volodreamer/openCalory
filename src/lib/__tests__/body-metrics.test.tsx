import React from 'react';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/opencalory-db';
import {
  bodyMetricId,
  extractBodyFatFromNote,
  formatMetricValue,
  fromDisplayValue,
  getBodyMetricDef,
  migrateBodyFatFromWeightNotes,
  saveBodyMetric,
  validateMetricInput,
} from '@/lib/body-metrics';
import { resetServerDbForTests, syncCentralTables, getAllCentralTables } from '@/lib/db/server-db';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';
import { WeighInDrawer } from '@/components/weight/weigh-in-drawer';
import { BodyMetricSheet } from '@/components/body/body-metric-sheet';
import { useLoggerStore } from '@/stores/logger-store';
import type { BodyMetricEntry, WeightLogEntry } from '@/types/nutrition';

const weight = (date: string, note?: string): WeightLogEntry => ({
  id: `mf-weight-${date}`, date, weightKg: 90, source: 'manual',
  recordedAt: `${date}T08:00:00+03:00`, createdAt: 1, updatedAt: 1, ...(note ? { note } : {}),
});
const metric = (kind: string, date: string, value: number, updatedAt = 10): BodyMetricEntry => ({
  id: bodyMetricId(kind, date), date, kind, value, createdAt: 1, updatedAt,
});

describe('body metrics helpers', () => {
  it('reads body fat from MacroFactor import notes and weigh-in form notes', () => {
    expect(extractBodyFatFromNote('Body fat 23.3% (MacroFactor)')).toEqual({ bodyFat: 23.3, rest: 'Imported from MacroFactor' });
    expect(extractBodyFatFromNote('Morning (BF: 18.5%)')).toEqual({ bodyFat: 18.5, rest: 'Morning' });
    expect(extractBodyFatFromNote('BF: 20%')).toEqual({ bodyFat: 20, rest: '' });
    expect(extractBodyFatFromNote('Imported from MacroFactor')).toBeNull();
    expect(extractBodyFatFromNote(undefined)).toBeNull();
  });

  it('converts inches to stored centimetres and validates ranges', () => {
    const waist = getBodyMetricDef('waist')!;
    expect(fromDisplayValue(waist, 10, 'in')).toBeCloseTo(25.4);
    expect(formatMetricValue(waist, 81.28, 'in')).toBe('32');
    expect(validateMetricInput(waist, '80', 'cm')).toBeNull();
    expect(validateMetricInput(waist, '5', 'cm')).toMatch(/between/);
    expect(validateMetricInput(getBodyMetricDef('bodyFat')!, 'abc', 'cm')).toMatch(/greater than 0/);
  });
});

describe('body metrics storage', () => {
  beforeEach(async () => {
    await db.bodyMetrics.clear();
    await db.weightLogs.clear();
    useLoggerStore.setState({ activeDate: '2026-11-20', activeSheet: null, undoToast: null });
  });

  it('moves body fat out of weigh-in notes once, keeping existing entries', async () => {
    await db.weightLogs.bulkPut([
      weight('2026-05-19', 'Body fat 23.3% (MacroFactor)'),
      weight('2026-05-20', 'Body fat 23.1% (MacroFactor)'),
      weight('2026-05-21', 'Imported from MacroFactor'),
    ]);
    await db.bodyMetrics.put(metric('bodyFat', '2026-05-20', 22));

    expect(await migrateBodyFatFromWeightNotes()).toBe(1);
    expect((await db.bodyMetrics.get(bodyMetricId('bodyFat', '2026-05-19')))?.value).toBe(23.3);
    expect((await db.bodyMetrics.get(bodyMetricId('bodyFat', '2026-05-20')))?.value).toBe(22);
    expect((await db.weightLogs.get('mf-weight-2026-05-19'))?.note).toBe('Imported from MacroFactor');
    expect(await migrateBodyFatFromWeightNotes()).toBe(0);
  });

  it('keeps one value per metric per day', async () => {
    await saveBodyMetric('waist', '2026-11-20', 82, 100);
    const second = await saveBodyMetric('waist', '2026-11-20', 81, 200);
    expect(await db.bodyMetrics.count()).toBe(1);
    expect(second).toMatchObject({ value: 81, createdAt: 100, updatedAt: 200 });
  });

  it('weigh-in form saves body fat as its own entry, not in the note', async () => {
    render(<WeighInDrawer open defaultDate="2026-11-20" onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText(/^weight/i), { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText(/body fat/i), { target: { value: '21.4' } });
    fireEvent.click(screen.getByRole('button', { name: /save|log/i }));
    await waitFor(async () => expect((await db.bodyMetrics.get(bodyMetricId('bodyFat', '2026-11-20')))?.value).toBe(21.4));
    const [w] = await db.weightLogs.toArray();
    expect(w.note).toBeUndefined();
  });

  it('body metric sheet logs a chosen measurement', async () => {
    let closed = false;
    render(<BodyMetricSheet open lengthUnit="cm" onClose={() => { closed = true; }} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Waist' }));
    fireEvent.change(screen.getByLabelText('Waist (cm)'), { target: { value: '84.5' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(closed).toBe(true));
    expect((await db.bodyMetrics.get(bodyMetricId('waist', '2026-11-18')))?.value).toBe(84.5);
  });

  it('backs up and restores body metrics', async () => {
    await db.bodyMetrics.put(metric('hips', '2026-11-01', 100));
    const json = await exportBackupJson();
    await db.bodyMetrics.clear();
    const res = await importBackupJson(json, 'merge');
    expect(res.importedCounts.bodyMetrics).toBe(1);
    expect(await db.bodyMetrics.count()).toBe(1);
  });
});

describe('body metrics on the server', () => {
  beforeEach(() => { resetServerDbForTests(); });
  afterEach(() => { resetServerDbForTests(); });

  it('merges by newest update and never drops rows', async () => {
    await syncCentralTables({ bodyMetrics: [metric('waist', '2026-11-01', 85, 50)] }, 'merge');
    await syncCentralTables({ bodyMetrics: [metric('waist', '2026-11-01', 90, 10), metric('hips', '2026-11-01', 100)] }, 'merge');
    const { tables, counts } = await getAllCentralTables();
    expect(counts.bodyMetrics).toBe(2);
    expect(tables.bodyMetrics.find((m) => m.kind === 'waist')?.value).toBe(85);
  });

  it('a replace from an older app without body metrics leaves them in place', async () => {
    await syncCentralTables({ bodyMetrics: [metric('waist', '2026-11-01', 85)] }, 'merge');
    await syncCentralTables({ foodLogs: [], weightLogs: [] }, 'replace');
    expect((await getAllCentralTables()).counts.bodyMetrics).toBe(1);
    await syncCentralTables({ bodyMetrics: [] }, 'replace');
    expect((await getAllCentralTables()).counts.bodyMetrics).toBe(0);
  });
});
