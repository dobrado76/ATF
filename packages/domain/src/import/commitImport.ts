import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson } from '../atomicWrite.js';
import { incrementalRebuild } from '../incremental.js';
import type { ImportProposal, ImportReport, ImportSession } from './session.js';

export type CommitImportResult =
  | { ok: true; session: ImportSession }
  | { ok: false; message: string; session: ImportSession };

/**
 * Commit approved proposals into the open library.
 * Duplicate-blocked and rejected proposals are never written.
 * Source files outside the library are never modified.
 */
export function commitImportSession(input: {
  libraryRoot: string;
  session: ImportSession;
  /** If set, only these proposal ids are committed (partial commit). */
  proposalIds?: string[];
}): CommitImportResult {
  const session: ImportSession = {
    ...input.session,
    status: 'applying',
    proposals: input.session.proposals.map((p) => ({ ...p })),
  };

  const selected = new Set(
    input.proposalIds ??
      session.proposals.filter((p) => p.reviewState === 'approved').map((p) => p.id),
  );

  const report: ImportReport = {
    created: 0,
    skippedDuplicate: 0,
    rejected: 0,
    deferred: 0,
    failed: 0,
    messages: [],
  };

  // Ensure IP proposals commit before dependents when present
  const ordered = [...session.proposals].sort((a, b) => rank(a) - rank(b));
  const written: string[] = [];

  for (const proposal of ordered) {
    if (proposal.reviewState === 'rejected') {
      report.rejected += 1;
      continue;
    }
    if (proposal.reviewState === 'deferred') {
      report.deferred += 1;
      continue;
    }
    if (proposal.reviewState === 'duplicate_blocked') {
      report.skippedDuplicate += 1;
      report.messages.push(`Skipped duplicate-blocked: ${proposal.title}`);
      continue;
    }
    if (!selected.has(proposal.id)) continue;
    if (proposal.reviewState !== 'approved' && !input.proposalIds) continue;

    // Force approved when explicitly selected in partial commit
    if (input.proposalIds && proposal.reviewState === 'pending') {
      proposal.reviewState = 'approved';
    }
    if (proposal.reviewState !== 'approved') continue;

    try {
      const absolutePath = resolveTargetPath(input.libraryRoot, proposal, session);
      if (fs.existsSync(absolutePath)) {
        report.failed += 1;
        report.messages.push(`Target exists, not overwritten: ${absolutePath}`);
        continue;
      }
      const result = atomicWriteJson({
        absolutePath,
        record: proposal.proposedRecord,
        backup: false,
      });
      if (!result.ok) {
        report.failed += 1;
        report.messages.push(
          `Failed ${proposal.title}: ${result.message}${
            result.findings?.length ? ` (${result.findings.map((f) => f.message).join('; ')})` : ''
          }`,
        );
        continue;
      }
      written.push(absolutePath);
      report.created += 1;
      report.messages.push(`Created ${proposal.entityType}: ${proposal.title}`);
    } catch (err) {
      report.failed += 1;
      report.messages.push(
        `Failed ${proposal.title}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (written.length > 0) {
    incrementalRebuild(input.libraryRoot, written);
  }

  const approvedLeft = session.proposals.filter((p) => p.reviewState === 'approved').length;
  const pendingLeft = session.proposals.filter((p) => p.reviewState === 'pending').length;
  session.report = report;
  session.completedAt = new Date().toISOString();
  session.status =
    report.failed > 0 && report.created > 0
      ? 'partially_completed'
      : report.created > 0 && pendingLeft === 0
        ? 'completed'
        : report.created > 0
          ? 'partially_completed'
          : report.failed > 0
            ? 'failed'
            : approvedLeft === 0 && pendingLeft > 0
              ? 'awaiting_review'
              : 'completed';

  if (report.failed > 0 && report.created === 0) {
    return {
      ok: false,
      message: report.messages.join('; ') || 'Import failed',
      session,
    };
  }
  return { ok: true, session };
}

export function cancelImportSession(session: ImportSession): ImportSession {
  return {
    ...session,
    status: 'cancelled',
    completedAt: new Date().toISOString(),
  };
}

function rank(p: ImportProposal): number {
  switch (p.action) {
    case 'create_ip':
      return 0;
    case 'create_asset':
      return 1;
    case 'create_source':
    case 'create_publication':
    case 'create_external_reference':
      return 2;
    default:
      return 3;
  }
}

function resolveTargetPath(
  libraryRoot: string,
  proposal: ImportProposal,
  session: ImportSession,
): string {
  if (proposal.targetHint) {
    return path.join(libraryRoot, proposal.targetHint);
  }
  const record = proposal.proposedRecord;
  const id = String(record.id);
  const ipSlug = session.targetIpSlug ?? 'imported';
  if (proposal.entityType === 'ip') {
    const slug = String(record.slug ?? ipSlug);
    return path.join(libraryRoot, 'ip', slug, 'ip.json');
  }
  if (proposal.entityType === 'asset') {
    const slug = String(record.slug ?? id);
    return path.join(libraryRoot, 'ip', ipSlug, 'assets', slug, 'asset.json');
  }
  if (proposal.entityType === 'source') {
    const assetId = String(record.assetId);
    // Place under a generic sources folder for the IP when no asset dir known
    return path.join(libraryRoot, 'ip', ipSlug, 'sources', `${id}.json`);
  }
  if (proposal.entityType === 'publication') {
    return path.join(libraryRoot, 'ip', ipSlug, 'publications', `${id}.json`);
  }
  return path.join(libraryRoot, 'ip', ipSlug, 'imported', `${id}.json`);
}
