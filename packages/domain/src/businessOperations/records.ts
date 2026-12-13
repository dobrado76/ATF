import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  BUSINESS_OPS_SCHEMA,
  BUSINESS_OPS_SCHEMA_VERSION,
  type BusinessInteraction,
  type BusinessOperationsStore,
  type BusinessParty,
  type CrmOpportunity,
  type LeadRecord,
  type LeadStageDefinition,
  type OperationalDeadline,
  type PublicationRecord,
  type WebsiteFinding,
  type WebsiteProperty,
} from './types.js';

export function businessOpsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'business-operations');
}

function storePath(libraryRoot: string): string {
  return path.join(businessOpsRoot(libraryRoot), 'registry.json');
}

export function emptyBusinessOpsStore(now = new Date().toISOString()): BusinessOperationsStore {
  return {
    schema: BUSINESS_OPS_SCHEMA,
    schemaVersion: BUSINESS_OPS_SCHEMA_VERSION,
    updatedAt: now,
    parties: [],
    interactions: [],
    deadlines: [],
    crmOpportunities: [],
    leads: [],
    leadStages: [],
    publications: [],
    websites: [],
    websiteFindings: [],
    scaffolds: [],
    audit: [],
  };
}

function isStore(value: unknown): value is BusinessOperationsStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as BusinessOperationsStore;
  return row.schema === BUSINESS_OPS_SCHEMA && Array.isArray(row.parties);
}

export function readBusinessOpsStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): BusinessOperationsStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyBusinessOpsStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyBusinessOpsStore(now);
    return {
      ...parsed,
      schemaVersion: BUSINESS_OPS_SCHEMA_VERSION,
      parties: parsed.parties ?? [],
      interactions: parsed.interactions ?? [],
      deadlines: parsed.deadlines ?? [],
      crmOpportunities: parsed.crmOpportunities ?? [],
      leads: parsed.leads ?? [],
      leadStages: parsed.leadStages ?? [],
      publications: parsed.publications ?? [],
      websites: parsed.websites ?? [],
      websiteFindings: parsed.websiteFindings ?? [],
      scaffolds: (parsed.scaffolds ?? [])
        .filter((s) => {
          const domain = String((s as { domain?: string }).domain ?? '');
          return domain !== 'publishing' && domain !== 'website';
        })
        .map((s) => ({ ...s, phaseReady: false as const })),
      audit: parsed.audit ?? [],
    };
  } catch {
    return emptyBusinessOpsStore(now);
  }
}

export function writeBusinessOpsStore(libraryRoot: string, store: BusinessOperationsStore): void {
  fs.mkdirSync(businessOpsRoot(libraryRoot), { recursive: true });
  writeAtomic(
    storePath(libraryRoot),
    Buffer.from(`${JSON.stringify({
      ...store,
      schema: BUSINESS_OPS_SCHEMA,
      schemaVersion: BUSINESS_OPS_SCHEMA_VERSION,
      leads: store.leads ?? [],
      leadStages: store.leadStages ?? [],
    }, null, 2)}\n`, 'utf8'),
  );
}

export function upsertParty(store: BusinessOperationsStore, party: BusinessParty, now: string): BusinessOperationsStore {
  return {
    ...store,
    parties: [party, ...store.parties.filter((p) => p.id !== party.id)],
    updatedAt: now,
  };
}

export function upsertInteraction(
  store: BusinessOperationsStore,
  interaction: BusinessInteraction,
  now: string,
): BusinessOperationsStore {
  if (store.interactions.some((i) => i.fingerprint === interaction.fingerprint)) return store;
  return {
    ...store,
    interactions: [interaction, ...store.interactions],
    updatedAt: now,
  };
}

export function upsertDeadline(
  store: BusinessOperationsStore,
  deadline: OperationalDeadline,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    deadlines: [deadline, ...store.deadlines.filter((d) => d.id !== deadline.id)],
    updatedAt: now,
  };
}

export function upsertCrmOpportunity(
  store: BusinessOperationsStore,
  opportunity: CrmOpportunity,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    crmOpportunities: [opportunity, ...store.crmOpportunities.filter((o) => o.id !== opportunity.id)],
    updatedAt: now,
  };
}

export function upsertLead(
  store: BusinessOperationsStore,
  lead: LeadRecord,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    leads: [lead, ...(store.leads ?? []).filter((l) => l.id !== lead.id)],
    updatedAt: now,
  };
}

export function upsertLeadStage(
  store: BusinessOperationsStore,
  stage: LeadStageDefinition,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    leadStages: [...(store.leadStages ?? []).filter((s) => s.id !== stage.id), stage],
    updatedAt: now,
  };
}

export function upsertPublication(
  store: BusinessOperationsStore,
  publication: PublicationRecord,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    publications: [publication, ...store.publications.filter((p) => p.id !== publication.id)],
    updatedAt: now,
  };
}

export function upsertWebsite(
  store: BusinessOperationsStore,
  website: WebsiteProperty,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    websites: [website, ...store.websites.filter((w) => w.id !== website.id)],
    updatedAt: now,
  };
}

export function upsertWebsiteFinding(
  store: BusinessOperationsStore,
  finding: WebsiteFinding,
  now: string,
): BusinessOperationsStore {
  return {
    ...store,
    websiteFindings: [finding, ...store.websiteFindings.filter((f) => f.id !== finding.id)],
    updatedAt: now,
  };
}

export function appendAudit(
  store: BusinessOperationsStore,
  entry: { at: string; actor: string; event: string; detail?: string },
): BusinessOperationsStore {
  return {
    ...store,
    audit: [entry, ...store.audit].slice(0, 200),
    updatedAt: entry.at,
  };
}
