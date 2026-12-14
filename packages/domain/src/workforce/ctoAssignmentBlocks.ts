import type { Employee, WorkKind, WorkforceSnapshot, WorkforceTask } from './engine.js';
import {
  AMENDABLE_ASSIGNMENT_LIFECYCLES,
  TERMINAL_ASSIGNMENT_LIFECYCLES,
  amendPendingAssignment,
  isAssignmentAmendable,
  isAssignmentRunning,
  type AmendAssignmentResult,
} from './amendAssignment.js';
import {
  canHandleSoftwareWork,
  resolveAssignmentRouting,
  type RoutingDecision,
} from './assignmentRouting.js';
import { suggestedRoleCodename } from './roleCodenames.js';

export type ParsedAssignmentBlock = {
  title: string;
  detail: string;
  /** Explicit target from `TaskId:` or `Amend:` in the fenced block. */
  taskId?: string;
  /**
   * Raw `Assignee:` line value when present (e.g. `Knorator · Knowledge Curator (MMG-EMP-…)`).
   * Stripped from `detail` so routing can honour it without leaking into Softeng prompts.
   */
  assigneeText?: string;
};

export type ResolveCtoAssignmentBlockInput = {
  snapshot: WorkforceSnapshot;
  engineerId: string;
  block: ParsedAssignmentBlock;
  /** Softeng engineer queue ids — preferred when several title matches exist. */
  queuedTaskIds?: readonly string[];
  isRunning?: boolean | ((taskId: string) => boolean);
};

export type ResolveCtoAssignmentBlockResult =
  | {
    kind: 'amend';
    taskId: string;
    title: string;
    criteria: string;
    amend: Extract<AmendAssignmentResult, { ok: true }>;
  }
  | {
    kind: 'create';
    title: string;
    criteria: string;
  }
  | {
    kind: 'reject';
    title: string;
    message: string;
    taskId?: string;
    offerStopAndAmend?: boolean;
  };

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'to', 'of', 'in', 'on', 'with', 'from', 'by',
  'at', 'as', 'is', 'be', 'into', 'over', 'under', 'via', 'vs',
]);

