import fs from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { isPrivateLibraryPeer } from './paths.js';
import { InvokeIdempotency } from './idempotency.js';
import { servePhonePage, type PhonePageSource } from './phonePage.js';
import type { PublicLibrary } from './registry.js';

const MAX_BODY = 80 * 1024 * 1024;

export type LibraryHost = {
  instanceId: string;
  label: string;
  token: string;
  restrictPeers?: boolean;
  listLibraries: () => PublicLibrary[];
  createLibrary: (name: string) => PublicLibrary | Promise<PublicLibrary>;
  renameLibrary: (id: string, name: string) => PublicLibrary | Promise<PublicLibrary>;
  deleteLibrary: (id: string) => void | Promise<void>;
  libraryStatus: (id: string) => { id: string; name: string; entityCount: number; schemaVersion: string } | null;
  libraryStamp: (id: string) => { entityCount: number; indexMtimeMs: number } | null;
  invoke: (libraryId: string, channel: string, args: unknown[]) => Promise<unknown>;
  readBlob: (libraryId: string, scope: string, relative: string) => { file: string } | null;
  readMedia: (libraryId: string, url: string) => Promise<{ bytes: Uint8Array; contentType: string } | null>;
  appUpdate?: () => {
    phase: 'idle' | 'building' | 'ready' | 'failed';
    message: string;
    update: {
      version: string;
      sourceStamp: string;
      builtAt: string;
      fileName: string;
      bytes: number;
      sha256: string;
    } | null;
    homeSourceStamp?: string;
    homeVersion?: string;
  };
  appUpdateFile?: () => { file: string } | null;
  /** Same publish path as Product Evolution deploy — prepares installer for paired clients. */
  requestAppUpdatePublish?: () => {
    ok: boolean;
    phase?: 'idle' | 'building' | 'ready' | 'failed';
    message: string;
    sourceStamp?: string;
  };
  /** Phone layout files. Absent in tests that only exercise the API. */
  phonePage?: PhonePageSource;
  /** Device Access Manager — host signing stays local. */
  installAuth?: {
    submitRequest: (body: unknown, peerKey: string) => {
      ok: boolean;
      status?: number;
      body: Record<string, unknown>;
    };
    ticket: (fingerprint: string, peerKey: string) => {
      ok: boolean;
      status?: number;
      body: Record<string, unknown>;
    };
    registry: (headers: { fingerprint?: string; licenceSignature?: string }) => {
      ok: boolean;
      status?: number;
      body: Record<string, unknown>;
    };
    decide: (
      body: unknown,
      headers: { fingerprint?: string; licenceSignature?: string },
    ) => {
      ok: boolean;
      status?: number;
      body: Record<string, unknown>;
    };
  };
};

export type RunningLibraryServer = {
  port: number;
  close: () => Promise<void>;
};

