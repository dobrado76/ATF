import { collectMachineIdentity } from './machineId.js';
import { localInstalledLicenceSignature } from './accessManager.js';
import { buildInstallAuthRequest, installLicenceText } from './service.js';
import { isProductionBuild } from '../runtimeEnv.js';
import { app } from 'electron';

function join(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

export type RemoteTicket =
  | { status: 'pending' | 'blocked' | 'unknown' | 'revoked'; note?: string; message?: string }
  | { status: 'ready'; licenceText: string };

export async function remoteSubmitAccessRequest(
  baseUrl: string,
): Promise<{ ok: true; status: 'pending' | 'ready'; installed?: boolean } | { ok: false; error: string; code?: string }> {
  const request = buildInstallAuthRequest();
  const body = {
    ...request,
    request,
    appVersion: app.getVersion?.() ?? '0.0.0',
    packagedProduction: isProductionBuild(),
  };
  try {
    const response = await fetch(join(baseUrl, '/v1/install-auth/request'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      licenceText?: string;
      error?: string;
      code?: string;
    };
    if (!response.ok || !json.ok) {
      return { ok: false, error: json.error || 'The home computer refused the access request.', code: json.code };
    }
    if (json.status === 'ready' && json.licenceText) {
      const installed = installLicenceText(json.licenceText);
      if (!installed.ok) return { ok: false, error: installed.error };
      return { ok: true, status: 'ready', installed: true };
    }
    return { ok: true, status: 'pending' };
  } catch {
    return { ok: false, error: 'Could not reach the home computer. Check the address and Tailscale.' };
  }
}

export async function remotePollAccessTicket(baseUrl: string): Promise<RemoteTicket | { error: string }> {
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  try {
    const response = await fetch(
      join(baseUrl, `/v1/install-auth/ticket?fingerprint=${encodeURIComponent(identity.fingerprint)}`),
      { signal: AbortSignal.timeout(12_000) },
    );
    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      licenceText?: string;
      note?: string;
      error?: string;
    };
    if (!response.ok) {
      return { error: json.error || 'Could not check access status.' };
    }
    if (json.status === 'ready' && json.licenceText) {
      return { status: 'ready', licenceText: json.licenceText };
    }
    if (json.status === 'blocked') return { status: 'blocked', note: json.note };
    if (json.status === 'revoked') return { status: 'revoked' };
    if (json.status === 'pending') return { status: 'pending' };
    return { status: 'unknown' };
  } catch {
    return { error: 'Could not reach the home computer.' };
  }
}

export async function remoteFetchAccessRegistry(
  baseUrl: string,
  token: string,
): Promise<{ ok: true; registry: unknown } | { ok: false; error: string }> {
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  const proof = localInstalledLicenceSignature();
  if (!proof) {
    return { ok: false, error: 'This device needs an installed admin licence to manage access remotely.' };
  }
  try {
    const response = await fetch(join(baseUrl, '/v1/install-auth/registry'), {
      headers: {
        authorization: `Bearer ${token}`,
        'x-mmg-device-fingerprint': identity.fingerprint,
        'x-mmg-admin-proof': proof,
      },
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      registry?: unknown;
      error?: string;
    };
    if (!response.ok || !json.ok) {
      return { ok: false, error: json.error || 'Access Manager is not available remotely.' };
    }
    return { ok: true, registry: json.registry };
  } catch {
    return { ok: false, error: 'Could not reach the home Access Manager.' };
  }
}

export async function remoteDecideAccess(
  baseUrl: string,
  token: string,
  input: Record<string, unknown>,
): Promise<{ ok: true; registry: unknown } | { ok: false; error: string; code?: string }> {
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  const proof = localInstalledLicenceSignature();
  if (!proof) {
    return { ok: false, error: 'This device needs an installed admin licence to manage access remotely.' };
  }
  try {
    const response = await fetch(join(baseUrl, '/v1/install-auth/decide'), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        'x-mmg-device-fingerprint': identity.fingerprint,
        'x-mmg-admin-proof': proof,
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      registry?: unknown;
      error?: string;
      code?: string;
    };
    if (!response.ok || !json.ok) {
      return { ok: false, error: json.error || 'That decision was refused.', code: json.code };
    }
    return { ok: true, registry: json.registry };
  } catch {
    return { ok: false, error: 'Could not reach the home Access Manager.' };
  }
}
