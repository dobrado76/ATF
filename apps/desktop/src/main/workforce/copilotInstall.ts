import { spawnSync } from 'node:child_process';
import { copilotAuthenticationVerified, locateCopilot } from './copilotAgent.js';

export type CopilotInstallReport = {
  cliOnPath: boolean;
  version?: string;
  authStatus: 'verified' | 'unknown' | 'configured-via-environment';
  authenticated: boolean;
  blockedReason?: string;
  loginCommand: 'copilot login';
};

let cachedInstallation: Pick<CopilotInstallReport, 'cliOnPath' | 'version' | 'blockedReason'> | undefined;

export function buildCopilotInstallReport(input: {
  cliOnPath: boolean;
  version?: string;
  tokenConfigured: boolean;
  authenticationVerified: boolean;
}): CopilotInstallReport {
  if (!input.cliOnPath) {
    return {
      cliOnPath: false,
      authStatus: 'unknown',
      authenticated: false,
      blockedReason: 'GitHub Copilot CLI is not installed on this machine.',
      loginCommand: 'copilot login',
    };
  }
  return {
    cliOnPath: true,
    ...(input.version ? { version: input.version } : {}),
    authStatus: input.authenticationVerified
      ? 'verified'
      : input.tokenConfigured
        ? 'configured-via-environment'
        : 'unknown',
    authenticated: input.authenticationVerified,
    blockedReason: input.authenticationVerified
      ? undefined
      : input.tokenConfigured
        ? 'GitHub Copilot login has not been live-verified. The next dispatch validates it.'
        : 'GitHub Copilot CLI is installed, but login is not verified. Run `copilot login` if dispatch reports an authentication error.',
    loginCommand: 'copilot login',
  };
}

/**
 * Local, non-networking inspection. A binary does not prove authentication;
 * Workforce validates login when a run is dispatched and reports CLI auth errors.
 */
export function copilotInstallReport(): CopilotInstallReport {
  if (!cachedInstallation) {
    const entry = locateCopilot();
    if (!entry) {
      cachedInstallation = {
        cliOnPath: false,
        blockedReason: 'GitHub Copilot CLI is not installed on this machine.',
      };
    } else {
      const version = spawnSync(entry.node, [...(entry.script ? [entry.script] : []), 'version'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 5_000,
      });
      const rawVersion = String(version.stdout ?? version.stderr ?? '').trim();
      const parsedVersion = rawVersion.match(/(?:GitHub Copilot CLI\s+)?([0-9]+\.[0-9]+\.[0-9]+)/i)?.[1];
      cachedInstallation = {
        cliOnPath: true,
        ...(parsedVersion ? { version: parsedVersion } : {}),
      };
    }
  }
  if (!cachedInstallation.cliOnPath) {
    return buildCopilotInstallReport({
      cliOnPath: false,
      tokenConfigured: false,
      authenticationVerified: false,
    });
  }
  const tokenConfigured = Boolean(
    process.env.COPILOT_GITHUB_TOKEN
    || process.env.GH_TOKEN
    || process.env.GITHUB_TOKEN,
  );
  return buildCopilotInstallReport({
    cliOnPath: true,
    version: cachedInstallation.version,
    tokenConfigured,
    authenticationVerified: copilotAuthenticationVerified(),
  });
}