function tokensMatch(expected: string, provided: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(provided);
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Lets a phone browser call this server. The pairing token stays in the Authorization header; cookies are not used. */
function allowBrowser(res: ServerResponse): void {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'authorization, content-type, idempotency-key');
  res.setHeader('access-control-allow-private-network', 'true');
  res.setHeader('access-control-max-age', '600');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    // Prevent Android Chrome / Tailscale from pooling half-open HTTP/1.1 keep-alive sockets
    // across phone sleep/wake cycles (which otherwise hang for 30-45s on unlock).
    connection: 'close',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function bearer(req: IncomingMessage): string {
  const header = req.headers.authorization ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(Array.isArray(header) ? header[0] ?? '' : header);
  return match?.[1]?.trim() ?? '';
}

export function startLibraryServer(host: string, port: number, api: LibraryHost): Promise<RunningLibraryServer> {
  const idempotency = new InvokeIdempotency();
  const restrict = api.restrictPeers !== false;
  const server = createServer((req, res) => {
    void handle(req, res, api, idempotency, restrict);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      const bound = typeof address === 'object' && address ? address.port : port;
      resolve({
        port: bound,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}

function headerValue(req: IncomingMessage, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && raw[0]) return String(raw[0]).trim();
  return '';
}

async function handle(req: IncomingMessage, res: ServerResponse, api: LibraryHost, idempotency: InvokeIdempotency, restrict: boolean): Promise<void> {
  allowBrowser(res);
  try {
    const remote = req.socket.remoteAddress;
    if (restrict && !isPrivateLibraryPeer(remote)) {
      sendJson(res, 403, { ok: false, code: 'forbidden', error: 'Connections are limited to Tailscale and this computer.' });
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (
      await servePhonePage(
        api.phonePage,
        method,
        url,
        res,
        headerValue(req, 'if-none-match'),
        headerValue(req, 'accept-encoding'),
      )
    ) return;
    const peerKey = `${remote ?? 'unknown'}`;

    // Public install-auth request/ticket: Tailscale/loopback only — no pairing token.
    if (api.installAuth && method === 'POST' && url.pathname === '/v1/install-auth/request') {
      const parsed = JSON.parse((await readBody(req)).toString('utf8')) as unknown;
      const outcome = api.installAuth.submitRequest(parsed, peerKey);
      sendJson(res, outcome.status ?? (outcome.ok ? 200 : 400), outcome.body);
      return;
    }
    if (api.installAuth && method === 'GET' && url.pathname === '/v1/install-auth/ticket') {
      const fingerprint = url.searchParams.get('fingerprint') ?? '';
      const outcome = api.installAuth.ticket(fingerprint, peerKey);
      sendJson(res, outcome.status ?? (outcome.ok ? 200 : 400), outcome.body);
      return;
    }

    if (!tokensMatch(api.token, bearer(req))) {
      sendJson(res, 401, { ok: false, code: 'unauthorized', error: 'The home library refused this connection. Check the pairing token.' });
      return;
    }

    if (api.installAuth && method === 'GET' && url.pathname === '/v1/install-auth/registry') {
      const outcome = api.installAuth.registry({
        fingerprint: headerValue(req, 'x-mmg-device-fingerprint'),
        licenceSignature: headerValue(req, 'x-mmg-admin-proof'),
      });
      sendJson(res, outcome.status ?? (outcome.ok ? 200 : 403), outcome.body);
      return;
    }
    if (api.installAuth && method === 'POST' && url.pathname === '/v1/install-auth/decide') {
      const parsed = JSON.parse((await readBody(req)).toString('utf8')) as unknown;
      const outcome = api.installAuth.decide(parsed, {
        fingerprint: headerValue(req, 'x-mmg-device-fingerprint'),
        licenceSignature: headerValue(req, 'x-mmg-admin-proof'),
      });
      sendJson(res, outcome.status ?? (outcome.ok ? 200 : 403), outcome.body);
      return;
    }

    if (method === 'GET' && url.pathname === '/v1/app-update') {
      const offer = api.appUpdate?.() ?? { phase: 'idle' as const, message: 'No published update is ready.', update: null };
      sendJson(res, 200, { ok: true, ...offer });
      return;
    }
    if (method === 'POST' && url.pathname === '/v1/app-update/request') {
      const result = api.requestAppUpdatePublish?.() ?? {
        ok: false,
        message: 'This home computer cannot publish an installer.',
      };
      sendJson(res, result.ok ? 200 : 400, { ...result, ok: result.ok });
      return;
    }
    if (method === 'GET' && url.pathname === '/v1/app-update/installer') {
      const file = api.appUpdateFile?.() ?? null;
      if (!file || !fs.existsSync(file.file) || !fs.statSync(file.file).isFile()) {
        sendJson(res, 404, { ok: false, code: 'not_found', error: 'No installer is published yet.' });
        return;
      }
      const stat = fs.statSync(file.file);
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': stat.size,
        'cache-control': 'no-store',
      });
      fs.createReadStream(file.file).pipe(res);
      return;
    }
    if (method === 'GET' && url.pathname === '/v1/health') {
      sendJson(res, 200, { ok: true, instanceId: api.instanceId, label: api.label });
      return;
    }
    if (method === 'GET' && url.pathname === '/v1/libraries') {
      sendJson(res, 200, { libraries: api.listLibraries() });
      return;
    }
    if (method === 'POST' && url.pathname === '/v1/libraries') {
      const parsed = JSON.parse((await readBody(req)).toString('utf8')) as { name?: unknown };
      const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
      if (!name) {
        sendJson(res, 400, { ok: false, code: 'bad_request', error: 'Enter a library name.' });
        return;
      }
      sendJson(res, 200, { library: await api.createLibrary(name) });
      return;
    }
    const libraryMatch = /^\/v1\/libraries\/([^/]+)(?:\/(status|stamp))?$/.exec(url.pathname);
    if (libraryMatch) {
      const id = decodeURIComponent(libraryMatch[1] ?? '');
      const action = libraryMatch[2];
      if (method === 'GET' && action === 'status') {
        const status = api.libraryStatus(id);
        if (!status) {
          sendJson(res, 404, { ok: false, code: 'not_found', error: 'That library is not on this server.' });
          return;
        }
        sendJson(res, 200, status);
        return;
      }
      if (method === 'GET' && action === 'stamp') {
        const stamp = api.libraryStamp(id);
        if (!stamp) {
          sendJson(res, 404, { ok: false, code: 'not_found', error: 'That library is not on this server.' });
          return;
        }
        sendJson(res, 200, stamp);
        return;
      }
      if (method === 'PATCH' && !action) {
        const parsed = JSON.parse((await readBody(req)).toString('utf8')) as { name?: unknown };
        const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
        if (!name) {
          sendJson(res, 400, { ok: false, code: 'bad_request', error: 'Enter a library name.' });
          return;
        }
        sendJson(res, 200, { library: await api.renameLibrary(id, name) });
        return;
      }
      if (method === 'DELETE' && !action) {
        await api.deleteLibrary(id);
        sendJson(res, 200, { ok: true });
        return;
      }
    }
    if (method === 'POST' && url.pathname === '/v1/invoke') {
      const parsed = JSON.parse((await readBody(req)).toString('utf8')) as {
        libraryId?: unknown;
        channel?: unknown;
        args?: unknown;
      };
      const libraryId = typeof parsed.libraryId === 'string' ? parsed.libraryId : '';
      const channel = typeof parsed.channel === 'string' ? parsed.channel : '';
      const args = Array.isArray(parsed.args) ? parsed.args : [];
      if (!libraryId || !channel.startsWith('mmg:')) {
        sendJson(res, 400, { ok: false, code: 'bad_request', error: 'Missing library or operation.' });
        return;
      }
      const header = req.headers['idempotency-key'];
      const key = typeof header === 'string' && header.trim() ? `${libraryId}\n${channel}\n${header.trim()}` : '';
      const run = async () => {
        const result = await api.invoke(libraryId, channel, args);
        return { status: 200, body: { ok: true, result } };
      };
      const outcome = key ? await idempotency.dedupe(key, run) : await run();
      sendJson(res, outcome.status, outcome.body);
      return;
    }
    if (method === 'GET' && url.pathname === '/v1/blob') {
      const file = api.readBlob(
        url.searchParams.get('libraryId') ?? '',
        url.searchParams.get('scope') ?? '',
        url.searchParams.get('relative') ?? '',
      );
      if (!file || !fs.existsSync(file.file) || !fs.statSync(file.file).isFile()) {
        sendJson(res, 404, { ok: false, code: 'not_found', error: 'That file is not on the home library.' });
        return;
      }
      const stat = fs.statSync(file.file);
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': stat.size,
        'cache-control': 'no-store',
      });
      fs.createReadStream(file.file).pipe(res);
      return;
    }
    if (method === 'GET' && url.pathname === '/v1/media') {
      const media = await api.readMedia(url.searchParams.get('libraryId') ?? '', url.searchParams.get('url') ?? '');
      if (!media) {
        sendJson(res, 404, { ok: false, code: 'not_found', error: 'That media file is not on the home library.' });
        return;
      }
      res.writeHead(200, {
        'content-type': media.contentType,
        'content-length': media.bytes.byteLength,
        'cache-control': 'no-store',
      });
      res.end(Buffer.from(media.bytes));
      return;
    }
    sendJson(res, 404, { ok: false, code: 'not_found', error: 'Unknown library operation.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The home library could not complete that action.';
    const code = /escapes|outside|different library/i.test(message) ? 'bad_request' : 'failed';
    if (!res.headersSent) sendJson(res, code === 'bad_request' ? 400 : 500, { ok: false, code, error: message });
  }
}
