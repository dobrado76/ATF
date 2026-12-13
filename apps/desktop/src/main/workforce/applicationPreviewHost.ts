import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';

export type PreviewSession = {
  projectId: string;
  host: '127.0.0.1';
  port: number;
  url: string;
  serveRoot: string;
  server: http.Server;
  logs: string[];
  startedAt: string;
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json',
  '.ico': 'image/x-icon',
};

const sessions = new Map<string, PreviewSession>();

function pushLog(session: PreviewSession, line: string): void {
  session.logs.push(`${new Date().toISOString()} ${line}`);
  if (session.logs.length > 200) session.logs.splice(0, session.logs.length - 200);
}

function safeJoin(root: string, requestPath: string): string | null {
  const decoded = decodeURIComponent(requestPath.split('?')[0] ?? '/');
  const rel = decoded.replace(/^\/+/, '');
  const candidate = path.normalize(path.join(root, rel || 'index.html'));
  const rootResolved = path.resolve(root);
  if (!candidate.startsWith(rootResolved + path.sep) && candidate !== rootResolved) return null;
  return candidate;
}

function handleRequest(session: PreviewSession, req: http.IncomingMessage, res: http.ServerResponse): void {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' });
      res.end('Method not allowed');
      return;
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    let filePath = safeJoin(session.serveRoot, url.pathname);
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      pushLog(session, `403 ${url.pathname}`);
      return;
    }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      pushLog(session, `404 ${url.pathname}`);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] ?? 'application/octet-stream';
    const body = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(body);
    pushLog(session, `200 ${url.pathname}`);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
    pushLog(session, `500 ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function getPreviewSession(projectId: string): PreviewSession | undefined {
  return sessions.get(projectId);
}

export function listPreviewSessions(): PreviewSession[] {
  return [...sessions.values()];
}

export async function startPreviewSession(input: {
  projectId: string;
  serveRoot: string;
  host?: string;
}): Promise<{ ok: true; session: PreviewSession } | { ok: false; message: string }> {
  const host = input.host ?? '127.0.0.1';
  if (host !== '127.0.0.1' && host !== 'localhost') {
    return { ok: false, message: `Non-loopback preview refused: ${host}` };
  }
  if (!fs.existsSync(input.serveRoot) || !fs.statSync(input.serveRoot).isDirectory()) {
    return { ok: false, message: `Serve root missing: ${input.serveRoot}` };
  }

  const existing = sessions.get(input.projectId);
  if (existing) {
    return { ok: true, session: existing };
  }

  const bindHost = '127.0.0.1';
  const startedAt = new Date().toISOString();
  const sessionShell: PreviewSession = {
    projectId: input.projectId,
    host: bindHost,
    port: 0,
    url: '',
    serveRoot: input.serveRoot,
    server: null as unknown as http.Server,
    logs: [],
    startedAt,
  };

  const server = http.createServer((req, res) => handleRequest(sessionShell, req, res));

  const bound = await new Promise<{ port: number } | { error: string }>((resolve) => {
    server.once('error', (err) => resolve({ error: err.message }));
    server.listen(0, bindHost, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        resolve({ error: 'Could not bind preview port.' });
        return;
      }
      resolve({ port: addr.port });
    });
  });

  if ('error' in bound) {
    try {
      server.close();
    } catch {
      /* ignore */
    }
    return { ok: false, message: bound.error };
  }

  sessionShell.server = server;
  sessionShell.port = bound.port;
  sessionShell.url = `http://${bindHost}:${bound.port}/`;
  pushLog(sessionShell, `listening on ${bindHost}:${bound.port}`);
  sessions.set(input.projectId, sessionShell);
  return { ok: true, session: sessionShell };
}

export async function stopPreviewSession(
  projectId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = sessions.get(projectId);
  if (!session) return { ok: true };
  await new Promise<void>((resolve) => {
    session.server.close(() => resolve());
  });
  sessions.delete(projectId);
  return { ok: true };
}

export async function stopAllPreviewSessions(): Promise<void> {
  const ids = [...sessions.keys()];
  for (const id of ids) {
    await stopPreviewSession(id);
  }
}
