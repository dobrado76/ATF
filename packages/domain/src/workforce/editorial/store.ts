import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText } from '../../atomicWrite.js';
import { versionHash, type ReviewContentType } from '../reviewBoard/index.js';
import {
  DEFAULT_MAX_REVISION_ROUNDS,
  EDITORIAL_SCHEMA,
  EDITORIAL_SCHEMA_VERSION,
  VISUAL_REVIEW_SCOPE_V1,
  type EditorialCycle,
  type EditorialStore,
} from './types.js';

export const MAX_STORED_EDITORIAL_CYCLES = 200;

export function editorialDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'editorial');
}

export function editorialStorePath(libraryRoot: string): string {
  return path.join(editorialDir(libraryRoot), 'registry.json');
}

export function emptyEditorialStore(now: string): EditorialStore {
  return {
    schema: EDITORIAL_SCHEMA,
    schemaVersion: EDITORIAL_SCHEMA_VERSION,
    cycles: [],
    updatedAt: now,
  };
}

export function readEditorialStore(libraryRoot: string, now = new Date().toISOString()): EditorialStore {
  const file = editorialStorePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyEditorialStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<EditorialStore>;
    return {
      schema: EDITORIAL_SCHEMA,
      schemaVersion: EDITORIAL_SCHEMA_VERSION,
      cycles: Array.isArray(raw.cycles) ? raw.cycles : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    };
  } catch {
    return emptyEditorialStore(now);
  }
}

export function writeEditorialStore(libraryRoot: string, store: EditorialStore): void {
  const active = store.cycles.filter((c) => c.status === 'draft' || c.status === 'in_review' || c.status === 'awaiting_revision');
  const done = store.cycles
    .filter((c) => !active.includes(c))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, Math.max(0, MAX_STORED_EDITORIAL_CYCLES - active.length));
  const next: EditorialStore = {
    ...store,
    schema: EDITORIAL_SCHEMA,
    schemaVersion: EDITORIAL_SCHEMA_VERSION,
    cycles: [...active, ...done],
  };
  atomicWriteText(editorialStorePath(libraryRoot), JSON.stringify(next, null, 2));
}

export function upsertEditorialCycle(store: EditorialStore, cycle: EditorialCycle, now: string): EditorialStore {
  return {
    ...store,
    updatedAt: now,
    cycles: [cycle, ...store.cycles.filter((item) => item.id !== cycle.id)],
  };
}

export function createEditorialCycle(input: {
  id: string;
  title: string;
  text: string;
  contentType: ReviewContentType;
  intendedAudience?: string;
  objective?: string;
  maxRevisionRounds?: number;
  runReviewBoard?: boolean;
  maxBudgetUsd?: number;
  allowExternalProviders?: boolean;
  workSpecId?: string;
  chiefEditorEmployeeId?: string;
  writerEmployeeId?: string;
  analystEmployeeId?: string;
  authoredBy?: string;
  marketingLink?: EditorialCycle['marketingLink'];
  now: string;
}): EditorialCycle {
  const normalised = input.text.replace(/\r\n/g, '\n');
  const hash = versionHash(normalised);
  const maxRounds =
    input.runReviewBoard === false
      ? 0
      : Math.max(1, Math.min(10, Math.floor(input.maxRevisionRounds ?? DEFAULT_MAX_REVISION_ROUNDS)));
  return {
    id: input.id,
    title: input.title.trim() || 'Untitled',
    contentType: input.contentType,
    intendedAudience: input.intendedAudience?.trim() ?? '',
    objective: input.objective?.trim() ?? '',
    maxRevisionRounds: maxRounds,
    ...(input.maxBudgetUsd !== undefined ? { maxBudgetUsd: Math.max(0, input.maxBudgetUsd) } : {}),
    ...(input.allowExternalProviders !== undefined ? { allowExternalProviders: input.allowExternalProviders } : {}),
    status: 'draft',
    ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
    ...(input.chiefEditorEmployeeId ? { chiefEditorEmployeeId: input.chiefEditorEmployeeId } : {}),
    ...(input.writerEmployeeId ? { writerEmployeeId: input.writerEmployeeId } : {}),
    ...(input.analystEmployeeId ? { analystEmployeeId: input.analystEmployeeId } : {}),
    ...(input.marketingLink ? { marketingLink: input.marketingLink } : {}),
    visualReviewScope: VISUAL_REVIEW_SCOPE_V1,
    versions: [
      {
        round: 0,
        versionHash: hash,
        text: normalised,
        authoredBy: input.authoredBy ?? input.writerEmployeeId ?? 'editorial-writer',
        createdAt: input.now,
      },
    ],
    rounds: [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}
