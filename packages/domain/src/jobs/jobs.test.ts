import { describe, it, expect } from 'vitest';
import { scoreProposals } from './scoring.js';
import { providerAnalytics } from './analytics.js';

describe('proposal scoring', () => {
  const criteria = [
    { key: 'quality', label: 'Quality', weight: 3, mandatory: true },
    { key: 'price', label: 'Price', weight: 2 },
    { key: 'speed', label: 'Speed', weight: 1 },
  ];

  it('ranks proposals by weighted score and normalises to 0..100', () => {
    const result = scoreProposals(criteria, [
      { id: 'p1', providerId: 'v1', scores: { quality: 5, price: 3, speed: 4 } },
      { id: 'p2', providerId: 'v2', scores: { quality: 3, price: 5, speed: 2 } },
    ]);
    expect(result[0]!.proposalId).toBe('p1');
    expect(result[0]!.rank).toBe(1);
    expect(result[0]!.weightedScore).toBeGreaterThan(result[1]!.weightedScore);
    expect(result[0]!.weightedScore).toBeLessThanOrEqual(100);
  });

  it('disqualifies proposals that fail a mandatory gate and ranks them last', () => {
    const result = scoreProposals(criteria, [
      { id: 'p1', providerId: 'v1', scores: { quality: 0, price: 5, speed: 5 } },
      { id: 'p2', providerId: 'v2', scores: { quality: 4, price: 2, speed: 2 } },
    ]);
    const p1 = result.find((r) => r.proposalId === 'p1')!;
    expect(p1.disqualified).toBe(true);
    expect(p1.disqualifiedReasons.length).toBeGreaterThan(0);
    expect(result[result.length - 1]!.proposalId).toBe('p1');
  });

  it('honours an explicit mandatoryGatesPassed=false flag', () => {
    const [row] = scoreProposals(criteria, [
      { id: 'p1', providerId: 'v1', mandatoryGatesPassed: false, scores: { quality: 5, price: 5, speed: 5 } },
    ]);
    expect(row!.disqualified).toBe(true);
  });
});

describe('provider analytics', () => {
  it('aggregates engagements, submissions and payments for one provider', () => {
    const perf = providerAnalytics(
      'v1',
      [
        { id: 'e1', providerId: 'v1', status: 'completed', contractAmount: 1000 },
        { id: 'e2', providerId: 'v1', status: 'active', contractAmount: 500 },
        { id: 'e3', providerId: 'v2', status: 'completed', contractAmount: 999 },
      ],
      [
        { id: 's1', engagementId: 'e1', status: 'accepted' },
        { id: 's2', engagementId: 'e1', status: 'rejected' },
        { id: 's3', engagementId: 'e3', status: 'accepted' },
      ],
      [
        { id: 'pay1', engagementId: 'e1', status: 'paid', amount: 1000 },
        { id: 'pay2', engagementId: 'e2', status: 'scheduled', amount: 500 },
      ],
    );
    expect(perf.engagements).toBe(2);
    expect(perf.completedEngagements).toBe(1);
    expect(perf.totalContractValue).toBe(1500);
    expect(perf.totalPaid).toBe(1000);
    expect(perf.submissions).toBe(2);
    expect(perf.acceptanceRate).toBe(0.5);
    expect(perf.completionRate).toBe(0.5);
  });
});
