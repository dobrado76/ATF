import crypto from 'node:crypto';

export type ImportSessionStatus =
  | 'planned'
  | 'scanning'
  | 'awaiting_review'
  | 'applying'
  | 'completed'
  | 'partially_completed'
  | 'failed'
  | 'cancelled';

export type ProposalAction =
  | 'create_ip'
  | 'create_asset'
  | 'create_source'
  | 'create_publication'
  | 'create_external_reference'
  | 'link_existing';

export type ProposalReviewState =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'deferred'
  | 'duplicate_blocked';

export type DuplicateMatch = {
  entityId: string;
  entityType: string;
  title?: string;
  signal: 'id' | 'title' | 'url' | 'doi' | 'path' | 'hash';
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
};

export type ImportProposal = {
  id: string;
  action: ProposalAction;
  entityType: string;
  reviewState: ProposalReviewState;
  confidence: 'high' | 'medium' | 'low' | 'indeterminate';
  title: string;
  proposedRecord: Record<string, unknown>;
  evidence: string[];
  sourcePath?: string;
  duplicates: DuplicateMatch[];
  /** Relative library path hint after commit (informational) */
  targetHint?: string;
};

export type ImportSession = {
  id: string;
  importerType: 'local_folder' | 'git_reference';
  importerVersion: string;
  status: ImportSessionStatus;
  sourceLocations: string[];
  targetIpId?: string;
  targetIpSlug?: string;
  startedAt: string;
  completedAt?: string;
  proposals: ImportProposal[];
  findings: string[];
  report?: ImportReport;
};

export type ImportReport = {
  created: number;
  skippedDuplicate: number;
  rejected: number;
  deferred: number;
  failed: number;
  messages: string[];
};

export function createImportSessionId(): string {
  return `MMG-IMPORT-${crypto.randomBytes(13).toString('hex').toUpperCase().slice(0, 26)}`;
}

/** Stable proposal id (not a canonical entity id). */
export function createProposalId(): string {
  return `prop_${crypto.randomBytes(8).toString('hex')}`;
}

export function summariseSession(session: ImportSession): {
  pending: number;
  approved: number;
  rejected: number;
  deferred: number;
  duplicateBlocked: number;
} {
  const counts = {
    pending: 0,
    approved: 0,
    rejected: 0,
    deferred: 0,
    duplicateBlocked: 0,
  };
  for (const p of session.proposals) {
    if (p.reviewState === 'pending') counts.pending += 1;
    else if (p.reviewState === 'approved') counts.approved += 1;
    else if (p.reviewState === 'rejected') counts.rejected += 1;
    else if (p.reviewState === 'deferred') counts.deferred += 1;
    else if (p.reviewState === 'duplicate_blocked') counts.duplicateBlocked += 1;
  }
  return counts;
}
