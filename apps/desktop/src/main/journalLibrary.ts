import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, incrementalRebuild, libraryFileSlug } from '@mmg/domain';
import { libraryService } from './libraryService.js';

export interface JournalLibraryPort {
  root(): string | null;
  list(): Array<{ record: Record<string, unknown>; revision: string; absolutePath: string }>;
  read(id: string): { record: Record<string, unknown>; revision: string; absolutePath: string } | null;
  write(
    absolutePath: string,
    record: Record<string, unknown>,
    expectedRevision?: string,
    previousPath?: string,
  ): { ok: true; revision: string } | { ok: false; message: string };
  listBlogs?(): Array<{ record: Record<string, unknown>; revision: string; absolutePath: string }>;
  writeBlog?(
    record: Record<string, unknown>,
  ): { ok: true; revision: string } | { ok: false; message: string };
  deleteBlog?(id: string): { ok: true } | { ok: false; message: string };
  remove?(id: string): { ok: true } | { ok: false; message: string };
}

export function createDesktopLibraryPort(): JournalLibraryPort {
  return {
    root: () => libraryService.getRoot(),
    list: () =>
      libraryService.query({ entityType: 'journal_article' }).flatMap((summary) => {
        const detail = libraryService.get(summary.id);
        return detail ? [{ record: detail.record, revision: detail.revision, absolutePath: detail.absolutePath }] : [];
      }),
    read: (id) => {
      const detail = libraryService.get(id);
      if (!detail || detail.summary.entityType !== 'journal_article') return null;
      return { record: detail.record, revision: detail.revision, absolutePath: detail.absolutePath };
    },
    write: (absolutePath, record, expectedRevision, previousPath) => writeCanonical(absolutePath, record, expectedRevision, previousPath),
    listBlogs: () =>
      libraryService.query({ entityType: 'blog' }).flatMap((summary) => {
        const detail = libraryService.get(summary.id);
        return detail ? [{ record: detail.record, revision: detail.revision, absolutePath: detail.absolutePath }] : [];
      }),
    writeBlog: (record) => {
      const root = libraryService.getRoot();
      if (!root) return { ok: false, message: 'Open a library first.' };
      const id = typeof record.id === 'string' ? record.id : '';
      if (!id) return { ok: false, message: 'Blog id is missing.' };
      const slug = libraryFileSlug(
        typeof record.slug === 'string' && record.slug ? record.slug : typeof record.title === 'string' ? record.title : id,
        'blog',
      );
      const target = path.join(root, 'blogs', `${slug}.json`);
      const existing = libraryService.get(id);
      const previous = existing && path.resolve(existing.absolutePath) !== path.resolve(target) ? existing.absolutePath : undefined;
      return writeCanonical(target, { ...record, slug }, undefined, previous);
    },
    remove: (id) => {
      const result = libraryService.remove(id, 'delete');
      return result.ok ? { ok: true } : { ok: false, message: result.message ?? 'The article could not be removed.' };
    },
    deleteBlog: (id) => {
      const root = libraryService.getRoot();
      const existing = libraryService.get(id);
      const slug = existing
        ? libraryFileSlug(
          typeof existing.record.slug === 'string' && existing.record.slug
            ? existing.record.slug
            : typeof existing.record.title === 'string'
              ? existing.record.title
              : id,
          'blog',
        )
        : '';
      try {
        const result = libraryService.remove(id, 'delete');
        if (result.ok && root && slug) removeEmptyDir(path.join(root, 'blogs', slug));
        return result.ok ? { ok: true } : { ok: false, message: result.message ?? 'The blog could not be removed.' };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'The blog could not be removed.' };
      }
    },
  };
}

function writeCanonical(
  absolutePath: string,
  record: Record<string, unknown>,
  expectedRevision?: string,
  previousPath?: string,
): { ok: true; revision: string } | { ok: false; message: string } {
  const root = libraryService.getRoot();
  if (!root) return { ok: false, message: 'Open a library first.' };
  const result = atomicWriteJson({ absolutePath, record, expectedRevision, backup: true });
  if (!result.ok) {
    return {
      ok: false,
      message: result.findings?.map((finding) => finding.message).join('; ') || result.message,
    };
  }
  const moved = previousPath && path.resolve(previousPath) !== path.resolve(absolutePath);
  if (moved && previousPath && fs.existsSync(previousPath)) {
    moveSidecars(previousPath, absolutePath);
    fs.rmSync(previousPath, { force: true });
  }
  incrementalRebuild(root, moved && previousPath ? [previousPath, absolutePath] : [absolutePath]);
  return { ok: true, revision: result.revision };
}

function removeEmptyDir(dir: string): void {
  if (!fs.existsSync(dir)) return;
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

function moveSidecars(fromJson: string, toJson: string): void {
  const dir = path.dirname(fromJson);
  const base = path.basename(fromJson);
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith(`${base}.`)) continue;
    const dest = path.join(path.dirname(toJson), `${path.basename(toJson)}${name.slice(base.length)}`);
    if (!fs.existsSync(dest)) fs.renameSync(path.join(dir, name), dest);
  }
}

export function journalArticlePath(root: string, blogSlug: string, articleSlug: string): string {
  return path.join(root, 'blogs', libraryFileSlug(blogSlug, 'blog'), `${libraryFileSlug(articleSlug, 'article')}.json`);
}
