import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SANDBOX_MARKER,
  liveAllowed,
  requestAllowedInSandbox,
  sandboxActive,
  verifySandboxMarker,
} from '../apps/desktop/src/main/e2eSandbox';

const roots: string[] = [];

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-sandbox-test-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('E2E sandbox activation', () => {
  it('is active only when the launch environment names a library root', () => {
    expect(sandboxActive({})).toBe(false);
    expect(sandboxActive({ MMG_E2E_LIBRARY_ROOT: '' })).toBe(false);
    expect(sandboxActive({ MMG_E2E_LIBRARY_ROOT: '/tmp/x' })).toBe(true);
  });

  it('keeps live agents off in a sandbox unless explicitly allowed', () => {
    expect(liveAllowed({})).toBe(true);
    expect(liveAllowed({ MMG_E2E_LIBRARY_ROOT: '/tmp/x' })).toBe(false);
    expect(liveAllowed({ MMG_E2E_LIBRARY_ROOT: '/tmp/x', MMG_E2E_ALLOW_LIVE: 'true' })).toBe(false);
    expect(liveAllowed({ MMG_E2E_LIBRARY_ROOT: '/tmp/x', MMG_E2E_ALLOW_LIVE: '1' })).toBe(true);
  });
});

describe('E2E sandbox marker', () => {
  it('accepts a root whose marker token matches the launch token', () => {
    const root = tempRoot();
    fs.writeFileSync(path.join(root, SANDBOX_MARKER), JSON.stringify({ token: 'abc' }));
    expect(verifySandboxMarker(root, { MMG_E2E_SANDBOX_TOKEN: 'abc' })).toEqual({ ok: true });
  });

  it('refuses when no token is supplied', () => {
    const root = tempRoot();
    fs.writeFileSync(path.join(root, SANDBOX_MARKER), JSON.stringify({ token: 'abc' }));
    expect(verifySandboxMarker(root, {})).toMatchObject({ ok: false, reason: expect.stringMatching(/TOKEN is not set/) });
  });

  it('refuses a root with no marker, whatever its path looks like', () => {
    const root = tempRoot();
    expect(verifySandboxMarker(root, { MMG_E2E_SANDBOX_TOKEN: 'abc' })).toMatchObject({ ok: false });
  });

  it('refuses a marker with a different or malformed token', () => {
    const root = tempRoot();
    fs.writeFileSync(path.join(root, SANDBOX_MARKER), JSON.stringify({ token: 'other' }));
    expect(verifySandboxMarker(root, { MMG_E2E_SANDBOX_TOKEN: 'abc' })).toMatchObject({ ok: false, reason: expect.stringMatching(/does not match/) });
    fs.writeFileSync(path.join(root, SANDBOX_MARKER), 'not json');
    expect(verifySandboxMarker(root, { MMG_E2E_SANDBOX_TOKEN: 'abc' })).toMatchObject({ ok: false });
  });
});

describe('E2E sandbox network rule', () => {
  it('allows loopback and non-network schemes', () => {
    for (const url of [
      'http://localhost:5173/',
      'http://127.0.0.1:3000/api',
      'ws://localhost:9229/devtools',
      'http://[::1]:8080/',
      'file:///C:/app/index.html',
      'devtools://devtools/bundled/inspector.html',
      'data:text/plain,hi',
    ]) {
      expect(requestAllowedInSandbox(url), url).toBe(true);
    }
  });

  it('refuses remote hosts and unparseable URLs', () => {
    for (const url of ['https://api.openai.com/v1', 'https://api.telegram.org/bot', 'http://192.168.1.5/', 'wss://example.com', 'not a url']) {
      expect(requestAllowedInSandbox(url), url).toBe(false);
    }
  });
});
