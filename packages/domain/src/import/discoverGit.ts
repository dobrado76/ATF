import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId, SCHEMA_VERSION } from '@mmg/schemas';
import type { GeneratedIndex } from '../indexBuilder.js';
import { findDuplicates, identitiesFromIndex } from './duplicates.js';
import {
  createImportSessionId,
  createProposalId,
  type ImportProposal,
  type ImportSession,
} from './session.js';

const IMPORTER_VERSION = '1.0.0';

/**
 * Import git repository metadata by reference — never copies the working tree into the library.
 */
export function discoverGitReference(input: {
  repoPath: string;
  libraryRoot: string;
  index: GeneratedIndex;
  /** Existing asset to attach the source to (preferred). */
  assetId?: string;
  /** Required when creating a new asset for the repo. */
  ipId?: string;
  ipSlug?: string;
}): ImportSession {
  const repo = path.resolve(input.repoPath);
  const gitConfig = path.join(repo, '.git', 'config');
  const bareConfig = path.join(repo, 'config');
  const configPath = fs.existsSync(gitConfig)
    ? gitConfig
    : fs.existsSync(bareConfig)
      ? bareConfig
      : null;
  if (!configPath) {
    throw new Error(`Not a git repository (no .git/config): ${repo}`);
  }

  const remoteUrl = readRemoteUrl(configPath);
  if (!remoteUrl) {
    throw new Error(`No remote URL found in ${configPath}`);
  }

  const existing = identitiesFromIndex(input.index, input.libraryRoot);
  const title = `${path.basename(repo)} repository`;
  const duplicates = findDuplicates({ title, url: remoteUrl, existing });
  const sourceId = generateEntityId('SOURCE');
  const startedAt = new Date().toISOString();
  const proposals: ImportProposal[] = [];
  const ipSlug = input.ipSlug ?? 'imported-repos';

  let assetId = input.assetId;
  if (!assetId) {
    if (!input.ipId) {
      throw new Error('Git reference scan requires assetId or ipId to attach a new asset');
    }
    assetId = generateEntityId('ASSET');
    const assetDupes = findDuplicates({ title: path.basename(repo), existing });
    proposals.push({
      id: createProposalId(),
      action: 'create_asset',
      entityType: 'asset',
      reviewState: assetDupes.some((d) => d.signal === 'title')
        ? 'duplicate_blocked'
        : 'pending',
      confidence: 'medium',
      title: path.basename(repo),
      proposedRecord: {
        $schema: 'mmg://schemas/asset/1.0.0',
        schemaVersion: SCHEMA_VERSION,
        id: assetId,
        entityType: 'asset',
        title: path.basename(repo),
        slug: slugify(path.basename(repo)),
        assetType: 'software',
        status: 'idea',
        priority: 'medium',
        ipId: input.ipId,
        createdAt: startedAt,
      },
      evidence: [`Git working tree at ${repo} (not copied)`, `Remote ${remoteUrl}`],
      sourcePath: repo,
      duplicates: assetDupes,
      targetHint: `ip/${ipSlug}/assets/${slugify(path.basename(repo))}/asset.json`,
    });
  }

  proposals.push({
    id: createProposalId(),
    action: 'create_source',
    entityType: 'source',
    reviewState: duplicates.some((d) => d.signal === 'url') ? 'duplicate_blocked' : 'pending',
    confidence: 'high',
    title,
    proposedRecord: {
      $schema: 'mmg://schemas/source/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: sourceId,
      entityType: 'source',
      title,
      sourceType: 'git_repository',
      managementMode: 'external_reference',
      assetId,
      remote: { url: remoteUrl },
      location: { pathAlias: repo },
    },
    evidence: [
      'Reference-only scan — repository files stay outside the library',
      `Remote URL ${remoteUrl}`,
      `Local path alias ${repo}`,
    ],
    sourcePath: repo,
    duplicates,
    targetHint: input.assetId
      ? undefined
      : `ip/${ipSlug}/assets/${slugify(path.basename(repo))}/sources/${sourceId}.json`,
  });

  // If attaching to existing asset, place source beside that asset when path known
  if (input.assetId) {
    const asset = input.index.entities.find((e) => e.id === input.assetId);
    if (asset) {
      const assetDir = asset.path.replace(/\/[^/]+$/, '');
      proposals[proposals.length - 1]!.targetHint = `${assetDir}/sources/${sourceId}.json`;
    }
  }

  return {
    id: createImportSessionId(),
    importerType: 'git_reference',
    importerVersion: IMPORTER_VERSION,
    status: 'awaiting_review',
    sourceLocations: [repo],
    targetIpId: input.ipId,
    targetIpSlug: ipSlug,
    startedAt,
    proposals,
    findings: [
      'Sources remain external_reference; no files were modified in the repository.',
    ],
  };
}

function readRemoteUrl(configPath: string): string | undefined {
  const text = fs.readFileSync(configPath, 'utf8');
  const match = /\[remote\s+"origin"\][\s\S]*?url\s*=\s*(.+)/i.exec(text);
  if (match?.[1]) return match[1].trim();
  const any = /url\s*=\s*(.+)/i.exec(text);
  return any?.[1]?.trim();
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '')
    .slice(0, 64);
}
