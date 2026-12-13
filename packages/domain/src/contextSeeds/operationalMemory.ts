import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { tokenize } from '../search/semantic.js';
import { writeAtomic } from '../wiki/paths.js';
import type {
  MemoryCategory,
  OperationalMemoryRecord,
  OperationalMemoryStore,
  SeedAuthorityKind,
} from './types.js';

export function operationalMemoryPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'operational-memory.json');
}

export function emptyOperationalMemoryStore(): OperationalMemoryStore {
  return { schemaVersion: '1.0.0', memories: [] };
}

export function readOperationalMemoryStore(libraryRoot: string): OperationalMemoryStore {
  const file = operationalMemoryPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyOperationalMemoryStore();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<OperationalMemoryStore>;
    return {
      schemaVersion: '1.0.0',
      memories: Array.isArray(raw.memories) ? raw.memories : [],
    };
  } catch {
    return emptyOperationalMemoryStore();
  }
}

export function writeOperationalMemoryStore(libraryRoot: string, store: OperationalMemoryStore): OperationalMemoryStore {
  writeAtomic(operationalMemoryPath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
  return store;
}

export function memoryFingerprint(employeeId: string, category: MemoryCategory, content: string): string {
  return createHash('sha256')
    .update(`${employeeId}|${category}|${content.trim().toLowerCase().replace(/\s+/g, ' ')}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Record an operational memory candidate (distinct from Context Seeds, Decision Journal, and Institutional Knowledge).
 * Automatically deduplicates repeated observations.
 */
export function recordOperationalMemory(
  store: OperationalMemoryStore,
  input: {
    id: string;
    employeeId: string;
    assignmentId?: string;
    projectId?: string;
    category: MemoryCategory;
    content: string;
    sourceRefs: string[];
    uncertainty?: string;
    confidence?: number;
    proposedAuthority?: SeedAuthorityKind;
    retentionDays?: number;
    now?: string;
  },
): { store: OperationalMemoryStore; record: OperationalMemoryRecord; deduplicated: boolean } {
  const now = input.now ?? new Date().toISOString();
  const fp = memoryFingerprint(input.employeeId, input.category, input.content);
  const existing = store.memories.find((m) =>
    m.fingerprint === fp && m.stage !== 'superseded' && m.stage !== 'expired');

  if (existing) {
    const merged: OperationalMemoryRecord = {
      ...existing,
      sourceRefs: [...new Set([...existing.sourceRefs, ...input.sourceRefs])],
      confidence: Math.max(existing.confidence, input.confidence ?? existing.confidence),
      updatedAt: now,
    };
    return {
      deduplicated: true,
      record: merged,
      store: {
        ...store,
        memories: store.memories.map((m) => (m.id === existing.id ? merged : m)),
      },
    };
  }

  const retentionDays = Math.max(1, input.retentionDays ?? 30);
  const expiresAt = new Date(Date.parse(now) + retentionDays * 86_400_000).toISOString();
  const record: OperationalMemoryRecord = {
    id: input.id,
    employeeId: input.employeeId,
    ...(input.assignmentId ? { assignmentId: input.assignmentId } : {}),
    ...(input.projectId ? { projectId: input.projectId } : {}),
    category: input.category,
    content: input.content.trim(),
    sourceRefs: [...new Set(input.sourceRefs)],
    ...(input.uncertainty ? { uncertainty: input.uncertainty } : {}),
    confidence: Math.max(0, Math.min(1, input.confidence ?? 0.65)),
    proposedAuthority: input.proposedAuthority ?? 'working_hypothesis',
    stage: 'observation',
    retentionDays,
    expiresAt,
    fingerprint: fp,
    createdAt: now,
    updatedAt: now,
  };

  return {
    deduplicated: false,
    record,
    store: {
      ...store,
      memories: [record, ...store.memories],
    },
  };
}

export function supersedeOperationalMemory(
  store: OperationalMemoryStore,
  memoryId: string,
  supersededById: string,
  now = new Date().toISOString(),
): OperationalMemoryStore {
  return {
    ...store,
    memories: store.memories.map((m) =>
      m.id === memoryId ? { ...m, stage: 'superseded', supersededById, updatedAt: now } : m),
  };
}

export function pruneExpiredOperationalMemory(
  store: OperationalMemoryStore,
  now = new Date().toISOString(),
): OperationalMemoryStore {
  const nowMs = Date.parse(now);
  return {
    ...store,
    memories: store.memories.map((m) => {
      if (m.stage === 'promoted' || m.stage === 'superseded' || m.stage === 'expired') return m;
      if (m.expiresAt && Date.parse(m.expiresAt) < nowMs) {
        return { ...m, stage: 'expired', updatedAt: now };
      }
      return m;
    }),
  };
}

/**
 * Controlled memory promotion:
 * observation -> evidence_review -> validated -> promoted (institutional knowledge).
 * Requires supporting sourceRefs and explicit human approval for consequential/canon promotion.
 */
export function advanceMemoryPromotion(
  store: OperationalMemoryStore,
  input: {
    memoryId: string;
    targetStage: 'evidence_review' | 'validated' | 'promoted';
    humanApproved?: boolean;
    now?: string;
  },
): { ok: true; store: OperationalMemoryStore; record: OperationalMemoryRecord } | { ok: false; message: string } {
  const current = store.memories.find((m) => m.id === input.memoryId);
  if (!current) return { ok: false, message: 'Operational memory record not found.' };
  if (current.stage === 'superseded' || current.stage === 'expired') {
    return { ok: false, message: `Cannot promote ${current.stage} memory.` };
  }
  if ((input.targetStage === 'validated' || input.targetStage === 'promoted') && current.sourceRefs.length === 0) {
    return { ok: false, message: 'Memory cannot be validated or promoted without supporting source references.' };
  }
  if (input.targetStage === 'promoted' && !input.humanApproved) {
    return { ok: false, message: 'Promoting operational memory into institutional knowledge requires human approval.' };
  }
  const allowed: Record<string, string[]> = {
    observation: ['evidence_review'],
    evidence_review: ['validated'],
    validated: ['promoted'],
    promoted: [],
  };
  if (!allowed[current.stage]?.includes(input.targetStage)) {
    return { ok: false, message: `Cannot move memory from ${current.stage} to ${input.targetStage}.` };
  }
  const now = input.now ?? new Date().toISOString();
  const next: OperationalMemoryRecord = {
    ...current,
    stage: input.targetStage,
    updatedAt: now,
  };
  return {
    ok: true,
    record: next,
    store: {
      ...store,
      memories: store.memories.map((m) => (m.id === next.id ? next : m)),
    },
  };
}

/**
 * Selective cross-session continuity retrieval (model-independent).
 * Does not replay raw conversation logs; returns bounded relevant findings, blockers, and refs.
 */
export function retrieveOperationalMemory(input: {
  store: OperationalMemoryStore;
  employeeId?: string;
  projectId?: string;
  assignmentId?: string;
  query: string;
  limit?: number;
  now?: string;
}): OperationalMemoryRecord[] {
  const nowMs = Date.parse(input.now ?? new Date().toISOString());
  const qTokens = tokenize(input.query);

  const active = input.store.memories.filter((m) => {
    if (m.stage === 'superseded' || m.stage === 'expired') return false;
    if (m.stage !== 'promoted' && m.expiresAt && Date.parse(m.expiresAt) < nowMs) return false;
    if (input.employeeId && m.employeeId !== input.employeeId && m.stage !== 'promoted' && m.projectId !== input.projectId) {
      return false;
    }
    return true;
  });

  const scored = active.map((m) => {
    let score = m.confidence * 2;
    if (input.assignmentId && m.assignmentId === input.assignmentId) score += 5;
    if (input.projectId && m.projectId === input.projectId) score += 3;
    if (m.category === 'blocker' || m.category === 'handoff') score += 2;
    if (m.stage === 'promoted' || m.stage === 'validated') score += 1.5;
    const textLower = `${m.content} ${m.sourceRefs.join(' ')}`.toLowerCase();
    for (const token of qTokens) {
      if (textLower.includes(token)) score += 1.2;
    }
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score || b.m.updatedAt.localeCompare(a.m.updatedAt));
  return scored.slice(0, input.limit ?? 6).map((item) => item.m);
}

export function formatOperationalMemoryForPrompt(memories: readonly OperationalMemoryRecord[], charLimit = 1000): string {
  if (!memories.length) return '';
  const lines = ['## Operational continuity (working memory — distinct from canon)'];
  for (const m of memories) {
    lines.push(`- [${m.category}/${m.stage}, refs=${m.sourceRefs.join(',') || 'none'}] ${m.content}`);
  }
  const text = lines.join('\n');
  return text.length > charLimit ? `${text.slice(0, charLimit)}\n…` : text;
}
