/**
 * Safe Obsidian-compatible ZIP importer, incremental updater, and exporter
 * for Principal Context Vaults (Iteration 46).
 *
 * Reuses `readSafeZipArchive`, `unwrapSingleRootFolder`, and `buildDeterministicZipBuffer`
 * from `../contextSeeds/zipReader.js` and `splitFrontmatter` / `writeAtomic` from `../wiki/`.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  buildDeterministicZipBuffer,
  readSafeZipArchive,
  unwrapSingleRootFolder,
  type ZipEntryData,
} from '../contextSeeds/zipReader.js';
import { splitFrontmatter, stringList } from '../wiki/frontmatter.js';
import { newId, resolveInside, sha256, writeAtomic } from '../wiki/paths.js';
import { classifyNoteSensitivity } from './access.js';
import type {
  EvidenceBasis,
  PrincipalAccessLevel,
  PrincipalAccessPolicy,
  PrincipalFrontmatter,
  PrincipalIdentity,
  PrincipalNote,
  PrincipalNoteSection,
  PrincipalVaultMetadata,
  ReviewState,
  VaultImportRecord,
  WikiLinkRef,
  ZipImportPreview,
  ZipImportPreviewItem,
} from './types.js';

const FORBIDDEN_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.ps1', '.sh', '.bash', '.zsh', '.msi', '.vbs',
  '.js', '.mjs', '.cjs', '.ts', '.scr', '.com', '.pif', '.jar', '.app', '.dmg',
  '.so', '.dylib', '.bin', '.elf', '.py', '.rb', '.php', '.pl',
]);

const ALLOWED_TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.canvas']);

export function normalizeBasis(raw: unknown): EvidenceBasis {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'explicit-statement' || s === 'explicit_statement' || s === 'explicit') return 'explicit-statement';
  if (s === 'recurring-observation' || s === 'recurring_observation') return 'recurring-observation';
  if (s === 'interpretive-synthesis' || s === 'interpretive_synthesis') return 'interpretive-synthesis';
  if (s === 'mixed') return 'mixed';
  if (s === 'curated-synthesis' || s === 'curated_synthesis') return 'curated-synthesis';
  return 'unknown';
}

export function normalizeReviewState(raw: unknown): ReviewState {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'owner-review-required' || s === 'owner_review_required' || s === 'pending') return 'owner-review-required';
  if (s === 'owner-confirmed' || s === 'owner_confirmed' || s === 'confirmed') return 'owner-confirmed';
  if (s === 'revised') return 'revised';
  if (s === 'rejected') return 'rejected';
  if (s === 'superseded') return 'superseded';
  if (s === 'unresolved') return 'unresolved';
  return 'owner-review-required';
}

export function normalizeAccessLevel(raw: unknown): PrincipalAccessLevel {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'owner-private' || s === 'owner_private' || s === 'private') return 'owner-private';
  if (s === 'authorised-advisers' || s === 'authorized-advisers') return 'authorised-advisers';
  if (s === 'restricted-sensitive' || s === 'restricted') return 'restricted-sensitive';
  if (s === 'revoked') return 'revoked';
  return 'owner-private';
}

export function stableDocId(vaultId: string, relativePath: string): string {
  const norm = relativePath.replaceAll('\\', '/').replace(/^\/+/, '').toLowerCase();
  return `pcdoc_${sha256(`${vaultId}::${norm}`).slice(0, 16)}`;
}

export function principalVaultDir(libraryRoot: string, vaultId: string): string {
  return resolveInside(libraryRoot, `wiki/principal-context/${vaultId}`);
}

export function parseSections(body: string, defaultBasis: EvidenceBasis): PrincipalNoteSection[] {
  const lines = body.split(/\r?\n/);
  const sections: PrincipalNoteSection[] = [];
  let currentHeading = 'Overview';
  let currentLevel = 1;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (!text) return;
    const lowerHeading = currentHeading.toLowerCase();
    const lowerText = text.toLowerCase();
    let epistemicHint: EvidenceBasis = defaultBasis;
    if (
      /what the user actually confirmed|explicit statement|direct statement|stated directly/i.test(lowerHeading) ||
      /explicitly stated|directly confirmed/i.test(lowerText)
    ) {
      epistemicHint = 'explicit-statement';
    } else if (
      /metaphor|interpretation|interpretive|assistant-authored|hypothesis|reading/i.test(lowerHeading) ||
      /assistant-authored metaphor|interpretive synthesis|interpretive framing/i.test(lowerText)
    ) {
      epistemicHint = 'interpretive-synthesis';
    } else if (/recurring|observed pattern/i.test(lowerHeading)) {
      epistemicHint = 'recurring-observation';
    }
    sections.push({
      id: `sec_${sections.length + 1}`,
      heading: currentHeading,
      level: currentLevel,
      text,
      epistemicHint,
    });
  };

  for (const line of lines) {
    const m = line.match(/^(#{1,4})\s+(.+)$/);
    if (m) {
      flush();
      currentLevel = m[1]!.length;
      currentHeading = m[2]!.trim();
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

export function extractLinks(markdown: string): Omit<WikiLinkRef, 'resolvedDocId' | 'resolvedPath' | 'broken'>[] {
  const out: Omit<WikiLinkRef, 'resolvedDocId' | 'resolvedPath' | 'broken'>[] = [];
  // Obsidian [[Target]] or [[Target|Alias]] or [[Target#Heading|Alias]]
  for (const m of markdown.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const inside = m[1]!.trim();
    if (!inside) continue;
    const [targetPart, alias] = inside.split('|');
    const cleanTarget = (targetPart ?? '').split('#')[0]!.trim();
    if (!cleanTarget) continue;
    out.push({
      raw: m[0],
      target: cleanTarget,
      alias: alias?.trim(),
      kind: 'wikilink',
    });
  }
  // Relative Markdown links [Label](path.md)
  for (const m of markdown.matchAll(/(?<!!)\[([^\]]+)\]\(([^)]+)\)/g)) {
    const href = (m[2] ?? '').trim();
    if (!href || /^(https?:|mailto:|#)/i.test(href)) continue;
    const cleanTarget = href.split('#')[0]!.trim();
    if (!cleanTarget) continue;
    out.push({
      raw: m[0],
      target: cleanTarget,
      alias: m[1]?.trim(),
      kind: 'markdown',
    });
  }
  return out;
}

export function parsePrincipalNote(input: {
  vaultId: string;
  relativePath: string;
  rawMarkdown: string;
  docId?: string;
  importedHash?: string;
  locallyModified?: boolean;
  importedAt?: string;
  updatedAt?: string;
  policy?: Pick<PrincipalAccessPolicy, 'highlySensitivePaths'>;
}): PrincipalNote {
  const normPath = input.relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
  const parts = normPath.split('/');
  const fileName = parts[parts.length - 1] ?? normPath;
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
  const { data, body } = splitFrontmatter(input.rawMarkdown);

  const fallbackTitle = fileName.replace(/\.md$/i, '').replace(/[-_]+/g, ' ');
  const rawTitle = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : fallbackTitle;
  const rawCategory =
    typeof data.category === 'string' && data.category.trim()
      ? data.category.trim()
      : folder
        ? folder.replace(/^\d+-/, '').toLowerCase()
        : 'general';
  const basis = normalizeBasis(data.basis);
  const review = normalizeReviewState(data.review);
  const access = normalizeAccessLevel(data.access);
  const tags = stringList(data.tags);

  const frontmatter: PrincipalFrontmatter = {
    title: rawTitle,
    type: typeof data.type === 'string' && data.type.trim() ? data.type.trim() : 'principal-context',
    category: rawCategory,
    basis,
    rawBasis: typeof data.basis === 'string' ? data.basis : undefined,
    review,
    rawReview: typeof data.review === 'string' ? data.review : undefined,
    updated: typeof data.updated === 'string' ? data.updated : data.updated instanceof Date ? data.updated.toISOString().slice(0, 10) : undefined,
    access,
    rawAccess: typeof data.access === 'string' ? data.access : undefined,
    source_scope: typeof data.source_scope === 'string' ? data.source_scope : undefined,
    tags,
    raw: { ...data },
  };

  const contentHash = sha256(input.rawMarkdown);
  const sensitivity = classifyNoteSensitivity(normPath, frontmatter.category, frontmatter.tags, input.policy);
  const now = new Date().toISOString();
  const rawLinks = extractLinks(body);

  return {
    docId: input.docId ?? stableDocId(input.vaultId, normPath),
    vaultId: input.vaultId,
    relativePath: normPath,
    folder,
    fileName,
    contentHash,
    rawMarkdown: input.rawMarkdown,
    body,
    frontmatter,
    sensitivity,
    links: rawLinks.map((l) => ({ ...l, broken: true })),
    backlinks: [],
    sections: parseSections(body, basis),
    locallyModified: Boolean(input.locallyModified),
    importedHash: input.importedHash ?? contentHash,
    importedAt: input.importedAt ?? now,
    updatedAt: input.updatedAt ?? now,
  };
}

/**
 * Resolve all Obsidian `[[Wiki Links]]` and relative Markdown links across a set of notes
 * and populate `backlinks`.
 */
