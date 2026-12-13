/**
 * Maps official Cursor event envelopes into MCC activity records.
 * Unknown shapes produce nothing. This module does not invent tool output.
 */

export type ActivitySource = 'cursor_cli' | 'cursor_sdk' | 'cursor_acp';

export type NormalizedActivity = {
  kind:
    | 'assistant_delta'
    | 'thinking'
    | 'tool'
    | 'file'
    | 'diff'
    | 'terminal'
    | 'permission'
    | 'status'
    | 'usage';
  source: ActivitySource;
  callId?: string;
  name?: string;
  status?: string;
  text?: string;
  path?: string;
  command?: string;
  output?: string;
  exitCode?: number;
  patch?: string;
  args?: unknown;
  result?: unknown;
  inputTokens?: number;
  outputTokens?: number;
};

type ToolBag = Record<string, { args?: Record<string, unknown>; result?: Record<string, unknown> } | undefined>;

function textFromContent(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content
    .map((block) => (block && typeof block === 'object' && (block as { type?: string }).type === 'text' ? String((block as { text?: unknown }).text ?? '') : ''))
    .join('');
}

function bound(value: string | undefined, limit = 8000): string | undefined {
  if (value === undefined) return undefined;
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n… truncated by MCC`;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function successContent(result: Record<string, unknown> | undefined): string | undefined {
  const success = asRecord(result?.success);
  return typeof success?.content === 'string' ? bound(success.content) : undefined;
}

function cliTool(raw: Record<string, unknown>): NormalizedActivity[] {
  const bag = asRecord(raw.tool_call) as ToolBag | undefined;
  const callId = typeof raw.call_id === 'string' ? raw.call_id : undefined;
  const status = raw.subtype === 'completed' ? 'completed' : raw.subtype === 'started' ? 'running' : undefined;
  if (!bag) return [];
  const read = bag.readToolCall;
  if (read) {
    return [{
      kind: 'file',
      source: 'cursor_cli',
      callId,
      name: 'read',
      status,
      path: typeof read.args?.path === 'string' ? read.args.path : undefined,
      output: successContent(read.result),
      args: read.args,
      result: read.result,
    }];
  }
  const write = bag.writeToolCall;
  if (write) {
    const patch = typeof write.result?.diff === 'string' ? write.result.diff : typeof write.args?.diff === 'string' ? write.args.diff : undefined;
    return [{
      kind: patch ? 'diff' : 'file',
      source: 'cursor_cli',
      callId,
      name: 'write',
      status,
      path: typeof write.args?.path === 'string' ? write.args.path : undefined,
      patch: bound(patch),
      output: typeof write.args?.fileText === 'string' ? bound(write.args.fileText) : undefined,
      args: write.args,
      result: write.result,
    }];
  }
  const edit = bag.editToolCall;
  if (edit) {
    const patch = typeof edit.result?.diff === 'string'
      ? edit.result.diff
      : typeof edit.args?.diff === 'string'
        ? edit.args.diff
        : typeof edit.result?.patch === 'string'
          ? edit.result.patch
          : undefined;
    return [{
      kind: patch ? 'diff' : 'file',
      source: 'cursor_cli',
      callId,
      name: 'edit',
      status,
      path: typeof edit.args?.path === 'string' ? edit.args.path : undefined,
      patch: bound(patch),
      args: edit.args,
      result: edit.result,
    }];
  }
  const shell = bag.shellToolCall;
  if (shell) {
    const command = typeof shell.args?.command === 'string' ? shell.args.command : undefined;
    const output = typeof shell.result?.stdout === 'string'
      ? shell.result.stdout
      : typeof shell.result?.output === 'string'
        ? shell.result.output
        : undefined;
    const exitCode = typeof shell.result?.exitCode === 'number' ? shell.result.exitCode : undefined;
    return [{
      kind: 'terminal',
      source: 'cursor_cli',
      callId,
      name: 'shell',
      status: exitCode === undefined ? status : exitCode === 0 ? 'completed' : 'error',
      command,
      output: bound(output),
      exitCode,
      args: shell.args,
      result: shell.result,
    }];
  }
  const fn = asRecord(bag.function);
  if (fn) {
    const name = typeof fn.name === 'string' ? fn.name : 'function';
    const command = typeof asRecord(fn.arguments)?.command === 'string' ? String(asRecord(fn.arguments)?.command) : undefined;
    if (command || name === 'shell' || name === 'terminal') {
      return [{ kind: 'terminal', source: 'cursor_cli', callId, name, status, command, args: fn.arguments, result: fn }];
    }
    return [{ kind: 'tool', source: 'cursor_cli', callId, name, status, args: fn.arguments, result: fn }];
  }
  const name = Object.keys(bag)[0];
  if (!name) return [];
  return [{
    kind: 'tool',
    source: 'cursor_cli',
    callId,
    name,
    status,
    args: bag[name]?.args,
    result: bag[name]?.result,
  }];
}

/**
 * `--stream-partial-output` emits duplicate assistant flushes.
 * Append only when `timestamp_ms` is present and `model_call_id` is absent.
 */
export function partialAssistantAction(raw: unknown): 'append' | 'skip' | 'not-assistant' {
  const event = asRecord(raw);
  if (!event || event.type !== 'assistant') return 'not-assistant';
  const hasTimestamp = typeof event.timestamp_ms === 'number';
  const hasModelCall = typeof event.model_call_id === 'string' && event.model_call_id.length > 0;
  if (hasTimestamp && !hasModelCall) return 'append';
  return 'skip';
}

/** One NDJSON object from `agent --output-format stream-json`. */
export function mapCursorCliLine(raw: unknown, options?: { partial?: boolean }): NormalizedActivity[] {
  const event = asRecord(raw);
  if (!event || typeof event.type !== 'string') return [];
  if (event.type === 'assistant') {
    if (options?.partial && partialAssistantAction(event) !== 'append') return [];
    if (!options?.partial && typeof event.model_call_id === 'string') return [];
    const text = bound(textFromContent(asRecord(event.message)?.content));
    if (!text) return [];
    return [{ kind: 'assistant_delta', source: 'cursor_cli', text }];
  }
  if (event.type === 'tool_call') return cliTool(event);
  if (event.type === 'result') {
    return [{
      kind: 'status',
      source: 'cursor_cli',
      status: typeof event.subtype === 'string' ? event.subtype : 'finished',
      text: typeof event.result === 'string' ? event.result : undefined,
    }];
  }
  if (event.type === 'system') {
    return [{
      kind: 'status',
      source: 'cursor_cli',
      status: typeof event.subtype === 'string' ? event.subtype : 'system',
      text: typeof event.model === 'string' ? event.model : undefined,
      callId: typeof event.session_id === 'string' ? event.session_id : undefined,
    }];
  }
  if (event.type === 'user') return [];
  return [];
}

/** One `SDKMessage` from `@cursor/sdk` `run.stream()`. */
export function mapCursorSdkMessage(raw: unknown): NormalizedActivity[] {
  const event = asRecord(raw);
  if (!event || typeof event.type !== 'string') return [];
  if (event.type === 'assistant') {
    const text = textFromContent(asRecord(event.message)?.content);
    if (!text) return [];
    return [{ kind: 'assistant_delta', source: 'cursor_sdk', text }];
  }
  if (event.type === 'thinking') {
    return [{ kind: 'thinking', source: 'cursor_sdk', text: typeof event.text === 'string' ? event.text : '' }];
  }
  if (event.type === 'tool_call') {
    const name = typeof event.name === 'string' ? event.name : 'tool';
    const args = event.args;
    const result = event.result;
    const path = asRecord(args)?.path;
    const filePath = typeof path === 'string' ? path : undefined;
    const command = asRecord(args)?.command;
    if (name === 'shell' || name === 'terminal' || typeof command === 'string') {
      return [{
        kind: 'terminal',
        source: 'cursor_sdk',
        callId: typeof event.call_id === 'string' ? event.call_id : undefined,
        name,
        status: typeof event.status === 'string' ? event.status : undefined,
        command: typeof command === 'string' ? command : undefined,
        output: typeof asRecord(result)?.stdout === 'string' ? String(asRecord(result)?.stdout) : undefined,
        exitCode: typeof asRecord(result)?.exitCode === 'number' ? Number(asRecord(result)?.exitCode) : undefined,
        args,
        result,
      }];
    }
    if (filePath && (name.includes('edit') || name.includes('write') || typeof asRecord(result)?.diff === 'string')) {
      return [{
        kind: 'diff',
        source: 'cursor_sdk',
        callId: typeof event.call_id === 'string' ? event.call_id : undefined,
        name,
        status: typeof event.status === 'string' ? event.status : undefined,
        path: filePath,
        patch: typeof asRecord(result)?.diff === 'string' ? String(asRecord(result)?.diff) : undefined,
        args,
        result,
      }];
    }
    if (filePath) {
      return [{
        kind: 'file',
        source: 'cursor_sdk',
        callId: typeof event.call_id === 'string' ? event.call_id : undefined,
        name,
        status: typeof event.status === 'string' ? event.status : undefined,
        path: filePath,
        args,
        result,
      }];
    }
    return [{
      kind: 'tool',
      source: 'cursor_sdk',
      callId: typeof event.call_id === 'string' ? event.call_id : undefined,
      name,
      status: typeof event.status === 'string' ? event.status : undefined,
      args,
      result,
    }];
  }
  if (event.type === 'usage') {
    const usage = asRecord(event.usage);
    return [{
      kind: 'usage',
      source: 'cursor_sdk',
      inputTokens: typeof usage?.inputTokens === 'number' ? usage.inputTokens : undefined,
      outputTokens: typeof usage?.outputTokens === 'number' ? usage.outputTokens : undefined,
    }];
  }
  if (event.type === 'status' || event.type === 'task' || event.type === 'request') {
    return [{
      kind: event.type === 'request' ? 'permission' : 'status',
      source: 'cursor_sdk',
      status: typeof event.status === 'string' ? event.status : event.type,
      text: typeof event.message === 'string' ? event.message : typeof event.text === 'string' ? event.text : undefined,
      callId: typeof event.request_id === 'string' ? event.request_id : undefined,
    }];
  }
  return [];
}

function acpText(update: Record<string, unknown>): string {
  const content = asRecord(update.content);
  if (typeof content?.text === 'string') return content.text;
  if (typeof update.text === 'string') return update.text;
  return '';
}

/** One ACP `session/update` params object, or the inner `update`. */
export function mapCursorAcpUpdate(raw: unknown): NormalizedActivity[] {
  const envelope = asRecord(raw);
  if (!envelope) return [];
  const params = asRecord(envelope.params) ?? envelope;
  const update = asRecord(params.update) ?? params;
  const sessionUpdate = typeof update.sessionUpdate === 'string' ? update.sessionUpdate : '';
  if (sessionUpdate === 'agent_message_chunk') {
    const text = acpText(update);
    return text ? [{ kind: 'assistant_delta', source: 'cursor_acp', text }] : [];
  }
  if (sessionUpdate === 'agent_thought_chunk') {
    const text = acpText(update);
    return text ? [{ kind: 'thinking', source: 'cursor_acp', text }] : [];
  }
  if (sessionUpdate === 'tool_call' || sessionUpdate === 'tool_call_update') {
    const toolCall = asRecord(update.toolCall) ?? update;
    const callId = typeof toolCall.toolCallId === 'string' ? toolCall.toolCallId : typeof update.toolCallId === 'string' ? update.toolCallId : undefined;
    const name = typeof toolCall.title === 'string' ? toolCall.title : typeof toolCall.kind === 'string' ? toolCall.kind : 'tool';
    const rawInput = asRecord(toolCall.rawInput);
    const command = typeof rawInput?.command === 'string' ? rawInput.command : undefined;
    const kind = typeof toolCall.kind === 'string' ? toolCall.kind : '';
    if (kind === 'execute' || command) {
      return [{
        kind: 'terminal',
        source: 'cursor_acp',
        callId,
        name,
        status: typeof toolCall.status === 'string' ? toolCall.status : undefined,
        command,
        args: rawInput,
        result: toolCall.rawOutput,
      }];
    }
    const locations = Array.isArray(toolCall.locations) ? toolCall.locations : [];
    const first = asRecord(locations[0]);
    const filePath = typeof first?.path === 'string' ? first.path : typeof rawInput?.path === 'string' ? rawInput.path : undefined;
    if (filePath && (kind === 'edit' || kind === 'delete')) {
      return [{
        kind: 'diff',
        source: 'cursor_acp',
        callId,
        name,
        status: typeof toolCall.status === 'string' ? toolCall.status : undefined,
        path: filePath,
        args: rawInput,
        result: toolCall.rawOutput,
      }];
    }
    if (filePath) {
      return [{
        kind: 'file',
        source: 'cursor_acp',
        callId,
        name,
        status: typeof toolCall.status === 'string' ? toolCall.status : undefined,
        path: filePath,
        args: rawInput,
        result: toolCall.rawOutput,
      }];
    }
    return [{
      kind: 'tool',
      source: 'cursor_acp',
      callId,
      name,
      status: typeof toolCall.status === 'string' ? toolCall.status : undefined,
      args: rawInput,
      result: toolCall.rawOutput,
    }];
  }
  if (sessionUpdate === 'current_mode_update') {
    return [{
      kind: 'status',
      source: 'cursor_acp',
      status: 'mode',
      text: typeof asRecord(update.currentMode)?.id === 'string' ? String(asRecord(update.currentMode)?.id) : undefined,
    }];
  }
  return [];
}
