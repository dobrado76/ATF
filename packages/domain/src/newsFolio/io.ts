import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText } from '../atomicWrite.js';
import { defaultFolioSources, defaultFolioTopics } from './defaults.js';
import {
  folioSlug,
  parseFolioArticle,
  parseFolioSource,
  parseFolioTopic,
  serializeFolioArticle,
  serializeFolioSource,
  serializeFolioTopic,
} from './document.js';
import type { FolioArticle, FolioSource, FolioTopic, FolioVault } from './types.js';

export function folioVaultRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'news-folio');
}

function readMarkdownFiles(dir: string): Array<{ filePath: string; markdown: string }> {
  if (!fs.existsSync(dir)) return [];
  const found: Array<{ filePath: string; markdown: string }> = [];
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.md') && entry.name.toLowerCase() !== 'readme.md') {
        found.push({ filePath: full, markdown: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(dir);
  return found;
}

export function readFolioVaultFromDir(root: string): FolioVault {
  const topics = readMarkdownFiles(path.join(root, 'topics'))
    .map((file) => parseFolioTopic(file.markdown, file.filePath))
    .filter((topic): topic is FolioTopic => Boolean(topic))
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
  const sources = readMarkdownFiles(path.join(root, 'sources'))
    .map((file) => parseFolioSource(file.markdown, file.filePath))
    .filter((source): source is FolioSource => Boolean(source))
    .sort((a, b) => a.name.localeCompare(b.name));
  const articles = readMarkdownFiles(path.join(root, 'articles'))
    .map((file) => parseFolioArticle(file.markdown, file.filePath))
    .filter((article): article is FolioArticle => Boolean(article))
    .sort((a, b) => b.relevanceScore - a.relevanceScore || b.publishedAt.localeCompare(a.publishedAt));
  return { topics, sources, articles };
}

export function readFolioVault(libraryRoot: string): FolioVault {
  return readFolioVaultFromDir(folioVaultRoot(libraryRoot));
}

function monthFolder(publishedAt: string): string {
  const date = publishedAt.slice(0, 7);
  return /^\d{4}-\d{2}$/.test(date) ? date : 'undated';
}

export function writeFolioTopic(libraryRoot: string, topic: FolioTopic): string {
  const file = topic.filePath && topic.filePath.startsWith(folioVaultRoot(libraryRoot))
    ? topic.filePath
    : path.join(folioVaultRoot(libraryRoot), 'topics', `${topic.slug || folioSlug(topic.name)}.md`);
  atomicWriteText(file, serializeFolioTopic(topic));
  return file;
}

export function writeFolioSource(libraryRoot: string, source: FolioSource): string {
  const file = source.filePath && source.filePath.startsWith(folioVaultRoot(libraryRoot))
    ? source.filePath
    : path.join(folioVaultRoot(libraryRoot), 'sources', `${folioSlug(source.id)}.md`);
  atomicWriteText(file, serializeFolioSource(source));
  return file;
}

export function writeFolioArticle(libraryRoot: string, article: FolioArticle): string {
  const file = article.filePath && article.filePath.startsWith(folioVaultRoot(libraryRoot))
    ? article.filePath
    : path.join(
      folioVaultRoot(libraryRoot),
      'articles',
      monthFolder(article.publishedAt),
      `${folioSlug(article.title)}-${article.id.slice(-6)}.md`,
    );
  atomicWriteText(file, serializeFolioArticle(article));
  return file;
}

export function removeFolioFile(libraryRoot: string, filePath: string | undefined): void {
  if (!filePath) return;
  const root = folioVaultRoot(libraryRoot);
  if (!filePath.startsWith(root)) return;
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

export function readRawFolioArticleMarkdown(
  libraryRoot: string,
  article: FolioArticle,
): { relativePath: string; markdown: string } {
  const root = folioVaultRoot(libraryRoot);
  if (article.filePath && article.filePath.startsWith(root) && fs.existsSync(article.filePath)) {
    return {
      relativePath: path.relative(libraryRoot, article.filePath).replace(/\\/g, '/'),
      markdown: fs.readFileSync(article.filePath, 'utf8'),
    };
  }
  const fallbackRel = path
    .join('workforce', 'news-folio', 'articles', monthFolder(article.publishedAt), `${folioSlug(article.title)}-${article.id.slice(-6)}.md`)
    .replace(/\\/g, '/');
  return {
    relativePath: fallbackRel,
    markdown: serializeFolioArticle(article),
  };
}

/** Seed starter topics & sources into an open library without overwriting existing ones. */
export function seedDefaultFolioVault(
  libraryRoot: string,
  now = new Date().toISOString(),
): { addedTopics: number; addedSources: number } {
  const current = readFolioVault(libraryRoot);
  const existingTopicIds = new Set(current.topics.map((t) => t.id));
  const existingSourceIds = new Set(current.sources.map((s) => s.id));
  let addedTopics = 0;
  let addedSources = 0;
  for (const topic of defaultFolioTopics(now)) {
    if (existingTopicIds.has(topic.id)) continue;
    writeFolioTopic(libraryRoot, topic);
    addedTopics += 1;
  }
  for (const source of defaultFolioSources(now)) {
    if (existingSourceIds.has(source.id)) continue;
    writeFolioSource(libraryRoot, source);
    addedSources += 1;
  }
  return { addedTopics, addedSources };
}

/** Import topics, sources, and articles from an external NewsFolio vault directory into this library. */
export function importFolioVaultDir(
  libraryRoot: string,
  externalVaultDir: string,
): { importedTopics: number; importedSources: number; importedArticles: number } {
  const resolved = path.resolve(externalVaultDir);
  const candidateRoot =
    fs.existsSync(path.join(resolved, 'topics')) || fs.existsSync(path.join(resolved, 'articles'))
      ? resolved
      : fs.existsSync(path.join(resolved, 'vault'))
        ? path.join(resolved, 'vault')
        : resolved;
  const incoming = readFolioVaultFromDir(candidateRoot);
  const current = readFolioVault(libraryRoot);
  const existingTopicIds = new Set(current.topics.map((t) => t.id));
  const existingSourceIds = new Set(current.sources.map((s) => s.id));
  const existingArticleIds = new Set(current.articles.map((a) => a.id));

  let importedTopics = 0;
  let importedSources = 0;
  let importedArticles = 0;

  for (const topic of incoming.topics) {
    if (existingTopicIds.has(topic.id)) continue;
    const { filePath: _ignored, ...rest } = topic;
    writeFolioTopic(libraryRoot, rest);
    importedTopics += 1;
  }
  for (const source of incoming.sources) {
    if (existingSourceIds.has(source.id)) continue;
    const { filePath: _ignored, ...rest } = source;
    writeFolioSource(libraryRoot, rest);
    importedSources += 1;
  }
  for (const article of incoming.articles) {
    if (existingArticleIds.has(article.id)) continue;
    const { filePath: _ignored, ...rest } = article;
    writeFolioArticle(libraryRoot, rest);
    importedArticles += 1;
  }

  return { importedTopics, importedSources, importedArticles };
}
