import { describe, expect, it } from 'vitest';
import { CURSOR_MODEL_FALLBACK, cursorModelArg } from './cursorAgent.js';

describe('cursorModelArg', () => {
  it('omits empty and auto so the CLI uses the account default', () => {
    expect(cursorModelArg(undefined)).toBeUndefined();
    expect(cursorModelArg(null)).toBeUndefined();
    expect(cursorModelArg('')).toBeUndefined();
    expect(cursorModelArg('   ')).toBeUndefined();
    expect(cursorModelArg('auto')).toBeUndefined();
  });

  it('passes through explicit Cursor model ids', () => {
    expect(cursorModelArg('composer-2.5')).toBe('composer-2.5');
    expect(cursorModelArg(' gpt-5.2 ')).toBe('gpt-5.2');
    expect(cursorModelArg('gemini-4-neon')).toBe('gemini-4-neon');
  });
});

describe('CURSOR_MODEL_FALLBACK', () => {
  it('includes Gemini 4 Neon as a real Cursor --model slug', () => {
    expect(CURSOR_MODEL_FALLBACK.some((m) => m.id === 'gemini-4-neon')).toBe(true);
  });
});
