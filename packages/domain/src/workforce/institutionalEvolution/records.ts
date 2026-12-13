import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import {
  INSTITUTIONAL_EVOLUTION_SCHEMA,
  INSTITUTIONAL_EVOLUTION_SCHEMA_VERSION,
  type ContinuityEvent,
  type EvolutionProposal,
  type HandoffPackage,
  type InstitutionalEvolutionStore,
  type SuccessionPlan,
} from './types.js';

export function institutionalEvolutionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'institutional-evolution');
}

function storePath(libraryRoot: string): string {
  return path.join(institutionalEvolutionRoot(libraryRoot), 'registry.json');
}

export function emptyEvolutionStore(now: string): InstitutionalEvolutionStore {
  return {
    schema: INSTITUTIONAL_EVOLUTION_SCHEMA,
    schemaVersion: INSTITUTIONAL_EVOLUTION_SCHEMA_VERSION,
    successionPlans: [],
    handoffs: [],
    evolutionProposals: [],
    continuity: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is InstitutionalEvolutionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as InstitutionalEvolutionStore;
  return row.schema === INSTITUTIONAL_EVOLUTION_SCHEMA
    && Array.isArray(row.successionPlans)
    && Array.isArray(row.handoffs)
    && Array.isArray(row.evolutionProposals)
    && Array.isArray(row.continuity);
}

export function readEvolutionStore(libraryRoot: string, now = new Date().toISOString()): InstitutionalEvolutionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyEvolutionStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyEvolutionStore(now);
    return {
      ...parsed,
      schemaVersion: INSTITUTIONAL_EVOLUTION_SCHEMA_VERSION,
      successionPlans: parsed.successionPlans ?? [],
      handoffs: parsed.handoffs ?? [],
      evolutionProposals: parsed.evolutionProposals ?? [],
      continuity: parsed.continuity ?? [],
    };
  } catch {
    return emptyEvolutionStore(now);
  }
}

export function writeEvolutionStore(libraryRoot: string, store: InstitutionalEvolutionStore): void {
  fs.mkdirSync(institutionalEvolutionRoot(libraryRoot), { recursive: true });
  const next: InstitutionalEvolutionStore = {
    ...store,
    schema: INSTITUTIONAL_EVOLUTION_SCHEMA,
    schemaVersion: INSTITUTIONAL_EVOLUTION_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertPlan(store: InstitutionalEvolutionStore, plan: SuccessionPlan, now: string): InstitutionalEvolutionStore {
  const plans = [...store.successionPlans];
  const idx = plans.findIndex((item) => item.id === plan.id);
  if (idx >= 0) plans[idx] = plan;
  else plans.unshift(plan);
  return { ...store, successionPlans: plans, updatedAt: now };
}

export function upsertHandoff(store: InstitutionalEvolutionStore, handoff: HandoffPackage, now: string): InstitutionalEvolutionStore {
  const handoffs = [...store.handoffs];
  const idx = handoffs.findIndex((item) => item.id === handoff.id);
  if (idx >= 0) handoffs[idx] = handoff;
  else handoffs.unshift(handoff);
  return { ...store, handoffs, updatedAt: now };
}

export function upsertEvolutionProposal(store: InstitutionalEvolutionStore, proposal: EvolutionProposal, now: string): InstitutionalEvolutionStore {
  const evolutionProposals = [...store.evolutionProposals];
  const idx = evolutionProposals.findIndex((item) => item.id === proposal.id);
  if (idx >= 0) evolutionProposals[idx] = proposal;
  else evolutionProposals.unshift(proposal);
  return { ...store, evolutionProposals, updatedAt: now };
}

export function replaceContinuity(store: InstitutionalEvolutionStore, continuity: ContinuityEvent[], now: string): InstitutionalEvolutionStore {
  return { ...store, continuity, updatedAt: now };
}
