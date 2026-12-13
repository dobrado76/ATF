import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import {
  RESEARCH_INNOVATION_SCHEMA,
  RESEARCH_INNOVATION_SCHEMA_VERSION,
  type ResearchCampaign,
  type ResearchInnovationStore,
} from './types.js';

export function researchInnovationRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'research-innovation');
}

function storePath(libraryRoot: string): string {
  return path.join(researchInnovationRoot(libraryRoot), 'registry.json');
}

export function emptyResearchStore(now: string): ResearchInnovationStore {
  return {
    schema: RESEARCH_INNOVATION_SCHEMA,
    schemaVersion: RESEARCH_INNOVATION_SCHEMA_VERSION,
    campaigns: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ResearchInnovationStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ResearchInnovationStore;
  return row.schema === RESEARCH_INNOVATION_SCHEMA && Array.isArray(row.campaigns);
}

export function readResearchStore(libraryRoot: string, now = new Date().toISOString()): ResearchInnovationStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyResearchStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyResearchStore(now);
    return {
      ...parsed,
      schemaVersion: RESEARCH_INNOVATION_SCHEMA_VERSION,
      campaigns: parsed.campaigns.filter((item) => item && typeof item.id === 'string' && typeof item.researchQuestion === 'string'),
    };
  } catch {
    return emptyResearchStore(now);
  }
}

export function writeResearchStore(libraryRoot: string, store: ResearchInnovationStore): void {
  fs.mkdirSync(researchInnovationRoot(libraryRoot), { recursive: true });
  const next: ResearchInnovationStore = {
    ...store,
    schema: RESEARCH_INNOVATION_SCHEMA,
    schemaVersion: RESEARCH_INNOVATION_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertCampaign(
  store: ResearchInnovationStore,
  campaign: ResearchCampaign,
  now: string,
): ResearchInnovationStore {
  const others = store.campaigns.filter((item) => item.id !== campaign.id);
  return {
    ...store,
    campaigns: [campaign, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getCampaign(store: ResearchInnovationStore, id: string): ResearchCampaign | undefined {
  return store.campaigns.find((item) => item.id === id);
}
