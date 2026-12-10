'use client';

import React from 'react';
import type { DailySummary, MicroMetric } from '@/lib/nutrition/daily-summary';

/** Breakdown rows in MacroFactor's order and wording. 'macro' rows read the macro fields. */
type Row = { key: string; label: string; macro?: 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'net' };
const SECTIONS: Array<{ title: string; color: string; rows: Row[] }> = [
  { title: 'Carb Breakdown', color: 'var(--macro-carbs)', rows: [
    { key: 'carbs', label: 'Carbs', macro: 'carbs' }, { key: 'fiber', label: 'Fiber', macro: 'fiber' },
    { key: 'net', label: 'Net (Non-fiber)', macro: 'net' }, { key: 'starchG', label: 'Starch' },
    { key: 'sugarG', label: 'Sugars' }, { key: 'addedSugarG', label: 'Sugars Added' },
  ] },
  { title: 'Fat Breakdown', color: 'var(--macro-fat)', rows: [
    { key: 'fat', label: 'Fat', macro: 'fat' }, { key: 'monounsaturatedFatG', label: 'Monounsaturated' },
    { key: 'polyunsaturatedFatG', label: 'Polyunsaturated' }, { key: 'omega3G', label: 'Omega-3' },
    { key: 'omega3AlaG', label: 'Omega-3 ALA' }, { key: 'omega3DhaG', label: 'Omega-3 DHA' },
    { key: 'omega3EpaG', label: 'Omega-3 EPA' }, { key: 'omega6G', label: 'Omega-6' },
    { key: 'saturatedFatG', label: 'Saturated' }, { key: 'transFatG', label: 'Trans Fat' },
  ] },
  { title: 'Protein Breakdown', color: 'var(--macro-protein)', rows: [
    { key: 'protein', label: 'Protein', macro: 'protein' },
    ...['Cysteine', 'Histidine', 'Isoleucine', 'Leucine', 'Lysine', 'Methionine', 'Phenylalanine', 'Threonine', 'Tryptophan', 'Tyrosine', 'Valine']
      .map((n) => ({ key: `${n.toLowerCase()}G`, label: n })),
  ] },
  { title: 'Vitamins', color: '#8b7cf0', rows: [
    { key: 'vitaminB1Mg', label: 'B1, Thiamine' }, { key: 'vitaminB2Mg', label: 'B2, Riboflavin' },
    { key: 'vitaminB3Mg', label: 'B3, Niacin' }, { key: 'vitaminB5Mg', label: 'B5, Pantothenic Acid' },
    { key: 'vitaminB6Mg', label: 'B6, Pyridoxine' }, { key: 'vitaminB12Mcg', label: 'B12, Cobalamin' },
    { key: 'folateMcg', label: 'Folate' }, { key: 'vitaminAMcg', label: 'Vitamin A' }, { key: 'vitaminCMg', label: 'Vitamin C' },
    { key: 'vitaminDMcg', label: 'Vitamin D' }, { key: 'vitaminEMg', label: 'Vitamin E' }, { key: 'vitaminKMcg', label: 'Vitamin K' },
  ] },
  { title: 'Minerals', color: '#e2607f', rows: [
    { key: 'calciumMg', label: 'Calcium' }, { key: 'copperMg', label: 'Copper' }, { key: 'ironMg', label: 'Iron' },
    { key: 'magnesiumMg', label: 'Magnesium' }, { key: 'manganeseMg', label: 'Manganese' }, { key: 'phosphorusMg', label: 'Phosphorus' },
    { key: 'potassiumMg', label: 'Potassium' }, { key: 'seleniumMcg', label: 'Selenium' }, { key: 'sodiumMg', label: 'Sodium' },
    { key: 'zincMg', label: 'Zinc' },
  ] },
  { title: 'Other', color: '#3f6fd8', rows: [
    { key: 'calories', label: 'Calories', macro: 'calories' }, { key: 'alcoholG', label: 'Alcohol' },
    { key: 'caffeineMg', label: 'Caffeine' }, { key: 'cholesterolMg', label: 'Cholesterol' },
    { key: 'cholineMg', label: 'Choline' }, { key: 'waterG', label: 'Water' },
  ] },
];

/** Limits: the shaded band runs from 0 to the target. Everything else with a target is a floor. */
const CEILINGS = new Set(['saturatedFatG', 'transFatG', 'addedSugarG', 'cholesterolMg', 'caffeineMg', 'alcoholG', 'sodiumMg']);
/** The target tick sits at this share of the bar, as in MacroFactor. */
const TICK = 0.58;

