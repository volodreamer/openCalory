import { describe, expect, it } from 'vitest';
import { translateText, tr, ukPlural } from '../translate';
import { UK } from '../uk';

describe('Ukrainian translation', () => {
  it('translates exact phrases and keeps surrounding spaces', () => {
    expect(translateText('Food Log')).toBe('Щоденник');
    expect(translateText(' Calories ')).toBe(' Калорії ');
    expect(translateText('Banana, Fresh')).toBeNull();
    expect(translateText('123')).toBeNull();
  });

  it('uses the right plural form for counts', () => {
    expect(ukPlural(1, 'a', 'b', 'c')).toBe('a');
    expect(ukPlural(3, 'a', 'b', 'c')).toBe('b');
    expect(ukPlural(11, 'a', 'b', 'c')).toBe('c');
    expect(ukPlural(22, 'a', 'b', 'c')).toBe('b');
    expect(translateText('1 Food')).toBe('1 продукт');
    expect(translateText('2 Foods')).toBe('2 продукти');
    expect(translateText('5 Days')).toBe('5 днів');
    expect(translateText('21 days')).toBe('21 день');
  });

  it('fills phrases that have numbers or names in them, translating the parts it knows', () => {
    expect(translateText('Moved 2 foods to tomorrow')).toBe('Перенесено 2 продукти на завтра');
    expect(translateText('Log food at 6 AM')).toBe('Додати їжу о 6:00');
    expect(translateText('Today, Dec 10')).toBe('Сьогодні, 10 груд.');
    expect(translateText('Dec 9, 2026')).toBe('9 груд. 2026');
    expect(translateText('1540 kcal left')).toBe('залишилось 1540 ккал');
  });

  it('switches hours to 24-hour time and units to Ukrainian', () => {
    expect(translateText('12 AM')).toBe('0:00');
    expect(translateText('6 PM')).toBe('18:00');
    expect(translateText('6:03 AM')).toBe('6:03');
    expect(translateText('18.4 / 130 g')).toBe('18.4 / 130 г');
    expect(translateText('121 kcal')).toBe('121 ккал');
  });

  it('leaves English alone when English is chosen', () => {
    expect(tr('Food Log', 'en')).toBe('Food Log');
    expect(tr('Food Log', 'uk')).toBe('Щоденник');
  });

  it('keeps every placeholder of a phrase in its translation', () => {
    for (const [en, uk] of Object.entries(UK)) {
      for (const slot of en.match(/\{\d\}/g) ?? []) {
        // An English plural "s" glued to a word ("weigh-in{1}") has no place in Ukrainian.
        if (new RegExp(`[a-z]\\${slot.slice(0, -1)}\\}`).test(en)) continue;
        expect(uk, en).toContain(slot);
      }
    }
  });
});
