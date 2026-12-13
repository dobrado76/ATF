import { describe, expect, it } from 'vitest';
import { promotionMatchesChannel } from './outreachChannels.js';
import { buildShoutoutChannelRows, buildVideoChannelRows } from './outreachStatus.js';

describe('promotionMatchesChannel', () => {
  it('maps legacy linkedin to linkedin_mmg', () => {
    expect(promotionMatchesChannel('linkedin', 'linkedin_mmg')).toBe(true);
    expect(promotionMatchesChannel('linkedin', 'linkedin_personal')).toBe(false);
  });
});

describe('outreach row builders', () => {
  const coverage = [
    {
      assetId: 'A1',
      kind: 'promotion' as const,
      expectation: 'x',
      state: 'missing' as const,
    },
    {
      assetId: 'A1',
      kind: 'promotion' as const,
      expectation: 'youtube',
      state: 'satisfied' as const,
      relatedIds: ['P1'],
    },
  ];

  it('builds shout-out rows for all channels', () => {
    const rows = buildShoutoutChannelRows({
      assetId: 'A1',
      promotions: [],
      coverage,
    });
    expect(rows.length).toBe(8);
    expect(rows.find((r) => r.channel === 'linkedin_mmg')?.label).toBe('LinkedIn (legacy)');
  });

  it('builds video rows for all channels', () => {
    const rows = buildVideoChannelRows({
      assetId: 'A1',
      promotions: [{ id: 'P1', channel: 'youtube', url: 'https://youtube.com/watch?v=1', status: 'published' }],
      coverage,
    });
    expect(rows.length).toBe(4);
    expect(rows.find((r) => r.channel === 'youtube')?.coverageState).toBe('satisfied');
  });
});
