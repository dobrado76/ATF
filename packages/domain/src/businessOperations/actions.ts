import path from 'node:path';
import type { EmailMessage } from '../emailIntelligence/types.js';
import { readEmailIntelStore } from '../emailIntelligence/records.js';
import { createCrmOpportunity, createInteraction, createParty, findParty, timelineForParty } from './crm.js';
import { createDeadline, listDeadlinesSorted } from './deadlines.js';
import { buildDemoBusinessOpsStore } from './fixtures.js';
import { ingestEmailRelationships } from './intake.js';
import {
  allLeadStageDefinitions,
  applyInboundEmailSignal,
  applyLeadStateUpdate,
  applyOutboundEmailSignal,
  createLeadRecord,
  ensureCustomStageRegistered,
  normaliseStageSlug,
  resolveDefaultLeadOwnerId,
} from './leads.js';
import { advancePublicationStage, createPublication, publicationRequiresHitl } from './publishing.js';
import {
  appendAudit,
  readBusinessOpsStore,
  upsertCrmOpportunity,
  upsertDeadline,
  upsertInteraction,
  upsertLead,
  upsertParty,
  upsertPublication,
  upsertWebsite,
  upsertWebsiteFinding,
  writeBusinessOpsStore,
} from './records.js';
import { createWebsiteProperty, runSyntheticWebsiteHealth } from './website.js';
import type {
  BallInCourt,
  BusinessDomain,
  BusinessParty,
  DeadlineKind,
  InteractionKind,
  LeadStage,
  LeadStageCategory,
  PublicationKind,
  PublicationStage,
  RelationshipType,
} from './types.js';

function flavourFromLibraryId(libraryId: string): 'emberforge' | 'meridian' | 'watershed' {
  const lower = libraryId.toLowerCase();
  if (lower.includes('meridian')) return 'meridian';
  if (lower.includes('watershed')) return 'watershed';
  return 'emberforge';
}

export function ensureDemoBusinessOps(libraryRoot: string, libraryId?: string) {
  const now = new Date().toISOString();
  const existing = readBusinessOpsStore(libraryRoot, now);
  const id = libraryId?.trim() || path.basename(libraryRoot);
  if (existing.parties.length) {
    if (!existing.publications.length || !existing.websites.length) {
      const seed = buildDemoBusinessOpsStore({ libraryId: id, now, flavour: flavourFromLibraryId(id) });
      const migrated = {
        ...existing,
        publications: existing.publications.length ? existing.publications : seed.publications,
        websites: existing.websites.length ? existing.websites : seed.websites,
        websiteFindings: existing.websiteFindings.length ? existing.websiteFindings : seed.websiteFindings,
        scaffolds: seed.scaffolds,
        deadlines: [
          ...existing.deadlines,
          ...seed.deadlines.filter((d) => !existing.deadlines.some((e) => e.id === d.id)),
        ],
        updatedAt: now,
      };
      writeBusinessOpsStore(libraryRoot, migrated);
      return { ok: true as const, store: migrated, seeded: false };
    }
    return { ok: true as const, store: existing, seeded: false };
  }
  const store = buildDemoBusinessOpsStore({ libraryId: id, now, flavour: flavourFromLibraryId(id) });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, store, seeded: true };
}

export function listBusinessOperations(libraryRoot: string, libraryId?: string) {
  ensureDemoBusinessOps(libraryRoot, libraryId);
  const now = new Date().toISOString();
  const store = readBusinessOpsStore(libraryRoot, now);
  return {
    ok: true as const,
    parties: store.parties,
    interactions: store.interactions.slice(0, 80),
    deadlines: listDeadlinesSorted(store.deadlines, now),
    crmOpportunities: store.crmOpportunities,
    leads: store.leads ?? [],
    leadStages: allLeadStageDefinitions(store),
    publications: store.publications,
    websites: store.websites,
    websiteFindings: store.websiteFindings,
    scaffolds: store.scaffolds,
    phasesReady: { crm: true, leads: true, publishing: true, website: true },
    honesty:
      'Business Operations: CRM + Extensible Lead-Following + Publishing Operations + Website Operations on one shared store. Finance, grants depth, events, support, procurement, legal and reputation remain scaffolds (not ready). Public distribution and outbound email require HITL. Website health is synthetic — no live crawl/Search Console.',
  };
}

