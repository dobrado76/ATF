import { readEmailIntelStore } from '../emailIntelligence/records.js';
import { createInteraction, createParty, findParty } from './crm.js';
import {
  appendAudit,
  readBusinessOpsStore,
  upsertInteraction,
  upsertParty,
  writeBusinessOpsStore,
} from './records.js';

/** Ingest Email Intelligence social/radar touches into CRM — deduped by fingerprint. */
export function ingestEmailRelationships(libraryRoot: string, now = new Date().toISOString()) {
  let store = readBusinessOpsStore(libraryRoot, now);
  const email = readEmailIntelStore(libraryRoot, now);
  let createdParties = 0;
  let createdInteractions = 0;

  for (const event of email.socialEvents) {
    let party = findParty(store, {
      displayName: event.actorName,
      profileUrl: event.profileUrl,
    });
    if (!party) {
      party = createParty({
        now,
        kind: 'person',
        displayName: event.actorName,
        profileUrls: event.profileUrl ? [event.profileUrl] : [],
        relationshipTypes: event.eventType === 'new_follower' ? ['collaborator'] : ['other'],
        topics: event.articleTitle ? [event.articleTitle] : [],
        status: 'prospect',
        identityConfidence: event.profileUrl ? 'probable' : 'unverified',
        notes: `Ingested from email social event on ${event.platform}`,
      });
      store = upsertParty(store, party, now);
      createdParties += 1;
    } else if (event.profileUrl && !party.profileUrls.includes(event.profileUrl)) {
      party = {
        ...party,
        profileUrls: [...party.profileUrls, event.profileUrl],
        updatedAt: now,
        identityConfidence: party.identityConfidence === 'unverified' ? 'probable' : party.identityConfidence,
      };
      store = upsertParty(store, party, now);
    }

    const before = store.interactions.length;
    store = upsertInteraction(
      store,
      createInteraction({
        now,
        partyId: party.id,
        kind: 'social',
        at: event.extractedAt,
        title: `${event.eventType} via ${event.platform}`,
        summary: event.articleTitle,
        evidence: [`email:${event.messageId}`, `social:${event.id}`, ...(event.profileUrl ? [`url:${event.profileUrl}`] : [])],
        domain: 'crm',
      }),
      now,
    );
    if (store.interactions.length > before) createdInteractions += 1;
  }

  store = appendAudit(store, {
    at: now,
    actor: 'business-operations',
    event: 'email_relationships_ingested',
    detail: `parties+${createdParties} interactions+${createdInteractions}`,
  });
  writeBusinessOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    createdParties,
    createdInteractions,
    partyCount: store.parties.length,
    interactionCount: store.interactions.length,
  };
}
