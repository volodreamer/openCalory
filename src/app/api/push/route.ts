import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { requireNotServerLocalOnly } from '@/lib/config/server-local-only';
import { readReminder, sendReminder, vapidKeys, writeReminder, type ReminderConfig } from '@/lib/push/check-in-reminder';

export const dynamic = 'force-dynamic';

function guard(request: Request) {
  return requireNotServerLocalOnly() ?? requireSyncAuth(request);
}

/** Public key and current reminder settings (never the subscription itself). */
export async function GET(request: Request) {
  const err = guard(request);
  if (err) return err;
  const keys = vapidKeys();
  const config = keys ? await readReminder().catch(() => null) : null;
  return NextResponse.json(
    {
      configured: !!keys,
      publicKey: keys?.publicKey ?? null,
      enabled: !!config,
      endpoint: config?.subscription.endpoint ?? null,
      weekday: config?.weekday ?? null,
      hour: config?.hour ?? null,
      minute: config?.minute ?? null,
      timeZone: config?.timeZone ?? null,
    },
    { headers: NO_STORE_HEADERS },
  );
}

const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Save the subscription and schedule, or { test: true } to send one now. */
export async function POST(request: Request) {
  const err = guard(request);
  if (err) return err;
  if (!vapidKeys()) return NextResponse.json({ error: 'Push is not set up on the server' }, { status: 503, headers: NO_STORE_HEADERS });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  if (body.test === true) {
    const config = await readReminder();
    if (!config) return NextResponse.json({ error: 'Reminder is off' }, { status: 404, headers: NO_STORE_HEADERS });
    const r = await sendReminder(config, {
      title: 'Test reminder',
      body: 'Check-in reminders are working. Tap to open your check-in.',
      url: '/checkin',
      tag: 'openfactor-test',
    });
    if (r === 'gone') await writeReminder(null);
    return NextResponse.json({ result: r }, { status: r === 'sent' ? 200 : 410, headers: NO_STORE_HEADERS });
  }

  const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  if (!sub || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://') || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') {
    return NextResponse.json({ error: 'Invalid subscription' }, { status: 400, headers: NO_STORE_HEADERS });
  }
  const weekday = isInt(body.weekday, 0, 6) ? body.weekday : 1;
  const hour = isInt(body.hour, 0, 23) ? body.hour : 7;
  const minute = isInt(body.minute, 0, 59) ? body.minute : 0;
  const timeZone = typeof body.timeZone === 'string' && body.timeZone.length < 64 ? body.timeZone : 'UTC';
  const previous = await readReminder().catch(() => null);
  const config: ReminderConfig = {
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    weekday, hour, minute, timeZone,
    // Changing settings on check-in day shouldn't re-send today's reminder.
    ...(previous?.lastSentDate ? { lastSentDate: previous.lastSentDate } : {}),
  };
  await writeReminder(config);
  return NextResponse.json({ enabled: true, weekday, hour, minute, timeZone }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(request: Request) {
  const err = guard(request);
  if (err) return err;
  await writeReminder(null);
  return NextResponse.json({ enabled: false }, { headers: NO_STORE_HEADERS });
}
