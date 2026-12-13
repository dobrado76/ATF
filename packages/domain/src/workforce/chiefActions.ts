export type ChiefAction =
  | { action: 'reboot_bcc' }
  | { action: 'push_main'; includeUncommitted?: boolean; commitMessage?: string }
  | { action: 'approve_and_merge'; taskId: string; push?: boolean };

export type ParsedChiefAction =
  | { ok: true; command: ChiefAction }
  | { ok: false; message: string };

/**
 * Parses fenced ```chief-action JSON blocks emitted by the Chief of Staff when
 * executing an explicit owner directive (reboot BCC, push main, approve & merge).
 */
export function parseChiefActionBlocks(reply: string): ParsedChiefAction[] {
  const out: ParsedChiefAction[] = [];
  for (const match of reply.matchAll(/```chief-action\s*\n([\s\S]*?)```/g)) {
    const body = match[1]?.trim();
    if (!body) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      out.push({ ok: false, message: 'Chief action block is not valid JSON.' });
      continue;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      out.push({ ok: false, message: 'Chief action block must be a JSON object.' });
      continue;
    }
    const row = raw as Record<string, unknown>;
    const action = typeof row.action === 'string' ? row.action.trim() : '';
    if (action === 'reboot_bcc') {
      out.push({ ok: true, command: { action: 'reboot_bcc' } });
      continue;
    }
    if (action === 'push_main') {
      const includeUncommitted = row.includeUncommitted === true;
      const commitMessage = typeof row.commitMessage === 'string' && row.commitMessage.trim()
        ? row.commitMessage.trim()
        : undefined;
      out.push({
        ok: true,
        command: {
          action: 'push_main',
          ...(includeUncommitted ? { includeUncommitted: true } : {}),
          ...(commitMessage ? { commitMessage } : {}),
        },
      });
      continue;
    }
    if (action === 'approve_and_merge') {
      const taskId = typeof row.taskId === 'string' ? row.taskId.trim() : '';
      if (!taskId) {
        out.push({ ok: false, message: 'approve_and_merge requires a taskId.' });
        continue;
      }
      out.push({
        ok: true,
        command: {
          action: 'approve_and_merge',
          taskId,
          ...(row.push === true ? { push: true } : {}),
        },
      });
      continue;
    }
    out.push({ ok: false, message: `Unknown chief action "${action || '(empty)'}".` });
  }
  return out;
}
