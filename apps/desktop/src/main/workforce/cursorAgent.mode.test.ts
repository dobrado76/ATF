import { describe, expect, it } from 'vitest';
import { ctoCliMode, cursorModeArgs, resolveAgentMode, resumeSessionId } from './cursorAgent.js';

describe('Chief of Staff Cursor mode', () => {
  it('leaves Agent off the CLI flag, because the default is Agent and the flag only accepts plan or ask', () => {
    expect(cursorModeArgs('agent')).toEqual([]);
    expect(cursorModeArgs(undefined)).toEqual([]);
    expect(cursorModeArgs('plan')).toEqual(['--mode', 'plan']);
    expect(cursorModeArgs('ask')).toEqual(['--mode', 'ask']);
  });

  it('forces Chief of Staff / CTO CLI runs to stay read-only so main is never edited directly', () => {
    expect(ctoCliMode('agent')).toBe('ask');
    expect(ctoCliMode('ask')).toBe('ask');
    expect(ctoCliMode('plan')).toBe('plan');
    expect(ctoCliMode(undefined)).toBe('ask');
    expect(cursorModeArgs(ctoCliMode('agent'))).toEqual(['--mode', 'ask']);
  });

  it('uses Agent when nothing was saved, and prefers the message over the draft', () => {
    expect(resolveAgentMode({})).toBe('agent');
    expect(resolveAgentMode({ saved: 'ask', draft: 'plan', requested: 'agent' })).toBe('agent');
    expect(resolveAgentMode({ saved: 'ask', draft: 'plan' })).toBe('plan');
    expect(resolveAgentMode({ saved: 'ask' })).toBe('ask');
  });

  it('does not resume an Ask session when the conversation is now Agent', () => {
    expect(resumeSessionId(undefined, 'agent')).toBeUndefined();
    expect(resumeSessionId({ sessionId: 'old-ask' }, 'agent')).toBeUndefined();
    expect(resumeSessionId({ sessionId: 'old-ask', mode: 'ask' }, 'agent')).toBeUndefined();
    expect(resumeSessionId({ sessionId: 'agent-chat', mode: 'agent' }, 'agent')).toBe('agent-chat');
    expect(resumeSessionId({ sessionId: 'agent-chat', mode: 'agent' }, 'ask')).toBeUndefined();
  });
});
