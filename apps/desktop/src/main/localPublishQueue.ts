import fs from 'node:fs';
import path from 'node:path';
import { renameSyncWithRetry } from '@mmg/domain';

export type LocalPublishJob = {
  id: string;
  promotionId: string;
  expectedRevision: string;
  destinationKey: string;
  providerId: string;
  fingerprint: string;
  dueAt: string;
  state: 'pending' | 'submitted' | 'succeeded' | 'failed' | 'indeterminate';
  updatedAt: string;
};

type QueueFile = { storeVersion: 1; jobs: LocalPublishJob[] };

/**
 * Durable queue for providers that cannot hold a schedule themselves.
 * Jobs run while the MCC process or publishing worker holds the executor lock.
 */
export class LocalPublishQueue {
  constructor(private readonly filePath: () => string, private readonly now: () => Date = () => new Date()) {}

  list(): LocalPublishJob[] {
    return this.load().jobs;
  }

  enqueue(job: Omit<LocalPublishJob, 'state' | 'updatedAt'>): LocalPublishJob {
    const current = this.load();
    const existing = current.jobs.find(
      (item) =>
        item.promotionId === job.promotionId &&
        item.fingerprint === job.fingerprint &&
        (item.state === 'pending' || item.state === 'submitted' || item.state === 'indeterminate'),
    );
    if (existing) return existing;
    const next: LocalPublishJob = { ...job, state: 'pending', updatedAt: this.now().toISOString() };
    current.jobs.unshift(next);
    this.save(current);
    return next;
  }

  due(at = this.now()): LocalPublishJob[] {
    const instant = at.getTime();
    return this.load().jobs.filter((job) => job.state === 'pending' && Date.parse(job.dueAt) <= instant);
  }

  mark(id: string, state: LocalPublishJob['state']): void {
    const current = this.load();
    current.jobs = current.jobs.map((job) =>
      job.id === id ? { ...job, state, updatedAt: this.now().toISOString() } : job,
    );
    this.save(current);
  }

  /**
   * A process that died after marking a job submitted must not retry the publish.
   * Stale submissions become indeterminate so an operator can reconcile.
   */
  recoverStaleSubmissions(maxAgeMs = 15 * 60 * 1000, at = this.now()): number {
    const current = this.load();
    const cutoff = at.getTime() - maxAgeMs;
    let recovered = 0;
    current.jobs = current.jobs.map((job) => {
      if (job.state !== 'submitted') return job;
      if (Date.parse(job.updatedAt) > cutoff) return job;
      recovered += 1;
      return { ...job, state: 'indeterminate', updatedAt: at.toISOString() };
    });
    if (recovered > 0) this.save(current);
    return recovered;
  }

  private load(): QueueFile {
    const file = this.filePath();
    if (!fs.existsSync(file)) return { storeVersion: 1, jobs: [] };
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as QueueFile;
      return parsed.storeVersion === 1 && Array.isArray(parsed.jobs) ? parsed : { storeVersion: 1, jobs: [] };
    } catch {
      return { storeVersion: 1, jobs: [] };
    }
  }

  private save(value: QueueFile): void {
    const file = this.filePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ storeVersion: 1, jobs: value.jobs.slice(0, 200) }));
    renameSyncWithRetry(temp, file);
  }
}
