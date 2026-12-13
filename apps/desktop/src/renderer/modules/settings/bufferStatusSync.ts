import type { MarketingBufferStatusDto } from '../../../shared/contracts';

const listeners = new Set<(status: MarketingBufferStatusDto) => void>();
let version = 0;

export function bufferStatusVersion(): number {
  return version;
}

export function publishBufferStatus(status: MarketingBufferStatusDto): void {
  version += 1;
  for (const listener of listeners) listener(status);
}

export function subscribeBufferStatus(
  listener: (status: MarketingBufferStatusDto) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
