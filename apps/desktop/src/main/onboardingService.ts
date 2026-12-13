import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  cancelImportSession,
  commitImportSession,
  discoverGitReference,
  discoverLocalFolder,
  readIndex,
  rebuildIndex,
  summariseSession,
  type ImportSession,
  type ProposalReviewState,
} from '@mmg/domain';
import { serializeCanonicalJson } from '@mmg/schemas';
import type { ImportSessionDto } from '../shared/contracts.js';
import { libraryService } from './libraryService.js';

function sessionsDir(): string {
  return path.join(app.getPath('userData'), 'import-sessions');
}

function sessionPath(id: string): string {
  const safe = id.replaceAll(/[^A-Za-z0-9._-]/g, '_');
  return path.join(sessionsDir(), `${safe}.json`);
}

export function persistSession(session: ImportSession): ImportSessionDto {
  fs.mkdirSync(sessionsDir(), { recursive: true });
  fs.writeFileSync(sessionPath(session.id), serializeCanonicalJson(session), 'utf8');
  return toDto(session);
}

export function loadSession(id: string): ImportSession | null {
  const file = sessionPath(id);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as ImportSession;
}

export function listSessions(): ImportSessionDto[] {
  const dir = sessionsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) as ImportSession)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map(toDto);
}

export function scanFolder(folderPath: string): ImportSessionDto {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const session = discoverLocalFolder({
    folderPath,
    libraryRoot: root,
    index,
  });
  return persistSession(session);
}

export function scanGit(
  repoPath: string,
  opts?: { assetId?: string; ipId?: string; ipSlug?: string },
): ImportSessionDto {
  const root = libraryService.assertOpen();
  const index = readIndex(root) ?? rebuildIndex(root);
  const session = discoverGitReference({
    repoPath,
    libraryRoot: root,
    index,
    assetId: opts?.assetId,
    ipId: opts?.ipId,
    ipSlug: opts?.ipSlug,
  });
  return persistSession(session);
}

export function setProposalState(
  sessionId: string,
  proposalId: string,
  reviewState: ProposalReviewState,
): ImportSessionDto {
  const session = loadSession(sessionId);
  if (!session) throw new Error(`Import session not found: ${sessionId}`);
  const proposal = session.proposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error(`Proposal not found: ${proposalId}`);
  if (proposal.reviewState === 'duplicate_blocked' && reviewState === 'approved') {
    throw new Error('Cannot approve duplicate-blocked proposal without resolving identity');
  }
  proposal.reviewState = reviewState;
  return persistSession(session);
}

export function commitSession(sessionId: string, proposalIds?: string[]): ImportSessionDto {
  const root = libraryService.assertOpen();
  const session = loadSession(sessionId);
  if (!session) throw new Error(`Import session not found: ${sessionId}`);
  const result = commitImportSession({ libraryRoot: root, session, proposalIds });
  return persistSession(result.session);
}

export function cancelSession(sessionId: string): ImportSessionDto {
  const session = loadSession(sessionId);
  if (!session) throw new Error(`Import session not found: ${sessionId}`);
  return persistSession(cancelImportSession(session));
}

export function sessionSummary(session: ImportSession) {
  return summariseSession(session);
}

function toDto(session: ImportSession): ImportSessionDto {
  return {
    id: session.id,
    importerType: session.importerType,
    importerVersion: session.importerVersion,
    status: session.status,
    sourceLocations: session.sourceLocations,
    targetIpId: session.targetIpId,
    targetIpSlug: session.targetIpSlug,
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    proposals: session.proposals,
    findings: session.findings,
    report: session.report,
  };
}
