import { createHash, randomUUID } from 'node:crypto';
import { channelIsMutation, deniedMessage, offlineMessage, unconfirmedMessage } from './policy.js';
import { forgetMutation, mutationKey, rememberFailedMutation } from './idempotency.js';
import type { PublicLibrary } from './registry.js';

export type RemoteProbe =
  | { ok: true; instanceId: string; label: string; libraries: PublicLibrary[] }
  | { ok: false; code: 'offline' | 'denied' | 'failed'; message: string };

export class LibraryRemoteError extends Error {
  readonly code: 'offline' | 'denied' | 'missing' | 'failed';

  constructor(message: string, code: 'offline' | 'denied' | 'missing' | 'failed') {
    super(message);
    this.name = 'LibraryRemoteError';
    this.code = code;
  }
}

type FetchLike = typeof fetch;

function join(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

async function send(baseUrl: string, token: string, path: string, init: RequestInit, timeoutMs: number, fetchImpl: FetchLike): Promise<Response> {
  try {
    return await fetchImpl(join(baseUrl, path), {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new LibraryRemoteError(offlineMessage(), 'offline');
  }
}

function errorFromResponse(status: number, body: { error?: string; code?: string }): LibraryRemoteError {
  if (status === 401 || body.code === 'unauthorized') return new LibraryRemoteError(body.error || deniedMessage(), 'denied');
  if (status === 403) return new LibraryRemoteError(body.error || 'The home library refused this connection.', 'denied');
  if (status === 404) return new LibraryRemoteError(body.error || 'That library file is not on the home server.', 'missing');
  return new LibraryRemoteError(body.error || 'The home library could not complete that action.', 'failed');
}

export function createLibraryClient(options: { baseUrl: string; token: string; fetchImpl?: FetchLike; timeoutMs?: number }) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 45_000;

  async function json<T>(path: string, init: RequestInit = {}, timeout = timeoutMs): Promise<T> {
    const response = await send(options.baseUrl, options.token, path, init, timeout, fetchImpl);
    const body = (await response.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (!response.ok) throw errorFromResponse(response.status, body);
    return body;
  }

  return {
    async probe(): Promise<RemoteProbe> {
      try {
        const health = await json<{ ok: boolean; instanceId: string; label: string }>('/v1/health', {}, 8_000);
        const listed = await json<{ libraries: PublicLibrary[] }>('/v1/libraries', {}, 8_000);
        return { ok: true, instanceId: health.instanceId, label: health.label, libraries: listed.libraries ?? [] };
      } catch (error) {
        if (error instanceof LibraryRemoteError) return { ok: false, code: error.code === 'missing' ? 'failed' : error.code, message: error.message };
        return { ok: false, code: 'failed', message: 'The home library could not be reached.' };
      }
    },

    async createLibrary(name: string): Promise<PublicLibrary> {
      const body = await json<{ library: PublicLibrary }>('/v1/libraries', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      return body.library;
    },

    async renameLibrary(id: string, name: string): Promise<PublicLibrary> {
      const body = await json<{ library: PublicLibrary }>(`/v1/libraries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      return body.library;
    },

    async deleteLibrary(id: string): Promise<void> {
      await json(`/v1/libraries/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async libraryStatus(id: string): Promise<{ id: string; name: string; entityCount: number; schemaVersion: string } | null> {
      try {
        return await json(`/v1/libraries/${encodeURIComponent(id)}/status`, {}, 8_000);
      } catch (error) {
        if (error instanceof LibraryRemoteError && error.code === 'missing') return null;
        throw error;
      }
    },

    async stamp(id: string): Promise<{ entityCount: number; indexMtimeMs: number }> {
      return json(`/v1/libraries/${encodeURIComponent(id)}/stamp`, {}, 8_000);
    },

    async invoke(libraryId: string, channel: string, args: unknown[], timeout = timeoutMs): Promise<unknown> {
      const mutating = channelIsMutation(channel);
      const identity = `${libraryId}\n${channel}\n${stableHash(args)}`;
      const idempotencyKey = mutating ? mutationKey(identity, () => randomUUID()) : undefined;
      try {
        const body = await json<{ ok: boolean; result?: unknown; error?: string }>(
          '/v1/invoke',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
            },
            body: JSON.stringify({ libraryId, channel, args }),
          },
          timeout,
        );
        if (mutating) forgetMutation(identity);
        if (body.ok === false) {
          throw new LibraryRemoteError(body.error || 'The home library could not complete that action.', 'failed');
        }
        return body.result;
      } catch (error) {
        if (mutating && error instanceof LibraryRemoteError && (error.code === 'offline' || error.code === 'failed')) {
          if (idempotencyKey) rememberFailedMutation(identity, idempotencyKey);
          if (error.code === 'offline') throw new LibraryRemoteError(unconfirmedMessage(), 'offline');
        }
        throw error;
      }
    },

    async blob(libraryId: string, scope: string, relative: string): Promise<Buffer> {
      const query = new URLSearchParams({ libraryId, scope, relative });
      const response = await send(options.baseUrl, options.token, `/v1/blob?${query.toString()}`, { method: 'GET' }, timeoutMs, fetchImpl);
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
        throw errorFromResponse(response.status, body);
      }
      return Buffer.from(await response.arrayBuffer());
    },

    async appUpdate(): Promise<{
      ok: boolean;
      phase: 'idle' | 'building' | 'ready' | 'failed';
      message: string;
      update: { version: string; sourceStamp: string; builtAt: string; fileName: string; bytes: number; sha256: string } | null;
      homeSourceStamp?: string;
      homeVersion?: string;
    }> {
      return json('/v1/app-update', {}, 15_000);
    },

    async requestAppUpdatePublish(): Promise<{
      ok: boolean;
      phase?: 'idle' | 'building' | 'ready' | 'failed';
      message: string;
      sourceStamp?: string;
    }> {
      return json('/v1/app-update/request', { method: 'POST' }, 30_000);
    },

    async media(libraryId: string, url: string): Promise<{ bytes: Buffer; contentType: string } | null> {
      const query = new URLSearchParams({ libraryId, url });
      const response = await send(options.baseUrl, options.token, `/v1/media?${query.toString()}`, { method: 'GET' }, timeoutMs, fetchImpl);
      if (response.status === 404) return null;
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
        throw errorFromResponse(response.status, body);
      }
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        contentType: response.headers.get('content-type') || 'application/octet-stream',
      };
    },
  };
}

export type LibraryClient = ReturnType<typeof createLibraryClient>;

function stableHash(value: unknown): string {
  return createHash('sha256').update(stableString(value)).digest('hex');
}

function stableString(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableString).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableString(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function longRunningChannel(channel: string): boolean {
  return /workforce|wiki:ask|ai:|journal:publish|journal:sync|soe:publish|soe:refresh/.test(channel);
}
