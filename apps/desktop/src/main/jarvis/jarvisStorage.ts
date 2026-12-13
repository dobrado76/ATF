import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText } from '@mmg/domain';
import {
  DEFAULT_JARVIS_PERSONA_ID,
  JARVIS_OWNER_PRINCIPAL_ID,
  createDefaultJarvisPersonaStore,
  getBuiltInJarvisPersona,
  normaliseJarvisPersonaStore,
  normalisePersonaTemperature,
  normalisePersonaVoice,
  resolveActiveJarvisPersona,
  type CreateJarvisPersonaInput,
  type JarvisMessage,
  type JarvisMessageStore,
  type JarvisPersona,
  type JarvisPersonaStore,
  type JarvisThread,
  type JarvisThreadIndex,
  type UpdateJarvisPersonaInput,
} from '@mmg/domain/jarvis';
import { libraryService } from '../libraryService.js';

function jarvisRoot(): string | null {
  const root = libraryService.getRoot();
  return root ? path.join(root, 'workforce', 'jarvis') : null;
}

function threadsFile(root: string): string {
  return path.join(root, 'threads.json');
}

function personasFile(root: string): string {
  return path.join(root, 'personas.json');
}

function messagesFile(root: string, threadId: string): string {
  return path.join(root, 'messages', `${threadId}.json`);
}

function emptyIndex(): JarvisThreadIndex {
  return { schema: 'mcc.jarvis-threads', version: 1, threads: [] };
}

function readIndex(root: string): JarvisThreadIndex {
  const file = threadsFile(root);
  if (!fs.existsSync(file)) return emptyIndex();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<JarvisThreadIndex>;
    if (!Array.isArray(parsed.threads)) return emptyIndex();
    return {
      schema: 'mcc.jarvis-threads',
      version: 1,
      threads: parsed.threads.filter(
        (row): row is JarvisThread =>
          !!row &&
          typeof row === 'object' &&
          typeof row.id === 'string' &&
          typeof row.principalId === 'string' &&
          typeof row.title === 'string',
      ),
    };
  } catch {
    return emptyIndex();
  }
}

function writeIndex(root: string, index: JarvisThreadIndex): void {
  atomicWriteText(threadsFile(root), `${JSON.stringify(index, null, 2)}\n`);
}

function readPersonas(root: string): JarvisPersonaStore {
  const file = personasFile(root);
  if (!fs.existsSync(file)) {
    const seeded = createDefaultJarvisPersonaStore();
    writePersonas(root, seeded);
    return seeded;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return normaliseJarvisPersonaStore(parsed);
  } catch {
    return createDefaultJarvisPersonaStore();
  }
}

function writePersonas(root: string, store: JarvisPersonaStore): void {
  atomicWriteText(personasFile(root), `${JSON.stringify(store, null, 2)}\n`);
}

