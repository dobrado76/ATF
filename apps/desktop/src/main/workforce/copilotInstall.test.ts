import { describe, expect, it } from 'vitest';
import { buildCopilotInstallReport } from './copilotInstall.js';

describe('GitHub Copilot install and auth report', () => {
  it('blocks clearly when the CLI is missing', () => {
    const report = buildCopilotInstallReport({
      cliOnPath: false,
      tokenConfigured: true,
      authenticationVerified: true,
    });
    expect(report.cliOnPath).toBe(false);
    expect(report.authenticated).toBe(false);
    expect(report.blockedReason).toMatch(/not installed/i);
  });

  it('does not treat a binary or environment token as verified login', () => {
    const report = buildCopilotInstallReport({
      cliOnPath: true,
      version: '1.0.128',
      tokenConfigured: true,
      authenticationVerified: false,
    });
    expect(report).toMatchObject({
      cliOnPath: true,
      version: '1.0.128',
      authStatus: 'configured-via-environment',
      authenticated: false,
    });
    expect(report.blockedReason).toMatch(/not been live-verified/i);
  });

  it('reports verified authentication only after a successful CLI run', () => {
    const report = buildCopilotInstallReport({
      cliOnPath: true,
      tokenConfigured: false,
      authenticationVerified: true,
    });
    expect(report.authStatus).toBe('verified');
    expect(report.authenticated).toBe(true);
    expect(report.blockedReason).toBeUndefined();
  });
});
