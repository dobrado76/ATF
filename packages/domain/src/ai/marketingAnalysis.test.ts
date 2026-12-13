import { describe, expect, it } from 'vitest';
import { buildMarketingInsights } from '../marketing/marketingInsights.js';
import { runBoundedAiTask } from './runTask.js';

describe('marketing effectiveness analysis', () => {
  it('returns a proposal with evidence bounded to deterministic insights', async () => {
    const insights = buildMarketingInsights({
      campaignId: 'campaign-1',
      promotions: [
        {
          id: 'promotion-1',
          title: 'Grounded post',
          channel: 'linkedin',
        },
      ],
      definitions: [{ id: 'metric-1', title: 'Clicks' }],
      observations: [
        {
          id: 'observation-1',
          metricId: 'metric-1',
          promotionId: 'promotion-1',
          value: 9,
          effectiveAt: '2026-09-17T00:00:00.000Z',
        },
      ],
      now: new Date('2026-09-17T01:00:00.000Z'),
    });
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock', model: 'mock-1.0' },
      task: 'analyze_marketing_effectiveness',
      entityId: 'campaign-1',
      entityType: 'campaign',
      context: {
        scope: 'global',
        focusId: 'campaign-1',
        generatedAt: '2026-09-17T01:00:00.000Z',
        bounded: true,
        summary: {
          libraryId: 'library-1',
          entityCount: 3,
          includedIds: ['campaign-1', 'promotion-1', 'observation-1'],
        },
        entities: [],
        markdownExcerpts: [],
        relationships: [],
        notes: [],
      },
      marketingAnalysisContext: {
        taskVersion: 'marketing-analysis-v1',
        campaignId: 'campaign-1',
        campaignTitle: 'Campaign',
        insights,
      },
      disclosureAccepted: true,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.proposal.status).toBe('pending');
    expect(result.proposal.task).toBe('analyze_marketing_effectiveness');
    expect(result.proposal.payload).toMatchObject({
      taskVersion: 'marketing-analysis-v1',
      campaignId: 'campaign-1',
      sourceInsights: {
        campaignId: 'campaign-1',
        metrics: [{ metricId: 'metric-1' }],
      },
    });
    expect(result.proposal.payload.limitations).toContain(
      'No causal website attribution is available from Buffer engagement metrics.',
    );
  });
});
