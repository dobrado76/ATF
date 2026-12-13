import { bytesEqual } from './bytes.js';
import { JournalStoreError, type JournalStoreCode } from './errors.js';

export type StoredObject = {
  bytes: Uint8Array;
  etag: string;
  contentType?: string;
  cacheControl?: string;
};

export type PutOptions = {
  contentType: string;
  cacheControl: string;
  ifNoneMatch?: '*';
  ifMatch?: string;
};

export interface ObjectStore {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, bytes: Uint8Array, options: PutOptions): Promise<{ etag: string }>;
}

export type ListedObject = {
  key: string;
  size: number;
  lastModified?: string;
};

export interface BucketStore extends ObjectStore {
  head(key: string): Promise<{ etag: string; contentLength?: number; contentType?: string } | null>;
  list(
    prefix: string,
    options?: { continuationToken?: string; maxKeys?: number },
  ): Promise<{ objects: ListedObject[]; nextToken?: string }>;
  delete(key: string): Promise<void>;
}

type Fault = {
  key: string;
  when: 'before' | 'after';
  code: Extract<JournalStoreCode, 'timeout' | 'network' | 'precondition_failed'>;
};

export class MemoryObjectStore implements BucketStore {
  private readonly objects = new Map<string, StoredObject & { lastModified: string }>();
  private etagCounter = 0;
  private fault: Fault | null = null;
  readonly now: () => Date;

  constructor(now: () => Date = () => new Date()) {
    this.now = now;
  }

  failNextPut(key: string, when: Fault['when'], code: Fault['code'] = 'timeout'): void {
    this.fault = { key, when, code };
  }

  async get(key: string): Promise<StoredObject | null> {
    const stored = this.objects.get(key);
    if (!stored) return null;
    return {
      bytes: new Uint8Array(stored.bytes),
      etag: stored.etag,
      contentType: stored.contentType,
      cacheControl: stored.cacheControl,
    };
  }

  async head(key: string) {
    const stored = this.objects.get(key);
    if (!stored) return null;
    return {
      etag: stored.etag,
      contentLength: stored.bytes.byteLength,
      contentType: stored.contentType,
    };
  }

  async put(key: string, bytes: Uint8Array, options: PutOptions): Promise<{ etag: string }> {
    const current = this.objects.get(key) ?? null;
    if (options.ifMatch !== undefined && current?.etag !== options.ifMatch) {
      throw new JournalStoreError('precondition_failed', 'If-Match failed');
    }
    if (options.ifNoneMatch === '*' && current) {
      throw new JournalStoreError('precondition_failed', 'If-None-Match failed');
    }
    const fault = this.fault?.key === key ? this.fault : null;
    if (fault) this.fault = null;
    if (fault?.when === 'before') {
      throw new JournalStoreError(fault.code, 'Simulated failure before write');
    }
    this.etagCounter += 1;
    const etag = `"${this.etagCounter}"`;
    this.objects.set(key, {
      bytes: new Uint8Array(bytes),
      etag,
      contentType: options.contentType,
      cacheControl: options.cacheControl,
      lastModified: this.now().toISOString(),
    });
    if (fault?.when === 'after') {
      throw new JournalStoreError(fault.code, 'Simulated failure after write');
    }
    return { etag };
  }

  async list(prefix: string, options?: { continuationToken?: string; maxKeys?: number }) {
    const maxKeys = options?.maxKeys ?? 60;
    const keys = [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort();
    const start = options?.continuationToken ? keys.indexOf(options.continuationToken) + 1 : 0;
    const slice = keys.slice(Math.max(0, start), Math.max(0, start) + maxKeys);
    const next = keys[Math.max(0, start) + maxKeys];
    return {
      objects: slice.map((key) => {
        const stored = this.objects.get(key)!;
        return { key, size: stored.bytes.byteLength, lastModified: stored.lastModified };
      }),
      ...(next ? { nextToken: slice[slice.length - 1] } : {}),
    };
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  keys(): string[] {
    return [...this.objects.keys()];
  }

  hasSameBytes(key: string, bytes: Uint8Array): boolean {
    const stored = this.objects.get(key);
    return stored ? bytesEqual(stored.bytes, bytes) : false;
  }
}
