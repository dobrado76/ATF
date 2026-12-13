import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startPreviewSession, stopAllPreviewSessions, stopPreviewSession } from './applicationPreviewHost.js';

describe('applicationPreviewHost', () => {
  afterEach(async () => {
    await stopAllPreviewSessions();
  });

  it('serves app files on loopback and refuses path escape', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-'));
    const app = path.join(root, 'app');
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, 'index.html'), '<html><body>ok</body></html>');

    const started = await startPreviewSession({ projectId: 'APP_test', serveRoot: app });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.session.host).toBe('127.0.0.1');
    expect(started.session.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\//);

    const res = await fetch(started.session.url);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('ok');

    const escape = await fetch(`${started.session.url}../../etc/passwd`);
    expect([403, 404]).toContain(escape.status);

    await stopPreviewSession('APP_test');
  });

  it('refuses non-loopback hosts', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-'));
    const refused = await startPreviewSession({
      projectId: 'APP_bad',
      serveRoot: root,
      host: '0.0.0.0',
    });
    expect(refused.ok).toBe(false);
  });
});
