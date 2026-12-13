import fs from 'node:fs';
import path from 'node:path';

/** File the E2E harness writes into every disposable library root. */
export const SANDBOX_MARKER = '.mmg-e2e-sandbox.json';

type Env = Record<string, string | undefined>;

/** E2E mode is requested by the launch environment, never inferred from a path. */
export function sandboxActive(env: Env = process.env): boolean {
  return typeof env.MMG_E2E_LIBRARY_ROOT === 'string' && env.MMG_E2E_LIBRARY_ROOT.length > 0;
}

/** Live agents and outbound network stay off in a sandbox unless explicitly allowed. */
export function liveAllowed(env: Env = process.env): boolean {
  return !sandboxActive(env) || env.MMG_E2E_ALLOW_LIVE === '1';
}

export function verifySandboxMarker(root: string, env: Env = process.env): { ok: true } | { ok: false; reason: string } {
  const token = env.MMG_E2E_SANDBOX_TOKEN?.trim();
  if (!token) return { ok: false, reason: 'MMG_E2E_SANDBOX_TOKEN is not set.' };
  const marker = path.join(root, SANDBOX_MARKER);
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(marker, 'utf8'));
  } catch {
    return { ok: false, reason: `No readable ${SANDBOX_MARKER} in ${root}.` };
  }
  const recorded = parsed && typeof parsed === 'object' ? (parsed as { token?: unknown }).token : undefined;
  if (recorded !== token) return { ok: false, reason: `${SANDBOX_MARKER} token does not match MMG_E2E_SANDBOX_TOKEN.` };
  return { ok: true };
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Non-network schemes (file, devtools, app protocols) pass; http(s)/ws(s) only to loopback. */
export function requestAllowedInSandbox(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return true;
  return LOOPBACK.has(parsed.hostname);
}

export function blockedRequestMessage(url: string): string {
  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    // keep raw
  }
  return `E2E sandbox blocked an outbound request to ${host}. Set MMG_E2E_ALLOW_LIVE=1 to allow it.`;
}
