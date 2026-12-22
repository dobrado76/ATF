import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { libraryService } from '../libraryService.js';
import { renameSyncWithRetry } from '@mmg/domain';

export type CtoConversation = {
  id: string;
  employeeId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  origin: 'desktop' | 'telegram';
  /** Agent, Plan, or Ask. Telegram and a remote desktop use this when the message does not carry a mode. */
  mode?: 'agent' | 'plan' | 'ask';
};

function conversationsFile(): string | null {
  const root = libraryService.getRoot();
  return root ? path.join(root, 'workforce', 'cto-conversations.json') : null;
}

function valid(item: unknown): item is CtoConversation {
  if (!item || typeof item !== 'object') return false;
  const row = item as Partial<CtoConversation>;
  return Boolean(row.id && row.employeeId && row.title && row.createdAt && (row.origin === 'desktop' || row.origin === 'telegram'));
}

export function listCtoConversations(): CtoConversation[] {
  const file = conversationsFile();
  if (!file || !fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { conversations?: unknown };
    if (!Array.isArray(parsed.conversations)) return [];
    return parsed.conversations.filter(valid);
  } catch {
    return [];
  }
}

function writeConversations(items: CtoConversation[]): void {
  const file = conversationsFile();
  if (!file) throw new Error('Open a library first.');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify({ conversations: items }, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}

function make(employeeId: string, title: string, origin: CtoConversation['origin']): CtoConversation {
  const now = new Date().toISOString();
  return {
    id: `conv-${randomBytes(9).toString('base64url')}`,
    employeeId,
    title: title.trim().slice(0, 80) || 'Conversation',
    createdAt: now,
    updatedAt: now,
    origin,
  };
}

/** Returns the single canonical stream for an employee, creating one if needed. */
export function canonicalCtoConversation(employeeId: string): CtoConversation {
  const all = listCtoConversations();
  const desk = all.find((item) => item.employeeId === employeeId && item.origin === 'desktop');
  if (desk) return desk;
  const existing = all.find((item) => item.employeeId === employeeId);
  if (existing) return existing;
  const created = make(employeeId, 'Desk', 'desktop');
  writeConversations([...all, created]);
  return created;
}

/**
 * Resolves the canonical stream for an employee.
 * Legacy conversation ids belonging to the same employee are routed into their single canonical stream.
 */
export function ensureCtoConversation(employeeId: string, requestedId?: string): CtoConversation {
  const all = listCtoConversations();
  if (requestedId) {
    const found = all.find((item) => item.id === requestedId && item.employeeId === employeeId);
    if (!found) throw new Error('That conversation is not in this library.');
  }
  return canonicalCtoConversation(employeeId);
}

export function ensureEmployeeConversations(employeeIds: readonly string[]): CtoConversation[] {
  const all = listCtoConversations();
  if (!conversationsFile()) return all;
  const have = new Set(all.map((item) => item.employeeId));
  const added: CtoConversation[] = [];
  for (const id of employeeIds) {
    if (!id || have.has(id)) continue;
    have.add(id);
    added.push(make(id, 'Desk', 'desktop'));
  }
  if (!added.length) return all;
  const next = [...all, ...added];
  writeConversations(next);
  return next;
}

export function createCtoConversation(employeeId: string, title: string, origin: CtoConversation['origin']): CtoConversation {
  const created = make(employeeId, title, origin);
  writeConversations([...listCtoConversations(), created]);
  return created;
}

export function setCtoConversationMode(id: string, mode: 'agent' | 'plan' | 'ask'): void {
  const all = listCtoConversations();
  const item = all.find((row) => row.id === id);
  if (!item || item.mode === mode) return;
  item.mode = mode;
  item.updatedAt = new Date().toISOString();
  writeConversations(all);
}

export function touchCtoConversation(id: string): void {
  const all = listCtoConversations();
  const item = all.find((row) => row.id === id);
  if (!item) return;
  item.updatedAt = new Date().toISOString();
  writeConversations(all);
}

export function renameCtoConversation(
  id: string,
  title: string,
): { ok: true; conversation: CtoConversation } | { ok: false; message: string } {
  const all = listCtoConversations();
  const item = all.find((row) => row.id === id);
  if (!item) return { ok: false, message: 'That conversation was not found.' };
  const next = title.trim().slice(0, 80);
  if (!next) return { ok: false, message: 'Give the conversation a name.' };
  item.title = next;
  item.updatedAt = new Date().toISOString();
  writeConversations(all);
  return { ok: true, conversation: item };
}

/**
 * Removes the conversation from the library list.
 * Transcript events stay in the library; the GitHub Copilot session cache for this id is cleared by the caller.
 * Refuses when it is the employee's only conversation.
 */
export function deleteCtoConversation(
  id: string,
): { ok: true; removed: CtoConversation; remaining: CtoConversation[] } | { ok: false; message: string } {
  const all = listCtoConversations();
  const item = all.find((row) => row.id === id);
  if (!item) return { ok: false, message: 'That conversation was not found.' };
  const forEmployee = all.filter((row) => row.employeeId === item.employeeId);
  if (forEmployee.length <= 1) {
    return { ok: false, message: 'Keep at least one conversation for this person. Start a new one before deleting this.' };
  }
  const remaining = all.filter((row) => row.id !== id);
  writeConversations(remaining);
  return { ok: true, removed: item, remaining: remaining.filter((row) => row.employeeId === item.employeeId) };
}
