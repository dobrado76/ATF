import fs from 'node:fs';
import path from 'node:path';
import {
  MARKETING_ENGINE_SCHEMA,
  MARKETING_ENGINE_SCHEMA_VERSION,
  defaultMarketingEngineConfig,
  type CampaignEngineRun,
  type MarketingCampaignEngineStore,
} from './types.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export function marketingEnginePath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'marketing-campaign-engine', 'registry.json');
}

export function emptyMarketingEngineStore(now: string): MarketingCampaignEngineStore {
  return {
    schema: MARKETING_ENGINE_SCHEMA,
    schemaVersion: MARKETING_ENGINE_SCHEMA_VERSION,
    config: defaultMarketingEngineConfig(),
    runs: [],
    updatedAt: now,
  };
}

export function readMarketingEngineStore(libraryRoot: string, now = new Date().toISOString()): MarketingCampaignEngineStore {
  const file = marketingEnginePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyMarketingEngineStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<MarketingCampaignEngineStore>;
    return {
      schema: MARKETING_ENGINE_SCHEMA,
      schemaVersion: MARKETING_ENGINE_SCHEMA_VERSION,
      config: { ...defaultMarketingEngineConfig(), ...(raw.config ?? {}) },
      runs: Array.isArray(raw.runs) ? raw.runs : [],
      proposals: Array.isArray(raw.proposals) ? raw.proposals : [],
      recommendations: Array.isArray(raw.recommendations) ? raw.recommendations : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    };
  } catch {
    return emptyMarketingEngineStore(now);
  }
}

export function writeMarketingEngineStore(libraryRoot: string, store: MarketingCampaignEngineStore): void {
  const file = marketingEnginePath(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(
    temp,
    `${JSON.stringify({ ...store, schema: MARKETING_ENGINE_SCHEMA, schemaVersion: MARKETING_ENGINE_SCHEMA_VERSION }, null, 2)}\n`,
    'utf8',
  );
  renameSyncWithRetry(temp, file);
}

export function upsertEngineRun(
  store: MarketingCampaignEngineStore,
  run: CampaignEngineRun,
  now: string,
): MarketingCampaignEngineStore {
  const runs = store.runs.filter((row) => row.id !== run.id);
  runs.push(run);
  return { ...store, runs, updatedAt: now };
}