export function resolveVaultLinks(notes: PrincipalNote[]): PrincipalNote[] {
  const byPath = new Map<string, PrincipalNote>();
  const byStem = new Map<string, PrincipalNote>();
  const byTitle = new Map<string, PrincipalNote>();

  for (const note of notes) {
    byPath.set(note.relativePath.toLowerCase(), note);
    const stem = note.fileName.replace(/\.md$/i, '').toLowerCase();
    byStem.set(stem, note);
    byTitle.set(note.frontmatter.title.toLowerCase(), note);
    note.backlinks = [];
  }

  for (const note of notes) {
    note.links = note.links.map((link) => {
      let targetNote: PrincipalNote | undefined;
      if (link.kind === 'markdown') {
        const joined = path.posix.normalize(path.posix.join(note.folder || '.', link.target)).toLowerCase();
        targetNote = byPath.get(joined) ?? byPath.get(`${joined}.md`);
      }
      if (!targetNote) {
        const cleaned = link.target.replace(/\.md$/i, '').replaceAll('\\', '/').toLowerCase();
        const base = cleaned.split('/').pop() ?? cleaned;
        targetNote = byPath.get(`${cleaned}.md`) ?? byPath.get(cleaned) ?? byStem.get(base) ?? byTitle.get(cleaned);
      }
      if (targetNote) {
        if (targetNote.docId !== note.docId) {
          if (!targetNote.backlinks.some((b) => b.fromDocId === note.docId)) {
            targetNote.backlinks.push({
              fromDocId: note.docId,
              fromPath: note.relativePath,
              fromTitle: note.frontmatter.title,
            });
          }
        }
        return {
          ...link,
          resolvedDocId: targetNote.docId,
          resolvedPath: targetNote.relativePath,
          broken: false,
        };
      }
      return { ...link, broken: true };
    });
  }

  return notes;
}

