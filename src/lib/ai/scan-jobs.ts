import type { AiProgressPhase } from './meal-scan-progress';

/**
 * Background AI scan jobs.
 *
 * A phone that locks or switches apps drops the HTTP connection mid-scan. Instead of
 * cancelling the model call with the request, the scan runs as a job keyed by an id the
 * client picks; the client can reconnect (POST again) or poll (GET) for the result.
 * Single-instance, in-memory: results live for JOB_TTL_MS.
 */

export type ScanEmit = (phase: AiProgressPhase, chunks?: number, message?: string) => void;

export interface ScanJob<T = unknown> {
  id: string;
  state: 'pending' | 'done' | 'error';
  result?: T;
  error?: string;
  status?: number;
  createdAt: number;
  finishedAt?: number;
  lastPhase?: AiProgressPhase;
  lastChunks?: number;
  promise: Promise<T>;
  listeners: Set<ScanEmit>;
}

export const SCAN_JOB_HEADER = 'x-scan-job-id';
export const JOB_TTL_MS = 15 * 60 * 1000;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

const store: Map<string, ScanJob> = ((globalThis as { __ofScanJobs?: Map<string, ScanJob> })
  .__ofScanJobs ??= new Map());

export function isValidJobId(id: unknown): id is string {
  return typeof id === 'string' && JOB_ID_PATTERN.test(id);
}

function sweep(now = Date.now()) {
  for (const [id, job] of store) {
    const age = now - (job.finishedAt ?? job.createdAt);
    if (age > JOB_TTL_MS) store.delete(id);
  }
}

export function getScanJob<T = unknown>(id: string): ScanJob<T> | undefined {
  sweep();
  return store.get(id) as ScanJob<T> | undefined;
}

/**
 * Returns the running or finished job with this id, or starts a new one.
 * A job that ended in an error is replaced, so a retry really retries.
 */
export function startOrJoinScanJob<T>(
  id: string,
  run: (emit: ScanEmit) => Promise<T>
): ScanJob<T> {
  sweep();
  const existing = store.get(id) as ScanJob<T> | undefined;
  if (existing && existing.state !== 'error') return existing;

  const listeners = new Set<ScanEmit>();
  const job = { id, state: 'pending', createdAt: Date.now(), listeners } as ScanJob<T>;
  const emit: ScanEmit = (phase, chunks, message) => {
    job.lastPhase = phase;
    if (typeof chunks === 'number') job.lastChunks = chunks;
    for (const l of listeners) {
      try {
        l(phase, chunks, message);
      } catch {
        // a disconnected listener must not break the job
      }
    }
  };
  job.promise = run(emit).then(
    (result) => {
      job.state = 'done';
      job.result = result;
      job.finishedAt = Date.now();
      return result;
    },
    (err: unknown) => {
      job.state = 'error';
      job.error = err instanceof Error && err.message ? err.message : 'AI scan failed';
      job.status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      job.finishedAt = Date.now();
      throw err;
    }
  );
  // Nobody may be awaiting a job whose client went away.
  job.promise.catch(() => {});
  store.set(id, job as ScanJob);
  return job;
}

/** Test helper. */
export function clearScanJobs() {
  store.clear();
}
