import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../../initLibrary.js';
import { bundledCatalogueRoot, loadBundledCatalogue, resolvePersonalityRegistry } from '../../personalities/index.js';
import { PRESET_CATALOGUE } from './catalogue.js';
import { buildExampleReview, exampleIntegrity, listExampleSummaries, REVIEW_BOARD_EXAMPLES } from './examples.js';
import { resolveHats, resolvePresets } from './hats.js';
import { emptyReviewBoardStore } from './store.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('built-in Review Board resources', () => {
  it('ships presets covering the self-illustrating panels', () => {
    const ids = new Set(PRESET_CATALOGUE.map((item) => item.id));
    for (const needed of [
      'general-audience',
      'ya-fantasy-readers',
      'adult-fantasy-mystery',
      'science-fiction-readers',
      'literary-fiction-readers',
      'academic-paper-readers',
      'general-philosophy-audience',
      'technical-writing',
      'technical-blog-readers',
      'linkedin-audience',
      'instagram-audience',
      'newsletter-subscribers',
      'marketing-copy',
      'first-time-visitors',
      'product-documentation',
      'customer-communication',
    ]) {
      expect(ids.has(needed), needed).toBe(true);
    }
  });

  it('example panels only reference built-in hats', () => {
    expect(exampleIntegrity()).toEqual([]);
    expect(REVIEW_BOARD_EXAMPLES.length).toBeGreaterThanOrEqual(8);
  });

  it('builds a demonstration review without a model', async () => {
    const review = await buildExampleReview('ex-fantasy-bells');
    expect(review?.fixture).toBe(true);
    expect(review?.report?.executiveSummary).toMatch(/Demonstration|offline mock/i);
    expect(review?.runs.every((run) => run.engine === 'mock')).toBe(true);
    expect(review?.report?.findings.length).toBeGreaterThan(0);
  });

  it('is available without library-local personality copies', () => {
    const bundled = loadBundledCatalogue();
    expect(bundled.personalities.length).toBeGreaterThanOrEqual(150);
    const hats = resolveHats(emptyReviewBoardStore('2026-01-01T00:00:00.000Z'));
    expect(hats.length).toBeGreaterThan(20);
    expect(listExampleSummaries().length).toBe(REVIEW_BOARD_EXAMPLES.length);
  });

  it('empty new library inherits the catalogue by reference', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-rb-empty-'));
    temps.push(root);
    initLibrary({ root, name: 'Empty Review Board library', timeZone: 'UTC' });
    expect(fs.existsSync(path.join(root, 'workforce', 'personalities'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'workforce', 'review-board'))).toBe(false);
    expect(resolvePersonalityRegistry(root).length).toBeGreaterThanOrEqual(150);
    const store = emptyReviewBoardStore('2026-01-01T00:00:00.000Z');
    expect(resolveHats(store).length).toBeGreaterThan(20);
    expect(resolvePresets(store).length).toBe(PRESET_CATALOGUE.length);
    expect(fs.existsSync(path.join(bundledCatalogueRoot(), 'index.json'))).toBe(true);
  });
});
