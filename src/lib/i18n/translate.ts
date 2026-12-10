/**
 * Turns English interface text into Ukrainian. The interface is written in English; this layer
 * looks each piece of visible text up in the dictionary (exact phrases first, then phrases with
 * numbers or names in them), and falls back to the English when it has nothing better.
 */
import { UK, UK_CONTEXT } from './uk';

/** Ukrainian plural form: 1 продукт, 2 продукти, 5 продуктів. */
export function ukPlural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n);
  if (!Number.isInteger(a)) return few;
  const m10 = a % 10, m100 = a % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** English nouns after a number, with their Ukrainian forms. */
const COUNT_NOUNS: Record<string, [string, string, string]> = {
  food: ['продукт', 'продукти', 'продуктів'], foods: ['продукт', 'продукти', 'продуктів'],
  item: ['запис', 'записи', 'записів'], items: ['запис', 'записи', 'записів'],
  entry: ['запис', 'записи', 'записів'], entries: ['запис', 'записи', 'записів'],
  day: ['день', 'дні', 'днів'], days: ['день', 'дні', 'днів'],
  week: ['тиждень', 'тижні', 'тижнів'], weeks: ['тиждень', 'тижні', 'тижнів'],
  month: ['місяць', 'місяці', 'місяців'], months: ['місяць', 'місяці', 'місяців'],
  year: ['рік', 'роки', 'років'], years: ['рік', 'роки', 'років'],
  serving: ['порція', 'порції', 'порцій'], servings: ['порція', 'порції', 'порцій'],
  'weigh-in': ['зважування', 'зважування', 'зважувань'], 'weigh-ins': ['зважування', 'зважування', 'зважувань'],
  ingredient: ['інгредієнт', 'інгредієнти', 'інгредієнтів'], ingredients: ['інгредієнт', 'інгредієнти', 'інгредієнтів'],
  recipe: ['рецепт', 'рецепти', 'рецептів'], recipes: ['рецепт', 'рецепти', 'рецептів'],
  meal: ['страва', 'страви', 'страв'], meals: ['страва', 'страви', 'страв'],
  point: ['точка', 'точки', 'точок'], points: ['точка', 'точки', 'точок'],
  hour: ['година', 'години', 'годин'], hours: ['година', 'години', 'годин'],
  micronutrients: ['мікронутрієнт', 'мікронутрієнти', 'мікронутрієнтів'],
};

const UNITS: Record<string, string> = {
  kcal: 'ккал', cal: 'кал', g: 'г', mg: 'мг', mcg: 'мкг', µg: 'мкг', kg: 'кг', lb: 'фунт', lbs: 'фунт',
  ml: 'мл', mL: 'мл', l: 'л', oz: 'унц', cm: 'см', in: 'дюйм', ft: 'фут', IU: 'МО',
};

const MONTHS_GEN: Record<string, string> = {
  Jan: 'січ.', Feb: 'лют.', Mar: 'бер.', Apr: 'квіт.', May: 'трав.', Jun: 'черв.',
  Jul: 'лип.', Aug: 'серп.', Sep: 'вер.', Oct: 'жовт.', Nov: 'лист.', Dec: 'груд.',
};
const MONTHS_NOM: Record<string, string> = {
  January: 'Січень', February: 'Лютий', March: 'Березень', April: 'Квітень', May: 'Травень', June: 'Червень',
  July: 'Липень', August: 'Серпень', September: 'Вересень', October: 'Жовтень', November: 'Листопад', December: 'Грудень',
};

const AMPM_HOUR = /^(\d{1,2}) (AM|PM)$/;
const AMPM_TIME = /^(\d{1,2}):(\d{2}) ?(AM|PM)$/;
function to24(h: number, ap: string) {
  return (h % 12) + (ap === 'PM' ? 12 : 0);
}

