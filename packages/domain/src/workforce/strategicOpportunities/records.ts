import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultOpportunityPolicy } from './discover.js';
import {
  STRATEGIC_OPPORTUNITY_SCHEMA,
  STRATEGIC_OPPORTUNITY_SCHEMA_VERSION,
  type StrategicOpportunity,
  type StrategicOpportunityStore,
} from './types.js';

export function strategicOpportunitiesRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'strategic-opportunities');
}

function storePath(libraryRoot: string): string {
  return path.join(strategicOpportunitiesRoot(libraryRoot), 'registry.json');
}

export function emptyOpportunityStore(now: string): StrategicOpportunityStore {
  return {
    schema: STRATEGIC_OPPORTUNITY_SCHEMA,
    schemaVersion: STRATEGIC_OPPORTUNITY_SCHEMA_VERSION,
    opportunities: [],
    scans: [],
    policy: defaultOpportunityPolicy(),
    updatedAt: now,
  };
}

function isStore(value: unknown): value is StrategicOpportunityStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as StrategicOpportunityStore;
  return row.schema === STRATEGIC_OPPORTUNITY_SCHEMA && Array.isArray(row.opportunities) && !!row.policy;
}

export function readOpportunityStore(libraryRoot: string, now = new Date().toISOString()): StrategicOpportunityStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyOpportunityStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyOpportunityStore(now);
    return {
      ...parsed,
      schemaVersion: STRATEGIC_OPPORTUNITY_SCHEMA_VERSION,
      policy: { ...parsed.policy, quantityIsNotAGoal: true },
      opportunities: parsed.opportunities.filter((item) => item && typeof item.id === 'string'),
      scans: parsed.scans ?? [],
    };
  } catch {
    return emptyOpportunityStore(now);
  }
}

export function writeOpportunityStore(libraryRoot: string, store: StrategicOpportunityStore): void {
  fs.mkdirSync(strategicOpportunitiesRoot(libraryRoot), { recursive: true });
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify({
    ...store,
    schema: STRATEGIC_OPPORTUNITY_SCHEMA,
    schemaVersion: STRATEGIC_OPPORTUNITY_SCHEMA_VERSION,
    policy: { ...store.policy, quantityIsNotAGoal: true },
  }, null, 2)}\n`, 'utf8'));
}

export function upsertOpportunity(
  store: StrategicOpportunityStore,
  item: StrategicOpportunity,
  now: string,
): StrategicOpportunityStore {
  return {
    ...store,
    opportunities: [item, ...store.opportunities.filter((row) => row.id !== item.id)]
      .sort((a, b) => b.rankScore - a.rankScore || b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function mergeDiscovered(
  store: StrategicOpportunityStore,
  discovered: StrategicOpportunity[],
  scan: StrategicOpportunityStore['scans'][number],
  now: string,
): StrategicOpportunityStore {
  let next = store;
  for (const item of discovered) {
    if (next.opportunities.some((row) => row.fingerprint === item.fingerprint && row.stage !== 'rejected')) continue;
    next = upsertOpportunity(next, item, now);
  }
  return {
    ...next,
    scans: [scan, ...next.scans].slice(0, 40),
    updatedAt: now,
  };
}
