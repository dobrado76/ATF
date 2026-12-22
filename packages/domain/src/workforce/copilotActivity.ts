/**
 * Maps GitHub Copilot CLI JSONL events into MCC activity records.
 * Unknown shapes produce nothing; this module never invents tool output.
 */
export type ActivitySource = 'copilot_cli';

export type NormalizedActivity = {
  kind: 'assistant_delta' | 'thinking' | 'tool' | 'file' | 'diff' | 'terminal' | 'permission' | 'status' | 'usage';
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

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function bound(value: string | undefined, limit = 8000): string | undefined {
  if (value === undefined) return undefined;
  return value.length <= limit ? value : `${value.slice(0, limit)}\n… truncated by MCC`;
}

function text(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (!Array.isArray(value)) return undefined;
  const joined = value.map((item) => {
    if (typeof item === 'string') return item;
    const part = record(item);
    return typeof part?.text === 'string' ? part.text : '';
  }).join('').trim();
  return joined || undefined;
}

export function mapCopilotCliLine(raw: unknown): NormalizedActivity[] {
  const event = record(raw);
  if (!event) return [];
  const type = typeof event.type === 'string' ? event.type : '';
  const message = record(event.message);
  const data = record(event.data);
  const tool = record(event.tool);
  const result = event.result ?? data?.result ?? tool?.result;
  const args = event.arguments ?? event.args ?? data?.arguments ?? tool?.arguments;
  const argRecord = record(args);
  const callId = typeof event.call_id === 'string'
    ? event.call_id
    : typeof event.tool_call_id === 'string'
      ? event.tool_call_id
      : undefined;
  const name = typeof event.tool_name === 'string'
    ? event.tool_name
    : typeof event.name === 'string'
      ? event.name
      : typeof tool?.name === 'string'
        ? tool.name
        : undefined;
  const status = typeof event.status === 'string'
    ? event.status
    : /_start$|started$/i.test(type)
      ? 'running'
      : /complete|finish|end$/i.test(type)
        ? 'completed'
        : undefined;

  if (/assistant|message.*delta/i.test(type)) {
    const value = text(event.text) ?? text(event.content) ?? text(message?.content) ?? text(data?.content);
    return value ? [{ kind: 'assistant_delta', source: 'copilot_cli', text: bound(value) }] : [];
  }
  if (type === 'result') {
    return [{
      kind: 'status',
      source: 'copilot_cli',
      status: event.is_error === true ? 'error' : 'finished',
      text: text(event.result),
      callId: typeof event.session_id === 'string' ? event.session_id : undefined,
    }];
  }
  if (/usage/i.test(type)) {
    const usage = record(event.usage) ?? event;
    return [{
      kind: 'usage',
      source: 'copilot_cli',
      inputTokens: typeof usage.input_tokens === 'number' ? usage.input_tokens : undefined,
      outputTokens: typeof usage.output_tokens === 'number' ? usage.output_tokens : undefined,
    }];
  }
  if (/permission/i.test(type)) {
    return [{
      kind: 'permission',
      source: 'copilot_cli',
      callId,
      name,
      status,
      command: typeof argRecord?.command === 'string' ? argRecord.command : undefined,
      path: typeof argRecord?.path === 'string' ? argRecord.path : undefined,
      args,
    }];
  }
  if (/tool|shell|terminal|file|write|edit|read/i.test(type) || name) {
    const command = typeof argRecord?.command === 'string'
      ? argRecord.command
      : typeof argRecord?.cmd === 'string'
        ? argRecord.cmd
        : undefined;
    const filePath = typeof argRecord?.path === 'string'
      ? argRecord.path
      : typeof argRecord?.file_path === 'string'
        ? argRecord.file_path
        : undefined;
    const diff = typeof record(result)?.diff === 'string'
      ? String(record(result)?.diff)
      : typeof argRecord?.diff === 'string'
        ? argRecord.diff
        : undefined;
    const output = text(record(result)?.stdout)
      ?? text(record(result)?.output)
      ?? text(result);
    if (command || /shell|terminal/i.test(`${type} ${name ?? ''}`)) {
      return [{
        kind: 'terminal',
        source: 'copilot_cli',
        callId,
        name: name ?? 'shell',
        status,
        command,
        output: bound(output),
        exitCode: typeof record(result)?.exitCode === 'number'
          ? Number(record(result)?.exitCode)
          : undefined,
        args,
        result,
      }];
    }
    if (filePath || /read|write|edit|file/i.test(`${type} ${name ?? ''}`)) {
      return [{
        kind: diff ? 'diff' : 'file',
        source: 'copilot_cli',
        callId,
        name: name ?? 'file',
        status,
        path: filePath,
        patch: bound(diff),
        output: bound(output),
        args,
        result,
      }];
    }
    return [{ kind: 'tool', source: 'copilot_cli', callId, name: name ?? 'tool', status, args, result }];
  }
  if (/session|system|status/i.test(type)) {
    return [{
      kind: 'status',
      source: 'copilot_cli',
      status,
      text: text(event.message) ?? text(event.text),
      callId: typeof event.session_id === 'string' ? event.session_id : undefined,
    }];
  }
  return [];
}
