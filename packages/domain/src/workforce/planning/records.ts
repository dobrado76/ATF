import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import type { PlanningProposal, PlanningReview, PlanningScheduleConfig } from './types.js';

export function planningProposalsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'planning-proposals');
}

export function planningReviewsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'planning-reviews');
}

export function planningSchedulePath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'planning-schedule.json');
}

export function writePlanningProposal(libraryRoot: string, proposal: PlanningProposal): PlanningProposal {
  const dir = planningProposalsRoot(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${proposal.id}.json`), Buffer.from(`${JSON.stringify(proposal, null, 2)}\n`, 'utf8'));
  return proposal;
}

export function readPlanningProposal(libraryRoot: string, id: string): PlanningProposal | undefined {
  const file = path.join(planningProposalsRoot(libraryRoot), `${id}.json`);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as PlanningProposal;
}

export function listPlanningProposals(libraryRoot: string): PlanningProposal[] {
  const dir = planningProposalsRoot(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as PlanningProposal)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function writePlanningReview(libraryRoot: string, review: PlanningReview): PlanningReview {
  const dir = planningReviewsRoot(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${review.id}.json`), Buffer.from(`${JSON.stringify(review, null, 2)}\n`, 'utf8'));
  return review;
}

export function listPlanningReviews(libraryRoot: string): PlanningReview[] {
  const dir = planningReviewsRoot(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as PlanningReview)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function readPlanningSchedule(libraryRoot: string): PlanningScheduleConfig {
  const file = planningSchedulePath(libraryRoot);
  if (!fs.existsSync(file)) return { enabled: false };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as PlanningScheduleConfig;
    return { enabled: Boolean(raw.enabled), ...(raw.intervalHours ? { intervalHours: raw.intervalHours } : {}) };
  } catch {
    return { enabled: false };
  }
}

export function writePlanningSchedule(libraryRoot: string, config: PlanningScheduleConfig): PlanningScheduleConfig {
  const next = { enabled: Boolean(config.enabled), ...(config.intervalHours ? { intervalHours: config.intervalHours } : {}) };
  fs.mkdirSync(path.dirname(planningSchedulePath(libraryRoot)), { recursive: true });
  writeAtomic(planningSchedulePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
  return next;
}