type Pattern = { re: RegExp; out: string };
let patterns: Pattern[] | null = null;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Dictionary keys with {0}, {1}… become patterns; the captured parts are translated too. */
function getPatterns(): Pattern[] {
  if (patterns) return patterns;
  patterns = Object.entries(UK)
    .filter(([k]) => /\{\d\}/.test(k))
    .map(([k, out]) => {
      const parts = k.split(/(\{\d\})/);
      const order: number[] = [];
      const src = parts.map((p) => {
        const m = /^\{(\d)\}$/.exec(p);
        if (m) { order.push(Number(m[1])); return '(.+?)'; }
        return escapeRe(p);
      }).join('');
      // Captures come in text order; map them back to their {n} slots.
      let mapped = out;
      order.forEach((slot, i) => { mapped = mapped.split(`{${slot}}`).join(`$${i + 1}`); });
      return { re: new RegExp(`^${src}$`), out: mapped };
    })
    // Longer, more specific patterns first.
    .sort((a, b) => b.re.source.length - a.re.source.length);
  return patterns;
}

function translateCore(s: string, ctx?: string, depth = 0): string | null {
  if (ctx && UK_CONTEXT[ctx]?.[s] !== undefined) return UK_CONTEXT[ctx][s];
  const exact = UK[s];
  if (exact !== undefined && !/\{\d\}/.test(s)) return exact;

  // Hand-built dates: "Dec 9", "Dec 9, 2026", "December 2026"
  let m = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})(?:, (\d{4}))?$/.exec(s);
  if (m) return `${m[2]} ${MONTHS_GEN[m[1]]}${m[3] ? ` ${m[3]}` : ''}`;
  m = /^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})$/.exec(s);
  if (m) return `${MONTHS_NOM[m[1]]} ${m[2]}`;

  m = AMPM_HOUR.exec(s);
  if (m) return `${to24(Number(m[1]), m[2])}:00`;
  m = AMPM_TIME.exec(s);
  if (m) return `${to24(Number(m[1]), m[3])}:${m[2]}`;

  // "3 foods", "1 Food", "5 days left"…
  m = /^([+\-−]?\d+) ([A-Za-z-]+)( .+)?$/.exec(s);
  if (m) {
    const forms = COUNT_NOUNS[m[2].toLowerCase()];
    if (forms) {
      const n = Number(m[1].replace('−', '-'));
      const rest = m[3] ? ' ' + (translateCore(m[3].trim(), ctx, depth + 1) ?? m[3].trim()) : '';
      return `${m[1]} ${ukPlural(n, ...forms)}${rest}`;
    }
  }

  // Numbers with units: "18.4 / 130 g", "121 kcal", "75.2 kg"
  if (/\d/.test(s) && /^[\d\s.,/+\-−–%~≈()×·:]*[A-Za-zµ]+[\d\s.,/+\-−–%~≈()×·:A-Za-zµ]*$/.test(s)) {
    let changed = false;
    const out = s.replace(/(\d)(\s?)(kcal|cal|mcg|µg|mg|kg|lbs|lb|ml|mL|g|l|oz|cm|IU)\b/g, (_, d, sp, u) => {
      changed = true;
      return `${d}${sp}${UNITS[u]}`;
    });
    if (changed && !/[A-Za-z]{2,}/.test(out.replace(/\b(?:ккал|кал|мкг|мг|кг|г|мл)\b/g, ''))) return out;
  }

  if (depth > 1) return null;
  for (const p of getPatterns()) {
    const pm = p.re.exec(s);
    if (!pm) continue;
    return p.out.replace(/\$(\d)/g, (_, i) => {
      const part = pm[Number(i)] ?? '';
      return translateCore(part, ctx, depth + 1) ?? part;
    });
  }
  return null;
}

/** Ukrainian for a piece of English interface text, keeping its surrounding spaces. */
export function translateText(text: string, ctx?: string): string | null {
  const lead = /^\s*/.exec(text)?.[0] ?? '';
  const trail = /\s*$/.exec(text)?.[0] ?? '';
  const core = text.slice(lead.length, text.length - trail.length).replace(/\s+/g, ' ');
  if (!core || !/[A-Za-z]/.test(core)) return null;
  const out = translateCore(core, ctx);
  return out === null ? null : lead + out + trail;
}

/** For code that builds a string itself (toasts, labels). Returns the English when in English. */
export function tr(text: string, locale: 'en' | 'uk'): string {
  if (locale !== 'uk') return text;
  return translateText(text) ?? text;
}
