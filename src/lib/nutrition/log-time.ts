import { useLoggerStore } from '@/stores/logger-store';

function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Timestamp for a new food log entry on `date`.
 * - Added from an hour's "+" on the timeline: that hour (e.g. 18:00 for 6 PM).
 * - Today: the current time.
 * - Another day: that day at the current clock time (so it doesn't land on today's date).
 */
export function logTimestampFor(date: string, pendingHour: number | null, now: Date = new Date()): number {
  const [y, m, d] = date.split('-').map(Number);
  if (pendingHour !== null && Number.isInteger(pendingHour) && pendingHour >= 0 && pendingHour <= 23) {
    return new Date(y, m - 1, d, pendingHour, 0, 0, 0).getTime();
  }
  if (date === localIso(now)) return now.getTime();
  return new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds(), 0).getTime();
}

/** Same as logTimestampFor, using the hour picked on the timeline (if any). */
export function logTimestamp(date: string, now: Date = new Date()): number {
  return logTimestampFor(date, useLoggerStore.getState().pendingLogHour, now);
}
