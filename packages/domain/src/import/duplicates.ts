import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GeneratedIndex } from '../indexBuilder.js';
import type { DuplicateMatch } from './session.js';

export type ExistingIdentity = {
  id: string;
  entityType: string;
  title?: string;
  path: string;
  url?: string;
  doi?: string;
  hash?: string;
};

export function identitiesFromIndex(
  index: GeneratedIndex,
  libraryRoot: string,
): ExistingIdentity[] {
  return index.entities.map((e) => {
    const absolute = path.join(libraryRoot, e.path);
    let url: string | undefined;
    let doi: string | undefined;
    let hash: string | undefined;
    let title = e.title;
    if (fs.existsSync(absolute)) {
      try {
        const record = JSON.parse(fs.readFileSync(absolute, 'utf8')) as Record<string, unknown>;
        if (typeof record.title === 'string') title = record.title;
        if (typeof record.url === 'string') url = record.url;
        if (typeof record.doi === 'string') doi = record.doi;
        const remote = record.remote as { url?: string } | undefined;
        if (!url && remote?.url) url = remote.url;
        const location = record.location as { url?: string; relativePath?: string } | undefined;
        if (!url && location?.url) url = location.url;
        hash = crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex');
      } catch {
        // ignore unreadable
      }
    }
    return {
      id: e.id,
      entityType: e.entityType,
      title,
      path: e.path,
      url,
      doi,
      hash,
    };
  });
}

export function findDuplicates(input: {
  id?: string;
  title?: string;
  url?: string;
  doi?: string;
  sourcePath?: string;
  contentHash?: string;
  existing: ExistingIdentity[];
}): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const titleNorm = normaliseTitle(input.title);

  for (const row of input.existing) {
    if (input.id && row.id === input.id) {
      matches.push({
        entityId: row.id,
        entityType: row.entityType,
        title: row.title,
        signal: 'id',
        confidence: 'high',
        evidence: `Exact ID match ${row.id}`,
      });
    }
    if (input.url && row.url && normaliseUrl(input.url) === normaliseUrl(row.url)) {
      matches.push({
        entityId: row.id,
        entityType: row.entityType,
        title: row.title,
        signal: 'url',
        confidence: 'high',
        evidence: `Exact URL match ${row.url}`,
      });
    }
    if (input.doi && row.doi && normaliseDoi(input.doi) === normaliseDoi(row.doi)) {
      matches.push({
        entityId: row.id,
        entityType: row.entityType,
        title: row.title,
        signal: 'doi',
        confidence: 'high',
        evidence: `Exact DOI match ${row.doi}`,
      });
    }
    if (
      input.sourcePath &&
      (row.path === input.sourcePath.replaceAll('\\', '/') ||
        row.path.endsWith(input.sourcePath.replaceAll('\\', '/')))
    ) {
      matches.push({
        entityId: row.id,
        entityType: row.entityType,
        title: row.title,
        signal: 'path',
        confidence: 'medium',
        evidence: `Path overlap ${row.path}`,
      });
    }
    if (input.contentHash && row.hash && input.contentHash === row.hash) {
      matches.push({
        entityId: row.id,
        entityType: row.entityType,
        title: row.title,
        signal: 'hash',
        confidence: 'high',
        evidence: `Content hash match`,
      });
    }
    if (titleNorm && normaliseTitle(row.title) === titleNorm && row.entityType !== 'library') {
      matches.push({
        entityId: row.id,
        entityType: row.entityType,
        title: row.title,
        signal: 'title',
        confidence: 'medium',
        evidence: `Title match "${row.title}"`,
      });
    }
  }

  // Deduplicate by entityId+signal
  const seen = new Set<string>();
  return matches.filter((m) => {
    const key = `${m.entityId}:${m.signal}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normaliseTitle(title?: string): string | undefined {
  if (!title) return undefined;
  return title.trim().toLowerCase().replaceAll(/\s+/g, ' ');
}

function normaliseUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/$/, '');
}

function normaliseDoi(doi: string): string {
  return doi.trim().toLowerCase().replace(/^https?:\/\/doi\.org\//, '');
}