function readMessages(root: string, thread: JarvisThread): JarvisMessageStore {
  const file = messagesFile(root, thread.id);
  if (!fs.existsSync(file)) {
    return {
      schema: 'mcc.jarvis-messages',
      version: 1,
      threadId: thread.id,
      principalId: thread.principalId,
      messages: [],
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<JarvisMessageStore>;
    return {
      schema: 'mcc.jarvis-messages',
      version: 1,
      threadId: thread.id,
      principalId: thread.principalId,
      messages: Array.isArray(parsed.messages) ? (parsed.messages as JarvisMessage[]) : [],
    };
  } catch {
    return {
      schema: 'mcc.jarvis-messages',
      version: 1,
      threadId: thread.id,
      principalId: thread.principalId,
      messages: [],
    };
  }
}

function writeMessages(root: string, store: JarvisMessageStore): void {
  fs.mkdirSync(path.dirname(messagesFile(root, store.threadId)), { recursive: true });
  atomicWriteText(messagesFile(root, store.threadId), `${JSON.stringify(store, null, 2)}\n`);
}

function makeThread(principalId: string, title: string): JarvisThread {
  const now = new Date().toISOString();
  return {
    id: `jarvis-${randomBytes(9).toString('base64url')}`,
    principalId,
    title: title.trim().slice(0, 80) || 'Desk',
    createdAt: now,
    updatedAt: now,
  };
}

function makeMessage(
  role: JarvisMessage['role'],
  content: string,
  extra?: Partial<JarvisMessage>,
): JarvisMessage {
  return {
    id: `msg-${randomBytes(8).toString('base64url')}`,
    role,
    content,
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

export const jarvisStorage = {
  ensureRoot(): string | null {
    const root = jarvisRoot();
    if (!root) return null;
    fs.mkdirSync(path.join(root, 'messages'), { recursive: true });
    return root;
  },

  listThreads(principalId = JARVIS_OWNER_PRINCIPAL_ID): JarvisThread[] {
    const root = this.ensureRoot();
    if (!root) return [];
    return readIndex(root)
      .threads.filter((t) => t.principalId === principalId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  ensureThread(input?: { threadId?: string; principalId?: string; title?: string }): JarvisThread {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const principalId = input?.principalId?.trim() || JARVIS_OWNER_PRINCIPAL_ID;
    const index = readIndex(root);
    if (input?.threadId) {
      const found = index.threads.find((t) => t.id === input.threadId && t.principalId === principalId);
      if (!found) throw new Error('That Jarvis thread is not in this library.');
      return found;
    }
    const existing = index.threads.find((t) => t.principalId === principalId);
    if (existing) return existing;
    const created = makeThread(principalId, input?.title ?? 'Desk');
    writeIndex(root, { ...index, threads: [...index.threads, created] });
    writeMessages(root, {
      schema: 'mcc.jarvis-messages',
      version: 1,
      threadId: created.id,
      principalId,
      messages: [],
    });
    return created;
  },

  createThread(principalId = JARVIS_OWNER_PRINCIPAL_ID, title = 'Conversation'): JarvisThread {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const index = readIndex(root);
    const created = makeThread(principalId, title);
    writeIndex(root, { ...index, threads: [...index.threads, created] });
    writeMessages(root, {
      schema: 'mcc.jarvis-messages',
      version: 1,
      threadId: created.id,
      principalId,
      messages: [],
    });
    return created;
  },

  getThread(threadId: string): { thread: JarvisThread; messages: JarvisMessage[] } | null {
    const root = this.ensureRoot();
    if (!root) return null;
    const thread = readIndex(root).threads.find((t) => t.id === threadId);
    if (!thread) return null;
    return { thread, messages: readMessages(root, thread).messages };
  },

  renameThread(threadId: string, title: string): JarvisThread | null {
    const root = this.ensureRoot();
    if (!root) return null;
    const index = readIndex(root);
    const thread = index.threads.find((t) => t.id === threadId);
    if (!thread) return null;
    thread.title = title.trim().slice(0, 80) || thread.title;
    thread.updatedAt = new Date().toISOString();
    writeIndex(root, index);
    return thread;
  },

  deleteThread(threadId: string): boolean {
    const root = this.ensureRoot();
    if (!root) return false;
    const index = readIndex(root);
    const next = index.threads.filter((t) => t.id !== threadId);
    if (next.length === index.threads.length) return false;
    writeIndex(root, { ...index, threads: next });
    const file = messagesFile(root, threadId);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return true;
  },

  appendMessages(threadId: string, messages: JarvisMessage[]): JarvisMessage[] {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const index = readIndex(root);
    const thread = index.threads.find((t) => t.id === threadId);
    if (!thread) throw new Error('That Jarvis thread is not in this library.');
    const store = readMessages(root, thread);
    store.messages = [...store.messages, ...messages];
    writeMessages(root, store);
    thread.updatedAt = new Date().toISOString();
    writeIndex(root, index);
    return store.messages;
  },

  makeMessage,

  getPersonaStore(): JarvisPersonaStore {
    const root = this.ensureRoot();
    if (!root) return createDefaultJarvisPersonaStore();
    return readPersonas(root);
  },

  getActivePersona(): JarvisPersona {
    return resolveActiveJarvisPersona(this.getPersonaStore());
  },

  setActivePersona(personaId: string): JarvisPersonaStore {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const store = readPersonas(root);
    const id = String(personaId ?? '').trim();
    if (!store.personas.some((p) => p.id === id)) {
      throw new Error('Jarvis persona not found.');
    }
    const next: JarvisPersonaStore = { ...store, activePersonaId: id };
    writePersonas(root, next);
    return next;
  },

  createPersona(input: CreateJarvisPersonaInput): {
    store: JarvisPersonaStore;
    persona: JarvisPersona;
  } {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const name = String(input.name ?? '').trim().slice(0, 80);
    const systemPrompt = String(input.systemPrompt ?? '').trim().slice(0, 8000);
    if (!name) throw new Error('Persona name is required.');
    if (!systemPrompt) throw new Error('System prompt is required.');

    const store = readPersonas(root);
    const now = new Date().toISOString();
    const voice = normalisePersonaVoice(input.voice);
    const temperature = normalisePersonaTemperature(input.temperature);
    const persona: JarvisPersona = {
      id: `persona-${randomBytes(6).toString('base64url')}`,
      name,
      description: String(input.description ?? '').trim().slice(0, 240),
      systemPrompt,
      ...(voice ? { voice } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    };
    const next: JarvisPersonaStore = {
      ...store,
      personas: [...store.personas, persona],
    };
    writePersonas(root, next);
    return { store: next, persona };
  },

  duplicatePersona(personaId: string): {
    store: JarvisPersonaStore;
    persona: JarvisPersona;
  } {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const store = readPersonas(root);
    const source = store.personas.find((p) => p.id === personaId);
    if (!source) throw new Error('Jarvis persona not found.');
    const now = new Date().toISOString();
    const copyName = `${source.name} (Copy)`.slice(0, 80);
    const persona: JarvisPersona = {
      ...source,
      id: `persona-${randomBytes(6).toString('base64url')}`,
      name: copyName,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    };
    const next: JarvisPersonaStore = {
      ...store,
      personas: [...store.personas, persona],
    };
    writePersonas(root, next);
    return { store: next, persona };
  },

  updatePersona(input: UpdateJarvisPersonaInput): {
    store: JarvisPersonaStore;
    persona: JarvisPersona;
  } {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const store = readPersonas(root);
    const index = store.personas.findIndex((p) => p.id === input.id);
    if (index === -1) throw new Error('Jarvis persona not found.');
    const existing = store.personas[index]!;
    const name =
      input.name !== undefined ? String(input.name).trim().slice(0, 80) : existing.name;
    const systemPrompt =
      input.systemPrompt !== undefined
        ? String(input.systemPrompt).trim().slice(0, 8000)
        : existing.systemPrompt;
    if (!name) throw new Error('Persona name is required.');
    if (!systemPrompt) throw new Error('System prompt is required.');

    const description =
      input.description !== undefined
        ? String(input.description).trim().slice(0, 240)
        : existing.description;
    const nextVoice =
      input.voice !== undefined ? normalisePersonaVoice(input.voice) : existing.voice;
    const nextTemp =
      input.temperature !== undefined
        ? normalisePersonaTemperature(input.temperature)
        : existing.temperature;

    const updated: JarvisPersona = {
      id: existing.id,
      name,
      description,
      systemPrompt,
      ...(nextVoice ? { voice: nextVoice } : {}),
      ...(nextTemp !== undefined ? { temperature: nextTemp } : {}),
      isBuiltIn: existing.isBuiltIn,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    const personas = [...store.personas];
    personas[index] = updated;
    const next: JarvisPersonaStore = { ...store, personas };
    writePersonas(root, next);
    return { store: next, persona: updated };
  },

  resetBuiltInPersona(personaId: string): {
    store: JarvisPersonaStore;
    persona: JarvisPersona;
  } {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const template = getBuiltInJarvisPersona(personaId);
    if (!template) throw new Error('Only built-in personas can be reset to defaults.');
    const store = readPersonas(root);
    const index = store.personas.findIndex((p) => p.id === personaId);
    const now = new Date().toISOString();
    const resetPersona: JarvisPersona = {
      ...template,
      createdAt: index >= 0 ? store.personas[index]!.createdAt : now,
      updatedAt: now,
    };
    const personas = [...store.personas];
    if (index >= 0) {
      personas[index] = resetPersona;
    } else {
      personas.unshift(resetPersona);
    }
    const next: JarvisPersonaStore = { ...store, personas };
    writePersonas(root, next);
    return { store: next, persona: resetPersona };
  },

  deletePersona(personaId: string): { store: JarvisPersonaStore; removed: boolean } {
    const root = this.ensureRoot();
    if (!root) throw new Error('Open a library first.');
    const store = readPersonas(root);
    const target = store.personas.find((p) => p.id === personaId);
    if (!target) return { store, removed: false };
    if (target.isBuiltIn) {
      throw new Error('Built-in personas cannot be deleted. You can edit or reset them instead.');
    }
    const personas = store.personas.filter((p) => p.id !== personaId);
    const activePersonaId =
      store.activePersonaId === personaId
        ? personas.some((p) => p.id === DEFAULT_JARVIS_PERSONA_ID)
          ? DEFAULT_JARVIS_PERSONA_ID
          : (personas[0]?.id ?? DEFAULT_JARVIS_PERSONA_ID)
        : store.activePersonaId;
    const next: JarvisPersonaStore = { ...store, activePersonaId, personas };
    writePersonas(root, next);
    return { store: next, removed: true };
  },
};