export function getBusinessParty(libraryRoot: string, partyId: string) {
  const store = readBusinessOpsStore(libraryRoot);
  const party = store.parties.find((p) => p.id === partyId);
  if (!party) return { ok: false as const, message: `Party not found: ${partyId}` };
  return {
    ok: true as const,
    party,
    timeline: timelineForParty(store, partyId),
    opportunities: store.crmOpportunities.filter((o) => o.partyId === partyId),
    leads: (store.leads ?? []).filter((l) => l.partyId === partyId),
    deadlines: store.deadlines.filter((d) => d.partyId === partyId),
  };
}

export function listLeads(
  libraryRoot: string,
  filter?: { stage?: string; ballInCourt?: BallInCourt; ownerEmployeeId?: string; query?: string },
) {
  const now = new Date().toISOString();
  const store = readBusinessOpsStore(libraryRoot, now);
  let leads = [...(store.leads ?? [])];
  if (filter?.stage) {
    const target = normaliseStageSlug(filter.stage);
    leads = leads.filter((l) => l.stage === target);
  }
  if (filter?.ballInCourt) {
    leads = leads.filter((l) => l.ballInCourt === filter.ballInCourt);
  }
  if (filter?.ownerEmployeeId) {
    leads = leads.filter((l) => l.ownerEmployeeId === filter.ownerEmployeeId);
  }
  if (filter?.query?.trim()) {
    const q = filter.query.trim().toLowerCase();
    leads = leads.filter((l) => {
      const party = store.parties.find((p) => p.id === l.partyId);
      const hay = `${l.title} ${l.stage} ${l.subState ?? ''} ${l.roundLabel ?? ''} ${l.summary} ${party?.displayName ?? ''} ${party?.email ?? ''} ${party?.organisationName ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }
  leads.sort((a, b) => {
    const aNeedsUs = a.ballInCourt === 'us' ? 0 : 1;
    const bNeedsUs = b.ballInCourt === 'us' ? 0 : 1;
    if (aNeedsUs !== bNeedsUs) return aNeedsUs - bNeedsUs;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  return {
    ok: true as const,
    leads,
    leadStages: allLeadStageDefinitions(store),
    parties: store.parties,
    deadlines: listDeadlinesSorted(store.deadlines.filter((d) => Boolean(d.leadId)), now),
  };
}

export function getLead(libraryRoot: string, leadId: string) {
  const now = new Date().toISOString();
  const store = readBusinessOpsStore(libraryRoot, now);
  const lead = (store.leads ?? []).find((l) => l.id === leadId);
  if (!lead) return { ok: false as const, message: `Lead not found: ${leadId}` };
  const party = store.parties.find((p) => p.id === lead.partyId);
  const opportunity = lead.opportunityId
    ? store.crmOpportunities.find((o) => o.id === lead.opportunityId)
    : undefined;
  const deadlines = listDeadlinesSorted(
    store.deadlines.filter((d) => d.leadId === lead.id || d.id === lead.followUpDeadlineId),
    now,
  );
  const emailStore = readEmailIntelStore(libraryRoot, now);
  const threadMessages = emailStore.messages
    .filter((m) => (m.threadId && lead.threadIds.includes(m.threadId)) || m.linkedLeadId === lead.id)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const drafts = (emailStore.drafts ?? []).filter(
    (d) => d.leadId === lead.id || (d.threadId && lead.threadIds.includes(d.threadId)),
  );
  return {
    ok: true as const,
    lead,
    party,
    opportunity,
    deadlines,
    threadMessages,
    drafts,
    leadStages: allLeadStageDefinitions(store),
  };
}

export function prepareLeadCreate(
  libraryRoot: string,
  input: {
    id?: string;
    partyId?: string;
    partyDisplayName?: string;
    partyEmail?: string;
    partyOrganisationName?: string;
    title: string;
    opportunityId?: string;
    threadIds?: string[];
    emailAccountIds?: string[];
    stage?: LeadStage;
    subState?: string;
    roundLabel?: string;
    ballInCourt?: BallInCourt;
    ownerEmployeeId?: string;
    nextFollowUpAt?: string;
    summary?: string;
    tags?: string[];
    actor?: string;
    reason?: string;
    linkedMessageId?: string;
    customStageLabel?: string;
    customStageCategory?: LeadStageCategory;
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  if (!input.title?.trim()) {
    return { ok: false as const, message: 'Lead title is required.' };
  }

  let party = input.partyId
    ? store.parties.find((p) => p.id === input.partyId)
    : findParty(store, { email: input.partyEmail, displayName: input.partyDisplayName });
  if (!party) {
    if (!input.partyDisplayName?.trim() && !input.partyEmail?.trim()) {
      return { ok: false as const, message: 'Provide an existing partyId or partyDisplayName/partyEmail.' };
    }
    party = createParty({
      now,
      kind: 'person',
      displayName: input.partyDisplayName?.trim() || input.partyEmail!.split('@')[0]!,
      organisationName: input.partyOrganisationName,
      email: input.partyEmail,
      relationshipTypes: ['customer'],
      status: 'prospect',
    });
    store = upsertParty(store, party, now);
  }

  const stage = normaliseStageSlug(input.stage ?? 'new');
  store = ensureCustomStageRegistered(store, stage, now, {
    label: input.customStageLabel,
    category: input.customStageCategory,
  });

  const ownerEmployeeId = input.ownerEmployeeId?.trim() || resolveDefaultLeadOwnerId(libraryRoot);
  const lead = createLeadRecord({
    id: input.id,
    now,
    partyId: party.id,
    title: input.title,
    opportunityId: input.opportunityId,
    threadIds: input.threadIds,
    emailAccountIds: input.emailAccountIds,
    stage,
    subState: input.subState,
    roundLabel: input.roundLabel,
    ballInCourt: input.ballInCourt,
    ownerEmployeeId,
    nextFollowUpAt: input.nextFollowUpAt,
    lastInboundAt: input.linkedMessageId && (stage === 'needs_our_reply' || input.ballInCourt === 'us') ? now : undefined,
    lastMessageId: input.linkedMessageId,
    summary: input.summary,
    tags: input.tags,
    actor: input.actor ?? 'business-operations',
    reason: input.reason ?? 'Lead created',
    linkedMessageId: input.linkedMessageId,
  });

  if (lead.nextFollowUpAt) {
    const dl = createDeadline({
      id: `dl-lead-${lead.id}`,
      now,
      title: `Lead follow-up: ${lead.title}`,
      kind: 'crm_follow_up',
      dueAt: lead.nextFollowUpAt,
      domain: 'crm',
      partyId: party.id,
      leadId: lead.id,
      evidence: [`lead:${lead.id}`, ...(input.linkedMessageId ? [`email:${input.linkedMessageId}`] : [])],
    });
    lead.followUpDeadlineId = dl.id;
    store = upsertDeadline(store, dl, now);
  }

  store = upsertLead(store, lead, now);
  store = appendAudit(store, {
    at: now,
    actor: input.actor ?? 'business-operations',
    event: 'lead_created',
    detail: `${lead.id} (${lead.stage}, ball=${lead.ballInCourt})`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, lead, party, leadStages: allLeadStageDefinitions(store) };
}

export function prepareLeadStateUpdate(
  libraryRoot: string,
  input: {
    leadId: string;
    stage?: LeadStage;
    subState?: string | null;
    roundLabel?: string | null;
    ballInCourt?: BallInCourt;
    ownerEmployeeId?: string;
    nextFollowUpAt?: string | null;
    summary?: string;
    addThreadIds?: string[];
    addEmailAccountIds?: string[];
    opportunityId?: string;
    tags?: string[];
    reason?: string;
    actor?: string;
    linkedMessageId?: string;
    linkedDraftId?: string;
    customStageLabel?: string;
    customStageCategory?: LeadStageCategory;
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const existing = (store.leads ?? []).find((l) => l.id === input.leadId);
  if (!existing) return { ok: false as const, message: `Lead not found: ${input.leadId}` };

  const updated = applyLeadStateUpdate(store, existing, { ...input, now });
  store = appendAudit(updated.store, {
    at: now,
    actor: input.actor ?? 'business-operations',
    event: 'lead_state_updated',
    detail: `${updated.lead.id}: ${existing.stage} → ${updated.lead.stage} (ball=${updated.lead.ballInCourt})`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, lead: updated.lead, leadStages: allLeadStageDefinitions(store) };
}

export function registerLeadStage(
  libraryRoot: string,
  input: { id: string; label: string; description?: string; category?: LeadStageCategory; now?: string },
) {
  const now = input.now ?? new Date().toISOString();
  const id = normaliseStageSlug(input.id || input.label);
  if (!id || !input.label?.trim()) {
    return { ok: false as const, message: 'Stage id and label are required.' };
  }
  let store = readBusinessOpsStore(libraryRoot, now);
  store = ensureCustomStageRegistered(store, id, now, {
    label: input.label,
    description: input.description,
    category: input.category,
  });
  store = appendAudit(store, {
    at: now,
    actor: 'business-operations',
    event: 'lead_stage_registered',
    detail: `${id} (${input.label.trim()})`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, stageId: id, leadStages: allLeadStageDefinitions(store) };
}

export function recordLeadInboundEmail(
  libraryRoot: string,
  message: Pick<EmailMessage, 'id' | 'accountId' | 'threadId' | 'from' | 'subject' | 'snippet' | 'receivedAt' | 'linkedLeadId'>,
  now = new Date().toISOString(),
) {
  let store = readBusinessOpsStore(libraryRoot, now);
  const applied = applyInboundEmailSignal(store, message, now);
  if (!applied.updatedLeads.length) {
    return { ok: true as const, updatedLeads: [] };
  }
  store = appendAudit(applied.store, {
    at: now,
    actor: 'email-sync',
    event: 'lead_inbound_signal',
    detail: `${message.id} → ${applied.updatedLeads.map((l) => `${l.id}:${l.stage}`).join(', ')}`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, updatedLeads: applied.updatedLeads };
}

export function recordLeadOutboundEmail(
  libraryRoot: string,
  input: {
    message: Pick<EmailMessage, 'id' | 'accountId' | 'threadId' | 'to' | 'subject' | 'snippet' | 'receivedAt'>;
    leadId?: string;
    draftId?: string;
    actor?: string;
    followUpDays?: number;
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const applied = applyOutboundEmailSignal(store, { ...input, now });
  if (!applied.updatedLeads.length) {
    return { ok: true as const, updatedLeads: [] };
  }
  store = appendAudit(applied.store, {
    at: now,
    actor: input.actor ?? 'local-owner',
    event: 'lead_outbound_signal',
    detail: `${input.message.id} → ${applied.updatedLeads.map((l) => `${l.id}:${l.stage}`).join(', ')}`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, updatedLeads: applied.updatedLeads };
}

export function prepareBusinessParty(
  libraryRoot: string,
  input: {
    id?: string;
    kind: BusinessParty['kind'];
    displayName: string;
    organisationName?: string;
    email?: string;
    relationshipTypes?: RelationshipType[];
    topics?: string[];
    profileUrls?: string[];
    status?: BusinessParty['status'];
    notes?: string;
    libraryContactId?: string;
  },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const existing = input.id
    ? store.parties.find((p) => p.id === input.id)
    : findParty(store, { email: input.email, displayName: input.displayName, profileUrl: input.profileUrls?.[0] });
  const party = createParty({
    ...input,
    id: existing?.id ?? input.id,
    now,
    identityConfidence: input.libraryContactId || input.email ? 'probable' : 'unverified',
  });
  if (existing) {
    party.createdAt = existing.createdAt;
    party.identityConfidence = existing.identityConfidence === 'verified' ? 'verified' : party.identityConfidence;
  }
  store = upsertParty(store, party, now);
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'party_upserted', detail: party.id });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, party };
}

export function prepareBusinessInteraction(
  libraryRoot: string,
  input: {
    partyId: string;
    kind: InteractionKind;
    title: string;
    summary?: string;
    evidence?: string[];
    at?: string;
  },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  if (!store.parties.some((p) => p.id === input.partyId)) {
    return { ok: false as const, message: `Party not found: ${input.partyId}` };
  }
  const interaction = createInteraction({ ...input, now });
  store = upsertInteraction(store, interaction, now);
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'interaction_added', detail: interaction.id });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, interaction };
}

export function listOperationalDeadlines(libraryRoot: string) {
  const now = new Date().toISOString();
  const store = readBusinessOpsStore(libraryRoot, now);
  return { ok: true as const, deadlines: listDeadlinesSorted(store.deadlines, now), now };
}

export function prepareOperationalDeadline(
  libraryRoot: string,
  input: {
    id?: string;
    title: string;
    kind: DeadlineKind;
    dueAt: string;
    domain?: BusinessDomain;
    partyId?: string;
    leadId?: string;
    evidence?: string[];
    status?: 'open' | 'done' | 'cancelled';
  },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const existing = input.id ? store.deadlines.find((d) => d.id === input.id) : undefined;
  const deadline = createDeadline({
    id: existing?.id ?? input.id ?? `dl-${Date.now().toString(36)}`,
    now,
    title: input.title,
    kind: input.kind,
    dueAt: input.dueAt,
    domain: input.domain ?? 'crm',
    partyId: input.partyId,
    leadId: input.leadId,
    evidence: input.evidence,
  });
  if (existing) {
    deadline.createdAt = existing.createdAt;
    deadline.status = input.status ?? existing.status;
  } else if (input.status) {
    deadline.status = input.status;
  }
  store = upsertDeadline(store, deadline, now);
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'deadline_upserted', detail: deadline.id });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, deadline };
}

export function prepareCrmOpportunity(
  libraryRoot: string,
  input: {
    partyId: string;
    title: string;
    rationale: string;
    topics?: string[];
    evidence?: string[];
    nextAction?: string;
    channelOpportunityId?: string;
  },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  if (!store.parties.some((p) => p.id === input.partyId)) {
    return { ok: false as const, message: `Party not found: ${input.partyId}` };
  }
  const opportunity = createCrmOpportunity({ ...input, now });
  store = upsertCrmOpportunity(store, opportunity, now);
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'crm_opportunity_proposed', detail: opportunity.id });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, opportunity };
}

export function searchBusinessRelationships(libraryRoot: string, query: string) {
  ensureDemoBusinessOps(libraryRoot);
  const store = readBusinessOpsStore(libraryRoot);
  const q = query.trim().toLowerCase();
  const parties = store.parties.filter((p) => {
    if (!q) return true;
    if (/follow|relationship|who/.test(q)) return true;
    const hay = `${p.displayName} ${p.organisationName ?? ''} ${p.topics.join(' ')} ${p.relationshipTypes.join(' ')}`.toLowerCase();
    return hay.includes(q) || p.topics.some((t) => q.includes(t.toLowerCase()));
  });
  const leads = (store.leads ?? []).filter((l) => {
    if (!q) return true;
    if (/lead|follow|reply|negotiat|proposal|pipeline/.test(q)) return true;
    return `${l.title} ${l.stage} ${l.subState ?? ''} ${l.roundLabel ?? ''} ${l.summary}`.toLowerCase().includes(q);
  });
  const pubs = store.publications.filter((p) => {
    if (!q) return true;
    if (/publish|manuscript|article|doi/.test(q)) return true;
    return `${p.title} ${p.stage} ${p.kind}`.toLowerCase().includes(q);
  });
  const sites = store.websites.filter((w) => {
    if (!q) return true;
    if (/website|seo|broken|cert/.test(q)) return true;
    return `${w.domain} ${w.title}`.toLowerCase().includes(q);
  });
  const lines = parties.slice(0, 8).map((p) => {
    const touches = store.interactions.filter((i) => i.partyId === p.id).length;
    return `- ${p.id}: ${p.displayName} (${p.relationshipTypes.join('/')}; ${touches} interactions; ${p.identityConfidence})`;
  });
  const leadLines = leads.slice(0, 8).map((l) => `- ${l.id}: ${l.title} [${l.stage}; ball=${l.ballInCourt}${l.roundLabel ? `; ${l.roundLabel}` : ''}]`);
  const pubLines = pubs.slice(0, 5).map((p) => `- ${p.id}: ${p.title} [${p.stage}]`);
  const siteLines = sites.slice(0, 5).map((w) => {
    const open = store.websiteFindings.filter((f) => f.propertyId === w.id && f.status === 'open').length;
    return `- ${w.id}: ${w.domain} (${open} open findings)`;
  });
  const chunks = [
    leads.length ? `Leads:\n${leadLines.join('\n')}` : '',
    parties.length ? `Relationships:\n${lines.join('\n')}` : '',
    pubs.length ? `Publications:\n${pubLines.join('\n')}` : '',
    sites.length ? `Websites:\n${siteLines.join('\n')}` : '',
  ].filter(Boolean);
  return {
    ok: true as const,
    answer: chunks.length
      ? `Business Operations (Leads + CRM + Publishing + Website):\n${chunks.join('\n\n')}`
      : 'No matching leads, parties, publications or websites. Empty results are reported plainly.',
    leads: leads.slice(0, 20),
    parties: parties.slice(0, 20),
    publications: pubs.slice(0, 20),
    websites: sites.slice(0, 20),
    deadlines: listDeadlinesSorted(store.deadlines, new Date().toISOString()).slice(0, 10),
  };
}

export function listPublications(libraryRoot: string) {
  ensureDemoBusinessOps(libraryRoot);
  const store = readBusinessOpsStore(libraryRoot);
  return {
    ok: true as const,
    publications: store.publications,
    hitlRequired: store.publications.filter(publicationRequiresHitl).map((p) => p.id),
  };
}

export function preparePublication(
  libraryRoot: string,
  input: {
    id?: string;
    title: string;
    kind?: PublicationKind;
    stage?: PublicationStage;
    partyIds?: string[];
    channels?: string[];
    documentRefs?: string[];
    identifiers?: Array<{ system: string; value: string; authoritative?: boolean }>;
    notes?: string;
    evidence?: string[];
    venue?: string;
  },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  for (const partyId of input.partyIds ?? []) {
    if (!store.parties.some((p) => p.id === partyId)) {
      return { ok: false as const, message: `Party not found: ${partyId}` };
    }
  }
  const existing = input.id ? store.publications.find((p) => p.id === input.id) : undefined;
  const identifiers = (input.identifiers ?? existing?.identifiers ?? [])
    .filter((row) => row.value.trim())
    .map((row) => ({
      system: (row.system as 'doi' | 'isbn' | 'issn' | 'orcid' | 'repository' | 'publisher' | 'other') || 'other',
      value: row.value.trim(),
      authoritative: Boolean(row.authoritative),
    }));
  if (identifiers.some((row) => row.system === 'doi' && !row.authoritative)) {
    return { ok: false as const, message: 'DOI values must be marked authoritative — do not invent publication identifiers.' };
  }
  let publication = createPublication({
    id: existing?.id ?? input.id ?? `pub-${Date.now().toString(36)}`,
    now,
    title: input.title,
    kind: input.kind ?? existing?.kind ?? 'article',
    stage: input.stage ?? existing?.stage ?? 'draft',
    partyIds: input.partyIds ?? existing?.partyIds,
    channels: input.channels ?? existing?.channels,
    documentRefs: input.documentRefs ?? existing?.documentRefs,
    identifiers,
    evidence: input.evidence ?? existing?.evidence,
    notes: input.notes ?? existing?.notes,
    submission: input.venue
      ? { venue: input.venue, submittedAt: existing?.submission?.submittedAt, decision: existing?.submission?.decision ?? 'pending' }
      : existing?.submission,
  });
  if (existing) publication = { ...publication, createdAt: existing.createdAt };
  store = upsertPublication(store, publication, now);
  if (publication.stage === 'submission' || publication.stage === 'editorial_review') {
    store = upsertDeadline(store, createDeadline({
      id: `dl-pub-${publication.id}`,
      now,
      title: `Publication follow-up: ${publication.title}`,
      kind: 'publication',
      dueAt: now,
      domain: 'publishing',
      publicationId: publication.id,
      partyId: publication.partyIds[0],
      evidence: [`publication:${publication.id}`],
    }), now);
  }
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'publication_upserted', detail: publication.id });
  writeBusinessOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    publication,
    requiresHitl: publicationRequiresHitl(publication),
  };
}

export function preparePublicationStage(
  libraryRoot: string,
  input: { publicationId: string; stage: PublicationStage },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const existing = store.publications.find((p) => p.id === input.publicationId);
  if (!existing) return { ok: false as const, message: `Publication not found: ${input.publicationId}` };
  const advanced = advancePublicationStage(existing, input.stage, now);
  if (!advanced.ok) return advanced;
  let publication = advanced.publication;
  if (input.stage === 'submission') {
    publication = {
      ...publication,
      submission: {
        ...publication.submission,
        submittedAt: publication.submission?.submittedAt ?? now,
        decision: publication.submission?.decision ?? 'pending',
      },
    };
  }
  store = upsertPublication(store, publication, now);
  store = appendAudit(store, {
    at: now,
    actor: 'business-operations',
    event: 'publication_stage',
    detail: `${publication.id}:${publication.stage}`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    publication,
    requiresHitl: publicationRequiresHitl(publication),
    honesty: publicationRequiresHitl(publication)
      ? 'Stage recorded. Exact-content public distribution still requires Human-in-the-Loop approval.'
      : undefined,
  };
}

export function listWebsites(libraryRoot: string) {
  ensureDemoBusinessOps(libraryRoot);
  const store = readBusinessOpsStore(libraryRoot);
  return {
    ok: true as const,
    websites: store.websites,
    findings: store.websiteFindings,
    honesty: 'Website health uses synthetic fixture checks in M2 — Search Console and live crawl are not connected.',
  };
}

export function prepareWebsiteProperty(
  libraryRoot: string,
  input: {
    id?: string;
    domain: string;
    title: string;
    owner?: string;
    stack?: string[];
    repository?: string;
    environment?: 'production' | 'staging' | 'preview' | 'other';
    evidence?: string[];
  },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const existing = input.id ? store.websites.find((w) => w.id === input.id) : undefined;
  const website = createWebsiteProperty({
    id: existing?.id ?? input.id ?? `web-${input.domain.replace(/[^a-z0-9]+/gi, '-').slice(0, 24)}`,
    now,
    domain: input.domain,
    title: input.title,
    owner: input.owner,
    stack: input.stack,
    repository: input.repository,
    environment: input.environment,
    evidence: input.evidence ?? existing?.evidence,
  });
  if (existing) {
    website.createdAt = existing.createdAt;
    website.status = existing.status;
  }
  store = upsertWebsite(store, website, now);
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'website_upserted', detail: website.id });
  writeBusinessOpsStore(libraryRoot, store);
  return { ok: true as const, website };
}

export function prepareWebsiteHealthCheck(libraryRoot: string, propertyId?: string) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const targets = propertyId
    ? store.websites.filter((w) => w.id === propertyId)
    : store.websites;
  if (!targets.length) return { ok: false as const, message: propertyId ? `Website not found: ${propertyId}` : 'No websites registered.' };
  const created: string[] = [];
  for (const site of targets) {
    for (const finding of runSyntheticWebsiteHealth(site, now)) {
      if (finding.kind === 'availability' && finding.severity === 'info') {
        store = upsertWebsiteFinding(store, finding, now);
        continue;
      }
      store = upsertWebsiteFinding(store, finding, now);
      created.push(finding.id);
      if (finding.severity === 'high' || finding.severity === 'critical' || finding.severity === 'medium') {
        store = upsertDeadline(store, createDeadline({
          id: `dl-web-${finding.id}`,
          now,
          title: finding.title,
          kind: 'website_fix',
          dueAt: now,
          domain: 'website',
          websiteFindingId: finding.id,
          evidence: [`finding:${finding.id}`],
        }), now);
      }
    }
  }
  store = appendAudit(store, {
    at: now,
    actor: 'business-operations',
    event: 'website_health_synthetic',
    detail: `findings+${created.length}`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    createdFindingIds: created,
    findings: store.websiteFindings.filter((f) => targets.some((t) => t.id === f.propertyId)),
    honesty: 'Synthetic health only — not a live crawl. Do not auto-rewrite or deploy without approval.',
  };
}

export function prepareWebsiteFindingHandoff(
  libraryRoot: string,
  input: { findingId: string; workProposal?: string },
) {
  const now = new Date().toISOString();
  let store = readBusinessOpsStore(libraryRoot, now);
  const finding = store.websiteFindings.find((f) => f.id === input.findingId);
  if (!finding) return { ok: false as const, message: `Finding not found: ${input.findingId}` };
  const updated = {
    ...finding,
    status: 'investigating' as const,
    workProposal: input.workProposal?.trim() || `Prepare fix for ${finding.title} (Work Engine / development supervisor).`,
    updatedAt: now,
  };
  store = upsertWebsiteFinding(store, updated, now);
  store = appendAudit(store, { at: now, actor: 'business-operations', event: 'website_finding_handoff', detail: finding.id });
  writeBusinessOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    finding: updated,
    honesty: 'Handoff prepared. Work Engine remains execution authority; no automatic deploy.',
  };
}

export { ingestEmailRelationships };
