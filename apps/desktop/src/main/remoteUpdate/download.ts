import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renameSyncWithRetry } from '@mmg/domain';

export type DownloadProgress = {
  receivedBytes: number;
  totalBytes: number;
};

export async function downloadInstaller(options: {
  baseUrl: string;
  token: string;
  dest: string;
  expectedBytes: number;
  expectedSha256: string;
  onProgress?: (progress: DownloadProgress) => void;
}): Promise<void> {
  const response = await fetch(`${options.baseUrl.replace(/\/+$/, '')}/v1/app-update/installer`, {
    headers: { authorization: `Bearer ${options.token}` },
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'The home computer did not send an installer.');
  }
  const totalBytes =
    options.expectedBytes > 0
      ? options.expectedBytes
      : Number(response.headers.get('content-length') || 0) || 0;
  fs.mkdirSync(path.dirname(options.dest), { recursive: true });
  const partial = `${options.dest}.partial`;
  const hash = createHash('sha256');
  let bytes = 0;
  let lastEmit = 0;
  const emit = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < 200 && bytes < totalBytes) return;
    lastEmit = now;
    options.onProgress?.({ receivedBytes: bytes, totalBytes });
  };
  emit(true);
  const file = fs.createWriteStream(partial);
  try {
    const reader = response.body.getReader();
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      const chunk = Buffer.from(step.value);
      bytes += chunk.length;
      hash.update(chunk);
      emit();
      if (!file.write(chunk)) await new Promise<void>((resolve) => file.once('drain', () => resolve()));
    }
    await new Promise<void>((resolve, reject) => {
      file.end(() => resolve());
      file.on('error', reject);
    });
    emit(true);
  } catch (error) {
    file.destroy();
    fs.rmSync(partial, { force: true });
    throw error;
  }
  if (options.expectedBytes > 0 && bytes !== options.expectedBytes) {
    fs.rmSync(partial, { force: true });
    throw new Error('The downloaded installer is the wrong size.');
  }
  if (hash.digest('hex') !== options.expectedSha256.trim().toLowerCase()) {
    fs.rmSync(partial, { force: true });
    throw new Error('The downloaded installer did not match the home computer’s checksum.');
  }
  renameSyncWithRetry(partial, options.dest);
}
