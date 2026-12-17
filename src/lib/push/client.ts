'use client';

/** Browser side of the weekly check-in reminder. */

export interface ReminderStatus {
  configured: boolean;
  publicKey: string | null;
  enabled: boolean;
  endpoint: string | null;
  weekday: number | null;
  hour: number | null;
  minute: number | null;
}

export const REMINDER_HOUR = 7;
export const REMINDER_MINUTE = 0;

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function getReminderStatus(): Promise<ReminderStatus> {
  const r = await fetch('/api/push', { cache: 'no-store' });
  if (!r.ok) throw new Error(`Reminder status failed (${r.status})`);
  return r.json();
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(publicKey: string): Promise<PushSubscription> {
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
}

/** Asks for permission if needed, subscribes this device and saves the schedule. */
export async function enableReminder(weekday: number): Promise<void> {
  if (!pushSupported()) throw new Error('This browser can’t show notifications. Install OpenFactor to your home screen first.');
  const status = await getReminderStatus();
  if (!status.configured || !status.publicKey) throw new Error('Notifications aren’t set up on the server yet.');
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them for OpenFactor in your phone’s settings.');
  const sub = await currentSubscription(status.publicKey);
  const r = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: sub.toJSON(),
      weekday,
      hour: REMINDER_HOUR,
      minute: REMINDER_MINUTE,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
  if (!r.ok) throw new Error(`Couldn’t save the reminder (${r.status})`);
}

export async function disableReminder(): Promise<void> {
  await fetch('/api/push', { method: 'DELETE' });
}

export async function sendTestReminder(): Promise<void> {
  const r = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ test: true }) });
  if (!r.ok) throw new Error(r.status === 410 ? 'This device’s subscription expired. Turn the reminder off and on again.' : `Test failed (${r.status})`);
}

/** Keeps the server's day in step when the check-in day changes. Quietly does nothing if off. */
export async function syncReminderWeekday(weekday: number): Promise<void> {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return;
    const status = await getReminderStatus();
    if (!status.enabled || status.weekday === weekday) return;
    await enableReminder(weekday);
  } catch {
    // best effort
  }
}
