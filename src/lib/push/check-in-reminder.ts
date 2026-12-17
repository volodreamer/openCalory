import webpush, { type PushSubscription } from 'web-push';
import { ensureServerSchema, getLibsqlClient } from '@/lib/db/server-db';

/**
 * Weekly check-in reminder, sent as a Web Push notification.
 * One subscription (this is a personal server), stored in server_metadata.
 */
export interface ReminderConfig {
  subscription: PushSubscription;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  hour: number;
  minute: number;
  timeZone: string;
  /** Local date (YYYY-MM-DD) the last reminder went out. */
  lastSentDate?: string;
}

const KEY = 'push_check_in_reminder';

export function vapidKeys(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || process.env.OPENCALORY_PUBLIC_ORIGIN?.trim() || 'mailto:admin@localhost';
  return { publicKey, privateKey, subject };
}

export async function readReminder(): Promise<ReminderConfig | null> {
  await ensureServerSchema();
  const res = await getLibsqlClient().execute({ sql: 'SELECT value FROM server_metadata WHERE key = ? LIMIT 1', args: [KEY] });
  const raw = res.rows[0]?.value;
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as ReminderConfig;
  } catch {
    return null;
  }
}

export async function writeReminder(config: ReminderConfig | null): Promise<void> {
  await ensureServerSchema();
  const db = getLibsqlClient();
  if (!config) {
    await db.execute({ sql: 'DELETE FROM server_metadata WHERE key = ?', args: [KEY] });
    return;
  }
  await db.execute({
    sql: 'INSERT INTO server_metadata (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    args: [KEY, JSON.stringify(config), Date.now()],
  });
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock parts of `now` in a time zone. */
export function localParts(now: number, timeZone: string): { date: string; weekday: number; minutes: number } {
  let tz = timeZone;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { tz = 'UTC'; }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(now)).map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAYS[parts.weekday] ?? 0,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** True when it's the check-in day, the time has come, and nothing went out today. */
export function isReminderDue(config: ReminderConfig, now: number): boolean {
  const p = localParts(now, config.timeZone);
  return p.weekday === config.weekday && p.minutes >= config.hour * 60 + config.minute && config.lastSentDate !== p.date;
}

/** Has the check-in already been done (or dismissed) since the start of today's check-in day? */
async function checkInAlreadyDone(config: ReminderConfig, now: number): Promise<boolean> {
  try {
    const res = await getLibsqlClient().execute({ sql: "SELECT data FROM user_goals WHERE id = 'active' LIMIT 1", args: [] });
    const raw = res.rows[0]?.data;
    if (typeof raw !== 'string') return false;
    const g = JSON.parse(raw) as { lastCheckInAt?: number; lastCheckInDismissedAt?: number };
    const last = Math.max(g.lastCheckInAt ?? 0, g.lastCheckInDismissedAt ?? 0);
    if (!last) return false;
    return localParts(last, config.timeZone).date === localParts(now, config.timeZone).date;
  } catch {
    return false;
  }
}

export const REMINDER_PAYLOAD = {
  title: 'Time for your check-in',
  body: 'Your weekly check-in is ready. Review your week and update your targets.',
  url: '/checkin',
  tag: 'openfactor-check-in',
};

export async function sendReminder(config: ReminderConfig, payload = REMINDER_PAYLOAD): Promise<'sent' | 'gone' | 'not-configured'> {
  const keys = vapidKeys();
  if (!keys) return 'not-configured';
  try {
    await webpush.sendNotification(config.subscription, JSON.stringify(payload), {
      vapidDetails: keys,
      TTL: 6 * 60 * 60,
      urgency: 'normal',
    });
    return 'sent';
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) return 'gone';
    throw err;
  }
}

/** Called every minute by the server. */
export async function tickReminder(now = Date.now()): Promise<'idle' | 'sent' | 'skipped' | 'gone'> {
  if (!vapidKeys()) return 'idle';
  const config = await readReminder();
  if (!config || !isReminderDue(config, now)) return 'idle';
  const today = localParts(now, config.timeZone).date;
  if (await checkInAlreadyDone(config, now)) {
    await writeReminder({ ...config, lastSentDate: today });
    return 'skipped';
  }
  // Mark first so a slow push or a crash can't send twice.
  await writeReminder({ ...config, lastSentDate: today });
  const r = await sendReminder(config);
  if (r === 'gone') {
    await writeReminder(null);
    return 'gone';
  }
  return r === 'sent' ? 'sent' : 'idle';
}

let started = false;
export function startReminderScheduler(): void {
  if (started || !vapidKeys()) return;
  started = true;
  const run = () => {
    tickReminder().then(
      (r) => { if (r !== 'idle') console.log(`[push] check-in reminder: ${r}`); },
      (e) => console.error('[push] check-in reminder failed', e instanceof Error ? e.message : e),
    );
  };
  setTimeout(run, 15_000);
  setInterval(run, 60_000).unref?.();
}