function normalizeParsedTaskId(raw: string | undefined): string | undefined {
  const cleaned = (raw ?? '').trim().replace(/^`|`$/g, '').trim();
  if (!cleaned) return undefined;
  // Ignore common placeholder values when Cosner/CTO writes an empty or "new" TaskId field.
  if (/^(?:none|new|n\/a|na|tbd|null|-|—|\(new\)|\(none\)|new\s+task)$/i.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

/** Pull an `Assignee:` metadata line out of a block body (any position). */
export function extractAssigneeLine(body: string): { assigneeText?: string; working: string } {
  const assigneeLine = /^assignee[ \t]*:[ \t]*([^\r\n]+)$/im.exec(body);
  if (!assigneeLine) return { working: body };
  return {
    assigneeText: assigneeLine[1]!.trim() || undefined,
    working: body.replace(assigneeLine[0], '').trim(),
  };
}

export type AssignmentBlockDelivery =
  | {
      outcome: 'softeng';
      target: Employee;
      workKind: WorkKind;
      routing: RoutingDecision;
    }
  | {
      outcome: 'tool_loop';
      target: Employee;
      workKind: WorkKind;
      routing: RoutingDecision;
    }
  | {
      outcome: 'blocked_no_engineer';
      workKind: 'software';
      routing: Extract<RoutingDecision, { outcome: 'blocked_no_engineer' }>;
      message: string;
    }
  | {
      outcome: 'unresolved_assignee';
      message: string;
    };

/**
 * Decide who should receive a Cosner/CTO assignment block.
 * Honours explicit `Assignee:` (wiki → Knorator, Softeng → engineer). When omitted, defaults to Softeng.
 */
export function planAssignmentBlockDelivery(input: {
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>;
  block: Pick<ParsedAssignmentBlock, 'title' | 'detail' | 'assigneeText'>;
  author: Employee;
  defaultEngineer?: Employee;
}): AssignmentBlockDelivery {
  const requested = resolveAssigneeFromText(input.snapshot, input.block.assigneeText);
  if (input.block.assigneeText?.trim() && !requested) {
    return {
      outcome: 'unresolved_assignee',
      message: `Could not resolve Assignee “${input.block.assigneeText.trim()}”.`,
    };
  }

  const fallback = requested ?? input.defaultEngineer ?? input.author;
  const routing = resolveAssignmentRouting({
    snapshot: input.snapshot,
    requestedEmployee: fallback,
    requestText: `${input.block.title}\n${input.block.detail}`.trim(),
  });

  if (routing.outcome === 'blocked_no_engineer') {
    return {
      outcome: 'blocked_no_engineer',
      workKind: 'software',
      routing,
      message: routing.reply,
    };
  }

  const target = routing.targetEmployee;
  const isDefaultSofteng = Boolean(input.defaultEngineer && target.id === input.defaultEngineer.id);
  const softengCapable = canHandleSoftwareWork(target, input.snapshot.positions);

  // Softeng worktree path: named Softeng seat, or software work on a code-capable engineer.
  if (isDefaultSofteng || (routing.workKind === 'software' && softengCapable)) {
    return {
      outcome: 'softeng',
      target,
      workKind: routing.workKind === 'software' ? 'software' : routing.workKind,
      routing,
    };
  }

  // Everyone else (Knorator wiki, writers, researchers, …) uses tool-loop dispatch.
  return {
    outcome: 'tool_loop',
    target,
    workKind: routing.workKind,
    routing,
  };
}

/**
 * Resolve a Cosner/CTO `Assignee:` value to an active employee.
 * Prefers an explicit employee id in parentheses, then display name / codename / title.
 */
export function resolveAssigneeFromText(
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>,
  assigneeText: string | undefined,
): Employee | undefined {
  const text = assigneeText?.trim();
  if (!text) return undefined;
  const active = snapshot.employees.filter((item) => item.status === 'active');
  if (!active.length) return undefined;

  const idMatch = /\b((?:MMG-)?EMP-[A-Z0-9]+)\b/i.exec(text);
  if (idMatch) {
    const needle = idMatch[1]!.toLowerCase();
    const byId = active.find((item) => item.id.toLowerCase() === needle);
    if (byId) return byId;
  }

  const beforeParen = text.replace(/\([^)]*\)\s*$/u, '').trim();
  const namePart = (beforeParen.split(/\s*·\s*/u)[0] ?? beforeParen).trim();
  const rolePart = (beforeParen.includes('·') ? beforeParen.split(/\s*·\s*/u).slice(1).join(' · ') : '').trim();

  const byExactName = active.find(
    (item) => item.name && item.name.localeCompare(namePart, undefined, { sensitivity: 'accent' }) === 0,
  );
  if (byExactName) return byExactName;

  for (const emp of active) {
    const pos = snapshot.positions.find((item) => item.id === emp.positionId);
    const code = suggestedRoleCodename({ templateKey: pos?.templateKey, title: emp.title });
    if (code && code.localeCompare(namePart, undefined, { sensitivity: 'accent' }) === 0) return emp;
  }

  if (rolePart) {
    const byRole = active.find(
      (item) => item.title.localeCompare(rolePart, undefined, { sensitivity: 'accent' }) === 0,
    );
    if (byRole) return byRole;
  }

  const byTitle = active.find(
    (item) => item.title.localeCompare(namePart, undefined, { sensitivity: 'accent' }) === 0
      || item.title.localeCompare(beforeParen, undefined, { sensitivity: 'accent' }) === 0,
  );
  if (byTitle) return byTitle;

  const lower = beforeParen.toLowerCase();
  return active.find((item) => {
    if (item.name && lower.includes(item.name.toLowerCase())) return true;
    return Boolean(item.title && lower.includes(item.title.toLowerCase()));
  });
}

const STRUCTURAL_ONLY_TITLE_RE = /^[\s{}\[\],;:"'`\-–—]+$/;

function isUsableAssignmentTitle(title: string): boolean {
  const trimmed = title.trim();
  return Boolean(trimmed) && !STRUCTURAL_ONLY_TITLE_RE.test(trimmed);
}

function normalizeJsonKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function formatJsonFieldLabel(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!spaced) return key;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function tryParseJsonValue(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    // Tolerate trailing commas before } or ], a common LLM JSON slip.
    const withoutTrailingCommas = body.replace(/,\s*([}\]])/g, '$1');
    if (withoutTrailingCommas !== body) {
      try {
        return JSON.parse(withoutTrailingCommas) as unknown;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

function extractAssigneeFromJsonValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  if (!isPlainRecord(value)) return undefined;
  const lookup = new Map<string, string>();
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'string' && v.trim()) {
      lookup.set(normalizeJsonKey(k), v.trim());
    }
  }
  const name = lookup.get('name') ?? lookup.get('displayname') ?? lookup.get('codename');
  const title = lookup.get('title') ?? lookup.get('role');
  const id = lookup.get('id') ?? lookup.get('employeeid') ?? lookup.get('assigneeid');
  const label = [name, title].filter((part): part is string => Boolean(part)).join(' · ');
  if (label && id) return label.includes(id) ? label : `${label} (${id})`;
  return label || id || undefined;
}

function formatJsonDetailValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const lines: string[] = [];
    for (const item of value) {
      const formatted = formatJsonDetailValue(item);
      if (!formatted) continue;
      if (formatted.includes('\n')) {
        lines.push(`- ${formatted.replace(/\n/g, '\n  ')}`);
      } else {
        lines.push(`- ${formatted}`);
      }
    }
    return lines.join('\n');
  }
  if (isPlainRecord(value)) {
    const lines: string[] = [];
    for (const [k, v] of Object.entries(value)) {
      const formatted = formatJsonDetailValue(v);
      if (!formatted) continue;
      const label = formatJsonFieldLabel(k);
      lines.push(formatted.includes('\n') ? `${label}:\n${formatted}` : `${label}: ${formatted}`);
    }
    return lines.join('\n');
  }
  return '';
}

const JSON_TITLE_KEYS = ['title', 'tasktitle', 'name', 'summary', 'subject', 'objective'] as const;
const JSON_TASK_ID_KEYS = ['taskid', 'amend', 'amendtask', 'amendtaskid', 'targettaskid'] as const;
const JSON_ASSIGNEE_KEYS = ['assignee', 'assigneetext', 'assigneename', 'employee', 'owner'] as const;
const JSON_ASSIGNEE_ID_KEYS = ['assigneeid', 'assigneeemployeeid', 'employeeid'] as const;
const JSON_PRIMARY_DETAIL_KEYS = [
  'detail',
  'details',
  'description',
  'instructions',
  'body',
  'brief',
  'prompt',
  'content',
] as const;

function parseJsonAssignmentObject(obj: Record<string, unknown>): ParsedAssignmentBlock | undefined {
  const entries = Object.entries(obj).map(([key, value]) => ({
    key,
    norm: normalizeJsonKey(key),
    value,
  }));
  const consumed = new Set<string>();

  let title = '';
  for (const candidate of JSON_TITLE_KEYS) {
    const entry = entries.find((item) => item.norm === candidate && typeof item.value === 'string' && item.value.trim());
    if (entry && typeof entry.value === 'string' && isUsableAssignmentTitle(entry.value)) {
      title = entry.value.trim();
      consumed.add(entry.key);
      break;
    }
  }
  if (!isUsableAssignmentTitle(title)) return undefined;

  let taskId: string | undefined;
  for (const entry of entries) {
    if ((JSON_TASK_ID_KEYS as readonly string[]).includes(entry.norm)) {
      consumed.add(entry.key);
      if (!taskId && typeof entry.value === 'string') {
        taskId = normalizeParsedTaskId(entry.value);
      }
    }
  }

  let assigneeText: string | undefined;
  let assigneeId: string | undefined;
  for (const entry of entries) {
    if ((JSON_ASSIGNEE_KEYS as readonly string[]).includes(entry.norm)) {
      consumed.add(entry.key);
      if (!assigneeText) {
        assigneeText = extractAssigneeFromJsonValue(entry.value);
      }
    } else if ((JSON_ASSIGNEE_ID_KEYS as readonly string[]).includes(entry.norm)) {
      consumed.add(entry.key);
      if (!assigneeId && typeof entry.value === 'string' && entry.value.trim()) {
        assigneeId = entry.value.trim();
      }
    }
  }
  if (assigneeId) {
    if (!assigneeText) assigneeText = assigneeId;
    else if (!assigneeText.toLowerCase().includes(assigneeId.toLowerCase())) {
      assigneeText = `${assigneeText} (${assigneeId})`;
    }
  }

  const remaining = entries.filter((entry) => !consumed.has(entry.key));
  const detailSections: string[] = [];
  const usedPrimary = new Set<string>();

  for (const candidate of JSON_PRIMARY_DETAIL_KEYS) {
    const entry = remaining.find((item) => item.norm === candidate);
    if (!entry) continue;
    const formatted = formatJsonDetailValue(entry.value);
    usedPrimary.add(entry.key);
    if (!formatted) continue;
    if (detailSections.length === 0) {
      detailSections.push(formatted);
    } else {
      const label = formatJsonFieldLabel(entry.key);
      detailSections.push(formatted.includes('\n') ? `${label}:\n${formatted}` : `${label}: ${formatted}`);
    }
  }

  for (const entry of remaining) {
    if (usedPrimary.has(entry.key)) continue;
    const formatted = formatJsonDetailValue(entry.value);
    if (!formatted) continue;
    const label = formatJsonFieldLabel(entry.key);
    detailSections.push(formatted.includes('\n') ? `${label}:\n${formatted}` : `${label}: ${formatted}`);
  }

  const detail = detailSections.join('\n\n').trim() || title;
  return {
    title,
    detail,
    ...(taskId ? { taskId } : {}),
    ...(assigneeText ? { assigneeText } : {}),
  };
}

