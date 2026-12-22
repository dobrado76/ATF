/**
 * One-line session progress for Status / phone strips.
 * Prefers the latest agent_activity event; falls back to a recent status line.
 */

type SessionEvent = {
  title: string;
  category: string;
  at: string;
  actorEmployeeId?: string;
  detail?: string;
};

function activityHint(detail?: string): string | null {
  if (!detail) return null;
  try {
    const parsed = JSON.parse(detail) as {
      kind?: string;
      name?: string;
      path?: string;
      command?: string;
      text?: string;
      status?: string;
    };
    if (!parsed || typeof parsed.kind !== 'string') return null;
    if (parsed.kind === 'assistant_delta' && parsed.text?.trim()) {
      const text = parsed.text.trim().replace(/\s+/g, ' ');
      return text.length > 120 ? `${text.slice(0, 117)}…` : text;
    }
    if (parsed.path) return parsed.path;
    if (parsed.command) {
      const cmd = parsed.command.trim().replace(/\s+/g, ' ');
      return cmd.length > 120 ? `${cmd.slice(0, 117)}…` : cmd;
    }
    if (parsed.name) return parsed.name;
    if (parsed.text?.trim()) {
      const text = parsed.text.trim().replace(/\s+/g, ' ');
      return text.length > 120 ? `${text.slice(0, 117)}…` : text;
    }
    return parsed.kind;
  } catch {
    return null;
  }
}

/** Latest meaningful session line for an employee, newest first. */
export function lastSessionActivityLine(
  events: readonly SessionEvent[],
  employeeId: string | undefined,
): string | null {
  if (!employeeId) return null;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]!;
    if (event.actorEmployeeId !== employeeId) continue;
    if (event.category === 'agent_activity') {
      return activityHint(event.detail) ?? event.title.slice(0, 120);
    }
  }
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i]!;
    if (event.actorEmployeeId !== employeeId) continue;
    if (event.category === 'status' && /started|working|copilot|branch|queued/i.test(event.title)) {
      return event.title.slice(0, 120);
    }
  }
  return null;
}