function detectVersionFromName(fileName: string): { packageName: string; version: string } {
  const base = path.basename(fileName, path.extname(fileName));
  const versionMatch = base.match(/[-_](v\d+(?:\.\d+)*)$/i);
  if (versionMatch) {
    return {
      packageName: base.slice(0, base.length - versionMatch[0].length),
      version: versionMatch[1]!,
    };
  }
  return { packageName: base || 'principal-context-vault', version: 'v1.0' };
}

function validateAndFilterArchiveEntries(
  entries: ZipEntryData[],
): { markdownEntries: ZipEntryData[]; warnings: string[] } {
  const warnings: string[] = [];
  const markdownEntries: ZipEntryData[] = [];

  for (const entry of entries) {
    const ext = path.extname(entry.relativePath).toLowerCase();
    if (FORBIDDEN_EXTENSIONS.has(ext)) {
      throw new Error(`Unsafe executable or script file rejected in Principal Context ZIP: ${entry.relativePath}`);
    }
    if (ext === '.md' || ext === '.markdown') {
      markdownEntries.push(entry);
    } else if (!ALLOWED_TEXT_EXTENSIONS.has(ext)) {
      warnings.push(`Non-Markdown file skipped during Principal Context import: ${entry.relativePath}`);
    } else {
      warnings.push(`Auxiliary text file skipped: ${entry.relativePath}`);
    }
  }

  if (markdownEntries.length === 0) {
    throw new Error('Archive contains no Markdown (.md) files.');
  }
  return { markdownEntries, warnings };
}

