import type { AffordanceMatch } from './types.js';

/** Bidirectional situational affordances — capabilities advertise when they may help. */
export const ORGANISATIONAL_AFFORDANCES: Array<{
  id: string;
  eventHints: string[];
  capabilityId: string;
  benefit: string;
  attention: AffordanceMatch['attention'];
  urgency: AffordanceMatch['urgency'];
}> = [
  {
    id: 'aff.paper.preserve',
    eventHints: ['paper published', 'research report published', 'doi assigned'],
    capabilityId: 'cap.preservation.archive',
    benefit: 'Preserve the authoritative package with integrity verification.',
    attention: 'keep_under_consideration',
    urgency: 'medium',
  },
  {
    id: 'aff.paper.cite',
    eventHints: ['paper published', 'research report published'],
    capabilityId: 'cap.reputation.citations',
    benefit: 'Begin citation / mention monitoring once identifiers exist.',
    attention: 'keep_under_consideration',
    urgency: 'low',
  },
  {
    id: 'aff.paper.market',
    eventHints: ['paper published', 'research report published'],
    capabilityId: 'cap.marketing.opportunity',
    benefit: 'Consider grounded outreach via existing campaigns (HITL for posts).',
    attention: 'prepare_for_approval',
    urgency: 'medium',
  },
  {
    id: 'aff.paper.publish_ops',
    eventHints: ['paper published', 'research report', 'manuscript ready'],
    capabilityId: 'cap.business.publishing',
    benefit: 'Register publication lifecycle and distribution status.',
    attention: 'execute',
    urgency: 'high',
  },
  {
    id: 'aff.manuscript.continuity',
    eventHints: ['manuscript ready', 'manuscript complete', 'quest script'],
    capabilityId: 'cap.literary.continuity',
    benefit: 'Run continuity against SOE/lore before publication.',
    attention: 'execute',
    urgency: 'high',
  },
  {
    id: 'aff.manuscript.localise',
    eventHints: ['manuscript ready', 'book complete'],
    capabilityId: 'cap.localisation.manage',
    benefit: 'Plan localisation once source is stable.',
    attention: 'keep_under_consideration',
    urgency: 'low',
  },
  {
    id: 'aff.follower.crm',
    eventHints: ['followed', 'new follower', 'connection request'],
    capabilityId: 'cap.business.crm',
    benefit: 'Assess relationship relevance before follow-back.',
    attention: 'execute',
    urgency: 'medium',
  },
  {
    id: 'aff.release.security',
    eventHints: ['release candidate', 'version ready', 'ship'],
    capabilityId: 'cap.security.privacy',
    benefit: 'Security/dependency review before distribution.',
    attention: 'prepare_for_approval',
    urgency: 'high',
  },
  {
    id: 'aff.invoice.procurement',
    eventHints: ['invoice', 'renewal', 'subscription'],
    capabilityId: 'cap.business.procurement',
    benefit: 'Review usage and renew/cancel before spending.',
    attention: 'prepare_for_approval',
    urgency: 'high',
  },
  {
    id: 'aff.experiment.repro',
    eventHints: ['surprising result', 'experiment complete'],
    capabilityId: 'cap.experiments.repro',
    benefit: 'Reproduce and preserve protocol before claiming findings.',
    attention: 'keep_under_consideration',
    urgency: 'high',
  },
];

export function matchAffordances(eventText: string, limit = 8): AffordanceMatch[] {
  const q = eventText.toLowerCase();
  const hits: AffordanceMatch[] = [];
  for (const row of ORGANISATIONAL_AFFORDANCES) {
    if (!row.eventHints.some((h) => h.split(/\s+/).some((w) => w.length > 3 && q.includes(w)) || q.includes(h))) {
      continue;
    }
    hits.push({
      id: row.id,
      eventHint: row.eventHints[0]!,
      capabilityId: row.capabilityId,
      benefit: row.benefit,
      attention: row.attention,
      urgency: row.urgency,
    });
  }
  const urgencyRank = { high: 0, medium: 1, low: 2 };
  return hits
    .sort((a, b) => urgencyRank[a.urgency] - urgencyRank[b.urgency] || a.capabilityId.localeCompare(b.capabilityId))
    .slice(0, limit);
}
