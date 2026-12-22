import fs from 'node:fs';
import path from 'node:path';
import type { AudienceReview, ReviewBoardSettings, ReviewBoardStore } from './types.js';
import { REVIEW_BOARD_SCHEMA, REVIEW_BOARD_SCHEMA_VERSION } from './types.js';
import { renameSyncWithRetry } from '../../atomicWriteText.js';

export const MAX_STORED_REVIEWS = 200;

export const DEFAULT_REVIEW_BOARD_SETTINGS: ReviewBoardSettings = {
  defaultPanelSize: 4,
  maxPanelSize: 8,
  targetWeight: 2,
  maxRevisionRounds: 3,
  employeeMaxBudgetUsd: 0.5,
  employeeDailyReviews: 10,
  employeeRequestsEnabled: true,
};

export function reviewBoardDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'review-board');
}

export function reviewBoardStorePath(libraryRoot: string): string {
  return path.join(reviewBoardDir(libraryRoot), 'registry.json');
}

export function emptyReviewBoardStore(now: string): ReviewBoardStore {
  return {
    schema: REVIEW_BOARD_SCHEMA,
    schemaVersion: REVIEW_BOARD_SCHEMA_VERSION,
    hats: [],
    presets: [],
    reviews: [],
    realFeedback: [],
    triggers: [],
    settings: { ...DEFAULT_REVIEW_BOARD_SETTINGS },
    updatedAt: now,
  };
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

export function readReviewBoardStore(libraryRoot: string, now = new Date().toISOString()): ReviewBoardStore {
  const file = reviewBoardStorePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyReviewBoardStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ReviewBoardStore>;
    return {
      schema: REVIEW_BOARD_SCHEMA,
      schemaVersion: REVIEW_BOARD_SCHEMA_VERSION,
      hats: list(raw.hats),
      presets: list(raw.presets),
      reviews: list(raw.reviews),
      realFeedback: list(raw.realFeedback),
      triggers: list(raw.triggers),
      settings: { ...DEFAULT_REVIEW_BOARD_SETTINGS, ...(raw.settings ?? {}) },
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    };
  } catch {
    return emptyReviewBoardStore(now);
  }
}

function writeAtomic(file: string, body: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(temp, body, 'utf8');
  renameSyncWithRetry(temp, file);
}

/** Oldest finished reviews are dropped past the cap; running ones are always kept. */
export function writeReviewBoardStore(libraryRoot: string, store: ReviewBoardStore): void {
  const active = store.reviews.filter((review) => review.state === 'queued' || review.state === 'running');
  const done = store.reviews
    .filter((review) => !active.includes(review))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, Math.max(0, MAX_STORED_REVIEWS - active.length));
  const next: ReviewBoardStore = { ...store, schema: REVIEW_BOARD_SCHEMA, schemaVersion: REVIEW_BOARD_SCHEMA_VERSION, reviews: [...active, ...done] };
  writeAtomic(reviewBoardStorePath(libraryRoot), `${JSON.stringify(next, null, 2)}\n`);
}

export function upsertReview(store: ReviewBoardStore, review: AudienceReview, now: string): ReviewBoardStore {
  return { ...store, updatedAt: now, reviews: [review, ...store.reviews.filter((row) => row.id !== review.id)] };
}

/** Exact text of a reviewed version, stored once per hash so a review can always be replayed. */
export function sourceSnapshotPath(libraryRoot: string, versionHash: string): string {
  if (!/^[a-f0-9]{16,64}$/.test(versionHash)) throw new Error('Invalid source version hash.');
  return path.join(reviewBoardDir(libraryRoot), 'sources', `${versionHash}.txt`);
}

export function saveSourceSnapshot(libraryRoot: string, versionHash: string, text: string): void {
  const file = sourceSnapshotPath(libraryRoot, versionHash);
  if (!fs.existsSync(file)) writeAtomic(file, text);
}

export function readSourceSnapshot(libraryRoot: string, versionHash: string): string | undefined {
  const file = sourceSnapshotPath(libraryRoot, versionHash);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
}
