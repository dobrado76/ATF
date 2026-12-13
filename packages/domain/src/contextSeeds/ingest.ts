import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { extractDocx, extractPdf, type ExtractedDocument } from '../wiki/extract.js';
import { splitFrontmatter } from '../wiki/frontmatter.js';
import { writeAtomic } from '../wiki/paths.js';
import {
  resolveSeedSourcePath,
  seedZipCacheDir,
} from './config.js';
import { buildSeedSemanticIndex, DEFAULT_LOCAL_EMBEDDING_CONFIG, embeddingConfigMatches } from './semantic.js';
import type {
  SeedAuthorityKind,
  SeedChronologyEvent,
  SeedDiagnostic,
  SeedDocument,
  SeedDocumentKind,
  SeedEntity,
  SeedEvidenceRecord,
  SeedIndex,
  SeedPassage,
  SeedRelationship,
  SeedSection,
  SeedSourceConfig,
  SeedValidationResult,
} from './types.js';
import { fileIdentityHash, isOsMetadataPath, readSafeZipArchive, unwrapSingleRootFolder } from './zipReader.js';

export const SEED_INDEX_FORMAT_VERSION = 'context-seed-index-v1';

export type RawSeedEntry = {
  relativePath: string;
  bytes: Buffer;
  sizeBytes: number;
  contentHash: string;
};

export type IngestProgress = {
  phase: 'reading' | 'parsing' | 'indexing' | 'semantic' | 'done';
  processed: number;
  total: number;
  detail?: string;
};

const CODE_EXT = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'rs', 'go', 'java', 'cs', 'c', 'cpp', 'h', 'hpp',
  'sql', 'sh', 'ps1', 'css', 'html', 'htm', 'xml', 'toml',
]);

function extOf(rel: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(rel);
  return m?.[1]?.toLowerCase() ?? '';
}

