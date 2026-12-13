import path from 'node:path';
import {
  getBusinessParty,
  getLead,
  ingestEmailRelationships,
  listBusinessOperations,
  listLeads,
  listOperationalDeadlines,
  listPublications,
  listWebsites,
  prepareBusinessInteraction,
  prepareBusinessParty,
  prepareCrmOpportunity,
  prepareLeadCreate,
  prepareLeadStateUpdate,
  prepareOperationalDeadline,
  preparePublication,
  preparePublicationStage,
  prepareWebsiteFindingHandoff,
  prepareWebsiteHealthCheck,
  prepareWebsiteProperty,
  registerLeadStage,
  searchBusinessRelationships,
  type BallInCourt,
  type BusinessDomain,
  type DeadlineKind,
  type InteractionKind,
  type LeadStageCategory,
  type PublicationKind,
  type PublicationStage,
  type RelationshipType,
} from '@mmg/domain/businessOperations';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

export const businessOperationsService = {
  capabilities(): Result<{
    crmReady: true;
    leadsReady: true;
    publishingReady: true;
    websiteReady: true;
    sharedContractsReady: true;
    financeReady: false;
    grantsDepthReady: false;
    honesty: string;
  }> {
    return {
      ok: true,
      crmReady: true,
      leadsReady: true,
      publishingReady: true,
      websiteReady: true,
      sharedContractsReady: true,
      financeReady: false,
      grantsDepthReady: false,
      honesty:
        'Business Operations: CRM, Extensible Lead-Following, Publishing and Website Operations. Finance, grants depth, events, support, procurement, legal and reputation are not ready. Website health is synthetic; public distribution and outbound email require HITL.',
    };
  },

  list(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listBusinessOperations(opened.root, opened.libraryId), ok: true as const };
  },

  getParty(partyId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = getBusinessParty(opened.root, partyId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  listLeads(filter?: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return {
      ...listLeads(opened.root, {
        stage: typeof filter?.stage === 'string' && filter.stage.trim() ? filter.stage : undefined,
        ballInCourt:
          filter?.ballInCourt === 'us' || filter?.ballInCourt === 'them' || filter?.ballInCourt === 'mutual' || filter?.ballInCourt === 'none'
            ? (filter.ballInCourt as BallInCourt)
            : undefined,
        ownerEmployeeId: typeof filter?.ownerEmployeeId === 'string' ? filter.ownerEmployeeId : undefined,
        query: typeof filter?.query === 'string' ? filter.query : undefined,
      }),
      ok: true as const,
    };
  },

  getLead(leadId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = getLead(opened.root, leadId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareLeadCreate(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareLeadCreate(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      partyId: typeof input.partyId === 'string' ? input.partyId : undefined,
      partyDisplayName: typeof input.partyDisplayName === 'string' ? input.partyDisplayName : undefined,
      partyEmail: typeof input.partyEmail === 'string' ? input.partyEmail : undefined,
      partyOrganisationName: typeof input.partyOrganisationName === 'string' ? input.partyOrganisationName : undefined,
      title: String(input.title ?? ''),
      opportunityId: typeof input.opportunityId === 'string' ? input.opportunityId : undefined,
      threadIds: Array.isArray(input.threadIds)
        ? input.threadIds.map(String)
        : typeof input.threadId === 'string' && input.threadId.trim()
          ? [input.threadId.trim()]
          : undefined,
      emailAccountIds: Array.isArray(input.emailAccountIds)
        ? input.emailAccountIds.map(String)
        : typeof input.emailAccountId === 'string' && input.emailAccountId.trim()
          ? [input.emailAccountId.trim()]
          : undefined,
      stage: typeof input.stage === 'string' ? input.stage : undefined,
      subState: typeof input.subState === 'string' ? input.subState : undefined,
      roundLabel: typeof input.roundLabel === 'string' ? input.roundLabel : undefined,
      ballInCourt:
        input.ballInCourt === 'us' || input.ballInCourt === 'them' || input.ballInCourt === 'mutual' || input.ballInCourt === 'none'
          ? (input.ballInCourt as BallInCourt)
          : undefined,
      ownerEmployeeId: typeof input.ownerEmployeeId === 'string' ? input.ownerEmployeeId : undefined,
      nextFollowUpAt: typeof input.nextFollowUpAt === 'string' ? input.nextFollowUpAt : undefined,
      summary: typeof input.summary === 'string' ? input.summary : undefined,
      tags: Array.isArray(input.tags) ? input.tags.map(String) : undefined,
      actor: typeof input.actor === 'string' ? input.actor : undefined,
      reason: typeof input.reason === 'string' ? input.reason : undefined,
      linkedMessageId: typeof input.linkedMessageId === 'string' ? input.linkedMessageId : undefined,
      customStageLabel: typeof input.customStageLabel === 'string' ? input.customStageLabel : undefined,
      customStageCategory: typeof input.customStageCategory === 'string' ? input.customStageCategory as LeadStageCategory : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareLeadStateUpdate(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareLeadStateUpdate(opened.root, {
      leadId: String(input.leadId ?? ''),
      stage: typeof input.stage === 'string' && input.stage.trim() ? input.stage : undefined,
      subState: input.subState === null ? null : typeof input.subState === 'string' ? input.subState : undefined,
      roundLabel: input.roundLabel === null ? null : typeof input.roundLabel === 'string' ? input.roundLabel : undefined,
      ballInCourt:
        input.ballInCourt === 'us' || input.ballInCourt === 'them' || input.ballInCourt === 'mutual' || input.ballInCourt === 'none'
          ? (input.ballInCourt as BallInCourt)
          : undefined,
      ownerEmployeeId: typeof input.ownerEmployeeId === 'string' ? input.ownerEmployeeId : undefined,
      nextFollowUpAt: input.nextFollowUpAt === null ? null : typeof input.nextFollowUpAt === 'string' ? input.nextFollowUpAt : undefined,
      summary: typeof input.summary === 'string' ? input.summary : undefined,
      addThreadIds: Array.isArray(input.addThreadIds)
        ? input.addThreadIds.map(String)
        : typeof input.threadId === 'string' && input.threadId.trim()
          ? [input.threadId.trim()]
          : undefined,
      addEmailAccountIds: Array.isArray(input.addEmailAccountIds)
        ? input.addEmailAccountIds.map(String)
        : typeof input.emailAccountId === 'string' && input.emailAccountId.trim()
          ? [input.emailAccountId.trim()]
          : undefined,
      opportunityId: typeof input.opportunityId === 'string' ? input.opportunityId : undefined,
      tags: Array.isArray(input.tags) ? input.tags.map(String) : undefined,
      reason: typeof input.reason === 'string' ? input.reason : undefined,
      actor: typeof input.actor === 'string' ? input.actor : undefined,
      linkedMessageId: typeof input.linkedMessageId === 'string' ? input.linkedMessageId : undefined,
      customStageLabel: typeof input.customStageLabel === 'string' ? input.customStageLabel : undefined,
      customStageCategory: typeof input.customStageCategory === 'string' ? input.customStageCategory as LeadStageCategory : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  registerLeadStage(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = registerLeadStage(opened.root, {
      id: String(input.id ?? input.label ?? ''),
      label: String(input.label ?? ''),
      description: typeof input.description === 'string' ? input.description : undefined,
      category: typeof input.category === 'string' ? input.category as LeadStageCategory : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareParty(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareBusinessParty(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      kind: (input.kind === 'organisation' ? 'organisation' : 'person'),
      displayName: String(input.displayName ?? ''),
      organisationName: typeof input.organisationName === 'string' ? input.organisationName : undefined,
      email: typeof input.email === 'string' ? input.email : undefined,
      relationshipTypes: Array.isArray(input.relationshipTypes) ? input.relationshipTypes as RelationshipType[] : undefined,
      topics: Array.isArray(input.topics) ? input.topics.map(String) : undefined,
      profileUrls: Array.isArray(input.profileUrls) ? input.profileUrls.map(String) : undefined,
      status: typeof input.status === 'string' ? input.status as never : undefined,
      notes: typeof input.notes === 'string' ? input.notes : undefined,
      libraryContactId: typeof input.libraryContactId === 'string' ? input.libraryContactId : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareInteraction(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareBusinessInteraction(opened.root, {
      partyId: String(input.partyId ?? ''),
      kind: (typeof input.kind === 'string' ? input.kind : 'note') as InteractionKind,
      title: String(input.title ?? ''),
      summary: typeof input.summary === 'string' ? input.summary : undefined,
      evidence: Array.isArray(input.evidence) ? input.evidence.map(String) : undefined,
      at: typeof input.at === 'string' ? input.at : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  listDeadlines(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listOperationalDeadlines(opened.root), ok: true as const };
  },

  prepareDeadline(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareOperationalDeadline(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      title: String(input.title ?? ''),
      kind: (typeof input.kind === 'string' ? input.kind : 'other') as DeadlineKind,
      dueAt: String(input.dueAt ?? new Date().toISOString()),
      domain: typeof input.domain === 'string' ? input.domain as BusinessDomain : undefined,
      partyId: typeof input.partyId === 'string' ? input.partyId : undefined,
      leadId: typeof input.leadId === 'string' ? input.leadId : undefined,
      evidence: Array.isArray(input.evidence) ? input.evidence.map(String) : undefined,
      status: typeof input.status === 'string' ? input.status as never : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareOpportunity(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareCrmOpportunity(opened.root, {
      partyId: String(input.partyId ?? ''),
      title: String(input.title ?? ''),
      rationale: String(input.rationale ?? ''),
      topics: Array.isArray(input.topics) ? input.topics.map(String) : undefined,
      evidence: Array.isArray(input.evidence) ? input.evidence.map(String) : undefined,
      nextAction: typeof input.nextAction === 'string' ? input.nextAction : undefined,
      channelOpportunityId: typeof input.channelOpportunityId === 'string' ? input.channelOpportunityId : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  ingestEmail(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...ingestEmailRelationships(opened.root), ok: true as const };
  },

  listPublications(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listPublications(opened.root), ok: true as const };
  },

  preparePublication(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = preparePublication(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      title: String(input.title ?? ''),
      kind: typeof input.kind === 'string' ? input.kind as PublicationKind : undefined,
      stage: typeof input.stage === 'string' ? input.stage as PublicationStage : undefined,
      partyIds: Array.isArray(input.partyIds) ? input.partyIds.map(String) : undefined,
      channels: Array.isArray(input.channels) ? input.channels.map(String) : undefined,
      documentRefs: Array.isArray(input.documentRefs) ? input.documentRefs.map(String) : undefined,
      identifiers: Array.isArray(input.identifiers) ? input.identifiers as never : undefined,
      notes: typeof input.notes === 'string' ? input.notes : undefined,
      evidence: Array.isArray(input.evidence) ? input.evidence.map(String) : undefined,
      venue: typeof input.venue === 'string' ? input.venue : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  preparePublicationStage(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = preparePublicationStage(opened.root, {
      publicationId: String(input.publicationId ?? ''),
      stage: String(input.stage ?? 'draft') as PublicationStage,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  listWebsites(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listWebsites(opened.root), ok: true as const };
  },

  prepareWebsite(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareWebsiteProperty(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      domain: String(input.domain ?? ''),
      title: String(input.title ?? ''),
      owner: typeof input.owner === 'string' ? input.owner : undefined,
      stack: Array.isArray(input.stack) ? input.stack.map(String) : undefined,
      repository: typeof input.repository === 'string' ? input.repository : undefined,
      environment: typeof input.environment === 'string' ? input.environment as never : undefined,
      evidence: Array.isArray(input.evidence) ? input.evidence.map(String) : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareWebsiteHealth(propertyId?: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareWebsiteHealthCheck(opened.root, propertyId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  prepareWebsiteHandoff(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareWebsiteFindingHandoff(opened.root, {
      findingId: String(input.findingId ?? ''),
      workProposal: typeof input.workProposal === 'string' ? input.workProposal : undefined,
    });
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  search(query: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...searchBusinessRelationships(opened.root, query), ok: true as const };
  },
};
