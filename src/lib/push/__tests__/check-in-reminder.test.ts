import { describe, expect, it } from 'vitest';
import { isReminderDue, localParts, type ReminderConfig } from '../check-in-reminder';

const cfg = (over: Partial<ReminderConfig> = {}): ReminderConfig => ({
  subscription: { endpoint: 'https://push.example/x', keys: { p256dh: 'p', auth: 'a' } },
  weekday: 1, hour: 7, minute: 0, timeZone: 'Europe/Kyiv', ...over,
});

describe('check-in reminder schedule', () => {
  // Monday 21 Dec 2026. Kyiv is UTC+2 in winter.
  const mon0659 = Date.UTC(2026, 11, 21, 4, 59);
  const mon0700 = Date.UTC(2026, 11, 21, 5, 0);
  const mon1530 = Date.UTC(2026, 11, 21, 13, 30);
  const tue0700 = Date.UTC(2026, 11, 22, 5, 0);

  it('reads wall-clock time in the user’s zone', () => {
    expect(localParts(mon0700, 'Europe/Kyiv')).toEqual({ date: '2026-12-21', weekday: 1, minutes: 420 });
    expect(localParts(Date.UTC(2026, 11, 20, 22, 30), 'Europe/Kyiv').date).toBe('2026-12-21');
    expect(localParts(mon0700, 'Not/AZone').weekday).toBe(1);
  });

  it('fires from 7:00 on the check-in day, once', () => {
    expect(isReminderDue(cfg(), mon0659)).toBe(false);
    expect(isReminderDue(cfg(), mon0700)).toBe(true);
    // Server was down at 7:00: still sends later that day
    expect(isReminderDue(cfg(), mon1530)).toBe(true);
    expect(isReminderDue(cfg({ lastSentDate: '2026-12-21' }), mon1530)).toBe(false);
    expect(isReminderDue(cfg(), tue0700)).toBe(false);
  });

  it('follows a different check-in day', () => {
    expect(isReminderDue(cfg({ weekday: 2 }), tue0700)).toBe(true);
    expect(isReminderDue(cfg({ weekday: 2 }), mon0700)).toBe(false);
  });
});
