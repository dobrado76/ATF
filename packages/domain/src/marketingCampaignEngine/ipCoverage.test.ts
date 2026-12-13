import { describe, expect, it } from 'vitest';
import { assessIpCoverage } from './ipCoverage.js';
import type { CampaignEngineRun } from './types.js';

const NOW = '2026-12-03T10:00:00.000Z';

describe('assessIpCoverage', () => {
  const ips = [
    { id: 'IP-1', title: 'Echoes of Aether', slug: 'echoes-of-aether', status: 'active', classification: 'Video game IP' },
    { id: 'IP-2', title: 'Sunken Atlas', slug: 'sunken-atlas', status: 'active', classification: 'Tabletop RPG' },
    { id: 'IP-3', title: 'Lanternwake Chronicles', slug: 'lanternwake-chronicles', status: 'maintained', classification: 'Video game IP' },
  ];

  const channels = [
    {
      id: 'CH-1',
      title: 'Mastodon',
      platform: 'mastodon',
      marketingChannel: 'mastodon',
      coverageStatus: 'active' as const,
      enabled: true,
      projectIds: ['PROJ-1'],
      lastReviewedAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'CH-2',
      title: 'Newsletter',
      platform: 'newsletter',
      marketingChannel: 'newsletter',
      coverageStatus: 'monitored' as const,
      enabled: true,
      projectIds: [],
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'CH-3',
      title: 'Declined channel',
      platform: 'tiktok',
      marketingChannel: 'tiktok',
      coverageStatus: 'declined' as const,
      enabled: true,
      projectIds: [],
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const campaigns = [
    {
      id: 'CAMP-1',
      title: 'Echoes Reveal',
      ipId: 'IP-1',
      status: 'active',
      channels: ['mastodon', 'newsletter'],
      updatedAt: '2026-12-02T12:00:00.000Z',
    },
    {
      id: 'CAMP-2',
      title: 'Sunken Atlas Teaser',
      ipId: 'IP-2',
      status: 'active',
      channels: ['mastodon'],
      updatedAt: '2026-11-20T09:00:00.000Z',
    },
  ];

  it('accurately classifies covered, partial, and uncovered IPs', () => {
    const report = assessIpCoverage({
      ips,
      channels,
      campaigns,
      projects: [{ id: 'PROJ-1', ipId: 'IP-1', title: 'Alpha' }],
      now: NOW,
    });

    expect(report.totalIps).toBe(3);
    expect(report.baselineChannels).toEqual(['mastodon', 'newsletter']);
    expect(report.summary).toEqual({ covered: 1, partial: 1, uncovered: 1 });

    const ip1 = report.assessments.find((a) => a.ipId === 'IP-1')!;
    expect(ip1.coverageStatus).toBe('covered');
    expect(ip1.coveredChannels).toEqual(['mastodon', 'newsletter']);
    expect(ip1.missingChannels).toEqual([]);
    expect(ip1.activeCampaigns).toHaveLength(1);
    expect(ip1.lastActivityAt).toBe('2026-12-02T12:00:00.000Z');

    const ip2 = report.assessments.find((a) => a.ipId === 'IP-2')!;
    expect(ip2.coverageStatus).toBe('partial');
    expect(ip2.coveredChannels).toEqual(['mastodon']);
    expect(ip2.missingChannels).toEqual(['newsletter']);
    expect(ip2.lastActivityAt).toBe('2026-11-20T09:00:00.000Z');

    const ip3 = report.assessments.find((a) => a.ipId === 'IP-3')!;
    expect(ip3.coverageStatus).toBe('uncovered');
    expect(ip3.coveredChannels).toEqual([]);
    expect(ip3.missingChannels).toEqual(['mastodon', 'newsletter']);
    expect(ip3.activeCampaigns).toEqual([]);
    expect(ip3.activeProposals).toEqual([]);
    expect(ip3.lastActivityAt).toBeNull();
  });

  it('supports optional ipId filter by id or slug', () => {
    const byId = assessIpCoverage({ ips, channels, campaigns, ipId: 'IP-3', now: NOW });
    expect(byId.totalIps).toBe(1);
    expect(byId.assessments[0]?.ipId).toBe('IP-3');
    expect(byId.assessments[0]?.coverageStatus).toBe('uncovered');

    const bySlug = assessIpCoverage({ ips, channels, campaigns, ipId: 'sunken-atlas', now: NOW });
    expect(bySlug.totalIps).toBe(1);
    expect(bySlug.assessments[0]?.ipId).toBe('IP-2');
    expect(bySlug.assessments[0]?.coverageStatus).toBe('partial');
  });

  it('recognises active Marketing Campaign Engine proposals and written items', () => {
    const engineRuns: CampaignEngineRun[] = [
      {
        id: 'MCE-1',
        title: 'Lanternwake Revival',
        objective: 'Re-engage Lanternwake players',
        status: 'awaiting_publication_approvals',
        ipIds: ['IP-3'],
        channelIds: ['newsletter'],
        responsibleRoles: ['marketing_manager'],
        employeeAssignments: [],
        contentPlan: [
          {
            id: 'MCE-1_item',
            format: 'newsletter_digest',
            editorialProfile: 'owned_newsletter',
            title: 'Lanternwake retrospective',
            body: 'Substantive retrospective draft.',
            channelHint: 'newsletter',
            stage: 'human_approval',
            valuableWithoutLink: true,
            sources: [],
            approvalState: 'pending_review',
            authoredBy: 'employee',
          },
        ],
        opportunityIds: [],
        rankedOpportunities: [],
        successMetrics: [],
        advisorReviewed: false,
        jevUsed: false,
        lessons: [],
        history: [],
        createdAt: '2026-12-03T08:00:00.000Z',
        updatedAt: '2026-12-03T09:30:00.000Z',
      },
    ];

    const report = assessIpCoverage({ ips, channels, campaigns, engineRuns, ipId: 'IP-3', now: NOW });
    const ip3 = report.assessments[0]!;
    expect(ip3.coverageStatus).toBe('partial');
    expect(ip3.coveredChannels).toEqual(['newsletter']);
    expect(ip3.missingChannels).toEqual(['mastodon']);
    expect(ip3.activeProposals).toHaveLength(1);
    expect(ip3.lastActivityAt).toBe('2026-12-03T09:30:00.000Z');
  });
});