export function previewPrincipalVaultZipImport(input: {
  zipPath: string;
  existingVault?: PrincipalVaultMetadata | null;
  existingNotes?: readonly PrincipalNote[];
  policy?: Pick<PrincipalAccessPolicy, 'highlySensitivePaths'>;
}): ZipImportPreview {
  const rawRead = readSafeZipArchive(input.zipPath, {
    maxEntries: 2000,
    maxEntryBytes: 4 * 1024 * 1024,
    maxTotalBytes: 64 * 1024 * 1024,
    maxCompressionRatio: 100,
  });
  const unwrapped = unwrapSingleRootFolder(rawRead.entries);
  const rootPrefixStripped =
    rawRead.entries.length > 0 && unwrapped[0]?.relativePath !== rawRead.entries[0]?.relativePath;

  const { markdownEntries, warnings: extWarnings } = validateAndFilterArchiveEntries(unwrapped);
  const warnings = [...rawRead.warnings, ...extWarnings];
  const sourceFileName = path.basename(input.zipPath);
  const { packageName, version } = detectVersionFromName(sourceFileName);
  const archiveHash = sha256(fs.readFileSync(input.zipPath));
  const vaultId = input.existingVault?.vaultId ?? `pcv_${sha256(packageName.toLowerCase()).slice(0, 12)}`;

  const existingByPath = new Map((input.existingNotes ?? []).map((n) => [n.relativePath.toLowerCase(), n]));
  const parsedNotes: PrincipalNote[] = markdownEntries.map((entry) => {
    const existing = existingByPath.get(entry.relativePath.toLowerCase());
    const mappedId = input.existingVault?.pathToDocId[entry.relativePath] ?? existing?.docId;
    return parsePrincipalNote({
      vaultId,
      relativePath: entry.relativePath,
      rawMarkdown: entry.bytes.toString('utf8'),
      docId: mappedId,
      policy: input.policy,
    });
  });

  resolveVaultLinks(parsedNotes);

  const items: ZipImportPreviewItem[] = [];
  const incomingPaths = new Set<string>();
  const counts = { added: 0, modified: 0, unchanged: 0, conflicts: 0, removed: 0 };

  for (const note of parsedNotes) {
    const lower = note.relativePath.toLowerCase();
    incomingPaths.add(lower);
    const existing = existingByPath.get(lower);
    let status: ZipImportPreviewItem['status'] = 'new';
    if (!existing) {
      status = 'new';
      counts.added += 1;
    } else if (existing.contentHash === note.contentHash) {
      status = 'unchanged';
      counts.unchanged += 1;
    } else if (existing.locallyModified) {
      status = 'conflict-local-edit';
      counts.conflicts += 1;
      warnings.push(`Local owner edits detected on ${note.relativePath}; will not be overwritten automatically.`);
    } else {
      status = 'modified';
      counts.modified += 1;
    }

    items.push({
      relativePath: note.relativePath,
      docId: note.docId,
      title: note.frontmatter.title,
      category: note.frontmatter.category,
      basis: note.frontmatter.basis,
      review: note.frontmatter.review,
      access: note.frontmatter.access,
      sensitivity: note.sensitivity,
      status,
      contentHash: note.contentHash,
      linkCount: note.links.length,
      brokenLinks: note.links.filter((l) => l.broken).map((l) => l.target),
    });
  }

  for (const existing of input.existingNotes ?? []) {
    if (!incomingPaths.has(existing.relativePath.toLowerCase())) {
      counts.removed += 1;
      items.push({
        relativePath: existing.relativePath,
        docId: existing.docId,
        title: existing.frontmatter.title,
        category: existing.frontmatter.category,
        basis: existing.frontmatter.basis,
        review: existing.frontmatter.review,
        access: existing.frontmatter.access,
        sensitivity: existing.sensitivity,
        status: 'removed',
        contentHash: existing.contentHash,
        linkCount: existing.links.length,
        brokenLinks: [],
      });
    }
  }

  return {
    ok: true,
    sourceFileName,
    packageName,
    detectedVersion: version,
    archiveHash,
    rootPrefixStripped,
    totalMarkdownFiles: parsedNotes.length,
    skippedMetadataFiles: rawRead.skippedMetadata,
    warnings,
    items,
    counts,
  };
}