function sha12(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

function sha16(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function inferDomainFromPath(relativePath: string): string {
  const normalized = relativePath.replaceAll('\\', '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return 'root';
  return parts[0]!;
}

function normalizeAuthority(raw: unknown, relPath: string, textSample = ''): SeedAuthorityKind | undefined {
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const known: SeedAuthorityKind[] = [
      'established_fact', 'approved_decision', 'published_research', 'working_hypothesis',
      'draft', 'superseded', 'fictional_canon', 'speculative_concept', 'conflicting_version',
      'marketing_material', 'commentary', 'ai_generated',
    ];
    if (known.includes(v as SeedAuthorityKind)) return v as SeedAuthorityKind;
    if (v === 'marketing' || v === 'promotional') return 'marketing_material';
    if (v === 'ai' || v === 'generated' || v === 'model_output') return 'ai_generated';
    if (v === 'opinion' || v === 'discussion') return 'commentary';
    if (v === 'published' || v === 'released') return 'published_research';
    if (v === 'hypothesis') return 'working_hypothesis';
    if (v === 'canon') return 'fictional_canon';
    if (v === 'deprecated') return 'superseded';
  }
  const lower = relPath.toLowerCase();
  if (lower.includes('superseded') || /\bsuperseded\b/i.test(textSample.slice(0, 400))) return 'superseded';
  if (lower.includes('canon_boundaries') || lower.includes('fictional') || lower.includes('03_literature') || lower.includes('book_profiles')) {
    return 'fictional_canon';
  }
  if (lower.includes('draft')) return 'draft';
  if (/(^|[\\/])(marketing|promotions?|campaigns?)[\\/]/.test(lower)) return 'marketing_material';
  if (/(^|[\\/_-])ai[-_]generated([\\/_.-]|$)/.test(lower)) return 'ai_generated';
  if (lower.includes('decision')) return 'approved_decision';
  return undefined;
}

function kindForExtension(ext: string, relPath: string): SeedDocumentKind | 'unsupported' {
  const base = path.basename(relPath).toLowerCase();
  if (base === 'manifest.yaml' || base === 'manifest.yml' || base === 'manifest.json') return 'manifest';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (ext === 'txt' || ext === 'text' || ext === 'log') return 'text';
  if (ext === 'json') return 'json';
  if (ext === 'jsonl' || ext === 'ndjson') return 'jsonl';
  if (ext === 'yaml' || ext === 'yml') return 'yaml';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  if (CODE_EXT.has(ext)) return 'code';
  return 'unsupported';
}

function walkDirectoryEntries(dirRoot: string): { entries: RawSeedEntry[]; skippedMetadata: number } {
  const entries: RawSeedEntry[] = [];
  let skippedMetadata = 0;

  const walk = (current: string) => {
    const items = fs.readdirSync(current, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      const full = path.join(current, item.name);
      const rel = path.relative(dirRoot, full).replaceAll('\\', '/');
      if (isOsMetadataPath(rel)) {
        skippedMetadata += 1;
        continue;
      }
      if (item.isSymbolicLink()) continue; // never traverse symlinks out of seed
      if (item.isDirectory()) {
        walk(full);
      } else if (item.isFile()) {
        const bytes = fs.readFileSync(full);
        entries.push({
          relativePath: rel,
          bytes,
          sizeBytes: bytes.length,
          contentHash: sha16(bytes),
        });
      }
    }
  };

  walk(dirRoot);
  entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { entries, skippedMetadata };
}

function readZipCachedEntries(
  libraryRoot: string | undefined,
  seedId: string,
  zipPath: string,
): { entries: RawSeedEntry[]; skippedMetadata: number; warnings: string[]; archiveHash: string; fromCache: boolean } {
  const archiveHash = fileIdentityHash(zipPath);
  if (libraryRoot) {
    const cacheDir = seedZipCacheDir(libraryRoot, seedId, archiveHash);
    const manifestFile = path.join(cacheDir, 'entries.json');
    if (fs.existsSync(manifestFile)) {
      try {
        const cached = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as {
          archiveHash: string;
          skippedMetadata: number;
          warnings: string[];
          files: Array<{ relativePath: string; sizeBytes: number; contentHash: string }>;
        };
        if (cached.archiveHash === archiveHash && Array.isArray(cached.files)) {
          const restored: RawSeedEntry[] = [];
          let valid = true;
          for (const meta of cached.files) {
            const payloadFile = path.join(cacheDir, 'files', meta.contentHash);
            if (!fs.existsSync(payloadFile)) {
              valid = false;
              break;
            }
            const bytes = fs.readFileSync(payloadFile);
            restored.push({
              relativePath: meta.relativePath,
              bytes,
              sizeBytes: meta.sizeBytes,
              contentHash: meta.contentHash,
            });
          }
          if (valid) {
            return {
              entries: restored,
              skippedMetadata: cached.skippedMetadata,
              warnings: cached.warnings,
              archiveHash,
              fromCache: true,
            };
          }
        }
      } catch {
        // Fall through to safe decompression.
      }
    }
  }

  const parsed = readSafeZipArchive(zipPath);
  const unwrapped = unwrapSingleRootFolder(parsed.entries);
  const entries: RawSeedEntry[] = unwrapped
    .map((entry) => ({
      relativePath: entry.relativePath,
      bytes: entry.bytes,
      sizeBytes: entry.uncompressedSize,
      contentHash: sha16(entry.bytes),
    }))
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  if (libraryRoot) {
    const cacheDir = seedZipCacheDir(libraryRoot, seedId, archiveHash);
    const filesDir = path.join(cacheDir, 'files');
    fs.mkdirSync(filesDir, { recursive: true });
    for (const entry of entries) {
      const target = path.join(filesDir, entry.contentHash);
      if (!fs.existsSync(target)) writeAtomic(target, entry.bytes);
    }
    writeAtomic(
      path.join(cacheDir, 'entries.json'),
      Buffer.from(JSON.stringify({
        archiveHash,
        skippedMetadata: parsed.skippedMetadata,
        warnings: parsed.warnings,
        files: entries.map((e) => ({
          relativePath: e.relativePath,
          sizeBytes: e.sizeBytes,
          contentHash: e.contentHash,
        })),
      })),
    );
  }

  return {
    entries,
    skippedMetadata: parsed.skippedMetadata,
    warnings: parsed.warnings,
    archiveHash,
    fromCache: false,
  };
}

export function collectSeedEntries(input: {
  libraryRoot?: string;
  config: SeedSourceConfig;
}): {
  resolvedPath: string;
  entries: RawSeedEntry[];
  sourceHash: string;
  diagnostics: SeedDiagnostic[];
  cacheHit: boolean;
} {
  const resolvedPath = resolveSeedSourcePath(input.libraryRoot ?? process.cwd(), input.config);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Context Seed source not found: ${resolvedPath}`);
  }

  const diagnostics: SeedDiagnostic[] = [];
  const isZip = input.config.sourceType === 'library_zip' || input.config.sourceType === 'external_zip';
  if (isZip) {
    const zip = readZipCachedEntries(input.libraryRoot, input.config.id, resolvedPath);
    for (const warning of zip.warnings) {
      diagnostics.push({ severity: 'warning', code: 'zip_warning', message: warning });
    }
    if (zip.skippedMetadata > 0) {
      diagnostics.push({
        severity: 'info',
        code: 'os_metadata_skipped',
        message: `Skipped ${zip.skippedMetadata} OS metadata file(s).`,
      });
    }
    const contentDigest = sha16(zip.entries.map((e) => `${e.relativePath}:${e.contentHash}`).join('\n'));
    return {
      resolvedPath,
      entries: zip.entries,
      sourceHash: contentDigest,
      diagnostics,
      cacheHit: zip.fromCache,
    };
  }

  const stat = fs.statSync(resolvedPath);
  if (!stat.isDirectory()) {
    throw new Error(`Expected directory for Context Seed ${input.config.id}: ${resolvedPath}`);
  }
  const walked = walkDirectoryEntries(resolvedPath);
  if (walked.skippedMetadata > 0) {
    diagnostics.push({
      severity: 'info',
      code: 'os_metadata_skipped',
      message: `Skipped ${walked.skippedMetadata} OS metadata file(s).`,
    });
  }
  const contentDigest = sha16(walked.entries.map((e) => `${e.relativePath}:${e.contentHash}`).join('\n'));
  return {
    resolvedPath,
    entries: walked.entries,
    sourceHash: contentDigest,
    diagnostics,
    cacheHit: false,
  };
}

export function validateSeedSource(input: {
  libraryRoot?: string;
  config: SeedSourceConfig;
}): SeedValidationResult {
  let resolvedPath = '';
  try {
    resolvedPath = resolveSeedSourcePath(input.libraryRoot ?? process.cwd(), input.config);
  } catch (error) {
    return {
      ok: false,
      seedId: input.config.id,
      sourceType: input.config.sourceType,
      resolvedPath: input.config.sourcePath,
      sourceExists: false,
      supportedFiles: 0,
      unsupportedFiles: [],
      diagnostics: [{ severity: 'error', code: 'invalid_path', message: error instanceof Error ? error.message : String(error) }],
    };
  }

  if (!fs.existsSync(resolvedPath)) {
    return {
      ok: false,
      seedId: input.config.id,
      sourceType: input.config.sourceType,
      resolvedPath,
      sourceExists: false,
      supportedFiles: 0,
      unsupportedFiles: [],
      diagnostics: [{ severity: 'error', code: 'missing_source', message: `Source does not exist: ${resolvedPath}` }],
    };
  }

  try {
    const collected = collectSeedEntries({ libraryRoot: input.libraryRoot, config: input.config });
    const unsupportedFiles: string[] = [];
    let supportedFiles = 0;
    let packageName: string | undefined;
    let packageVersion: string | undefined;

    for (const entry of collected.entries) {
      const kind = kindForExtension(extOf(entry.relativePath), entry.relativePath);
      if (kind === 'unsupported') {
        unsupportedFiles.push(entry.relativePath);
      } else {
        supportedFiles += 1;
        if (kind === 'manifest') {
          try {
            const parsed = parseYaml(entry.bytes.toString('utf8')) as Record<string, unknown>;
            if (typeof parsed?.package === 'string') packageName = parsed.package;
            if (typeof parsed?.name === 'string' && !packageName) packageName = parsed.name;
            if (parsed?.version !== undefined) packageVersion = String(parsed.version);
          } catch {
            collected.diagnostics.push({
              severity: 'warning',
              code: 'manifest_parse_error',
              relativePath: entry.relativePath,
              message: `Could not parse manifest ${entry.relativePath}`,
            });
          }
        }
      }
    }

    if (unsupportedFiles.length) {
      collected.diagnostics.push({
        severity: 'warning',
        code: 'unsupported_files',
        message: `${unsupportedFiles.length} unsupported file(s) noted and skipped cleanly.`,
      });
    }

    return {
      ok: supportedFiles > 0,
      seedId: input.config.id,
      sourceType: input.config.sourceType,
      resolvedPath,
      sourceExists: true,
      packageName,
      packageVersion,
      supportedFiles,
      unsupportedFiles,
      diagnostics: collected.diagnostics,
    };
  } catch (error) {
    return {
      ok: false,
      seedId: input.config.id,
      sourceType: input.config.sourceType,
      resolvedPath,
      sourceExists: true,
      supportedFiles: 0,
      unsupportedFiles: [],
      diagnostics: [{ severity: 'error', code: 'validation_failed', message: error instanceof Error ? error.message : String(error) }],
    };
  }
}

const MAX_PASSAGE_CHARS = 1400;

function splitParagraphChunks(text: string, startLineOffset = 1): Array<{ text: string; startLine: number; endLine: number }> {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return [];
  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: Array<{ text: string; startLine: number; endLine: number }> = [];
  let buf = '';
  let chunkStartLine = startLineOffset;
  let curLine = startLineOffset;

  for (const para of paragraphs) {
    const paraLines = para.split('\n').length;
    if (buf && buf.length + para.length + 2 > MAX_PASSAGE_CHARS) {
      chunks.push({ text: buf.trim(), startLine: chunkStartLine, endLine: Math.max(chunkStartLine, curLine - 1) });
      buf = para;
      chunkStartLine = curLine;
    } else if (!buf && para.length > MAX_PASSAGE_CHARS) {
      // Split oversized single paragraph along sentence/line boundaries.
      const lines = para.split('\n');
      let sub = '';
      let subStart = curLine;
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]!;
        if (sub && sub.length + line.length + 1 > MAX_PASSAGE_CHARS) {
          chunks.push({ text: sub.trim(), startLine: subStart, endLine: curLine + i - 1 });
          sub = line;
          subStart = curLine + i;
        } else {
          sub = sub ? `${sub}\n${line}` : line;
        }
      }
      if (sub.trim()) chunks.push({ text: sub.trim(), startLine: subStart, endLine: curLine + lines.length - 1 });
      buf = '';
      chunkStartLine = curLine + paraLines + 1;
    } else {
      buf = buf ? `${buf}\n\n${para}` : para;
    }
    curLine += paraLines + 1;
  }
  if (buf.trim()) {
    chunks.push({ text: buf.trim(), startLine: chunkStartLine, endLine: Math.max(chunkStartLine, curLine - 1) });
  }
  return chunks;
}

function splitMarkdownSections(
  markdown: string,
  fallbackTitle: string,
): Array<{ heading: string; level: number; text: string; startLine: number; endLine: number }> {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const sections: Array<{ heading: string; level: number; text: string; startLine: number; endLine: number }> = [];
  let currentHeading = fallbackTitle;
  let currentLevel = 1;
  let currentStart = 1;
  let buffer: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) inFence = !inFence;
    const match = !inFence ? /^(#{1,6})\s+(.+?)\s*$/.exec(line) : null;
    if (match) {
      const body = buffer.join('\n').trim();
      if (body) {
        sections.push({
          heading: currentHeading,
          level: currentLevel,
          text: body,
          startLine: currentStart,
          endLine: i,
        });
      }
      currentHeading = match[2]!;
      currentLevel = match[1]!.length;
      currentStart = i + 1;
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  const tail = buffer.join('\n').trim();
  if (tail) {
    sections.push({
      heading: currentHeading,
      level: currentLevel,
      text: tail,
      startLine: currentStart,
      endLine: lines.length,
    });
  }
  return sections;
}

function splitCodeDeclarations(
  code: string,
  fallbackTitle: string,
): Array<{ heading: string; level: number; text: string; startLine: number; endLine: number }> {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const declRe = /^(?:export\s+(?:async\s+)?)?(?:function|class|interface|type|const|enum|def|struct|impl|fn|pub\s+fn|pub\s+struct)\s+([A-Za-z0-9_]+)/;
  const sections: Array<{ heading: string; level: number; text: string; startLine: number; endLine: number }> = [];
  let heading = fallbackTitle;
  let startLine = 1;
  let buf: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const m = declRe.exec(line.trim());
    if (m && buf.join('\n').trim().length > 120) {
      sections.push({ heading, level: 2, text: buf.join('\n').trim(), startLine, endLine: i });
      heading = m[1]!;
      startLine = i + 1;
      buf = [line];
    } else {
      if (m && buf.length === 0) heading = m[1]!;
      buf.push(line);
    }
  }
  if (buf.join('\n').trim()) {
    sections.push({ heading, level: 2, text: buf.join('\n').trim(), startLine, endLine: lines.length });
  }
  return sections;
}

const INLINE_REF_RE = /\b(?:REL-\d+|EV-[A-Z0-9-]+|TR-\d{3}|TCL-[A-Z0-9]+|TOA-\d+|[EFLNORTX]\d{2}|I\d{2})\b/g;

function extractInlineRefs(text: string): { entityIds: string[]; evidenceIds: string[] } {
  const entityIds = new Set<string>();
  const evidenceIds = new Set<string>();
  for (const m of text.matchAll(INLINE_REF_RE)) {
    const token = m[0];
    if (token.startsWith('EV-')) evidenceIds.add(token);
    else if (!token.startsWith('REL-')) entityIds.add(token);
  }
  return { entityIds: [...entityIds], evidenceIds: [...evidenceIds] };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function parseJsonlStructured(input: {
  seedId: string;
  relativePath: string;
  rawText: string;
  entities: SeedEntity[];
  relationships: SeedRelationship[];
  evidenceRecords: SeedEvidenceRecord[];
  chronology: SeedChronologyEvent[];
  diagnostics: SeedDiagnostic[];
}): { sections: Array<{ heading: string; level: number; text: string; startLine: number; endLine: number }> } {
  const base = path.basename(input.relativePath).toLowerCase();
  const lines = input.rawText.replace(/\r\n/g, '\n').split('\n');
  const passageBatches: Array<{ heading: string; level: number; text: string; startLine: number; endLine: number }> = [];
  let batchLines: string[] = [];
  let batchStart = 1;
  const flushBatch = (endLine: number) => {
    if (!batchLines.length) return;
    passageBatches.push({
      heading: `${input.relativePath} (records ${batchStart}–${endLine})`,
      level: 2,
      text: batchLines.join('\n'),
      startLine: batchStart,
      endLine,
    });
    batchLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (!line) continue;
    let obj: Record<string, unknown>;
    try {
      const parsed = JSON.parse(line) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      obj = parsed as Record<string, unknown>;
    } catch {
      input.diagnostics.push({
        severity: 'warning',
        code: 'jsonl_parse_line',
        relativePath: input.relativePath,
        message: `Invalid JSONL on line ${i + 1} of ${input.relativePath}`,
      });
      continue;
    }

    const id = typeof obj.id === 'string' ? obj.id : `${base}:${i + 1}`;
    const isEntity = base.includes('entit') || (typeof obj.label === 'string' && (typeof obj.type === 'string' || typeof obj.entityType === 'string'));
    const isRel = base.includes('relation') || (typeof obj.from_id === 'string' || typeof obj.fromId === 'string');
    const isEvidence = base.includes('evidence') || (typeof obj.source_id === 'string' && typeof obj.locator === 'string');
    const isChrono = base.includes('chrono') || base.includes('timeline') || (typeof obj.dateLabel === 'string' || typeof obj.date === 'string');

    if (isRel) {
      const fromId = String(obj.from_id ?? obj.fromId ?? '');
      const toId = String(obj.to_id ?? obj.toId ?? '');
      const relationType = String(obj.relation_type ?? obj.relationType ?? 'related_to');
      if (fromId && toId) {
        input.relationships.push({
          id,
          seedId: input.seedId,
          fromId,
          toId,
          relationType,
          supportStatus: typeof obj.support_status === 'string' ? obj.support_status : (typeof obj.supportStatus === 'string' ? obj.supportStatus : undefined),
          evidenceIds: asStringArray(obj.evidence_ids ?? obj.evidenceIds),
          note: typeof obj.note === 'string' ? obj.note : undefined,
          sourcePath: input.relativePath,
        });
      }
      batchLines.push(`${id}: ${fromId} -[${relationType}]-> ${toId}${obj.note ? ` — ${obj.note}` : ''}`);
    } else if (isEntity) {
      const label = String(obj.label ?? obj.title ?? id);
      const summary = String(obj.summary ?? obj.description ?? '');
      const domain = String(obj.domain ?? inferDomainFromPath(input.relativePath));
      input.entities.push({
        id,
        seedId: input.seedId,
        label,
        aliases: asStringArray(obj.aliases),
        entityType: String(obj.type ?? obj.entityType ?? 'entity'),
        domain,
        summary,
        authority: normalizeAuthority(obj.maturity ?? obj.authority ?? obj.claim_type, input.relativePath),
        maturity: typeof obj.maturity === 'string' ? obj.maturity : undefined,
        sourceSupport: typeof obj.source_support === 'string' ? obj.source_support : (typeof obj.sourceSupport === 'string' ? obj.sourceSupport : undefined),
        profilePath: typeof obj.profile_path === 'string' ? obj.profile_path : (typeof obj.profilePath === 'string' ? obj.profilePath : undefined),
        evidenceIds: asStringArray(obj.evidence_ids ?? obj.evidenceIds),
        metadata: obj,
      });
      batchLines.push(`${id} (${label}) [${domain}]: ${summary}`);
    } else if (isEvidence) {
      const summary = String(obj.summary ?? obj.quote ?? '');
      const sourceId = String(obj.source_id ?? obj.sourceId ?? '');
      const locator = String(obj.locator ?? '');
      input.evidenceRecords.push({
        id,
        seedId: input.seedId,
        sourceId,
        locator,
        supportKind: String(obj.support_kind ?? obj.supportKind ?? 'statement'),
        summary,
        sourceStatus: typeof obj.source_status === 'string' ? obj.source_status : (typeof obj.sourceStatus === 'string' ? obj.sourceStatus : undefined),
        authority: normalizeAuthority(obj.authority ?? obj.source_status, input.relativePath),
        quote: typeof obj.quote === 'string' ? obj.quote : undefined,
        sourcePath: input.relativePath,
      });
      batchLines.push(`${id} [${sourceId} @ ${locator}]: ${summary}${obj.quote ? ` "${String(obj.quote)}"` : ''}`);
    } else if (isChrono) {
      const title = String(obj.title ?? obj.event ?? id);
      const summary = String(obj.summary ?? obj.description ?? title);
      const dateLabel = String(obj.dateLabel ?? obj.date ?? '');
      input.chronology.push({
        id,
        seedId: input.seedId,
        dateLabel,
        title,
        domain: String(obj.domain ?? inferDomainFromPath(input.relativePath)),
        summary,
        sourcePath: input.relativePath,
        entityIds: asStringArray(obj.entityIds ?? obj.entity_ids),
      });
      batchLines.push(`${dateLabel} — ${title}: ${summary}`);
    } else {
      batchLines.push(JSON.stringify(obj));
    }

    if (batchLines.length >= 16) {
      flushBatch(i + 1);
      batchStart = i + 2;
    }
  }
  flushBatch(lines.length);
  return { sections: passageBatches };
}

export async function ingestContextSeed(input: {
  libraryRoot?: string;
  config: SeedSourceConfig;
  previousIndex?: SeedIndex;
  signal?: AbortSignal;
  onProgress?: (progress: IngestProgress) => void;
  extractPdfFn?: (bytes: Buffer) => Promise<ExtractedDocument>;
  extractDocxFn?: (bytes: Buffer) => Promise<ExtractedDocument>;
}): Promise<{ index: SeedIndex; reusedDocuments: number; rebuiltDocuments: number }> {
  const startedAt = Date.now();
  const checkAbort = () => {
    if (input.signal?.aborted) throw new Error('Context Seed indexing cancelled.');
  };

  input.onProgress?.({ phase: 'reading', processed: 0, total: 1, detail: input.config.title });
  checkAbort();

  const collected = collectSeedEntries({ libraryRoot: input.libraryRoot, config: input.config });
  const embeddingCfg = input.config.embeddingConfig ?? DEFAULT_LOCAL_EMBEDDING_CONFIG;
  const sameEmbedding = input.previousIndex
    ? embeddingConfigMatches(input.previousIndex.semantic.embeddingConfig, embeddingCfg)
    : false;

  const prevDocByPath = new Map<string, SeedDocument>();
  const prevSectionsByDoc = new Map<string, SeedSection[]>();
  const prevPassagesByDoc = new Map<string, SeedPassage[]>();
  const prevVectorByPassage = new Map<string, { passageId: string; norm: number; entries: Array<[string, number]> }>();
  const prevEntitiesByPath = new Map<string, SeedEntity[]>();
  const prevRelsByPath = new Map<string, SeedRelationship[]>();
  const prevEvidenceByPath = new Map<string, SeedEvidenceRecord[]>();
  const prevChronologyByPath = new Map<string, SeedChronologyEvent[]>();

  if (input.previousIndex && input.previousIndex.sourceType === input.config.sourceType) {
    for (const doc of input.previousIndex.documents) prevDocByPath.set(doc.relativePath, doc);
    for (const sec of input.previousIndex.sections) {
      const list = prevSectionsByDoc.get(sec.documentId) ?? [];
      list.push(sec);
      prevSectionsByDoc.set(sec.documentId, list);
    }
    for (const pas of input.previousIndex.passages) {
      const list = prevPassagesByDoc.get(pas.documentId) ?? [];
      list.push(pas);
      prevPassagesByDoc.set(pas.documentId, list);
    }
    for (const ent of input.previousIndex.entities) {
      const key = ent.profilePath ?? '';
      const list = prevEntitiesByPath.get(key) ?? [];
      list.push(ent);
      prevEntitiesByPath.set(key, list);
    }
    for (const rel of input.previousIndex.relationships) {
      const list = prevRelsByPath.get(rel.sourcePath) ?? [];
      list.push(rel);
      prevRelsByPath.set(rel.sourcePath, list);
    }
    for (const ev of input.previousIndex.evidenceRecords) {
      const list = prevEvidenceByPath.get(ev.sourcePath) ?? [];
      list.push(ev);
      prevEvidenceByPath.set(ev.sourcePath, list);
    }
    for (const ch of input.previousIndex.chronology) {
      const list = prevChronologyByPath.get(ch.sourcePath) ?? [];
      list.push(ch);
      prevChronologyByPath.set(ch.sourcePath, list);
    }
    if (sameEmbedding) {
      for (const vec of input.previousIndex.semantic.vectors) {
        prevVectorByPassage.set(vec.passageId, vec);
      }
    }
  }

  const documents: SeedDocument[] = [];
  const sections: SeedSection[] = [];
  const passages: SeedPassage[] = [];
  const entities: SeedEntity[] = [];
  const relationships: SeedRelationship[] = [];
  const evidenceRecords: SeedEvidenceRecord[] = [];
  const chronology: SeedChronologyEvent[] = [];
  const diagnostics: SeedDiagnostic[] = [...collected.diagnostics];

  let packageName: string | undefined;
  let packageVersion: string | undefined;
  let unsupportedCount = 0;
  let reusedDocuments = 0;
  let rebuiltDocuments = 0;

  const total = collected.entries.length;
  for (let i = 0; i < total; i += 1) {
    checkAbort();
    const entry = collected.entries[i]!;
    if (i % 25 === 0 || i === total - 1) {
      input.onProgress?.({ phase: 'parsing', processed: i + 1, total, detail: entry.relativePath });
    }

    const kind = kindForExtension(extOf(entry.relativePath), entry.relativePath);
    if (kind === 'unsupported') {
      unsupportedCount += 1;
      diagnostics.push({
        severity: 'info',
        code: 'unsupported_file',
        relativePath: entry.relativePath,
        message: `Unsupported file format retained in diagnostics only: ${entry.relativePath}`,
      });
      continue;
    }

    const docId = `doc:${sha12(`${input.config.id}:${entry.relativePath}`)}`;
    const prevDoc = prevDocByPath.get(entry.relativePath);

    // Reuse unchanged documents (including manifest + structured records when tracked by sourcePath).
    const canReuseDocument = Boolean(
      prevDoc
      && prevDoc.contentHash === entry.contentHash
      && sameEmbedding
      && (prevPassagesByDoc.get(prevDoc.id)?.length ?? 0) > 0,
    );

    if (canReuseDocument && prevDoc) {
      reusedDocuments += 1;
      documents.push(prevDoc);
      sections.push(...(prevSectionsByDoc.get(prevDoc.id) ?? []));
      passages.push(...(prevPassagesByDoc.get(prevDoc.id) ?? []));
      if (kind === 'manifest') {
        if (input.previousIndex?.packageName) packageName = input.previousIndex.packageName;
        if (input.previousIndex?.packageVersion) packageVersion = input.previousIndex.packageVersion;
      }
      if (kind === 'jsonl') {
        const lower = entry.relativePath.toLowerCase();
        if (lower.includes('entit') && input.previousIndex) {
          entities.push(...input.previousIndex.entities);
        }
        relationships.push(...(prevRelsByPath.get(entry.relativePath) ?? []));
        evidenceRecords.push(...(prevEvidenceByPath.get(entry.relativePath) ?? []));
        chronology.push(...(prevChronologyByPath.get(entry.relativePath) ?? []));
      }
      continue;
    }

    rebuiltDocuments += 1;
    const domain = inferDomainFromPath(entry.relativePath);
    let title = path.basename(entry.relativePath);
    let authority: SeedAuthorityKind | undefined;
    let version: string | undefined = packageVersion;
    let metadata: Record<string, unknown> | undefined;
    let rawSections: Array<{ heading: string; level: number; text: string; page?: number; startLine?: number; endLine?: number }> = [];

    if (kind === 'markdown') {
      const fm = splitFrontmatter(entry.bytes.toString('utf8'));
      metadata = Object.keys(fm.data).length ? fm.data : undefined;
      if (typeof fm.data.title === 'string') title = fm.data.title;
      if (fm.data.version !== undefined) version = String(fm.data.version);
      authority = normalizeAuthority(fm.data.authority ?? fm.data.status ?? fm.data.maturity, entry.relativePath, fm.body);
      const h1 = /^#\s+(.+)$/m.exec(fm.body)?.[1]?.trim();
      if (h1 && title === path.basename(entry.relativePath)) title = h1;
      rawSections = splitMarkdownSections(fm.body, title);
    } else if (kind === 'text') {
      const body = entry.bytes.toString('utf8');
      authority = normalizeAuthority(undefined, entry.relativePath, body);
      rawSections = [{ heading: title, level: 1, text: body, startLine: 1, endLine: body.split(/\r?\n/).length }];
    } else if (kind === 'manifest' || kind === 'yaml') {
      const raw = entry.bytes.toString('utf8');
      try {
        const parsed = parseYaml(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const rec = parsed as Record<string, unknown>;
          metadata = rec;
          if (typeof rec.package === 'string') packageName = rec.package;
          if (typeof rec.name === 'string' && !packageName) packageName = rec.name;
          if (rec.version !== undefined) {
            version = String(rec.version);
            if (kind === 'manifest') packageVersion = version;
          }
          if (typeof rec.title === 'string') title = rec.title;
        }
      } catch {
        diagnostics.push({
          severity: 'warning',
          code: 'yaml_parse_error',
          relativePath: entry.relativePath,
          message: `YAML parse error in ${entry.relativePath}; indexed raw text.`,
        });
      }
      rawSections = [{ heading: title, level: 1, text: raw, startLine: 1, endLine: raw.split(/\r?\n/).length }];
    } else if (kind === 'json') {
      const raw = entry.bytes.toString('utf8');
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const rec = parsed as Record<string, unknown>;
          metadata = rec;
          if (typeof rec.title === 'string') title = rec.title;
          authority = normalizeAuthority(rec.authority ?? rec.status, entry.relativePath);
          if (typeof rec.id === 'string' && typeof rec.label === 'string') {
            entities.push({
              id: rec.id,
              seedId: input.config.id,
              label: rec.label,
              aliases: asStringArray(rec.aliases),
              entityType: String(rec.type ?? rec.entityType ?? 'entity'),
              domain: String(rec.domain ?? domain),
              summary: String(rec.summary ?? rec.description ?? ''),
              authority,
              evidenceIds: asStringArray(rec.evidenceIds ?? rec.evidence_ids),
              metadata: rec,
            });
          }
        }
        rawSections = [{ heading: title, level: 1, text: JSON.stringify(parsed, null, 2), startLine: 1, endLine: raw.split(/\r?\n/).length }];
      } catch {
        diagnostics.push({
          severity: 'warning',
          code: 'json_parse_error',
          relativePath: entry.relativePath,
          message: `JSON parse error in ${entry.relativePath}`,
        });
        rawSections = [{ heading: title, level: 1, text: raw, startLine: 1, endLine: raw.split(/\r?\n/).length }];
      }
    } else if (kind === 'jsonl') {
      const parsed = parseJsonlStructured({
        seedId: input.config.id,
        relativePath: entry.relativePath,
        rawText: entry.bytes.toString('utf8'),
        entities,
        relationships,
        evidenceRecords,
        chronology,
        diagnostics,
      });
      rawSections = parsed.sections;
    } else if (kind === 'csv') {
      const lines = entry.bytes.toString('utf8').replace(/\r\n/g, '\n').split('\n').filter(Boolean);
      const header = lines[0] ?? '';
      for (let rowIdx = 1; rowIdx < lines.length; rowIdx += 15) {
        const slice = lines.slice(rowIdx, rowIdx + 15);
        rawSections.push({
          heading: `${title} (rows ${rowIdx}–${rowIdx + slice.length - 1})`,
          level: 2,
          text: `${header}\n${slice.join('\n')}`,
          startLine: rowIdx + 1,
          endLine: rowIdx + slice.length,
        });
      }
      if (!rawSections.length && header) {
        rawSections.push({ heading: title, level: 1, text: header, startLine: 1, endLine: 1 });
      }
    } else if (kind === 'pdf') {
      const extracted = await (input.extractPdfFn ? input.extractPdfFn(entry.bytes) : extractPdf(entry.bytes)).catch((error) => ({
        ok: false as const,
        message: error instanceof Error ? error.message : 'PDF extraction failed.',
      }));
      if ('ok' in extracted && extracted.ok === false) {
        diagnostics.push({ severity: 'warning', code: 'pdf_extract_failed', relativePath: entry.relativePath, message: extracted.message });
        continue;
      }
      const pages = (extracted as ExtractedDocument).text.split(/\n\f\n/);
      rawSections = pages
        .map((pageText, pageIdx) => ({
          heading: `${title} — page ${pageIdx + 1}`,
          level: 2,
          page: pageIdx + 1,
          text: pageText.trim(),
        }))
        .filter((item) => item.text.length > 0);
    } else if (kind === 'docx') {
      const extracted = await (input.extractDocxFn ? input.extractDocxFn(entry.bytes) : extractDocx(entry.bytes)).catch((error) => ({
        ok: false as const,
        message: error instanceof Error ? error.message : 'DOCX extraction failed.',
      }));
      if ('ok' in extracted && extracted.ok === false) {
        diagnostics.push({ severity: 'warning', code: 'docx_extract_failed', relativePath: entry.relativePath, message: extracted.message });
        continue;
      }
      rawSections = [{ heading: title, level: 1, text: (extracted as ExtractedDocument).text }];
    } else if (kind === 'code') {
      rawSections = splitCodeDeclarations(entry.bytes.toString('utf8'), title);
    }

    const doc: SeedDocument = {
      id: docId,
      seedId: input.config.id,
      relativePath: entry.relativePath,
      title,
      kind,
      domain,
      ...(version ? { version } : {}),
      contentHash: entry.contentHash,
      ...(authority ? { authority } : {}),
      sizeBytes: entry.sizeBytes,
      ...(metadata ? { metadata } : {}),
    };
    documents.push(doc);

    for (let sIdx = 0; sIdx < rawSections.length; sIdx += 1) {
      const sec = rawSections[sIdx]!;
      const sectionId = `sec:${docId}:${sIdx + 1}`;
      sections.push({
        id: sectionId,
        seedId: input.config.id,
        documentId: docId,
        relativePath: entry.relativePath,
        heading: sec.heading,
        level: sec.level,
        order: sIdx + 1,
        ...(sec.page ? { page: sec.page } : {}),
        text: sec.text,
      });

      const chunks = sec.text.length > MAX_PASSAGE_CHARS
        ? splitParagraphChunks(sec.text, sec.startLine ?? 1)
        : [{ text: sec.text, startLine: sec.startLine ?? 1, endLine: sec.endLine ?? 1 }];

      for (let cIdx = 0; cIdx < chunks.length; cIdx += 1) {
        const chunk = chunks[cIdx]!;
        const refs = extractInlineRefs(chunk.text);
        const passageHash = sha12(chunk.text);
        const passageId = `pas:${docId}:${sIdx + 1}:${cIdx + 1}:${passageHash.slice(0, 6)}`;
        passages.push({
          id: passageId,
          seedId: input.config.id,
          documentId: docId,
          sectionId,
          relativePath: entry.relativePath,
          domain,
          heading: sec.heading,
          text: chunk.text,
          ...(input.config.enablePassageContextHeaders
            ? { contextHeader: `[${domain} > ${title} > ${sec.heading}]` }
            : {}),
          ...(sec.page ? { page: sec.page } : {}),
          ...(sec.page ? {} : { startLine: chunk.startLine, endLine: chunk.endLine }),
          ...(authority ? { authority } : {}),
          ...(version ? { version } : {}),
          entityIds: refs.entityIds,
          evidenceIds: refs.evidenceIds,
          contentHash: passageHash,
          tokenEstimate: estimateTokens(chunk.text),
        });
      }
    }
  }

  checkAbort();
  input.onProgress?.({ phase: 'semantic', processed: passages.length, total: passages.length, detail: 'Building local semantic vectors' });

  // Build or incrementally merge semantic index.
  const canReuseAllVectors = Boolean(
    sameEmbedding
    && input.previousIndex
    && rebuiltDocuments === 0
    && passages.every((p) => prevVectorByPassage.has(p.id)),
  );

  const semantic = canReuseAllVectors && input.previousIndex
    ? input.previousIndex.semantic
    : buildSeedSemanticIndex(passages, embeddingCfg);

  const buildDurationMs = Date.now() - startedAt;
  const partial: Omit<SeedIndex, 'stats'> = {
    formatVersion: SEED_INDEX_FORMAT_VERSION,
    seedId: input.config.id,
    sourceType: input.config.sourceType,
    sourceHash: collected.sourceHash,
    ...(packageName ? { packageName } : {}),
    ...(packageVersion ? { packageVersion } : {}),
    indexedAt: new Date().toISOString(),
    documents,
    sections,
    passages,
    entities,
    relationships,
    evidenceRecords,
    chronology,
    diagnostics,
    semantic,
  };

  const approxBytes = Buffer.byteLength(JSON.stringify(partial), 'utf8');
  const index: SeedIndex = {
    ...partial,
    stats: {
      documentCount: documents.length,
      sectionCount: sections.length,
      passageCount: passages.length,
      entityCount: entities.length,
      relationshipCount: relationships.length,
      evidenceCount: evidenceRecords.length,
      chronologyCount: chronology.length,
      unsupportedCount,
      buildDurationMs,
      indexBytes: approxBytes,
    },
  };

  input.onProgress?.({ phase: 'done', processed: total, total, detail: 'Index ready' });
  return { index, reusedDocuments, rebuiltDocuments };
}
