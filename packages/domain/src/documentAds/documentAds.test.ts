import { describe, expect, it } from 'vitest';
import { emptyDocumentAdsStore, listEligibleDocumentFiles, resolveCategoryPolicy } from './eligibility.js';
import { mergeMfeMetaProjection, stripMccOwnedMfeKeys } from './mfeMeta.js';
import { buildMfeMetadataPack } from './mfePack.js';
import { buildDocumentAdsProjection } from './project.js';
import type { DocumentsCatalogue } from './catalogueTypes.js';

const catalogue: DocumentsCatalogue = {
  schemaVersion: '2.0.0',
  categories: [
    {
      id: 'cat_docs',
      title: 'Research',
      rootFolder: 'F:\\lib\\docs',
      entries: [
        { id: 'doc_a', kind: 'file', relativePath: 'paper.md', title: 'Paper' },
        { id: 'doc_b', kind: 'file', relativePath: 'missing.md', missing: true },
        { id: 'folder_1', kind: 'folder', relativePath: 'notes' },
      ],
    },
    {
      id: 'cat_off',
      title: 'Off',
      rootFolder: 'F:\\lib\\off',
      entries: [{ id: 'doc_c', kind: 'file', relativePath: 'x.txt' }],
    },
  ],
};

describe('document ADS eligibility', () => {
  it('includes only non-missing file entries in enabled categories', () => {
    const store = emptyDocumentAdsStore('lib_1');
    store.categoryPolicies.push({
      categoryId: 'cat_off',
      enabled: false,
      writeMfeMeta: true,
      includeSummary: true,
      includeKeywords: true,
    });
    const eligible = listEligibleDocumentFiles({
      libraryId: 'lib_1',
      catalogue,
      store,
      resolveAbsolutePath: (root, rel) => `${root}\\${rel.replace(/\//g, '\\')}`,
    });
    expect(eligible.map((e) => e.documentId)).toEqual(['doc_a']);
    expect(eligible[0]?.absolutePath).toBe('F:\\lib\\docs\\paper.md');
  });

  it('rejects unsafe path resolution', () => {
    const store = emptyDocumentAdsStore('lib_1');
    const eligible = listEligibleDocumentFiles({
      libraryId: 'lib_1',
      catalogue,
      store,
      resolveAbsolutePath: () => null,
    });
    expect(eligible).toEqual([]);
  });
});

describe('mfe_meta merge', () => {
  it('preserves unrelated keys and updates only MCC keys', () => {
    const existing = JSON.stringify({
      format: 'MyFileExplorer.UserMetadata',
      version: 1,
      updatedAt: '2020-01-01T00:00:00.000Z',
      values: {
        review_state: 'awaiting_review',
        mcc_title: 'Old',
      },
    });
    const merged = mergeMfeMetaProjection({
      existingText: existing,
      mccValues: { mcc_title: 'Paper', mcc_status: 'draft' },
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(merged.document.values.review_state).toBe('awaiting_review');
    expect(merged.document.values.mcc_title).toBe('Paper');
    expect(merged.document.values.mcc_status).toBe('draft');
  });

  it('reports conflict on malformed JSON', () => {
    const merged = mergeMfeMetaProjection({
      existingText: '{not-json',
      mccValues: { mcc_title: 'X' },
    });
    expect(merged.ok).toBe(false);
  });

  it('strips only MCC-owned keys on cleanup', () => {
    const existing = JSON.stringify({
      format: 'MyFileExplorer.UserMetadata',
      version: 1,
      updatedAt: '2020-01-01T00:00:00.000Z',
      values: { mcc_title: 'X', note: 'keep' },
    });
    const stripped = stripMccOwnedMfeKeys(existing);
    expect(stripped.ok).toBe(true);
    if (!stripped.ok) return;
    expect(stripped.document.values).toEqual({ note: 'keep' });
  });
});

describe('mcc_document projection', () => {
  it('builds fingerprint-stable payloads and scalar mfe fields', () => {
    const store = emptyDocumentAdsStore('lib_1');
    const policy = resolveCategoryPolicy(store, 'cat_docs');
    const a = buildDocumentAdsProjection({
      file: {
        documentId: 'doc_a',
        libraryId: 'lib_1',
        absolutePath: 'F:\\lib\\docs\\paper.md',
        relativePath: 'paper.md',
        categoryIds: ['cat_docs'],
        categories: [{ id: 'cat_docs', title: 'Research' }],
        title: 'Paper',
      },
      policy,
      enrichment: {
        summary: 'Abstract',
        keywords: ['ntfs', 'ads'],
        lifecycleStatus: 'draft',
      },
      projectedAt: '2026-01-01T00:00:00.000Z',
    });
    const b = buildDocumentAdsProjection({
      file: {
        documentId: 'doc_a',
        libraryId: 'lib_1',
        absolutePath: 'F:\\lib\\docs\\paper.md',
        relativePath: 'paper.md',
        categoryIds: ['cat_docs'],
        categories: [{ id: 'cat_docs', title: 'Research' }],
        title: 'Paper',
      },
      policy,
      enrichment: {
        summary: 'Abstract',
        keywords: ['ntfs', 'ads'],
        lifecycleStatus: 'draft',
      },
      projectedAt: '2026-02-01T00:00:00.000Z',
    });
    expect(a.mccDocument.projectionFingerprint).toBe(b.mccDocument.projectionFingerprint);
    expect(a.mfeValues.mcc_keywords).toBe('ntfs, ads');
    expect(a.mccDocument.format).toBe('MCC.DocumentMetadata');
  });
});

describe('MFE metadata pack', () => {
  it('exports MCC Documents set without bindings', () => {
    const pack = buildMfeMetadataPack('2026-01-01T00:00:00.000Z');
    expect(pack.bindings).toEqual([]);
    expect(pack.sets[0]?.id).toBe('mcc_documents_set');
    expect(pack.sets[0]?.fields.some((f) => f.key === 'mcc_title')).toBe(true);
  });
});
