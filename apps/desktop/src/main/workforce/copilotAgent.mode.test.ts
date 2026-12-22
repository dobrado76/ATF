import { describe, expect, it } from 'vitest';
import { copilotModeArgs, copilotPermissionArgs, copilotRunArgs, copilotWorkspaceError, ctoCliMode, parseCopilotJsonOutput, resolveAgentMode, resumeSessionId } from './copilotAgent.js';

describe('GitHub Copilot modes and safety', () => {
  it('maps ATF composer modes to the Copilot CLI modes', () => {
    expect(copilotModeArgs('agent')).toEqual(['--mode', 'autopilot']);
    expect(copilotModeArgs(undefined)).toEqual(['--mode', 'autopilot']);
    expect(copilotModeArgs('plan')).toEqual(['--mode', 'plan']);
    expect(copilotModeArgs('ask')).toEqual(['--mode', 'interactive']);
  });

  it('forces Chief of Staff / CTO CLI runs to stay read-only so main is never edited directly', () => {
    expect(ctoCliMode('agent')).toBe('ask');
    expect(ctoCliMode('ask')).toBe('ask');
    expect(ctoCliMode('plan')).toBe('plan');
    expect(ctoCliMode(undefined)).toBe('ask');
    expect(copilotModeArgs(ctoCliMode('agent'))).toEqual(['--mode', 'interactive']);
    expect(copilotPermissionArgs(false)).toContain('--deny-tool=write');
    expect(copilotPermissionArgs(false)).toContain('--deny-tool=shell(git push)');
  });

  it('uses precise editing permissions and never enables all tools or paths', () => {
    const args = copilotRunArgs({
      prompt: 'Implement the assignment',
      cwd: 'C:\\worktree',
      mode: 'agent',
      model: 'gpt-6.3-astra',
      resume: 'session-1',
      editing: true,
      usageFile: 'C:\\tmp\\usage.json',
    });
    expect(args).toEqual(expect.arrayContaining([
      '-p',
      'Implement the assignment',
      '--output-format',
      'json',
      '-C',
      'C:\\worktree',
      '--mode',
      'autopilot',
      '--allow-tool=write',
      '--deny-tool=shell(git push)',
      '--deny-tool=shell(git reset --hard)',
      '--resume',
      'session-1',
      '--model',
      'gpt-6.3-astra',
      '--usage-output-file',
      'C:\\tmp\\usage.json',
    ]));
    expect(args).not.toContain('--allow-all');
    expect(args).not.toContain('--yolo');
  });

  it('blocks editing runs at the repository root but permits isolated worktrees', () => {
    expect(copilotWorkspaceError({
      cwd: 'C:\\worktrees\\assignment-1',
      editing: true,
    })).toMatch(/explicit repository root/i);
    expect(copilotWorkspaceError({
      cwd: 'C:\\repo',
      repositoryRoot: 'C:\\repo',
      editing: true,
    })).toMatch(/isolated branch\/worktree/i);
    expect(copilotWorkspaceError({
      cwd: 'C:\\worktrees\\assignment-1',
      repositoryRoot: 'C:\\repo',
      editing: true,
    })).toBeUndefined();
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

  it('parses Copilot JSONL final output, sessions, errors, and usage metadata', () => {
    expect(parseCopilotJsonOutput([
      '{"type":"session.start","session_id":"copilot-session"}',
      '{"type":"assistant.message","message":{"content":[{"text":"Done safely."}]}}',
      '{"type":"result","result":"Done safely.","duration_ms":42}',
    ].join('\n'))).toEqual({
      text: 'Done safely.',
      sessionId: 'copilot-session',
      durationMs: 42,
    });
    expect(parseCopilotJsonOutput('{"type":"error","error":"login required"}')).toMatchObject({
      isError: true,
      error: 'login required',
    });
  });
});
