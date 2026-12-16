import { describe, it, expect, beforeEach } from 'vitest';
import { clearScanJobs, getScanJob, isValidJobId, startOrJoinScanJob } from '../scan-jobs';

describe('scan jobs', () => {
  beforeEach(() => clearScanJobs());

  it('validates ids', () => {
    expect(isValidJobId('0b6f1c2e-1111-4a2b-9c3d-abcdefabcdef')).toBe(true);
    expect(isValidJobId('short')).toBe(false);
    expect(isValidJobId('../../etc/passwd')).toBe(false);
    expect(isValidJobId(null)).toBe(false);
  });

  it('keeps running and stores the result without a listener', async () => {
    let resolve!: (v: string) => void;
    const job = startOrJoinScanJob('job-aaaaaaaa', () => new Promise<string>((r) => (resolve = r)));
    expect(getScanJob('job-aaaaaaaa')?.state).toBe('pending');
    resolve('plate');
    await job.promise;
    expect(getScanJob('job-aaaaaaaa')).toMatchObject({ state: 'done', result: 'plate' });
  });

  it('joins a running job instead of starting a second model call', () => {
    let calls = 0;
    const run = () => {
      calls += 1;
      return new Promise<string>(() => {});
    };
    const a = startOrJoinScanJob('job-bbbbbbbb', run);
    const b = startOrJoinScanJob('job-bbbbbbbb', run);
    expect(a).toBe(b);
    expect(calls).toBe(1);
  });

  it('records errors and restarts a failed job on retry', async () => {
    const failing = startOrJoinScanJob('job-cccccccc', async () => {
      throw Object.assign(new Error('busy'), { status: 503 });
    });
    await expect(failing.promise).rejects.toThrow('busy');
    expect(getScanJob('job-cccccccc')).toMatchObject({ state: 'error', status: 503, error: 'busy' });
    const retry = startOrJoinScanJob('job-cccccccc', async () => 'ok');
    expect(await retry.promise).toBe('ok');
  });

  it('forwards progress to listeners and remembers the last phase', async () => {
    const seen: string[] = [];
    let go!: () => void;
    const job = startOrJoinScanJob('job-dddddddd', async (emit) => {
      emit('provider_connected');
      await new Promise<void>((r) => (go = r));
      emit('finalizing');
      return 1;
    });
    job.listeners.add((p) => seen.push(p));
    expect(job.lastPhase).toBe('provider_connected');
    go();
    await job.promise;
    expect(seen).toEqual(['finalizing']);
  });
});
