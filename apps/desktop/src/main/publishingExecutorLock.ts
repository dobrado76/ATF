import fs from 'node:fs';
import path from 'node:path';

export type PublishingExecutorMode = 'ui' | 'worker';

export type PublishingExecutorLock = {
  pid: number;
  startedAt: string;
  mode: PublishingExecutorMode;
};

export function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function acquirePublishingExecutorLock(options: {
  lockPath: string;
  mode: PublishingExecutorMode;
  pid?: number;
  now?: () => Date;
  isAlive?: (pid: number) => boolean;
}): { ok: true; lock: PublishingExecutorLock } | { ok: false; holder: PublishingExecutorLock } {
  const pid = options.pid ?? process.pid;
  const now = options.now ?? (() => new Date());
  const isAlive = options.isAlive ?? processIsAlive;
  const lock: PublishingExecutorLock = { pid, startedAt: now().toISOString(), mode: options.mode };
  fs.mkdirSync(path.dirname(options.lockPath), { recursive: true });
  const existing = readLock(options.lockPath);
  if (existing && existing.pid !== pid && isAlive(existing.pid)) {
    return { ok: false, holder: existing };
  }
  if (existing) {
    try {
      fs.unlinkSync(options.lockPath);
    } catch {
      // Another process may have replaced it; the exclusive write decides.
    }
  }
  try {
    fs.writeFileSync(options.lockPath, JSON.stringify(lock), { flag: 'wx' });
    return { ok: true, lock };
  } catch {
    const holder = readLock(options.lockPath);
    if (holder && holder.pid !== pid && isAlive(holder.pid)) {
      return { ok: false, holder };
    }
    fs.writeFileSync(options.lockPath, JSON.stringify(lock));
    return { ok: true, lock };
  }
}

export function releasePublishingExecutorLock(lockPath: string, pid = process.pid): void {
  const existing = readLock(lockPath);
  if (!existing || existing.pid !== pid) return;
  try {
    fs.unlinkSync(lockPath);
  } catch {
    // Lock file already gone.
  }
}

export function readPublishingExecutorLock(lockPath: string): PublishingExecutorLock | null {
  return readLock(lockPath);
}

function readLock(lockPath: string): PublishingExecutorLock | null {
  if (!fs.existsSync(lockPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as PublishingExecutorLock;
    return typeof parsed.pid === 'number' && parsed.mode ? parsed : null;
  } catch {
    return null;
  }
}
