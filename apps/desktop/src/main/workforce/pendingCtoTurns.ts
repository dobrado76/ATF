/**
 * Durable in-flight Cosner / desk-agent converse turns.
 *
 * `ctoTurns` is process memory only. Approve & merge → supervisorRestart (or any
 * BCC reboot) kills the GitHub Copilot child before `recordCtoReply` runs. This file
 * keeps enough state in userData so `recoverAfterRestart` can resume the same
 * conversation without re-recording the owner instruction.
 *
 * Owner: desktop workforce converse path. Not a library canonical store.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { OriginatingPromptSnapshot } from '@mmg/domain/workforce/workLog';
import type { AgentChatMode } from './copilotAgent.js';
import { renameSyncWithRetry } from '@mmg/domain';

export type PendingCtoTurnKind = 'converse' | 'dispatch';

export type PendingCtoTurn = {
  turnId: string;
  kind: PendingCtoTurnKind;
  conversationId: string;
  employeeId: string;
  /** Prompt that was (or will be) sent to GitHub Copilot for this turn. */
  message: string;
  mode: AgentChatMode;
  originatingPrompt?: OriginatingPromptSnapshot;
  parentTaskId?: string;
  startedAt: string;
  libraryRoot: string;
};

const RESUME_PROMPT =
  'Business Control Centre restarted while you were answering. Continue from where you stopped, and finish your reply to the owner.';

/**
 * Resume prompt for a stranded Cosner/CTO turn after BCC restart.
 *
 * Always re-attaches the original owner/dispatch message when present. After a
 * process kill the GitHub Copilot session often cannot resume; a fresh session that only
 * sees “continue” would void the owner prompt and any owed ```assignment fences.
 * The desk transcript still must not record a second owner instruction bubble.
 */
export function ctoTurnResumePrompt(originalMessage?: string): string {
  const original = originalMessage?.trim();
  if (!original) return RESUME_PROMPT;
  return [
    RESUME_PROMPT,
    '',
    'Original prompt for this turn (already shown in the thread — do not ask the owner to repeat it). Finish your reply to it, including any ```assignment fences you still owe:',
    '',
    original,
  ].join('\n');
}

/**
 * True when Cosner/CTO already finished the owner instruction (reply, blocker, or
 * cancel). Phone/Desktop retries with the same clientRequestId must NOT return
 * “Already recorded” until this is true — otherwise Softeng assignment fences
 * from recordCtoReply never land.
 */
export function ownerInstructionTurnSettled(input: {
  events: ReadonlyArray<{
    category: string;
    title?: string;
    at: string;
    actorEmployeeId?: string;
    correlationId?: string;
  }>;
  employeeId: string;
  conversationId: string;
  instructionAt: string;
}): boolean {
  return input.events.some((item) => {
    if (item.actorEmployeeId !== input.employeeId) return false;
    if (item.correlationId && item.correlationId !== input.conversationId) return false;
    if (item.at < input.instructionAt) return false;
    return item.category === 'reply'
      || item.category === 'blocker'
      || (item.category === 'status' && item.title === 'You cancelled this turn. Nothing further was sent.');
  });
}

function stateRoot(): string {
  return process.env.MMG_WORKFORCE_STATE_DIR ?? app.getPath('userData');
}

function stateFile(): string {
  return path.join(stateRoot(), 'workforce-pending-cto-turns.json');
}

function validMode(value: unknown): AgentChatMode | undefined {
  return value === 'agent' || value === 'plan' || value === 'ask' ? value : undefined;
}

function validOriginating(value: unknown): OriginatingPromptSnapshot | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Partial<OriginatingPromptSnapshot>;
  if (typeof row.text !== 'string' || typeof row.sentAt !== 'string') return undefined;
  return {
    text: row.text,
    sentAt: row.sentAt,
    ...(typeof row.employeeId === 'string' ? { employeeId: row.employeeId } : {}),
    ...(Array.isArray(row.attachments) ? { attachments: row.attachments } : {}),
  };
}

function valid(item: unknown): item is PendingCtoTurn {
  if (!item || typeof item !== 'object') return false;
  const row = item as Partial<PendingCtoTurn>;
  const mode = validMode(row.mode);
  return Boolean(
    typeof row.turnId === 'string'
      && row.turnId
      && (row.kind === 'converse' || row.kind === 'dispatch')
      && typeof row.conversationId === 'string'
      && row.conversationId
      && typeof row.employeeId === 'string'
      && row.employeeId
      && typeof row.message === 'string'
      && row.message
      && mode
      && typeof row.startedAt === 'string'
      && row.startedAt
      && typeof row.libraryRoot === 'string'
      && row.libraryRoot,
  );
}

function readAll(): Record<string, PendingCtoTurn> {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as { turns?: unknown };
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.turns)) return {};
    const out: Record<string, PendingCtoTurn> = {};
    for (const item of parsed.turns) {
      if (!valid(item)) continue;
      const mode = validMode(item.mode)!;
      out[item.conversationId] = {
        turnId: item.turnId,
        kind: item.kind,
        conversationId: item.conversationId,
        employeeId: item.employeeId,
        message: item.message,
        mode,
        startedAt: item.startedAt,
        libraryRoot: item.libraryRoot,
        ...(item.parentTaskId ? { parentTaskId: String(item.parentTaskId) } : {}),
        ...(validOriginating(item.originatingPrompt)
          ? { originatingPrompt: validOriginating(item.originatingPrompt) }
          : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(turns: Record<string, PendingCtoTurn>): void {
  const file = stateFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify({ turns: Object.values(turns) }, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}

export function listPendingCtoTurns(libraryRoot?: string): PendingCtoTurn[] {
  const all = Object.values(readAll());
  if (!libraryRoot) return all;
  return all.filter((item) => item.libraryRoot === libraryRoot);
}

export function getPendingCtoTurn(conversationId: string): PendingCtoTurn | undefined {
  return readAll()[conversationId];
}

export function writePendingCtoTurn(input: {
  kind: PendingCtoTurnKind;
  conversationId: string;
  employeeId: string;
  message: string;
  mode: AgentChatMode;
  libraryRoot: string;
  originatingPrompt?: OriginatingPromptSnapshot;
  parentTaskId?: string;
  startedAt?: string;
}): PendingCtoTurn {
  const turns = readAll();
  const pending: PendingCtoTurn = {
    turnId: `pct_${randomBytes(8).toString('hex')}`,
    kind: input.kind,
    conversationId: input.conversationId,
    employeeId: input.employeeId,
    message: input.message,
    mode: input.mode,
    startedAt: input.startedAt ?? new Date().toISOString(),
    libraryRoot: input.libraryRoot,
    ...(input.parentTaskId ? { parentTaskId: input.parentTaskId } : {}),
    ...(input.originatingPrompt ? { originatingPrompt: input.originatingPrompt } : {}),
  };
  turns[pending.conversationId] = pending;
  writeAll(turns);
  return pending;
}

/** Clears only when turnId still matches — avoids wiping a newer turn after resume races. */
export function clearPendingCtoTurn(conversationId: string, turnId: string): boolean {
  const turns = readAll();
  const current = turns[conversationId];
  if (!current || current.turnId !== turnId) return false;
  delete turns[conversationId];
  writeAll(turns);
  return true;
}

export function clearPendingCtoTurnsForConversation(conversationId: string): void {
  const turns = readAll();
  if (!(conversationId in turns)) return;
  delete turns[conversationId];
  writeAll(turns);
}

export function clearAllPendingCtoTurns(): void {
  writeAll({});
}
