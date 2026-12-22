import { describe, expect, it } from 'vitest';
import { cancelProviderExecution, executeMockProvider, listWorkforceProviders, providerUsage, validateProviderConnection } from '../apps/desktop/src/main/workforce/providers.js';
import { workforceBackgroundTick } from '@mmg/domain/workforce';

describe('workforce providers', () => {
  it('lists every required provider as not live-verified', () => {
    const ids = listWorkforceProviders().map((provider) => provider.id);
    expect(ids).toEqual(['copilot', 'claude_code', 'anthropic', 'codex', 'openai', 'gemini', 'grok', 'lm_studio']);
    expect(listWorkforceProviders().every((provider) => provider.liveVerified === false)).toBe(true);
  });

  it('mock dispatch does not require a network and live mode is not marked verified', () => {
    const mock = executeMockProvider({ providerId: 'copilot', taskTitle: 'Edit the view', live: false, hasCredential: false });
    expect(mock.ok).toBe(true);
    if (mock.ok) expect(mock.liveVerified).toBe(false);
    const live = executeMockProvider({ providerId: 'openai', taskTitle: 'Review', live: true, hasCredential: true });
    expect(live.ok).toBe(false);
    expect(workforceBackgroundTick().providerCalls).toBe(0);
  });

  it('refuses a paid fallback story by keeping LM Studio distinct from a coding agent', () => {
    const local = listWorkforceProviders().find((provider) => provider.id === 'lm_studio');
    expect(local?.runtime).toBe('local');
    expect(local?.capabilities).not.toContain('code');
    const claude = listWorkforceProviders().find((provider) => provider.id === 'claude_code');
    expect(claude?.note).toContain('not an Anthropic API key');
  });

  it('advertises marketing on providers used by Marketing templates so Marq can dispatch', () => {
    const providers = listWorkforceProviders();
    for (const id of ['openai', 'anthropic', 'gemini', 'grok', 'copilot', 'claude_code', 'codex', 'lm_studio'] as const) {
      const provider = providers.find((item) => item.id === id);
      expect(provider?.capabilities, `${id} must advertise marketing`).toContain('marketing');
    }
    expect(providers.find((item) => item.id === 'lm_studio')?.capabilities).toContain('marketing');
  });

  it('reports auth failure, unsupported cancel, and unknown cost without inventing telemetry', () => {
    const auth = validateProviderConnection({ providerId: 'openai', live: true, hasCredential: false });
    expect(auth.ok).toBe(false);
    expect(auth.liveVerified).toBe(false);
    expect(auth.message).toContain('nothing was sent');
    const cancel = cancelProviderExecution('copilot');
    expect(cancel.supported).toBe(false);
    const usage = providerUsage('claude_code');
    expect(usage.costPrecision).toBe('unknown');
    expect(usage.reportedCost).toBeUndefined();
    expect(usage.missingTelemetry.length).toBeGreaterThan(0);
  });
});
