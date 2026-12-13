import { describe, expect, it } from 'vitest';
import { mapCursorAcpUpdate, mapCursorCliLine, mapCursorSdkMessage, partialAssistantAction } from './cursorActivity.js';

describe('cursor activity mapping', () => {
  it('maps the documented stream-json read and write events without inventing a diff', () => {
    const read = mapCursorCliLine({
      type: 'tool_call',
      subtype: 'completed',
      call_id: 'toolu_read',
      tool_call: {
        readToolCall: {
          args: { path: 'README.md' },
          result: { success: { content: '# Project', totalLines: 1 } },
        },
      },
    });
    expect(read[0]).toMatchObject({ kind: 'file', path: 'README.md', output: '# Project', source: 'cursor_cli' });

    const write = mapCursorCliLine({
      type: 'tool_call',
      subtype: 'started',
      call_id: 'toolu_write',
      tool_call: { writeToolCall: { args: { path: 'summary.txt', fileText: 'hello' } } },
    });
    expect(write[0]?.kind).toBe('file');
    expect(write[0]?.patch).toBeUndefined();
    expect(write[0]?.output).toBe('hello');
  });

  it('keeps partial assistant deltas and drops the documented duplicate flushes', () => {
    const delta = { type: 'assistant', timestamp_ms: 10, message: { content: [{ type: 'text', text: 'Hello' }] } };
    const flush = { type: 'assistant', timestamp_ms: 11, model_call_id: 'call-1', message: { content: [{ type: 'text', text: 'Hello' }] } };
    const finalFlush = { type: 'assistant', message: { content: [{ type: 'text', text: 'Hello' }] } };
    expect(partialAssistantAction(delta)).toBe('append');
    expect(partialAssistantAction(flush)).toBe('skip');
    expect(partialAssistantAction(finalFlush)).toBe('skip');
    expect(mapCursorCliLine(delta, { partial: true })[0]?.text).toBe('Hello');
    expect(mapCursorCliLine(flush, { partial: true })).toEqual([]);
    expect(mapCursorCliLine(finalFlush)[0]?.text).toBe('Hello');
  });

  it('maps SDK tool, thinking, and usage envelopes and ignores unknown types', () => {
    expect(mapCursorSdkMessage({ type: 'thinking', text: 'Looking at the file.' })[0]).toMatchObject({ kind: 'thinking', source: 'cursor_sdk' });
    expect(mapCursorSdkMessage({
      type: 'tool_call',
      call_id: 'c1',
      name: 'shell',
      status: 'completed',
      args: { command: 'npm test' },
      result: { stdout: '38 passed', exitCode: 0 },
    })[0]).toMatchObject({ kind: 'terminal', command: 'npm test', exitCode: 0, output: '38 passed' });
    expect(mapCursorSdkMessage({ type: 'usage', usage: { inputTokens: 3, outputTokens: 4 } })[0]).toMatchObject({ inputTokens: 3, outputTokens: 4 });
    expect(mapCursorSdkMessage({ type: 'not-a-real-event' })).toEqual([]);
  });

  it('maps an ACP message chunk and leaves a terminal command absent when the update has none', () => {
    expect(mapCursorAcpUpdate({
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Working.' } } },
    })[0]).toMatchObject({ kind: 'assistant_delta', text: 'Working.', source: 'cursor_acp' });
    const terminal = mapCursorAcpUpdate({
      sessionUpdate: 'tool_call_update',
      toolCall: { toolCallId: 't1', kind: 'execute', status: 'in_progress', title: 'Terminal' },
    })[0];
    expect(terminal?.kind).toBe('terminal');
    expect(terminal?.command).toBeUndefined();
  });
});
