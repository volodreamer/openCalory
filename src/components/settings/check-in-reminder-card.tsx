'use client';

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bell, BellOff, Loader2, Send } from 'lucide-react';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_CHECK_IN_WEEKDAY } from '@/lib/nutrition/adaptive-tdee';
import {
  REMINDER_HOUR,
  disableReminder,
  enableReminder,
  getReminderStatus,
  pushSupported,
  sendTestReminder,
  type ReminderStatus,
} from '@/lib/push/client';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function CheckInReminderCard() {
  const goals = useLiveQuery(() => db.userGoals.get('active'), []);
  const weekday = goals?.checkInWeekday ?? DEFAULT_CHECK_IN_WEEKDAY;
  const [status, setStatus] = useState<ReminderStatus | null>(null);
  const [onThisDevice, setOnThisDevice] = useState(false);
  const [busy, setBusy] = useState<'toggle' | 'test' | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = async () => {
    try {
      const s = await getReminderStatus();
      setStatus(s);
      if (pushSupported() && s.endpoint) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        setOnThisDevice(!!sub && sub.endpoint === s.endpoint);
      } else {
        setOnThisDevice(false);
      }
    } catch {
      setStatus(null);
    }
  };
  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(t);
  }, []);

  const toggle = async () => {
    if (busy) return;
    setBusy('toggle');
    setMessage(null);
    try {
      if (status?.enabled && onThisDevice) {
        await disableReminder();
        setMessage({ kind: 'ok', text: 'Reminder turned off.' });
      } else {
        await enableReminder(weekday);
        setMessage({ kind: 'ok', text: `You'll be reminded every ${DAYS[weekday]} at ${REMINDER_HOUR}:00.` });
      }
      await refresh();
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong' });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    if (busy) return;
    setBusy('test');
    setMessage(null);
    try {
      await sendTestReminder();
      setMessage({ kind: 'ok', text: 'Test sent. It should arrive in a few seconds.' });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setBusy(null);
    }
  };

  const on = !!status?.enabled && onThisDevice;
  const elsewhere = !!status?.enabled && !onThisDevice;

  return (
    <section className="rounded-2xl bg-surface p-5" aria-labelledby="checkin-reminder-title">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-full bg-surface-sub flex items-center justify-center shrink-0">
          {on ? <Bell className="w-5 h-5" aria-hidden="true" /> : <BellOff className="w-5 h-5 text-muted-foreground" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="checkin-reminder-title" className="text-[1.05rem] font-semibold text-foreground">Check-in Reminder</h2>
          <p className="mt-1 text-[0.92rem] text-muted-foreground">
            {`A notification every ${DAYS[weekday]} at ${REMINDER_HOUR}:00 when your weekly check-in is ready. Skipped if you've already checked in.`}
          </p>
          {status && !status.configured && (
            <p className="mt-2 text-[0.9rem] text-muted-foreground">Notifications aren&apos;t set up on the server yet.</p>
          )}
          {elsewhere && <p className="mt-2 text-[0.9rem] text-muted-foreground">On for another device. Turning it on here moves it to this device.</p>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={!!busy || (status !== null && !status.configured)}
          aria-pressed={on}
          className={`h-11 px-5 rounded-full text-[0.95rem] font-medium inline-flex items-center gap-2 disabled:opacity-50 ${on ? 'bg-surface-sub text-foreground' : 'bg-foreground text-background'}`}
        >
          {busy === 'toggle' && <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden="true" />}
          {on ? 'Turn Off' : 'Turn On'}
        </button>
        {on && (
          <button
            type="button"
            onClick={() => void test()}
            disabled={!!busy}
            className="h-11 px-5 rounded-full bg-surface-sub text-foreground text-[0.95rem] inline-flex items-center gap-2 disabled:opacity-50"
          >
            {busy === 'test' ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
            Send Test
          </button>
        )}
      </div>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mt-3 text-[0.9rem] ${message.kind === 'error' ? 'text-[#e2607f]' : 'text-muted-foreground'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
