import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId } from '@mmg/schemas';

/** Writes a canonical Marketing Idea into a fixture library before launch. */
export function addMarketingIdea(
  root: string,
  input: { title: string; content: string; campaignId: string; assetId?: string; channels?: string[]; tags: string[] },
): string {
  const id = generateEntityId('IDEA');
  const now = new Date().toISOString();
  const record = {
    $schema: 'mmg://schemas/marketing_idea/1.0.0',
    schemaVersion: '1.0.0',
    id,
    entityType: 'marketing_idea',
    title: input.title,
    status: 'backlog',
    content: input.content,
    campaignId: input.campaignId,
    ...(input.assetId ? { assetId: input.assetId } : {}),
    ...(input.channels?.length ? { channels: input.channels } : {}),
    tags: input.tags,
    createdAt: now,
    updatedAt: now,
  };
  const dir = path.join(root, 'marketing', 'ideas');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return id;
}

/** Writes a Marketing Profile and links it to the campaign record at `campaignFile`. */
export function addMarketingProfile(root: string, campaignFile: string, title: string): string {
  const id = generateEntityId('MKTPROFILE');
  const now = new Date().toISOString();
  const record = {
    $schema: 'mmg://schemas/marketing_profile/1.0.0',
    schemaVersion: '1.0.0',
    id,
    entityType: 'marketing_profile',
    title,
    status: 'active',
    voiceRules: ['Plain sentences. No hype.'],
    exclusions: ['Unverified claims.'],
    defaultChannels: ['linkedin'],
    createdAt: now,
    updatedAt: now,
  };
  const dir = path.join(root, 'marketing', 'profiles');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  patchCampaign(campaignFile, { marketingProfileId: id });
  return id;
}

export function patchCampaign(campaignFile: string, patch: Record<string, unknown>): void {
  const campaign = JSON.parse(fs.readFileSync(campaignFile, 'utf8')) as Record<string, unknown>;
  fs.writeFileSync(campaignFile, `${JSON.stringify({ ...campaign, ...patch }, null, 2)}\n`, 'utf8');
}

/** Writes an unlinked Project into the IP that owns the campaign record at `campaignFile`. */
export function addProjectBesideCampaign(campaignFile: string, title: string): string {
  const id = generateEntityId('PROJECT');
  const ipDir = path.resolve(path.dirname(campaignFile), '..', '..');
  const campaign = JSON.parse(fs.readFileSync(campaignFile, 'utf8')) as { ipId?: string };
  const record = {
    $schema: 'mmg://schemas/project/1.0.0',
    schemaVersion: '1.0.0',
    id,
    entityType: 'project',
    title,
    status: 'planned',
    priority: 'medium',
    ...(campaign.ipId ? { ipId: campaign.ipId } : {}),
  };
  const dir = path.join(ipDir, 'projects');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  return id;
}

export function firstCampaign(root: string): { id: string; title: string; assetIds: string[]; file: string } {
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) break;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.generated') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name.endsWith('.json')) {
        try {
          const record = JSON.parse(fs.readFileSync(full, 'utf8')) as { entityType?: string; id?: string; title?: string; assetIds?: unknown };
          if (record.entityType === 'campaign' && typeof record.id === 'string') {
            return {
              id: record.id,
              title: typeof record.title === 'string' && record.title.trim() ? record.title : record.id,
              assetIds: Array.isArray(record.assetIds) ? record.assetIds.filter((item): item is string => typeof item === 'string') : [],
              file: full,
            };
          }
        } catch {
          // Skip files that are not campaign records.
        }
      }
    }
  }
  throw new Error(`No campaign in ${root}. The sample fixture is seeded by the harness; set MMG_E2E_SOURCE_LIBRARY to override.`);
}