export function applyPrincipalVaultZipImport(input: {
  libraryRoot: string;
  businessLibraryId: string;
  zipPath: string;
  owner: PrincipalIdentity;
  existingVault?: PrincipalVaultMetadata | null;
  existingNotes?: readonly PrincipalNote[];
  policy?: Pick<PrincipalAccessPolicy, 'highlySensitivePaths'>;
  overwriteConflicts?: boolean;
  removeMissing?: boolean;
  now?: string;
}): {
  vault: PrincipalVaultMetadata;
  notes: PrincipalNote[];
  report: VaultImportRecord;
} {
  const now = input.now ?? new Date().toISOString();
  const rawRead = readSafeZipArchive(input.zipPath, {
    maxEntries: 2000,
    maxEntryBytes: 4 * 1024 * 1024,
    maxTotalBytes: 64 * 1024 * 1024,
    maxCompressionRatio: 100,
  });
  const unwrapped = unwrapSingleRootFolder(rawRead.entries);
  const { markdownEntries, warnings: extWarnings } = validateAndFilterArchiveEntries(unwrapped);
  const warnings = [...rawRead.warnings, ...extWarnings];

  const sourceFileName = path.basename(input.zipPath);
  const { packageName, version } = detectVersionFromName(sourceFileName);
  const archiveHash = sha256(fs.readFileSync(input.zipPath));
  const vaultId = input.existingVault?.vaultId ?? `pcv_${sha256(packageName.toLowerCase()).slice(0, 12)}`;
  const destRoot = principalVaultDir(input.libraryRoot, vaultId);
  fs.mkdirSync(destRoot, { recursive: true });

  const existingByPath = new Map((input.existingNotes ?? []).map((n) => [n.relativePath.toLowerCase(), n]));
  const pathToDocId: Record<string, string> = { ...(input.existingVault?.pathToDocId ?? {}) };
  const docHashes: PrincipalVaultMetadata['docHashes'] = { ...(input.existingVault?.docHashes ?? {}) };

  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let skippedConflicts = 0;
  let removed = 0;

  const incomingPaths = new Set<string>();
  const finalNotes: PrincipalNote[] = [];

  for (const entry of markdownEntries) {
    const rawMarkdown = entry.bytes.toString('utf8');
    const relPath = entry.relativePath.replaceAll('\\', '/');
    const lower = relPath.toLowerCase();
    incomingPaths.add(lower);

    const existing = existingByPath.get(lower);
    const docId = pathToDocId[relPath] ?? existing?.docId ?? stableDocId(vaultId, relPath);
    pathToDocId[relPath] = docId;

    const incomingHash = sha256(rawMarkdown);
    const targetFile = resolveInside(destRoot, relPath);

    if (!existing) {
      writeAtomic(targetFile, Buffer.from(rawMarkdown, 'utf8'));
      added += 1;
      docHashes[docId] = { importedHash: incomingHash, currentHash: incomingHash, locallyModified: false };
      finalNotes.push(
        parsePrincipalNote({
          vaultId,
          relativePath: relPath,
          rawMarkdown,
          docId,
          importedHash: incomingHash,
          locallyModified: false,
          importedAt: now,
          updatedAt: now,
          policy: input.policy,
        }),
      );
    } else if (existing.contentHash === incomingHash) {
      // Idempotent reimport: do not duplicate or rewrite unchanged files.
      if (!fs.existsSync(targetFile)) {
        writeAtomic(targetFile, Buffer.from(rawMarkdown, 'utf8'));
      }
      unchanged += 1;
      docHashes[docId] = {
        importedHash: incomingHash,
        currentHash: existing.contentHash,
        locallyModified: existing.locallyModified,
      };
      finalNotes.push(existing);
    } else if (existing.locallyModified && !input.overwriteConflicts) {
      skippedConflicts += 1;
      warnings.push(`Preserved local owner edits on ${relPath}; archive update skipped.`);
      finalNotes.push(existing);
    } else {
      writeAtomic(targetFile, Buffer.from(rawMarkdown, 'utf8'));
      updated += 1;
      docHashes[docId] = { importedHash: incomingHash, currentHash: incomingHash, locallyModified: false };
      finalNotes.push(
        parsePrincipalNote({
          vaultId,
          relativePath: relPath,
          rawMarkdown,
          docId,
          importedHash: incomingHash,
          locallyModified: false,
          importedAt: existing.importedAt,
          updatedAt: now,
          policy: input.policy,
        }),
      );
    }
  }

  for (const existing of input.existingNotes ?? []) {
    if (!incomingPaths.has(existing.relativePath.toLowerCase())) {
      if (input.removeMissing && !existing.locallyModified) {
        const targetFile = resolveInside(destRoot, existing.relativePath);
        if (fs.existsSync(targetFile)) fs.unlinkSync(targetFile);
        removed += 1;
      } else {
        finalNotes.push(existing);
      }
    }
  }

  resolveVaultLinks(finalNotes);

  const brokenLinkCount = finalNotes.reduce(
    (sum, n) => sum + n.links.filter((l) => l.broken).length,
    0,
  );
  const reviewQueueCount = finalNotes.filter((n) => n.frontmatter.review === 'owner-review-required').length;

  const report: VaultImportRecord = {
    importId: newId('pcimp'),
    importedAt: now,
    sourceFileName,
    packageVersion: version,
    archiveHash,
    added,
    updated,
    unchanged,
    skippedConflicts,
    removed,
    warnings,
  };

  const vault: PrincipalVaultMetadata = {
    vaultId,
    packageName,
    version,
    sourceFileName,
    archiveHash,
    owner: input.owner,
    businessLibraryId: input.businessLibraryId,
    importedAt: input.existingVault?.importedAt ?? now,
    updatedAt: now,
    documentCount: finalNotes.length,
    indexedCount: finalNotes.length,
    brokenLinkCount,
    reviewQueueCount,
    pathToDocId,
    docHashes,
    importHistory: [...(input.existingVault?.importHistory ?? []), report],
  };

  return { vault, notes: finalNotes, report };
}

