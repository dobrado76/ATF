import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COPILOT_MODEL_FALLBACK, copilotModelArg, parseCopilotModelsOutput, readCopilotUsageFile } from './copilotAgent.js';

describe('copilotModelArg', () => {
  it('omits empty and auto so the CLI uses the account default', () => {
    expect(copilotModelArg(undefined)).toBeUndefined();
    expect(copilotModelArg(null)).toBeUndefined();
    expect(copilotModelArg('')).toBeUndefined();
    expect(copilotModelArg('   ')).toBeUndefined();
    expect(copilotModelArg('auto')).toBeUndefined();
  });

  it('passes through explicit Copilot model ids', () => {
    expect(copilotModelArg('gpt-6.3-astra')).toBe('gpt-6.3-astra');
    expect(copilotModelArg(' gpt-5.3-codex ')).toBe('gpt-5.3-codex');
    expect(copilotModelArg('gemini-4-neon')).toBe('gemini-4-neon');
  });
});

describe('COPILOT_MODEL_FALLBACK', () => {
  it('includes Gemini 4 Neon as a CLI-advertised model slug', () => {
    expect(COPILOT_MODEL_FALLBACK.some((m) => m.id === 'gemini-4-neon')).toBe(true);
  });

  it('parses the installed CLI model error listing instead of guessing', () => {
    const models = parseCopilotModelsOutput('error: value is required\\n[possible values: auto, gpt-6.3-astra, gemini-4-neon]');
    expect(models.map((model) => model.id)).toEqual(['auto', 'gpt-6.3-astra', 'gemini-4-neon']);
  });

  it('reads final usage statistics without inventing token costs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-usage-'));
    const file = path.join(dir, 'usage.json');
    fs.writeFileSync(file, JSON.stringify({
      input_tokens: 120,
      output_tokens: 30,
      cache_tokens: 18,
      reasoning_tokens: 7,
      ai_credits: 1.25,
      premium_requests: 1,
    }));
    try {
      expect(readCopilotUsageFile(file)).toEqual({
        inputTokens: 120,
        outputTokens: 30,
        cacheTokens: 18,
        reasoningTokens: 7,
        aiCredits: 1.25,
        premiumRequests: 1,
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
