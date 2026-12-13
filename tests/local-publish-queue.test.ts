import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalPublishQueue } from '../apps/desktop/src/main/localPublishQueue.js';

describe('local publish queue', () => {
  it('keeps one pending job per promotion fingerprint and does not republish an indeterminate job', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-queue-')), 'queue.json');
    const queue = new LocalPublishQueue(() => file, () => new Date('2026-11-01T00:00:00.000Z'));
    const first = queue.enqueue({
      id: 'job-1',
      promotionId: 'MMG-PROMO-1',
      expectedRevision: 'rev-1',
      destinationKey: 'mmg-bluesky',
      providerId: 'bluesky',
      fingerprint: 'abc',
      dueAt: '2026-11-01T00:00:00.000Z',
    });
    const again = queue.enqueue({ ...first, id: 'job-2' });
    expect(again.id).toBe('job-1');
    expect(queue.due(new Date('2026-11-01T00:00:00.000Z'))).toHaveLength(1);
    queue.mark('job-1', 'indeterminate');
    expect(queue.due(new Date('2026-11-01T01:00:00.000Z'))).toHaveLength(0);
    const retry = queue.enqueue({ ...first, id: 'job-3' });
    expect(retry.id).toBe('job-1');
  });
});
