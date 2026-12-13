import { describe, expect, it } from 'vitest';
import { applyVerificationToCoverage } from '../coverage.js';
import type { LinkVerificationResult } from './linkVerification.js';
import { buildScientificPaperPlatformRows } from './platformStatus.js';

function verification(partial: Partial<LinkVerificationResult>): LinkVerificationResult {
  return {
    publicationId: 'PUB-ZENODO',
    platform: 'zenodo',
    url: 'https://zenodo.org/records/23681034',
    live: true,
    httpStatus: 200,
    hostMatchesPlatform: true,
    articleMatch: 'match',
    matchEvidence: [],
    checkedAt: '2026-11-01T00:00:00.000Z',
    ...partial,
  };
}

describe('scientific platform checklist status', () => {
  const coverage = [
    {
      assetId: 'A1',
      kind: 'publication' as const,
      expectation: 'zenodo',
      state: 'planned' as const,
      relatedIds: ['PUB-ZENODO'],
    },
  ];
  const publications = [
    {
      id: 'PUB-ZENODO',
      platform: 'zenodo',
      url: 'https://zenodo.org/records/23681034',
      status: 'draft',
    },
  ];

  it('keeps a draft listing planned until the link is confirmed', () => {
    const rows = buildScientificPaperPlatformRows({ assetId: 'A1', publications, coverage });
    expect(rows.find((row) => row.platform === 'zenodo')?.coverageState).toBe('planned');
  });

  it('marks a live matching link satisfied', () => {
    const rows = buildScientificPaperPlatformRows({
      assetId: 'A1',
      publications,
      coverage,
      verifications: { 'PUB-ZENODO': verification({}) },
    });
    expect(rows.find((row) => row.platform === 'zenodo')?.coverageState).toBe('satisfied');
  });

  it('leaves a live mismatch planned', () => {
    const rows = buildScientificPaperPlatformRows({
      assetId: 'A1',
      publications,
      coverage,
      verifications: { 'PUB-ZENODO': verification({ articleMatch: 'mismatch' }) },
    });
    expect(rows.find((row) => row.platform === 'zenodo')?.coverageState).toBe('planned');
  });
});

describe('coverage table after verification', () => {
  it('marks a planned Zenodo row satisfied and records the match', () => {
    const [row] = applyVerificationToCoverage(
      [
        {
          assetId: 'A1',
          kind: 'publication',
          expectation: 'zenodo',
          state: 'planned',
          relatedIds: ['PUB-ZENODO'],
        },
      ],
      { 'PUB-ZENODO': verification({}) },
    );
    expect(row?.state).toBe('satisfied');
    expect(row?.evidence).toBe('Publication PUB-ZENODO verified live 200 · match');
  });

  it('keeps a published row’s existing evidence', () => {
    const [row] = applyVerificationToCoverage(
      [
        {
          assetId: 'A1',
          kind: 'publication',
          expectation: 'orcid',
          state: 'satisfied',
          evidence: 'Publication PUB-ORCID status=published',
          relatedIds: ['PUB-ORCID'],
        },
      ],
      { 'PUB-ORCID': verification({ publicationId: 'PUB-ORCID', platform: 'orcid' }) },
    );
    expect(row?.evidence).toBe('Publication PUB-ORCID status=published');
  });
});