export const fmtVal = (n: number) => {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 100) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
};

export function NutrientBar({ label, value, target, unit, color, kind, compact = false }: {
  label: string; value: number; target: number; unit: string; color: string; kind: 'macro' | 'floor' | 'ceiling'; compact?: boolean;
}) {
  const hasTarget = target > 0;
  const pct = hasTarget ? Math.round((value / target) * 100) : 0;
  const max = hasTarget ? target / TICK : Math.max(value, 1);
  const fill = hasTarget ? Math.min(1, value / max) : 0;
  const band = !hasTarget ? [0, 1] : kind === 'floor' ? [TICK * 0.8, 1] : kind === 'ceiling' ? [0, TICK] : null;
  return (
    <div className={compact ? 'px-4 pb-[18px]' : 'px-4 pb-[29px]'} data-testid={`nutrient-${label}`}>
      <div className={`h-5 grid grid-cols-[1fr_auto_4.2rem] items-center gap-2 ${compact ? 'text-[13.6px]' : 'text-[15px]'}`}>
        <span className="font-medium text-white truncate">{label}</span>
        <span className={`${compact ? 'text-[12.8px]' : 'text-[14px]'} text-white tabular-nums whitespace-nowrap`}>{hasTarget ? `${fmtVal(value)} / ${fmtVal(target)} ${unit}` : `${fmtVal(value)} ${unit}`}</span>
        <span className={`${compact ? 'text-[12.8px]' : 'text-[14px]'} text-white text-right tabular-nums`}>{hasTarget ? `${pct}%` : 'No Target'}</span>
      </div>
      <div className={`relative ${compact ? 'mt-[8px] h-[13px]' : 'mt-[10px] h-[15px]'} bg-[#2a2a2a] overflow-hidden`} aria-hidden="true">
        {band && <span className="absolute inset-y-0" style={{ left: `${band[0] * 100}%`, width: `${(band[1] - band[0]) * 100}%`, backgroundColor: color, opacity: 0.28 }} />}
        {fill > 0 && <span className="absolute inset-y-0 left-0" style={{ width: `max(${fill * 100}%, 3px)`, backgroundColor: color }} />}
        {hasTarget && <span className="absolute top-1/2 -translate-y-1/2 w-[2px] h-[8px] bg-[#8a8a8a]" style={{ left: `${TICK * 100}%` }} />}
      </div>
    </div>
  );
}


/** Every nutrient in MacroFactor's sections, from a summary (its consumed values and targets). */
/** carded: each section sits in a card with smaller text (MacroFactor's AI plate). */
export function NutrientBreakdown({ summary, showAll = true, carded = false }: { summary: DailySummary; showAll?: boolean; carded?: boolean }) {
  const rowFor = (row: Row, color: string) => {
    let value = 0, target = 0, unitLabel = 'g';
    let kind: 'macro' | 'floor' | 'ceiling' = 'floor';
    if (row.macro) {
      kind = row.macro === 'fiber' ? 'floor' : 'macro';
      if (row.macro === 'net') { value = Math.max(0, summary.carbs.consumed - summary.fiber.consumed); }
      else {
        const metric = summary[row.macro];
        value = metric.consumed; target = metric.target;
        unitLabel = row.macro === 'calories' ? 'kcal' : 'g';
      }
    } else {
      const metric: MicroMetric | undefined = summary.micros[row.key];
      value = metric?.consumed ?? 0;
      target = metric?.target ?? 0;
      unitLabel = metric?.unit ?? (row.key.endsWith('Mcg') ? 'mcg' : row.key.endsWith('Mg') ? 'mg' : 'g');
      if (CEILINGS.has(row.key)) kind = 'ceiling';
    }
    if (!showAll && !row.macro && value <= 0) return null;
    return <NutrientBar key={row.key} label={row.label} value={value} target={target} unit={unitLabel} color={color} kind={kind} compact={carded} />;
  };
  return (
    <>
      {SECTIONS.map((sec) => (
        <section key={sec.title} aria-label={sec.title}>
          <h3 className={carded ? 'px-4 mt-[30px] mb-[14px] text-[20.8px] font-semibold text-white' : 'px-4 mt-7 mb-4 text-[19px] font-bold text-white'}>{sec.title}</h3>
          {carded ? (
            <div className="mx-4 rounded-[12px] bg-[#1f1f1f] pt-[16px] pb-[2px]">{sec.rows.map((r) => rowFor(r, sec.color))}</div>
          ) : (
            sec.rows.map((r) => rowFor(r, sec.color))
          )}
        </section>
      ))}
    </>
  );
}
