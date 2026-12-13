import { createHash } from 'node:crypto';
import type {
  BusinessInteraction,
  BusinessOperationsStore,
  BusinessParty,
  CrmOpportunity,
  InteractionKind,
  RelationshipType,
} from './types.js';

export function partyFingerprint(input: { displayName: string; email?: string; profileUrl?: string }): string {
  return createHash('sha256')
    .update([input.email?.toLowerCase() ?? '', input.profileUrl?.toLowerCase() ?? '', input.displayName.toLowerCase()].join('|'))
    .digest('hex')
    .slice(0, 16);
}

export function findParty(
  store: BusinessOperationsStore,
  input: { id?: string; email?: string; displayName?: string; profileUrl?: string },
): BusinessParty | undefined {
  if (input.id) return store.parties.find((p) => p.id === input.id);
  if (input.email) {
    const email = input.email.toLowerCase();
    const byEmail = store.parties.find((p) => p.email?.toLowerCase() === email);
    if (byEmail) return byEmail;
  }
  if (input.profileUrl) {
    const url = input.profileUrl.toLowerCase();
    const byUrl = store.parties.find((p) => p.profileUrls.some((u) => u.toLowerCase() === url));
    if (byUrl) return byUrl;
  }
  if (input.displayName) {
    const name = input.displayName.toLowerCase();
    return store.parties.find((p) => p.displayName.toLowerCase() === name);
  }
  return undefined;
}

export function createParty(input: {
  id?: string;
  now: string;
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
  identityConfidence?: BusinessParty['identityConfidence'];
}): BusinessParty {
  const id = input.id ?? `party-${partyFingerprint(input)}`;
  return {
    id,
    kind: input.kind,
    displayName: input.displayName.trim(),
    organisationName: input.organisationName?.trim(),
    libraryContactId: input.libraryContactId,
    email: input.email?.trim(),
    relationshipTypes: input.relationshipTypes ?? ['other'],
    topics: input.topics ?? [],
    profileUrls: input.profileUrls ?? [],
    status: input.status ?? 'prospect',
    notes: input.notes,
    identityConfidence: input.identityConfidence ?? (input.email || input.libraryContactId ? 'probable' : 'unverified'),
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function createInteraction(input: {
  id?: string;
  now: string;
  partyId: string;
  kind: InteractionKind;
  at?: string;
  title: string;
  summary?: string;
  evidence?: string[];
  domain?: BusinessInteraction['domain'];
}): BusinessInteraction {
  const at = input.at ?? input.now;
  const evidence = input.evidence ?? [];
  const fingerprint = createHash('sha256')
    .update([input.partyId, input.kind, input.title, at, ...evidence].join('|'))
    .digest('hex')
    .slice(0, 24);
  return {
    id: input.id ?? `ix-${fingerprint.slice(0, 12)}`,
    partyId: input.partyId,
    kind: input.kind,
    at,
    title: input.title,
    summary: input.summary,
    evidence,
    domain: input.domain ?? 'crm',
    fingerprint,
    createdAt: input.now,
  };
}

export function timelineForParty(store: BusinessOperationsStore, partyId: string): BusinessInteraction[] {
  return store.interactions
    .filter((i) => i.partyId === partyId)
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function createCrmOpportunity(input: {
  id?: string;
  now: string;
  partyId: string;
  title: string;
  rationale: string;
  topics?: string[];
  evidence?: string[];
  nextAction?: string;
  channelOpportunityId?: string;
}): CrmOpportunity {
  return {
    id: input.id ?? `crmopp-${partyFingerprint({ displayName: input.title, email: input.partyId })}`,
    partyId: input.partyId,
    title: input.title,
    rationale: input.rationale,
    status: 'proposed',
    topics: input.topics ?? [],
    evidence: input.evidence ?? [],
    channelOpportunityId: input.channelOpportunityId,
    nextAction: input.nextAction,
    createdAt: input.now,
    updatedAt: input.now,
  };
}
