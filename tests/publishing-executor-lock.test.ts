import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  acquirePublishingExecutorLock,
  releasePublishingExecutorLock,
} from '../apps/desktop/src/main/publishingExecutorLock.js';
import { LocalPublishQueue } from '../apps/desktop/src/main/localPublishQueue.js';

describe('publishing executor lock', () => {
  it('gives the lock to one process and recovers a stale holder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-exec-'));
    const lockPath = path.join(dir, 'publishing-executor.lock');
    const alive = new Set([11]);
    const first = acquirePublishingExecutorLock({
      lockPath,
      mode: 'ui',
      pid: 11,
      isAlive: (pid) => alive.has(pid),
    });
    expect(first.ok).toBe(true);
    const blocked = acquirePublishingExecutorLock({
      lockPath,
      mode: 'worker',
      pid: 22,
      isAlive: (pid) => alive.has(pid),
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.holder.pid).toBe(11);
    alive.delete(11);
    const recovered = acquirePublishingExecutorLock({
      lockPath,
      mode: 'worker',
      pid: 22,
      isAlive: (pid) => alive.has(pid),
    });
    expect(recovered.ok).toBe(true);
    releasePublishingExecutorLock(lockPath, 22);
    expect(fs.existsSync(lockPath)).toBe(false);
  });
});

describe('local publish queue recovery', () => {
  it('moves a stale submitted job to indeterminate instead of retrying it', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-queue-')), 'queue.json');
    const now = new Date('2026-11-02T00:20:00.000Z');
    const queue = new LocalPublishQueue(() => file, () => now);
    const job = queue.enqueue({
      id: 'job-1',
      promotionId: 'MMG-PROMO-1',
      expectedRevision: 'rev-1',
      destinationKey: 'mmg-bluesky',
      providerId: 'bluesky',
      fingerprint: 'abc',
      dueAt: '2026-11-02T00:00:00.000Z',
    });
    queue.mark(job.id, 'submitted');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      jobs: Array<{ id: string; state: string; updatedAt: string }>;
    };
    raw.jobs[0]!.updatedAt = '2026-11-02T00:00:00.000Z';
    fs.writeFileSync(file, JSON.stringify(raw));
    expect(queue.recoverStaleSubmissions(15 * 60 * 1000, now)).toBe(1);
    expect(queue.list()[0]?.state).toBe('indeterminate');
    expect(queue.due(now)).toHaveLength(0);
  });
});
