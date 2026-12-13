import { describe, expect, it } from 'vitest';
import { selectCompletionAdapter } from './providerSelection.js';

describe('selectCompletionAdapter — OpenAI BYOK standing disclosure', () => {
  const openaiBase = {
    providerId: 'openai' as const,
    aiEnabled: true,
    aiKind: 'openai_compatible' as const,
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  };

  it('accepts OpenAI when a BYOK key is present without a per-call disclosure flag', () => {
    const selected = selectCompletionAdapter({
      ...openaiBase,
      apiKey: 'sk-test-standing-byok',
    });
    expect(selected).toMatchObject({
      ok: true,
      kind: 'openai_compatible',
      baseUrl: openaiBase.baseUrl,
      model: openaiBase.model,
      apiKey: 'sk-test-standing-byok',
    });
  });

  it('accepts OpenAI BYOK even when disclosureAccepted is explicitly false (Phone / tool-loop path)', () => {
    const selected = selectCompletionAdapter({
      ...openaiBase,
      apiKey: 'sk-test-standing-byok',
      disclosureAccepted: false,
    });
    expect(selected.ok).toBe(true);
    if (selected.ok) {
      expect(selected.kind).toBe('openai_compatible');
    }
  });

  it('refuses OpenAI when no API key is configured, even if disclosureAccepted is true', () => {
    const selected = selectCompletionAdapter({
      ...openaiBase,
      disclosureAccepted: true,
    });
    expect(selected.ok).toBe(false);
    if (!selected.ok) {
      expect(selected.message).toMatch(/API key in Settings/i);
      expect(selected.message).toMatch(/disclosure acceptance/i);
      expect(selected.message).toMatch(/No model was called/);
    }
  });

  it('refuses OpenAI when the key is only whitespace', () => {
    expect(selectCompletionAdapter({ ...openaiBase, apiKey: '   ' }).ok).toBe(false);
  });

  it('still refuses loopback OpenAI even with a key', () => {
    const selected = selectCompletionAdapter({
      ...openaiBase,
      baseUrl: 'http://127.0.0.1:1234/v1',
      apiKey: 'sk-test',
    });
    expect(selected.ok).toBe(false);
    if (!selected.ok) {
      expect(selected.message).toMatch(/endpoint is local/i);
    }
  });

  it('leaves LM Studio unchanged (no BYOK disclosure gate)', () => {
    expect(
      selectCompletionAdapter({
        providerId: 'lm_studio',
        aiEnabled: true,
        aiKind: 'openai_compatible',
        baseUrl: 'http://127.0.0.1:1234/v1',
        model: 'local',
      }),
    ).toMatchObject({ ok: true, kind: 'openai_compatible' });
  });

  it('still refuses when AI assistance is disabled', () => {
    expect(
      selectCompletionAdapter({
        ...openaiBase,
        aiEnabled: false,
        apiKey: 'sk-test',
      }).ok,
    ).toBe(false);
  });

  it('supports Gemini, Grok, OpenRouter, and OpenAI-compatible BYOK endpoints', () => {
    expect(
      selectCompletionAdapter({
        providerId: 'gemini',
        aiEnabled: true,
        aiKind: 'openai_compatible',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        model: 'gemini-2.5-flash',
        apiKey: 'gem-key',
      }),
    ).toMatchObject({ ok: true, kind: 'openai_compatible', apiKey: 'gem-key' });

    expect(
      selectCompletionAdapter({
        providerId: 'grok',
        aiEnabled: true,
        aiKind: 'openai_compatible',
        baseUrl: 'https://api.x.ai/v1',
        model: 'grok-3',
        apiKey: 'xai-key',
      }),
    ).toMatchObject({ ok: true, kind: 'openai_compatible', apiKey: 'xai-key' });

    expect(
      selectCompletionAdapter({
        providerId: 'openrouter',
        aiEnabled: true,
        aiKind: 'openai_compatible',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
        apiKey: 'or-key',
      }),
    ).toMatchObject({ ok: true, kind: 'openai_compatible', apiKey: 'or-key' });

    expect(
      selectCompletionAdapter({
        providerId: 'openai_compatible',
        aiEnabled: true,
        aiKind: 'openai_compatible',
        baseUrl: 'http://127.0.0.1:8000/v1',
        model: 'local-vllm',
      }),
    ).toMatchObject({ ok: true, kind: 'openai_compatible' });

    expect(
      selectCompletionAdapter({
        providerId: 'gemini',
        aiEnabled: true,
        aiKind: 'openai_compatible',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        model: 'gemini-2.5-flash',
      }).ok,
    ).toBe(false);
  });
});
