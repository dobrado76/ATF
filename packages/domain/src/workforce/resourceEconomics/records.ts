import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultResourcePolicy, defaultResourcePools } from './pools.js';
import {
  RESOURCE_ECONOMICS_SCHEMA,
  RESOURCE_ECONOMICS_SCHEMA_VERSION,
  type AllocationPlan,
  type ResourceDemand,
  type ResourceEconomicsStore,
  type ResourcePool,
  type ResourceReservation,
} from './types.js';

export function resourceEconomicsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'resource-economics');
}

function storePath(libraryRoot: string): string {
  return path.join(resourceEconomicsRoot(libraryRoot), 'registry.json');
}

export function emptyResourceStore(now: string): ResourceEconomicsStore {
  return {
    schema: RESOURCE_ECONOMICS_SCHEMA,
    schemaVersion: RESOURCE_ECONOMICS_SCHEMA_VERSION,
    pools: defaultResourcePools(),
    demands: [],
    reservations: [],
    plans: [],
    actuals: [],
    diagnostics: [],
    policy: defaultResourcePolicy(),
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ResourceEconomicsStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ResourceEconomicsStore;
  return row.schema === RESOURCE_ECONOMICS_SCHEMA
    && Array.isArray(row.pools)
    && Array.isArray(row.demands)
    && !!row.policy;
}

export function readResourceStore(libraryRoot: string, now = new Date().toISOString()): ResourceEconomicsStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyResourceStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyResourceStore(now);
    return {
      ...parsed,
      schemaVersion: RESOURCE_ECONOMICS_SCHEMA_VERSION,
      policy: { ...parsed.policy, securityGatesImmutable: true },
      pools: parsed.pools.length ? parsed.pools : defaultResourcePools(),
      demands: parsed.demands ?? [],
      reservations: parsed.reservations ?? [],
      plans: parsed.plans ?? [],
      actuals: parsed.actuals ?? [],
      diagnostics: parsed.diagnostics ?? [],
    };
  } catch {
    return emptyResourceStore(now);
  }
}

export function writeResourceStore(libraryRoot: string, store: ResourceEconomicsStore): void {
  fs.mkdirSync(resourceEconomicsRoot(libraryRoot), { recursive: true });
  const next: ResourceEconomicsStore = {
    ...store,
    schema: RESOURCE_ECONOMICS_SCHEMA,
    schemaVersion: RESOURCE_ECONOMICS_SCHEMA_VERSION,
    policy: { ...store.policy, securityGatesImmutable: true },
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertDemand(store: ResourceEconomicsStore, demand: ResourceDemand, now: string): ResourceEconomicsStore {
  return {
    ...store,
    demands: [demand, ...store.demands.filter((item) => item.id !== demand.id)],
    updatedAt: now,
  };
}

export function replacePools(store: ResourceEconomicsStore, pools: ResourcePool[], now: string): ResourceEconomicsStore {
  return { ...store, pools, updatedAt: now };
}

export function appendPlan(store: ResourceEconomicsStore, plan: AllocationPlan, now: string): ResourceEconomicsStore {
  return {
    ...store,
    plans: [plan, ...store.plans].slice(0, 40),
    updatedAt: now,
  };
}

export function setReservations(store: ResourceEconomicsStore, reservations: ResourceReservation[], now: string): ResourceEconomicsStore {
  return { ...store, reservations, updatedAt: now };
}
