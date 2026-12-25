/**
 * Turns a series that only has points on some days (weigh-in days) into one point per day:
 * straight-line in between, held flat after the last point up to `until`.
 * For drawing only; the expenditure and check-in maths keep using the real points.
 */
export interface DayValue { date: string; value: number }

const dayNum = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
};
const isoOf = (n: number) => {
  const d = new Date(n * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
};

export function fillDaily(points: DayValue[], until?: string): DayValue[] {
  if (points.length === 0) return [];
  const sorted = [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: DayValue[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const an = dayNum(a.date);
    out.push(a);
    const b = sorted[i + 1];
    if (!b) break;
    const bn = dayNum(b.date);
    for (let n = an + 1; n < bn; n++) {
      out.push({ date: isoOf(n), value: a.value + ((b.value - a.value) * (n - an)) / (bn - an) });
    }
  }
  const last = sorted[sorted.length - 1];
  if (until && until > last.date) {
    for (let n = dayNum(last.date) + 1; n <= dayNum(until); n++) out.push({ date: isoOf(n), value: last.value });
  }
  return out;
}
