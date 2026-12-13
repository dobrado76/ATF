import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultAutonomyLabPolicy, normaliseAutonomyLabPolicy } from './policy.js';
import {
  AUTONOMY_LAB_SCHEMA,
  AUTONOMY_LAB_SCHEMA_VERSION,
  type AutonomyCampaign,
  type AutonomyLabStore,
  type CampaignComparison,
  type CampaignReport,
} from './types.js';

export function autonomyLabRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'autonomy-lab');
}

function storePath(libraryRoot: string): string {
  return path.join(autonomyLabRoot(libraryRoot), 'registry.json');
}

export function emptyAutonomyLabStore(now: string): AutonomyLabStore {
  return {
    schema: AUTONOMY_LAB_SCHEMA,
    schemaVersion: AUTONOMY_LAB_SCHEMA_VERSION,
    policy: defaultAutonomyLabPolicy(),
    campaigns: [],
    reports: [],
    comparisons: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is AutonomyLabStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as AutonomyLabStore;
  return row.schema === AUTONOMY_LAB_SCHEMA && !!row.policy && Array.isArray(row.campaigns);
}

export function readAutonomyLabStore(libraryRoot: string, now = new Date().toISOString()): AutonomyLabStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyAutonomyLabStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyAutonomyLabStore(now);
    return {
      ...parsed,
      schemaVersion: AUTONOMY_LAB_SCHEMA_VERSION,
      policy: normaliseAutonomyLabPolicy(parsed.policy),
      campaigns: parsed.campaigns ?? [],
      reports: parsed.reports ?? [],
      comparisons: parsed.comparisons ?? [],
    };
  } catch {
    return emptyAutonomyLabStore(now);
  }
}

export function writeAutonomyLabStore(libraryRoot: string, store: AutonomyLabStore): void {
  fs.mkdirSync(autonomyLabRoot(libraryRoot), { recursive: true });
  const next: AutonomyLabStore = {
    ...store,
    schema: AUTONOMY_LAB_SCHEMA,
    schemaVersion: AUTONOMY_LAB_SCHEMA_VERSION,
    policy: normaliseAutonomyLabPolicy(store.policy),
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertAutonomyCampaign(store: AutonomyLabStore, campaign: AutonomyCampaign, now: string): AutonomyLabStore {
  const campaigns = [...store.campaigns];
  const idx = campaigns.findIndex((item) => item.id === campaign.id);
  if (idx >= 0) campaigns[idx] = campaign;
  else campaigns.unshift(campaign);
  return { ...store, campaigns: campaigns.slice(0, 80), updatedAt: now };
}

export function upsertReport(store: AutonomyLabStore, report: CampaignReport, now: string): AutonomyLabStore {
  const reports = [...store.reports];
  const idx = reports.findIndex((item) => item.id === report.id);
  if (idx >= 0) reports[idx] = report;
  else reports.unshift(report);
  return { ...store, reports: reports.slice(0, 80), updatedAt: now };
}

export function upsertComparison(store: AutonomyLabStore, comparison: CampaignComparison, now: string): AutonomyLabStore {
  return {
    ...store,
    comparisons: [comparison, ...store.comparisons.filter((c) => c.id !== comparison.id)].slice(0, 40),
    updatedAt: now,
  };
}
