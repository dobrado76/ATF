import fs from 'node:fs';
import path from 'node:path';
import type { ApprovalToken, PairingRecord } from './policy.js';
import { renameSyncWithRetry } from '@mmg/domain';

export type TelegramUpdateRecord = {
  updateId: number;
  receivedAt: string;
  telegramDate: string;
  summary: string;
  text?: string;
  libraryId?: string;
  conversationId?: string;
  execution: 'none' | 'queued' | 'running' | 'done' | 'held' | 'uncertain' | 'rejected';
  delivery: 'none' | 'pending' | 'sent' | 'failed';
  reply?: string;
  chatId?: number;
};

export type TelegramChoice = {
  code: string;
  kind: 'library' | 'conversation';
  libraryId: string;
  conversationId?: string;
  expiresAt: string;
};

export type TelegramState = {
  enabled: boolean;
  tokenEnc?: string;
  bot: { id: number; username: string } | null;
  owner: { userId: number; chatId: number; label: string } | null;
  pairing: PairingRecord | null;
  defaultLibraryId: string | null;
  defaultConversationId: string | null;
  notifications: { completed: boolean; failed: boolean; approvals: boolean };
  offset: number;
  updates: TelegramUpdateRecord[];
  approvals: ApprovalToken[];
  choices: TelegramChoice[];
  statusMessage: string;
  polling: 'stopped' | 'polling' | 'backoff' | 'conflict';
};

export function emptyTelegramState(): TelegramState {
  return {
    enabled: false,
    bot: null,
    owner: null,
    pairing: null,
    defaultLibraryId: null,
    defaultConversationId: null,
    notifications: { completed: false, failed: false, approvals: false },
    offset: 0,
    updates: [],
    approvals: [],
    choices: [],
    statusMessage: 'Telegram is off.',
    polling: 'stopped',
  };
}

export type TelegramStore = {
  load(): TelegramState;
  save(state: TelegramState): void;
};

export function memoryTelegramStore(initial?: Partial<TelegramState>): TelegramStore {
  let state: TelegramState = { ...emptyTelegramState(), ...initial };
  return {
    load: () => structuredClone(state),
    save: (next) => {
      state = structuredClone(next);
    },
  };
}

export function fileTelegramStore(file: string): TelegramStore {
  return {
    load() {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<TelegramState>;
        return normalize(parsed);
      } catch {
        return emptyTelegramState();
      }
    },
    save(state) {
      const safe = { ...state };
      delete (safe as { token?: string }).token;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temp, `${JSON.stringify(safe, null, 2)}\n`, 'utf8');
      renameSyncWithRetry(temp, file);
    },
  };
}

function normalize(parsed: Partial<TelegramState>): TelegramState {
  const empty = emptyTelegramState();
  return {
    ...empty,
    ...parsed,
    notifications: { ...empty.notifications, ...(parsed.notifications ?? {}) },
    updates: Array.isArray(parsed.updates) ? parsed.updates : [],
    approvals: Array.isArray(parsed.approvals) ? parsed.approvals : [],
    choices: Array.isArray(parsed.choices) ? parsed.choices : [],
    offset: typeof parsed.offset === 'number' ? parsed.offset : 0,
    enabled: parsed.enabled === true,
    polling: parsed.polling === 'polling' || parsed.polling === 'backoff' || parsed.polling === 'conflict' ? 'stopped' : 'stopped',
  };
}
