import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createJournalRecord, validateArticle } from '@mmg/domain';

const root = path.resolve(import.meta.dirname, '..');

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(absolute);
    // Product renderer only — Vitest helpers under renderer/ may import node:fs to read sources.
    if (/\.test\.(?:ts|tsx)$/.test(entry.name)) return [];
    return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
  });
}

describe('journal security boundaries', () => {
  it('keeps R2 credentials and the AWS SDK out of the renderer and article records', () => {
    const rendererRoot = path.join(root, 'apps/desktop/src/renderer');
    for (const file of sourceFiles(rendererRoot)) {
      const contents = fs.readFileSync(file, 'utf8');
      expect(contents, path.relative(root, file)).not.toMatch(/secretAccessKeyEnc|accessKeyIdEnc|@aws-sdk|from\s+['"]node:/);
    }
    const record = createJournalRecord({
      title: 'Boundary',
      article: validateArticle({
        postId: '33333333-3333-4333-8333-333333333333',
        slug: 'boundary',
        title: 'Boundary',
        publishedAt: '2024-01-01T00:00:00+11:00',
        description: '',
        markdown: 'text',
        migrated: false,
        categories: [],
        tags: [],
        featuredImage: '',
        coverAlt: '',
        imageSources: [],
      }),
    });
    expect(JSON.stringify(record)).not.toMatch(/secretAccessKey|accessKeyId|apiKey/);
  });
});