function unescapeJsonString(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw;
  }
}

function extractJsonStringField(body: string, keyPattern: string): string | undefined {
  const re = new RegExp(`"(?:${keyPattern})"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, 'i');
  const match = re.exec(body);
  if (!match) return undefined;
  const decoded = unescapeJsonString(match[1]!).trim();
  return decoded || undefined;
}

function parseJsonAssignmentBody(body: string): ParsedAssignmentBlock[] {
  const parsed = tryParseJsonValue(body);
  if (Array.isArray(parsed)) {
    const out: ParsedAssignmentBlock[] = [];
    for (const item of parsed) {
      if (!isPlainRecord(item)) continue;
      const block = parseJsonAssignmentObject(item);
      if (block) out.push(block);
    }
    return out;
  }
  if (isPlainRecord(parsed)) {
    const direct = parseJsonAssignmentObject(parsed);
    if (direct) return [direct];
    const nested = parsed.assignments ?? parsed.tasks;
    if (Array.isArray(nested)) {
      const out: ParsedAssignmentBlock[] = [];
      for (const item of nested) {
        if (!isPlainRecord(item)) continue;
        const block = parseJsonAssignmentObject(item);
        if (block) out.push(block);
      }
      return out;
    }
    return [];
  }

  // Malformed or truncated JSON: salvage fields if a real title is present, but never fall back to "{".
  const salvagedTitle = extractJsonStringField(body, 'title|task_?title|name|summary|subject|objective');
  if (!salvagedTitle || !isUsableAssignmentTitle(salvagedTitle)) return [];
  const salvagedTaskId = normalizeParsedTaskId(
    extractJsonStringField(body, 'task_?id|amend(?:_?task(?:_?id)?)?|target_?task_?id'),
  );
  const salvagedAssignee = extractJsonStringField(
    body,
    'assignee(?:_?(?:text|name|id|employee_?id))?|employee(?:_?id)?',
  );
  const salvagedDetail = extractJsonStringField(
    body,
    'details?|description|instructions|body|brief|prompt|content|acceptance_?criteria',
  );
  return [{
    title: salvagedTitle,
    detail: salvagedDetail || salvagedTitle,
    ...(salvagedTaskId ? { taskId: salvagedTaskId } : {}),
    ...(salvagedAssignee ? { assigneeText: salvagedAssignee } : {}),
  }];
}

/** Parse Cosner/CTO fenced ```assignment blocks (line-based or JSON), including optional TaskId / Amend / Assignee metadata. */
export function parseAssignmentBlocks(reply: string): ParsedAssignmentBlock[] {
  const found: ParsedAssignmentBlock[] = [];
  for (const match of reply.matchAll(/```assignment(?:[ \t]+json)?[ \t]*\r?\n([\s\S]*?)```/gi)) {
    const body = (match[1] ?? '').trim();
    if (!body) continue;

    if (body.startsWith('{') || body.startsWith('[')) {
      found.push(...parseJsonAssignmentBody(body));
      continue;
    }

    // Use [ \t]* (not \s*) after ':' so a blank `TaskId:` line never swallows the next line (e.g. `Assignee: ...`).
    const taskIdLine = /^(?:task[ \t]*id|taskid|amend(?:[ \t]+task)?)[ \t]*:[ \t]*([^\r\n]*)$/im.exec(body);
    const titleLine = /^title[ \t]*:[ \t]*([^\r\n]+)$/im.exec(body);
    let working = body;
    let taskId: string | undefined;
    if (taskIdLine) {
      taskId = normalizeParsedTaskId(taskIdLine[1]);
      working = working.replace(taskIdLine[0], '').trim();
    }

    if (!titleLine && (working.startsWith('{') || working.startsWith('['))) {
      for (const block of parseJsonAssignmentBody(working)) {
        found.push({
          ...block,
          ...(taskId && !block.taskId ? { taskId } : {}),
        });
      }
      continue;
    }

    const titleFromLine = titleLine ? titleLine[1]!.trim() : '';
    const title = titleFromLine || working.split(/\r?\n/)[0]?.trim() || '';
    if (!isUsableAssignmentTitle(title)) continue;
    if (titleLine) working = working.replace(titleLine[0], '').trim();
    else working = working.split(/\r?\n/).slice(1).join('\n').trim();
    // Drop a leftover TaskId line if it appeared after Title.
    const leftoverId = /^(?:task[ \t]*id|taskid|amend(?:[ \t]+task)?)[ \t]*:[ \t]*([^\r\n]*)$/im.exec(working);
    if (leftoverId) {
      if (!taskId) taskId = normalizeParsedTaskId(leftoverId[1]);
      working = working.replace(leftoverId[0], '').trim();
    }
    const extracted = extractAssigneeLine(working);
    working = extracted.working;
    found.push({
      title,
      detail: working || title,
      ...(taskId ? { taskId } : {}),
      ...(extracted.assigneeText ? { assigneeText: extracted.assigneeText } : {}),
    });
  }
  return found;
}

function runningFlag(
  snapshot: WorkforceSnapshot,
  task: WorkforceTask,
  isRunning: ResolveCtoAssignmentBlockInput['isRunning'],
): boolean {
  if (typeof isRunning === 'function') return isRunning(task.id);
  if (typeof isRunning === 'boolean') return isAssignmentRunning(snapshot, task, isRunning);
  return isAssignmentRunning(snapshot, task);
}

function isSoftengTask(task: WorkforceTask, engineerId: string): boolean {
  if (task.assignment?.assigneeEmployeeId !== engineerId) return false;
  if (task.assignment?.workKind && task.assignment.workKind !== 'software') return false;
  return true;
}

function isAmendableSofteng(
  snapshot: WorkforceSnapshot,
  task: WorkforceTask,
  engineerId: string,
  queuedTaskIds: readonly string[] | undefined,
  isRunning: ResolveCtoAssignmentBlockInput['isRunning'],
): boolean {
  if (!isSoftengTask(task, engineerId)) return false;
  if (runningFlag(snapshot, task, isRunning)) return false;
  const lifecycle = task.assignment?.lifecycle;
  if (lifecycle && TERMINAL_ASSIGNMENT_LIFECYCLES.has(lifecycle)) return false;
  return isAssignmentAmendable(lifecycle, {
    isQueued: queuedTaskIds?.includes(task.id) === true,
  });
}

export function normalizeAssignmentTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/^(amend(?:ed)?|update(?:d)?|revise(?:d)?|fix|follow[\s-]?up)\s*[:\-–—]?\s*/i, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleTokens(title: string): Set<string> {
  const tokens = normalizeAssignmentTitle(title)
    .split(' ')
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return new Set(tokens);
}

/** Conservative overlap: exact normalised title, containment, or high Jaccard on content tokens. */
export function assignmentTitlesOverlap(existingTitle: string, nextTitle: string): boolean {
  const a = normalizeAssignmentTitle(existingTitle);
  const b = normalizeAssignmentTitle(nextTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 20 && b.length >= 20 && (a.includes(b) || b.includes(a))) return true;
  const ta = titleTokens(existingTitle);
  const tb = titleTokens(nextTitle);
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  for (const token of ta) {
    if (tb.has(token)) shared += 1;
  }
  const union = ta.size + tb.size - shared;
  const jaccard = union === 0 ? 0 : shared / union;
  // Require both strong overlap and enough shared tokens so unrelated short titles do not collide.
  return jaccard >= 0.55 && shared >= 4;
}

function findByTaskId(
  snapshot: WorkforceSnapshot,
  engineerId: string,
  taskId: string,
): WorkforceTask | undefined {
  const needle = taskId.trim().toLowerCase();
  if (!needle) return undefined;
  return snapshot.tasks.find(
    (task) => task.id.toLowerCase() === needle && isSoftengTask(task, engineerId),
  );
}

function findByTitleOverlap(
  snapshot: WorkforceSnapshot,
  engineerId: string,
  title: string,
  queuedTaskIds: readonly string[] | undefined,
  isRunning: ResolveCtoAssignmentBlockInput['isRunning'],
): WorkforceTask | undefined {
  const candidates = snapshot.tasks.filter((task) =>
    isAmendableSofteng(snapshot, task, engineerId, queuedTaskIds, isRunning)
    && assignmentTitlesOverlap(task.title, title));
  if (!candidates.length) return undefined;
  const queued = queuedTaskIds?.length
    ? candidates.find((task) => queuedTaskIds.includes(task.id))
    : undefined;
  if (queued) return queued;
  // Prefer delegated/planned Softeng (Cosner-emitted) over mere accepted inbox rows.
  // Queue membership is already preferred above via queuedTaskIds (not a lifecycle value).
  const preferred = candidates.find((task) => {
    const life = task.assignment?.lifecycle;
    return life === 'delegated' || life === 'planned';
  });
  return preferred ?? candidates[0];
}

/**
 * Decide whether a Cosner/CTO assignment block should amend an open Softeng task,
 * create a new one, or be rejected (explicit TaskId on running/terminal work).
 */
export function resolveCtoAssignmentBlock(
  input: ResolveCtoAssignmentBlockInput,
): ResolveCtoAssignmentBlockResult {
  const title = input.block.title.trim();
  const criteria = (input.block.detail || title).trim() || title;
  if (!title) {
    return { kind: 'reject', title: '', message: 'Assignment block is missing a title.' };
  }

  const explicitId = input.block.taskId?.trim();
  if (explicitId) {
    const target = findByTaskId(input.snapshot, input.engineerId, explicitId);
    if (!target) {
      return {
        kind: 'reject',
        title,
        taskId: explicitId,
        message: `No open Softeng assignment matches TaskId ${explicitId}.`,
      };
    }
    if (runningFlag(input.snapshot, target, input.isRunning)) {
      return {
        kind: 'reject',
        title,
        taskId: target.id,
        offerStopAndAmend: true,
        message: `Assignment “${target.title}” is currently running and cannot be rewritten in place. Use "Stop and amend" instead of emitting a new assignment block.`,
      };
    }
    const lifecycle = target.assignment?.lifecycle;
    if (lifecycle && TERMINAL_ASSIGNMENT_LIFECYCLES.has(lifecycle)) {
      const stateWord = lifecycle === 'canceled' ? 'discarded' : 'completed';
      return {
        kind: 'reject',
        title,
        taskId: target.id,
        message: `Assignment “${target.title}” is already ${stateWord} and cannot be amended. Create a new assignment instead.`,
      };
    }
    if (!isAssignmentAmendable(lifecycle, {
      isQueued: input.queuedTaskIds?.includes(target.id) === true,
    })) {
      return {
        kind: 'reject',
        title,
        taskId: target.id,
        message: `Assignment “${target.title}” (${lifecycle ?? 'unknown'}) cannot be amended in place right now.`,
      };
    }
    const amend = amendPendingAssignment({
      snapshot: input.snapshot,
      taskId: target.id,
      title,
      criteria,
      isRunning: false,
      isQueued: input.queuedTaskIds?.includes(target.id) === true,
    });
    if (!amend.ok) {
      return {
        kind: 'reject',
        title,
        taskId: target.id,
        message: amend.message,
        offerStopAndAmend: amend.offerStopAndAmend,
      };
    }
    return { kind: 'amend', taskId: target.id, title, criteria, amend };
  }

  const overlap = findByTitleOverlap(
    input.snapshot,
    input.engineerId,
    title,
    input.queuedTaskIds,
    input.isRunning,
  );
  if (overlap) {
    const amend = amendPendingAssignment({
      snapshot: input.snapshot,
      taskId: overlap.id,
      title,
      criteria,
      isRunning: false,
      isQueued: input.queuedTaskIds?.includes(overlap.id) === true,
    });
    if (amend.ok) {
      return { kind: 'amend', taskId: overlap.id, title, criteria, amend };
    }
  }

  return { kind: 'create', title, criteria };
}

/** Lifecycles shown as amendable Softeng targets in agent workforce state. */
export function listAmendableSoftengTasks(
  snapshot: WorkforceSnapshot,
  engineerId: string,
  queuedTaskIds?: readonly string[],
): WorkforceTask[] {
  return snapshot.tasks.filter((task) =>
    isAmendableSofteng(snapshot, task, engineerId, queuedTaskIds, false));
}

export { AMENDABLE_ASSIGNMENT_LIFECYCLES };
