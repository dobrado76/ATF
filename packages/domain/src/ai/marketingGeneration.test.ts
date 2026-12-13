import { describe, expect, it } from 'vitest';
import type { ContextPackage } from '../search/contextPackage.js';
import {
  MAX_MARKETING_CONTEXT_CHARS,
  MARKETING_VARIANTS_TASK_VERSION,
  decideMarketingVariant,
  isMarketingVariantsPayload,
  type MarketingGenerationContext,
  type MarketingVariantsPayload,
  validateMarketingVariantsPayload,
} from './marketingGeneration.js';
import { runBoundedAiTask } from './runTask.js';

const campaignId = 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const assetId = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';

const contextPackage: ContextPackage = {
  scope: 'asset',
  focusId: assetId,
  generatedAt: '2026-09-16T00:00:00.000Z',
  bounded: true,
  summary: {
    libraryId: null,
    entityCount: 2,
    includedIds: [campaignId, assetId],
  },
  entities: [
    {
      id: campaignId,
      entityType: 'campaign',
      title: 'Grounded launch',
      path: 'ip/demo/campaigns/launch/campaign.json',
    },
    {
      id: assetId,
      entityType: 'asset',
      title: 'Grounded source',
      path: 'ip/demo/assets/source/asset.json',
    },
  ],
  markdownExcerpts: [],
  relationships: [],
  notes: [],
};

const marketingContext: MarketingGenerationContext = {
  taskVersion: MARKETING_VARIANTS_TASK_VERSION,
  campaignId,
  assetId,
  sourceRecordIds: [campaignId, assetId],
  campaign: {
    title: 'Grounded launch',
    objective: 'Help readers understand the selected work.',
  },
  asset: {
    title: 'Grounded source',
    assetType: 'article',
  },
  sources: [
    {
      ref: { categoryId: 'research', entryId: 'source-one' },
      role: 'source',
      title: 'Source one',
      path: 'C:/docs/source-one.md',
      excerpt: 'The source supports one specific practical claim.',
      truncated: false,
    },
  ],
  relatedRecords: [
    {
      id: campaignId,
      entityType: 'campaign',
      role: 'campaign',
      title: 'Grounded launch',
    },
    {
      id: assetId,
      entityType: 'asset',
      role: 'asset',
      title: 'Grounded source',
    },
  ],
  ideas: [],
  channels: ['linkedin', 'newsletter'],
};

describe('grounded marketing generation', () => {
  it('keeps version-one stored proposals readable after the context upgrade', () => {
    expect(
      isMarketingVariantsPayload({
        taskVersion: 'marketing-variants-v1',
        campaignId,
        assetId,
        angles: [],
        variants: [],
      }),
    ).toBe(true);
  });

  it('creates provider-independent pending variants with complete provenance', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'generate_marketing_variants',
      entityId: campaignId,
      entityType: 'campaign',
      context: contextPackage,
      marketingContext,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const payload = result.proposal.payload as unknown as MarketingVariantsPayload;
    expect(payload.taskVersion).toBe(MARKETING_VARIANTS_TASK_VERSION);
    expect(payload.sourceRecordIds).toEqual([campaignId, assetId]);
    expect(payload.variants.map((variant) => variant.channel)).toEqual([
      'linkedin',
      'newsletter',
    ]);
    expect(payload.variants.every((variant) => variant.status === 'pending')).toBe(true);
    expect(result.proposal.provenance.disclosedPaths).toContain('C:/docs/source-one.md');
    expect(result.proposal.provider).toBe('mock');
  });

  it('rejects context over the explicit request budget', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'generate_marketing_variants',
      entityId: campaignId,
      entityType: 'campaign',
      context: contextPackage,
      marketingContext: {
        ...marketingContext,
        sources: [
          {
            ...marketingContext.sources[0]!,
            excerpt: 'x'.repeat(MAX_MARKETING_CONTEXT_CHARS),
          },
        ],
      },
    });

    expect(result).toMatchObject({ ok: false, code: 'context_too_large' });
  });

  it('rejects malformed variants and downgrades unsupported grounded claims', () => {
    const malformed = validateMarketingVariantsPayload(
      {
        strategy: {
          objective: 'Objective',
          audience: 'Audience',
          keyMessage: 'Message',
          callToAction: 'Act',
          rationale: 'Rationale',
        },
        angles: [{ id: 'angle-1', title: 'Angle', rationale: 'Why' }],
        variants: [
          {
            angleId: 'missing-angle',
            channel: 'linkedin',
            title: 'Title',
            body: 'Body',
          },
        ],
      },
      marketingContext,
    );
    expect(malformed.ok).toBe(false);

    const validated = validateMarketingVariantsPayload(
      {
        strategy: {
          objective: 'Objective',
          audience: 'Audience',
          keyMessage: 'Message',
          callToAction: 'Act',
          rationale: 'Rationale',
        },
        angles: [{ id: 'angle-1', title: 'Angle', rationale: 'Why' }],
        variants: [
          {
            angleId: 'angle-1',
            channel: 'linkedin',
            title: 'Title',
            body: 'Body',
            scheduledAt: '2026-09-20T00:00:00.000Z',
            approvalState: 'approved',
            transport: { provider: 'buffer' },
            claims: [
              {
                text: 'An unsupported factual claim.',
                grounding: 'grounded',
                sourceRefs: ['unknown/source'],
              },
            ],
          },
        ],
        requestedSideEffects: ['publish'],
      },
      marketingContext,
    );
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.payload.variants[0]?.claims[0]?.grounding).toBe(
      'needs_human_verification',
    );
    expect(validated.payload.variants[0]).not.toHaveProperty('scheduledAt');
    expect(validated.payload.variants[0]).not.toHaveProperty('approvalState');
    expect(validated.payload.variants[0]).not.toHaveProperty('transport');
    expect(validated.notes.join(' ')).toMatch(/downgraded unsupported/i);
  });

  it('keeps variant decisions independent for partial acceptance', async () => {
    const generated = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'generate_marketing_variants',
      entityId: campaignId,
      entityType: 'campaign',
      context: contextPackage,
      marketingContext,
    });
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;
    const payload = generated.proposal.payload as unknown as MarketingVariantsPayload;
    const decided = decideMarketingVariant(payload, payload.variants[0]!.id, 'accepted');
    expect(decided.variants[0]?.status).toBe('accepted');
    expect(decided.variants[1]?.status).toBe('pending');
    expect(payload.variants.every((variant) => variant.status === 'pending')).toBe(true);
  });
});
