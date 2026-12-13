/**
 * Canonical JSON store for owner-logged Work Log milestones:
 * `<library>/workforce/milestones.json`.
 *
 * Validated by schema and persisted atomically via `writeJsonAtomic`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText } from '../atomicWrite.js';
import {
  emptyManualMilestonesStore,
  parseManualMilestonesStore,
  validateManualMilestoneInput,
  type ManualMilestoneInput,
  type ManualMilestoneRecord,
  type ManualMilestonesStore,
} from './workLogMilestones.js';

export function manualMilestonesPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'milestones.json');
}

export function readManualMilestonesStore(libraryRoot: string): ManualMilestonesStore {
  const file = manualMilestonesPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyManualMilestonesStore();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return parseManualMilestonesStore(raw);
  } catch {
    return emptyManualMilestonesStore();
  }
}

export function writeManualMilestonesStore(
  libraryRoot: string,
  store: ManualMilestonesStore,
): void {
  const file = manualMilestonesPath(libraryRoot);
  atomicWriteText(file, `${JSON.stringify(store, null, 2)}\n`);
}

function mintMilestoneId(): string {
  return `MMG-MS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

export function addManualMilestone(
  libraryRoot: string,
  input: ManualMilestoneInput,
  now = new Date().toISOString(),
): { ok: true; milestone: ManualMilestoneRecord; store: ManualMilestonesStore } | { ok: false; message: string } {
  const validated = validateManualMilestoneInput(input);
  if (!validated.ok) return validated;

  const store = readManualMilestonesStore(libraryRoot);
  const milestone: ManualMilestoneRecord = {
    id: mintMilestoneId(),
    ...validated.value,
    createdAt: now,
    updatedAt: now,
  };
  const next: ManualMilestonesStore = {
    ...store,
    updatedAt: now,
    milestones: [...store.milestones, milestone],
  };
  writeManualMilestonesStore(libraryRoot, next);
  return { ok: true, milestone, store: next };
}

export function updateManualMilestone(
  libraryRoot: string,
  id: string,
  input: ManualMilestoneInput,
  now = new Date().toISOString(),
): { ok: true; milestone: ManualMilestoneRecord; store: ManualMilestonesStore } | { ok: false; message: string } {
  const cleanId = id.trim();
  if (!cleanId) return { ok: false, message: 'Milestone ID is required.' };
  const validated = validateManualMilestoneInput(input);
  if (!validated.ok) return validated;

  const store = readManualMilestonesStore(libraryRoot);
  const idx = store.milestones.findIndex((m) => m.id === cleanId);
  if (idx < 0) return { ok: false, message: `Milestone not found: ${cleanId}` };

  const existing = store.milestones[idx]!;
  const updated: ManualMilestoneRecord = {
    id: existing.id,
    ...validated.value,
    ...(existing.archived ? { archived: true } : {}),
    createdAt: existing.createdAt,
    updatedAt: now,
  };
  const milestones = [...store.milestones];
  milestones[idx] = updated;
  const next: ManualMilestonesStore = {
    ...store,
    updatedAt: now,
    milestones,
  };
  writeManualMilestonesStore(libraryRoot, next);
  return { ok: true, milestone: updated, store: next };
}

export function archiveManualMilestone(
  libraryRoot: string,
  id: string,
  now = new Date().toISOString(),
): { ok: true; milestone: ManualMilestoneRecord; store: ManualMilestonesStore } | { ok: false; message: string } {
  const cleanId = id.trim();
  if (!cleanId) return { ok: false, message: 'Milestone ID is required.' };

  const store = readManualMilestonesStore(libraryRoot);
  const idx = store.milestones.findIndex((m) => m.id === cleanId);
  if (idx < 0) return { ok: false, message: `Milestone not found: ${cleanId}` };

  const existing = store.milestones[idx]!;
  const updated: ManualMilestoneRecord = {
    ...existing,
    archived: true,
    updatedAt: now,
  };
  const milestones = [...store.milestones];
  milestones[idx] = updated;
  const next: ManualMilestonesStore = {
    ...store,
    updatedAt: now,
    milestones,
  };
  writeManualMilestonesStore(libraryRoot, next);
  return { ok: true, milestone: updated, store: next };
}
