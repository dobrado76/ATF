import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary, MARKETING_VARIANTS_TASK_VERSION } from '@mmg/domain';
import type {
  MarketingStrategyDraft,
  MarketingVariantDraft,
  MarketingVariantsPayload,
} from '@mmg/domain';
import { libraryService } from '../apps/desktop/src/main/libraryService.js';
import {
  applyGenericIntegrationProposal,
  applyMarketingPromotionDraft,
  applyMarketingStrategyDraft,
} from '../apps/desktop/src/main/proposalApply.js';

const tempDirs: string[] = [];
const ipId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const assetId = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const campaignId = 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';

afterEach(() => {
  libraryService.close();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function setupLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-marketing-apply-'));
  tempDirs.push(root);
  initLibrary({ root, name: 'Marketing proposal apply test' });
  expect(libraryService.open(root).ok).toBe(true);
  expect(
    libraryService.create({
      entityType: 'ip',
      record: { id: ipId, title: 'Test IP', slug: 'test-ip', status: 'active' },
    }).ok,
  ).toBe(true);
  expect(
    libraryService.create({
      entityType: 'asset',
      ipSlug: 'test-ip',
      record: {
        id: assetId,
        title: 'Grounding Asset',
        slug: 'grounding-asset',
        assetType: 'article',
        status: 'published',
        ipId,
      },
    }).ok,
  ).toBe(true);
  expect(
    libraryService.create({
      entityType: 'campaign',
      ipSlug: 'test-ip',
      record: {
        id: campaignId,
        title: 'Grounded Campaign',
        slug: 'grounded-campaign',
        status: 'active',
        ipId,
        assetIds: [assetId],
        channels: ['linkedin'],
      },
    }).ok,
  ).toBe(true);
}

const strategy: MarketingStrategyDraft = {
  objective: 'Reach readers who benefit from the selected work.',
  audience: 'Interested readers',
  keyMessage: 'A grounded message',
  callToAction: 'Read the work',
  rationale: 'Based on selected source material.',
  status: 'pending',
};

const variant: MarketingVariantDraft = {
  id: 'variant-1',
  angleId: 'angle-1',
  channel: 'linkedin',
  title: 'A grounded draft',
  body: 'Draft copy requiring human editorial review.',
  callToAction: 'Read more',
  targetUrl: 'https://example.com/read',
  claims: [
    {
      text: 'A creative framing.',
      grounding: 'creative',
      sourceRefs: [],
    },
  ],
  status: 'accepted',
};

const payload: MarketingVariantsPayload = {
  taskVersion: MARKETING_VARIANTS_TASK_VERSION,
  campaignId,
  assetId,
  sourceRecordIds: [campaignId, assetId],
  documentRefs: [{ categoryId: 'research', entryId: 'source' }],
  brandGuidanceRefs: [],
  strategy,
  angles: [{ id: 'angle-1', title: 'Angle', rationale: 'Why', claims: [] }],
  variants: [variant],
};

describe('marketing proposal apply boundaries', () => {
  it('creates only a draft Promotion with non-secret provenance', () => {
    setupLibrary();
    const result = applyMarketingPromotionDraft({
      proposalId: 'MMG-PROP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      provider: 'mock',
      model: 'mock-1.0',
      payload,
      variant,
    });

    expect(result.ok).toBe(true);
    const created = libraryService.get(result.created![0]!)!;
    expect(created.record).toMatchObject({
      campaignId,
      assetId,
      channel: 'linkedin',
      status: 'planned',
      approvalState: 'draft',
      provenance: {
        sourceKind: 'ai',
        provider: 'mock',
        model: 'mock-1.0',
        taskVersion: MARKETING_VARIANTS_TASK_VERSION,
        sourceRecordIds: [campaignId, assetId],
      },
      selectedAngle: {
        id: 'angle-1',
        title: 'Angle',
        rationale: 'Why',
      },
      claimLineage: [
        {
          text: 'A creative framing.',
          grounding: 'creative',
          sourceRefs: [],
        },
      ],
    });
    expect(created.record).not.toHaveProperty('scheduledAt');
    expect(created.record).not.toHaveProperty('transport');
    expect(created.record).not.toHaveProperty('destinationKey');
  });

  it('applies strategy separately without approving or publishing anything', () => {
    setupLibrary();
    const result = applyMarketingStrategyDraft({ campaignId, strategy });
    expect(result.ok).toBe(true);
    expect(libraryService.get(campaignId)?.record).toMatchObject({
      objective: strategy.objective,
      audience: strategy.audience,
      keyMessage: strategy.keyMessage,
      callToAction: strategy.callToAction,
      status: 'active',
    });
    expect(libraryService.query({ entityType: 'promotion' })).toHaveLength(0);
  });

  it('keeps Coverage Campaign proposals pending-review and campaign-only', () => {
    setupLibrary();
    const result = applyGenericIntegrationProposal({
      proposalId: 'coverage-proposal',
      integrationId: 'coverage',
      title: 'Coverage follow-up',
      kind: 'campaign',
      payload: {
        ipId,
        assetIds: [assetId],
        channels: ['linkedin'],
        objective: 'Close the identified coverage gap.',
      },
      acceptedAt: '2026-09-16T02:00:00.000Z',
    });

    expect(result.ok).toBe(true);
    expect(libraryService.query({ entityType: 'promotion' })).toHaveLength(0);
    const created = libraryService.get(result.created![0]!)!;
    expect(created.summary.entityType).toBe('campaign');
    expect(created.record).toMatchObject({
      status: 'planned',
      approvalState: 'pending_review',
      ipId,
      assetIds: [assetId],
    });
    expect(created.record).not.toHaveProperty('transport');
    expect(created.record).not.toHaveProperty('destinationKey');
  });

  it('creates integration Promotions as planned drafts with provenance', () => {
    setupLibrary();
    const result = applyGenericIntegrationProposal({
      proposalId: 'integration-proposal',
      integrationId: 'flowise-marketing',
      title: 'Integration draft',
      kind: 'promotion',
      payload: {
        assetId,
        campaignId,
        channel: 'linkedin',
        body: 'Reviewable integration copy.',
        targetUrl: 'https://example.com/integration',
      },
      acceptedAt: '2026-09-16T02:00:00.000Z',
    });

    expect(result.ok).toBe(true);
    const created = libraryService.get(result.created![0]!)!;
    expect(created.record).toMatchObject({
      status: 'planned',
      approvalState: 'draft',
      assetId,
      campaignId,
      provenance: {
        sourceKind: 'integration',
        proposalId: 'integration-proposal',
        provider: 'flowise-marketing',
        acceptedAt: '2026-09-16T02:00:00.000Z',
        sourceRecordIds: [assetId, campaignId],
      },
    });
    expect(created.record).not.toHaveProperty('scheduledAt');
    expect(created.record).not.toHaveProperty('destinationKey');
    expect(created.record).not.toHaveProperty('transport');
  });

  it('delegates channel and URL validation to the canonical create path', () => {
    setupLibrary();
    const invalidChannel = applyGenericIntegrationProposal({
      proposalId: 'invalid-channel',
      integrationId: 'flowise-marketing',
      title: 'Invalid channel',
      kind: 'promotion',
      payload: { assetId, channel: 'direct-provider-api' },
    });
    const invalidUrl = applyGenericIntegrationProposal({
      proposalId: 'invalid-url',
      integrationId: 'flowise-marketing',
      title: 'Invalid URL',
      kind: 'promotion',
      payload: { assetId, channel: 'linkedin', targetUrl: 'file:///secret.txt' },
    });

    expect(invalidChannel.ok).toBe(false);
    expect(invalidUrl.ok).toBe(false);
    expect(libraryService.query({ entityType: 'promotion' })).toHaveLength(0);
  });

  it('rejects stale integration Campaign strategy revisions', () => {
    setupLibrary();
    const result = applyGenericIntegrationProposal({
      proposalId: 'stale-strategy',
      integrationId: 'flowise-marketing',
      title: 'Stale strategy',
      kind: 'campaign',
      payload: {
        campaignId,
        expectedRevision: 'stale-revision',
        objective: 'This must not overwrite current strategy.',
      },
    });

    expect(result.ok).toBe(false);
    expect(libraryService.get(campaignId)?.record.objective).toBeUndefined();
  });
});
