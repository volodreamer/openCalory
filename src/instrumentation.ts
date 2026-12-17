export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NODE_ENV === 'test') return;
  const { startReminderScheduler } = await import('@/lib/push/check-in-reminder');
  startReminderScheduler();
}