/**
 * Load all persisted Markdown notes for a Principal Context Vault directly from disk.
 */
export function loadPrincipalVaultNotes(
  libraryRoot: string,
  vault: PrincipalVaultMetadata,
  policy?: Pick<PrincipalAccessPolicy, 'highlySensitivePaths'>,
): PrincipalNote[] {
  const root = principalVaultDir(libraryRoot, vault.vaultId);
  if (!fs.existsSync(root)) return [];

  const notes: PrincipalNote[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.(md|markdown)$/i.test(entry.name)) {
        const rel = path.relative(root, full).replaceAll('\\', '/');
        const rawMarkdown = fs.readFileSync(full, 'utf8');
        const docId = vault.pathToDocId[rel] ?? stableDocId(vault.vaultId, rel);
        const hashMeta = vault.docHashes[docId];
        const currentHash = sha256(rawMarkdown);
        const locallyModified = hashMeta
          ? hashMeta.locallyModified || currentHash !== hashMeta.importedHash
          : false;
        notes.push(
          parsePrincipalNote({
            vaultId: vault.vaultId,
            relativePath: rel,
            rawMarkdown,
            docId,
            importedHash: hashMeta?.importedHash ?? currentHash,
            locallyModified,
            importedAt: vault.importedAt,
            updatedAt: vault.updatedAt,
            policy,
          }),
        );
      }
    }
  };
  walk(root);
  notes.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return resolveVaultLinks(notes);
}

/**
 * Export an authorised subset of Principal Context Vault notes as an Obsidian-compatible
 * Markdown directory, preserving exact folder hierarchy and YAML frontmatter.
 */
export function exportPrincipalVaultToDirectory(input: {
  targetDir: string;
  notes: readonly PrincipalNote[];
}): { targetDir: string; exportedFiles: string[] } {
  const dir = path.resolve(input.targetDir);
  fs.mkdirSync(dir, { recursive: true });
  const exportedFiles: string[] = [];
  for (const note of input.notes) {
    const outPath = resolveInside(dir, note.relativePath);
    writeAtomic(outPath, Buffer.from(note.rawMarkdown, 'utf8'));
    exportedFiles.push(note.relativePath);
  }
  return { targetDir: dir, exportedFiles };
}

/**
 * Export an authorised subset of Principal Context Vault notes as a deterministic
 * Obsidian-compatible ZIP archive (with top-level folder wrapper).
 */
export function exportPrincipalVaultToZip(input: {
  targetZipPath: string;
  wrapperFolder: string;
  notes: readonly PrincipalNote[];
}): { targetZipPath: string; exportedFiles: string[]; bytes: number } {
  const folder = input.wrapperFolder.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const files = input.notes.map((note) => ({
    relativePath: `${folder}/${note.relativePath.replaceAll('\\', '/')}`,
    bytes: Buffer.from(note.rawMarkdown, 'utf8'),
  }));
  const buf = buildDeterministicZipBuffer(files);
  writeAtomic(path.resolve(input.targetZipPath), buf);
  return {
    targetZipPath: path.resolve(input.targetZipPath),
    exportedFiles: input.notes.map((n) => n.relativePath),
    bytes: buf.length,
  };
}
