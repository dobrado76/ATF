import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MEANINGFULNESS_BLOG_ID, initLibrary, loadLibrary, meaningfulnessBlogRecord } from '@mmg/domain';
import { migrateBlogLibrary } from '../apps/desktop/src/main/journalLayout.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('blog library layout', () => {
  it('moves each blog to a slug file and its articles into that blog folder', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-blog-layout-'));
    tempDirs.push(root);
    initLibrary({ root, name: 'Layout' });
    const meaningfulness = meaningfulnessBlogRecord({ now: '2026-11-07T00:00:00.000Z' });
    delete meaningfulness.slug;
    const echoId = 'MMG-BLOG-01M6T0VBY88R13RKQ9KHPEBK9Q';
    const echo = {
      ...meaningfulnessBlogRecord({ now: '2026-11-07T00:00:00.000Z' }),
      id: echoId,
      title: 'The Stratum Echo',
      slug: undefined,
    };
    delete echo.slug;
    fs.mkdirSync(path.join(root, 'blogs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'blogs', `${MEANINGFULNESS_BLOG_ID}.json`), JSON.stringify(meaningfulness));
    fs.writeFileSync(path.join(root, 'blogs', `${echoId}.json`), JSON.stringify(echo));
    const articleId = 'MMG-JOURNAL-01M6AFRZWP0XH9PZG811G9QCFD';
    const article = {
      $schema: 'mmg://schemas/journal_article/1.0.0',
      schemaVersion: '1.0.0',
      id: articleId,
      entityType: 'journal_article',
      blogId: MEANINGFULNESS_BLOG_ID,
      title: 'Bring Your Own AI',
      editorialStatus: 'ready',
      article: { slug: 'pasd-bring-your-own-ai-keep-your-agency', title: 'Bring Your Own AI', markdown: 'Keep this byte-for-byte.' },
      identity: { slugLocked: true, publishedAtLocked: true },
      sync: { state: 'locally_modified' },
    };
    const articleJson = `${JSON.stringify(article, null, 2)}\n`;
    fs.mkdirSync(path.join(root, 'journal'), { recursive: true });
    const source = path.join(root, 'journal', `${articleId}.json`);
    fs.writeFileSync(source, articleJson);
    fs.writeFileSync(`${source}.bak.2026-11-01T05-46-20.584Z`, '{"backup":true}\n');

    expect(migrateBlogLibrary(root)).toBe(true);
    expect(fs.existsSync(path.join(root, 'blogs', 'meaningfulness-journal.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'blogs', 'the-stratum-echo.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'blogs', `${MEANINGFULNESS_BLOG_ID}.json`))).toBe(false);
    const moved = path.join(root, 'blogs', 'meaningfulness-journal', 'pasd-bring-your-own-ai-keep-your-agency.json');
    expect(fs.readFileSync(moved, 'utf8')).toBe(articleJson);
    expect(fs.readFileSync(`${moved}.bak.2026-11-01T05-46-20.584Z`, 'utf8')).toContain('backup');
    expect(fs.existsSync(path.join(root, 'journal'))).toBe(false);
    expect(fs.statSync(path.join(root, 'blogs', 'the-stratum-echo')).isDirectory()).toBe(true);

    const loaded = loadLibrary(root);
    expect(loaded.entities.get(MEANINGFULNESS_BLOG_ID)?.path).toContain(`${path.sep}meaningfulness-journal.json`);
    expect(loaded.entities.get(echoId)?.record).toMatchObject({ slug: 'the-stratum-echo' });
    expect(loaded.entities.get(articleId)?.path).toBe(moved);
    expect(migrateBlogLibrary(root)).toBe(false);
  });

  it('keeps a slug-named blog file when the old id file is still beside it', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-blog-layout-'));
    tempDirs.push(root);
    initLibrary({ root, name: 'Layout' });
    const record = meaningfulnessBlogRecord({ now: '2026-11-07T00:00:00.000Z' });
    const legacy = { ...record };
    delete legacy.slug;
    fs.mkdirSync(path.join(root, 'blogs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'blogs', 'meaningfulness-journal.json'), JSON.stringify(record));
    fs.writeFileSync(path.join(root, 'blogs', `${MEANINGFULNESS_BLOG_ID}.json`), JSON.stringify(legacy));

    expect(migrateBlogLibrary(root)).toBe(true);
    const names = fs.readdirSync(path.join(root, 'blogs')).filter((name) => name.endsWith('.json'));
    expect(names).toEqual(['meaningfulness-journal.json']);
    const saved = JSON.parse(fs.readFileSync(path.join(root, 'blogs', 'meaningfulness-journal.json'), 'utf8')) as { slug?: string };
    expect(saved.slug).toBe('meaningfulness-journal');
  });
});
