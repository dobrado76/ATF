import fs from 'node:fs';
import path from 'node:path';
import { seedChannelCatalog } from './catalog.js';
import {
  CHANNEL_INTEL_SCHEMA,
  CHANNEL_INTEL_SCHEMA_VERSION,
  defaultChannelConfig,
  type ChannelIntelligenceStore,
  type ChannelOpportunity,
  type CoverageGap,
  type MarketingChannelRecord,
} from './types.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export function channelIntelPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'channel-intelligence', 'registry.json');
}

export function emptyChannelStore(now: string, seed = true): ChannelIntelligenceStore {
  return {
    schema: CHANNEL_INTEL_SCHEMA,
    schemaVersion: CHANNEL_INTEL_SCHEMA_VERSION,
    config: defaultChannelConfig(),
    channels: seed ? seedChannelCatalog(now) : [],
    opportunities: [],
    gaps: [],
    updatedAt: now,
  };
}

export function readChannelStore(libraryRoot: string, now = new Date().toISOString()): ChannelIntelligenceStore {
  const file = channelIntelPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyChannelStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ChannelIntelligenceStore>;
    return {
      schema: CHANNEL_INTEL_SCHEMA,
      schemaVersion: CHANNEL_INTEL_SCHEMA_VERSION,
      config: { ...defaultChannelConfig(), ...(raw.config ?? {}) },
      channels: Array.isArray(raw.channels) ? raw.channels : seedChannelCatalog(now),
      opportunities: Array.isArray(raw.opportunities) ? raw.opportunities : [],
      gaps: Array.isArray(raw.gaps) ? raw.gaps : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    };
  } catch {
    return emptyChannelStore(now);
  }
}

export function writeChannelStore(libraryRoot: string, store: ChannelIntelligenceStore): void {
  const file = channelIntelPath(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(
    temp,
    `${JSON.stringify({ ...store, schema: CHANNEL_INTEL_SCHEMA, schemaVersion: CHANNEL_INTEL_SCHEMA_VERSION }, null, 2)}\n`,
    'utf8',
  );
  renameSyncWithRetry(temp, file);
}

export function upsertChannel(
  store: ChannelIntelligenceStore,
  channel: MarketingChannelRecord,
  now: string,
): ChannelIntelligenceStore {
  const channels = store.channels.filter((row) => row.id !== channel.id);
  channels.push(channel);
  return { ...store, channels, updatedAt: now };
}

export function upsertOpportunity(
  store: ChannelIntelligenceStore,
  opportunity: ChannelOpportunity,
  now: string,
): ChannelIntelligenceStore {
  const opportunities = store.opportunities.filter((row) => row.id !== opportunity.id && row.fingerprint !== opportunity.fingerprint);
  opportunities.push(opportunity);
  return { ...store, opportunities, updatedAt: now };
}

export function replaceGaps(store: ChannelIntelligenceStore, gaps: CoverageGap[], now: string): ChannelIntelligenceStore {
  return { ...store, gaps, updatedAt: now };
}
