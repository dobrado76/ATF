import fs from 'node:fs';
import path from 'node:path';
import { articleBlogId, atomicWriteJson, libraryFileSlug, parseBlogRecord, uniqueStableSlug, type BlogRecord } from '@mmg/domain';

/**
 * Move flat `journal/MMG-JOURNAL-….json` articles under `blogs/{slug}/`
 * and rename `blogs/MMG-BLOG-….json` to `blogs/{slug}.json`.
 * Article bytes are renamed, not rewritten. Returns true when a file moved.
 */
export function migrateBlogLibrary(root: string): boolean {
  const blogsDir = path.join(root, 'blogs');
  const journalDir = path.join(root, 'journal');
  if (!fs.existsSync(blogsDir) && !fs.existsSync(journalDir)) return false;
  fs.mkdirSync(blogsDir, { recursive: true });

  let moved = false;
  const blogs = planBlogs(blogsDir);
  const slugById = new Map(blogs.map((blog) => [blog.record.id, blog.slug]));
  for (const blog of blogs) {
    const target = path.join(blogsDir, `${blog.slug}.json`);
    fs.mkdirSync(path.join(blogsDir, blog.slug), { recursive: true });
    const sameFile = path.resolve(blog.file) === path.resolve(target);
    if (!(sameFile && blog.record.slug === blog.slug)) {
      const next: BlogRecord = { ...blog.record, slug: blog.slug };
      const written = atomicWriteJson({ absolutePath: target, record: next as unknown as Record<string, unknown>, backup: false });
      if (!written.ok) continue;
      if (!sameFile) {
        moveSidecars(blog.file, target);
        fs.rmSync(blog.file, { force: true });
      }
      moved = true;
    }
    for (const extra of blog.duplicates) {
      if (path.resolve(extra) === path.resolve(target)) continue;
      moveSidecars(extra, target);
      fs.rmSync(extra, { force: true });
      moved = true;
    }
  }

  for (const file of articleSources(journalDir, blogsDir)) {
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    let parsed: { id?: string; entityType?: string; blogId?: string; article?: { slug?: string } };
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      continue;
    }
    if (parsed.entityType !== 'journal_article' || typeof parsed.id !== 'string') continue;
    const blogSlug = slugById.get(articleBlogId(parsed)) ?? libraryFileSlug(articleBlogId(parsed), 'blog');
    const dir = path.join(blogsDir, blogSlug);
    fs.mkdirSync(dir, { recursive: true });
    const used = takenSlugs(dir);
    if (path.resolve(path.dirname(file)) === path.resolve(dir)) used.delete(path.basename(file, '.json'));
    const articleSlug = uniqueStableSlug(parsed.article?.slug || parsed.id, parsed.id, used);
    const target = path.join(dir, `${articleSlug}.json`);
    if (path.resolve(file) === path.resolve(target)) continue;
    if (fs.existsSync(target)) continue;
    moveSidecars(file, target);
    fs.renameSync(file, target);
    moved = true;
  }

  removeIfEmpty(journalDir);
  return moved;
}

function planBlogs(blogsDir: string): Array<{ file: string; record: BlogRecord; slug: string; duplicates: string[] }> {
  if (!fs.existsSync(blogsDir)) return [];
  const byId = new Map<string, { file: string; record: BlogRecord; duplicates: string[] }>();
  for (const name of fs.readdirSync(blogsDir)) {
    const file = path.join(blogsDir, name);
    if (!name.endsWith('.json') || name.startsWith('.') || !fs.statSync(file).isFile()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    const record = parseBlogRecord(parsed);
    if (!record) continue;
    const existing = byId.get(record.id);
    if (!existing) {
      byId.set(record.id, { file, record, duplicates: [] });
      continue;
    }
    const winner = fileRank(file, record) <= fileRank(existing.file, existing.record)
      ? { file, record }
      : { file: existing.file, record: existing.record };
    const loser = winner.file === file ? existing.file : file;
    byId.set(record.id, { ...winner, duplicates: [...existing.duplicates, loser] });
  }
  const used = new Set<string>();
  return [...byId.values()]
    .sort((a, b) => fileRank(a.file, a.record) - fileRank(b.file, b.record) || a.file.localeCompare(b.file))
    .map((blog) => ({
      ...blog,
      slug: uniqueStableSlug(blog.record.slug || blog.record.title, blog.record.id, used),
    }));
}

/** Prefer a file that is already `{slug}.json`, so a half-finished move does not invent a second name. */
function fileRank(file: string, record: BlogRecord): number {
  const wanted = libraryFileSlug(record.slug || record.title, 'blog');
  return path.basename(file, '.json') === wanted ? 0 : 1;
}

function articleSources(journalDir: string, blogsDir: string): string[] {
  const files: string[] = [];
  if (fs.existsSync(journalDir)) {
    for (const name of fs.readdirSync(journalDir)) {
      const file = path.join(journalDir, name);
      if (name.endsWith('.json') && !name.startsWith('.') && fs.statSync(file).isFile()) files.push(file);
    }
  }
  if (fs.existsSync(blogsDir)) {
    for (const name of fs.readdirSync(blogsDir)) {
      const dir = path.join(blogsDir, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const fileName of fs.readdirSync(dir)) {
        if (/^MMG-JOURNAL-[0-9A-HJKMNP-TV-Z]{26}\.json$/i.test(fileName)) files.push(path.join(dir, fileName));
      }
    }
  }
  return files;
}

function takenSlugs(dir: string): Set<string> {
  const used = new Set<string>();
  if (!fs.existsSync(dir)) return used;
  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith('.json') && !name.startsWith('.') && !name.includes('.bak.')) used.add(name.slice(0, -'.json'.length));
  }
  return used;
}

function moveSidecars(fromJson: string, toJson: string): void {
  const dir = path.dirname(fromJson);
  const base = path.basename(fromJson);
  if (!fs.existsSync(dir)) return;
  fs.mkdirSync(path.dirname(toJson), { recursive: true });
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith(`${base}.`)) continue;
    const dest = path.join(path.dirname(toJson), `${path.basename(toJson)}${name.slice(base.length)}`);
    if (fs.existsSync(dest)) continue;
    fs.renameSync(path.join(dir, name), dest);
  }
}

function removeIfEmpty(dir: string): void {
  if (!fs.existsSync(dir)) return;
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}
