import crypto from 'node:crypto';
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
 * Discover candidate IP/assets/sources from a local folder without mutating sources.
 */
export function discoverLocalFolder(input: {
  folderPath: string;
  libraryRoot: string;
  index: GeneratedIndex;
  targetIpSlug?: string;
}): ImportSession {
  const root = path.resolve(input.folderPath);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Folder not found: ${root}`);
  }

  const existing = identitiesFromIndex(input.index, input.libraryRoot);
  const startedAt = new Date().toISOString();
  const folderName = path.basename(root);
  const metaHint = readIpMeta(root);
  const slug =
    input.targetIpSlug ??
    metaHint?.slug ??
    folderName
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/(^-|-$)/g, '');

  const proposals: ImportProposal[] = [];
  const findings: string[] = [];

  const ipTitle = metaHint?.title ?? readTitleHint(root) ?? humanise(folderName);
  const ipId = generateEntityId('IP');
  const ipDuplicates = findDuplicates({
    title: ipTitle,
    sourcePath: `ip/${slug}/ip.json`,
    existing,
  });
  proposals.push({
    id: createProposalId(),
    action: 'create_ip',
    entityType: 'ip',
    reviewState: ipDuplicates.some((d) => d.confidence === 'high' || d.signal === 'title')
      ? 'duplicate_blocked'
      : 'pending',
    confidence: ipDuplicates.length ? 'medium' : 'high',
    title: ipTitle,
    proposedRecord: {
      $schema: 'mmg://schemas/ip/1.0.0',
      schemaVersion: SCHEMA_VERSION,
      id: ipId,
      entityType: 'ip',
      title: ipTitle,
      slug,
      status: 'active',
      createdAt: startedAt,
      onboarding: { importedFrom: root, importer: 'local_folder' },
    },
    evidence: [`Discovered folder ${root}`, `Suggested slug ${slug}`],
    sourcePath: root,
    duplicates: ipDuplicates,
    targetHint: `ip/${slug}/ip.json`,
  });

  const assetDirs = discoverAssetCandidates(root);
  for (const candidate of assetDirs) {
    const assetSlug = candidate.slug;
    const assetId = generateEntityId('ASSET');
    const contentHash = candidate.filePath
      ? crypto.createHash('sha256').update(fs.readFileSync(candidate.filePath)).digest('hex')
      : undefined;
    const duplicates = findDuplicates({
      title: candidate.title,
      url: candidate.url,
      doi: candidate.doi,
      contentHash,
      existing,
    });
    const blocked = duplicates.some((d) => d.confidence === 'high');
    proposals.push({
      id: createProposalId(),
      action: 'create_asset',
      entityType: 'asset',
      reviewState: blocked ? 'duplicate_blocked' : 'pending',
      confidence: blocked ? 'low' : candidate.url || candidate.doi ? 'high' : 'medium',
      title: candidate.title,
      proposedRecord: {
        $schema: 'mmg://schemas/asset/1.0.0',
        schemaVersion: SCHEMA_VERSION,
        id: assetId,
        entityType: 'asset',
        title: candidate.title,
        slug: assetSlug,
        assetType: candidate.assetType,
        status: 'idea',
        priority: 'medium',
        ipId,
        createdAt: startedAt,
      },
      evidence: candidate.evidence,
      sourcePath: candidate.filePath ?? candidate.dir,
      duplicates,
      targetHint: `ip/${slug}/assets/${assetSlug}/asset.json`,
    });

    if (candidate.url || candidate.gitRemote) {
      const sourceId = generateEntityId('SOURCE');
      const sourceUrl = candidate.gitRemote ?? candidate.url;
      const sourceDupes = findDuplicates({
        title: `${candidate.title} source`,
        url: sourceUrl,
        existing,
      });
      proposals.push({
        id: createProposalId(),
        action: 'create_source',
        entityType: 'source',
        reviewState: sourceDupes.some((d) => d.signal === 'url')
          ? 'duplicate_blocked'
          : 'pending',
        confidence: 'high',
        title: `${candidate.title} source`,
        proposedRecord: {
          $schema: 'mmg://schemas/source/1.0.0',
          schemaVersion: SCHEMA_VERSION,
          id: sourceId,
          entityType: 'source',
          title: `${candidate.title} source`,
          sourceType: candidate.gitRemote ? 'git_repository' : 'url',
          managementMode: 'external_reference',
          assetId,
          location: candidate.url ? { url: candidate.url } : undefined,
          remote: candidate.gitRemote ? { url: candidate.gitRemote } : undefined,
        },
        evidence: [
          'External reference only — source files will not be copied',
          ...(candidate.gitRemote ? [`Git remote ${candidate.gitRemote}`] : []),
        ],
        sourcePath: candidate.dir,
        duplicates: sourceDupes,
        targetHint: `ip/${slug}/assets/${assetSlug}/sources/${sourceId}.json`,
      });
    }

    if (candidate.publicationUrl || candidate.doi) {
      const pubId = generateEntityId('PUB');
      const pubDupes = findDuplicates({
        title: candidate.title,
        url: candidate.publicationUrl,
        doi: candidate.doi,
        existing,
      });
      proposals.push({
        id: createProposalId(),
        action: 'create_publication',
        entityType: 'publication',
        reviewState: pubDupes.some((d) => d.signal === 'url' || d.signal === 'doi')
          ? 'duplicate_blocked'
          : 'pending',
        confidence: 'high',
        title: `${candidate.title} publication`,
        proposedRecord: {
          $schema: 'mmg://schemas/publication/1.0.0',
          schemaVersion: SCHEMA_VERSION,
          id: pubId,
          entityType: 'publication',
          title: `${candidate.title} publication`,
          assetId,
          platform: candidate.doi ? 'zenodo' : 'other',
          status: 'draft',
          url: candidate.publicationUrl,
          doi: candidate.doi,
        },
        evidence: [
          ...(candidate.publicationUrl ? [`URL ${candidate.publicationUrl}`] : []),
          ...(candidate.doi ? [`DOI ${candidate.doi}`] : []),
        ],
        duplicates: pubDupes,
        targetHint: `ip/${slug}/assets/${assetSlug}/publications/${pubId}.json`,
      });
    }
  }

  if (assetDirs.length === 0) {
    findings.push('No nested asset candidates found; IP proposal only.');
  }

  return {
    id: createImportSessionId(),
    importerType: 'local_folder',
    importerVersion: IMPORTER_VERSION,
    status: 'awaiting_review',
    sourceLocations: [root],
    targetIpSlug: slug,
    startedAt,
    proposals,
    findings,
  };
}

type AssetCandidate = {
  title: string;
  slug: string;
  assetType: string;
  dir: string;
  filePath?: string;
  url?: string;
  publicationUrl?: string;
  doi?: string;
  gitRemote?: string;
  evidence: string[];
};

function discoverAssetCandidates(root: string): AssetCandidate[] {
  const out: AssetCandidate[] = [];
  const entries = fs.readdirSync(root, { withFileTypes: true });

  // Root-level signals
  const rootReadme = ['README.md', 'readme.md'].map((n) => path.join(root, n)).find(fs.existsSync);
  const rootPkg = path.join(root, 'package.json');
  const rootGit = path.join(root, '.git', 'config');
  if (rootReadme || fs.existsSync(rootPkg) || fs.existsSync(rootGit)) {
    const meta = readPackageMeta(rootPkg);
    const gitRemote = readGitRemote(rootGit);
    out.push({
      title: meta?.name ? humanise(meta.name) : `${humanise(path.basename(root))} primary`,
      slug: slugify(meta?.name ?? `${path.basename(root)}-primary`),
      assetType: fs.existsSync(rootPkg) ? 'software' : 'other',
      dir: root,
      filePath: rootReadme ?? (fs.existsSync(rootPkg) ? rootPkg : undefined),
      url: meta?.homepage,
      gitRemote,
      evidence: [
        ...(rootReadme ? [`Found ${path.basename(rootReadme)}`] : []),
        ...(fs.existsSync(rootPkg) ? ['Found package.json'] : []),
        ...(gitRemote ? [`Git remote ${gitRemote}`] : []),
      ],
    });
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = path.join(root, entry.name);
    const readme = ['README.md', 'readme.md', 'paper.md', 'summary.md']
      .map((n) => path.join(dir, n))
      .find(fs.existsSync);
    const metaPath = path.join(dir, 'meta.json');
    const pkg = path.join(dir, 'package.json');
    const gitConfig = path.join(dir, '.git', 'config');
    if (!readme && !fs.existsSync(metaPath) && !fs.existsSync(pkg) && !fs.existsSync(gitConfig)) {
      continue;
    }
    const meta: Record<string, unknown> | null = fs.existsSync(metaPath)
      ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>)
      : (() => {
          const pkgMeta = readPackageMeta(pkg);
          return pkgMeta ? { ...pkgMeta } : null;
        })();
    const title =
      (typeof meta?.title === 'string' && meta.title) ||
      (typeof meta?.name === 'string' && humanise(String(meta.name))) ||
      humanise(entry.name);
    out.push({
      title,
      slug: slugify(typeof meta?.slug === 'string' ? meta.slug : entry.name),
      assetType: typeof meta?.assetType === 'string' ? meta.assetType : guessAssetType(entry.name),
      dir,
      filePath: readme ?? (fs.existsSync(metaPath) ? metaPath : undefined),
      url: typeof meta?.url === 'string' ? meta.url : undefined,
      publicationUrl: typeof meta?.publicationUrl === 'string' ? meta.publicationUrl : undefined,
      doi: typeof meta?.doi === 'string' ? meta.doi : undefined,
      gitRemote: readGitRemote(gitConfig),
      evidence: [
        `Subfolder ${entry.name}`,
        ...(readme ? [`Found ${path.basename(readme)}`] : []),
        ...(fs.existsSync(metaPath) ? ['Found meta.json'] : []),
      ],
    });
  }

  return out;
}

function readIpMeta(root: string): { title?: string; slug?: string } | null {
  const meta = path.join(root, 'ip.meta.json');
  if (!fs.existsSync(meta)) return null;
  try {
    return JSON.parse(fs.readFileSync(meta, 'utf8')) as { title?: string; slug?: string };
  } catch {
    return null;
  }
}

function readTitleHint(root: string): string | undefined {
  const readme = ['README.md', 'readme.md'].map((n) => path.join(root, n)).find(fs.existsSync);
  if (!readme) return undefined;
  const first = fs.readFileSync(readme, 'utf8').split(/\r?\n/).find((l) => l.startsWith('# '));
  return first ? first.replace(/^#\s+/, '').trim() : undefined;
}

function readPackageMeta(pkgPath: string): { name?: string; homepage?: string } | null {
  if (!fs.existsSync(pkgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string; homepage?: string };
  } catch {
    return null;
  }
}

function readGitRemote(configPath: string): string | undefined {
  if (!fs.existsSync(configPath)) return undefined;
  const text = fs.readFileSync(configPath, 'utf8');
  const match = /url\s*=\s*(.+)/i.exec(text);
  return match?.[1]?.trim();
}

function guessAssetType(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('paper') || n.includes('doi')) return 'scientific_paper';
  if (n.includes('book')) return 'book';
  if (n.includes('diagram')) return 'diagram';
  if (n.includes('web')) return 'website';
  if (n.includes('doc')) return 'documentation';
  return 'other';
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '')
    .slice(0, 64);
}

function humanise(value: string): string {
  return value
    .replaceAll(/[-_]+/g, ' ')
    .replaceAll(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}
