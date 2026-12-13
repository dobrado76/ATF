import type { BusinessDomain, DeadlineKind, OperationalDeadline } from './types.js';

export function createDeadline(input: {
  id: string;
  now: string;
  title: string;
  kind: DeadlineKind;
  dueAt: string;
  domain: BusinessDomain;
  partyId?: string;
  leadId?: string;
  publicationId?: string;
  websiteFindingId?: string;
  evidence?: string[];
}): OperationalDeadline {
  return {
    id: input.id,
    title: input.title,
    kind: input.kind,
    dueAt: input.dueAt,
    domain: input.domain,
    partyId: input.partyId,
    ...(input.leadId ? { leadId: input.leadId } : {}),
    publicationId: input.publicationId,
    websiteFindingId: input.websiteFindingId,
    status: 'open',
    evidence: input.evidence ?? [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export function refreshDeadlineStatus(
  deadline: OperationalDeadline,
  now: string,
): OperationalDeadline {
  if (deadline.status === 'done' || deadline.status === 'cancelled') return deadline;
  if (deadline.dueAt < now) return { ...deadline, status: 'overdue', updatedAt: now };
  return { ...deadline, status: 'open' };
}

export function listDeadlinesSorted(
  deadlines: readonly OperationalDeadline[],
  now: string,
): OperationalDeadline[] {
  return [...deadlines]
    .map((d) => refreshDeadlineStatus(d, now))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
