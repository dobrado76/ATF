import { defaultRulesForPlatform } from './policy.js';
import type { MarketingChannelRecord } from './types.js';

/** Illustrative starter channels — not researched rankings of specific communities. */
export function seedChannelCatalog(now: string): MarketingChannelRecord[] {
  const base = (partial: Omit<MarketingChannelRecord, 'createdAt' | 'updatedAt' | 'enabled' | 'provenance' | 'objectiveIds' | 'projectIds' | 'rules'> & {
    rules?: MarketingChannelRecord['rules'];
    provenance?: string[];
  }): MarketingChannelRecord => ({
    objectiveIds: [],
    projectIds: [],
    enabled: true,
    provenance: partial.provenance ?? ['seed-catalog'],
    rules: partial.rules ?? defaultRulesForPlatform(partial.platform),
    createdAt: now,
    updatedAt: now,
    ...partial,
  });

  return [
    base({
      id: 'CH_owned_site',
      title: 'Owned websites',
      kind: 'owned_site',
      platform: 'mmg_website',
      marketingChannel: 'mmg_website',
      topics: ['meaningfulness', 'functional agency', 'research'],
      audienceDescription: 'Readers seeking editorial depth on meaningfulness and agency.',
      coverageStatus: 'active',
      integrationMethod: 'manual',
      notes: 'Editorial control — evergreen articles and research notes.',
    }),
    base({
      id: 'CH_newsletter',
      title: 'Newsletters',
      kind: 'newsletter',
      platform: 'newsletter',
      marketingChannel: 'newsletter',
      topics: ['meaningfulness', 'updates'],
      audienceDescription: 'Existing audience for curated valuable updates.',
      coverageStatus: 'monitored',
      integrationMethod: 'manual',
    }),
    base({
      id: 'CH_linkedin',
      title: 'LinkedIn',
      kind: 'platform',
      platform: 'linkedin',
      marketingChannel: 'linkedin',
      topics: ['professional', 'research communication'],
      audienceDescription: 'Professional reach for short insights and articles.',
      coverageStatus: 'monitored',
      integrationMethod: 'api',
    }),
    base({
      id: 'CH_research_communities',
      title: 'Research communities',
      kind: 'community',
      platform: 'research',
      topics: ['scientific methodology', 'digital twins', 'ai knowledge'],
      audienceDescription: 'Evidence-led discussions among researchers.',
      coverageStatus: 'unmonitored',
      integrationMethod: 'research_link',
      notes: 'Prefer evidence-led participation over promotion.',
    }),
    base({
      id: 'CH_philosophy_forums',
      title: 'Philosophy forums',
      kind: 'forum',
      platform: 'philosophy',
      topics: ['free will', 'agency', 'meaningfulness', 'philosophy'],
      audienceDescription: 'Deep engagement for substantive arguments.',
      coverageStatus: 'unmonitored',
      integrationMethod: 'research_link',
      notes: 'Contribution should remain valuable without a website link.',
    }),
    base({
      id: 'CH_reddit',
      title: 'Reddit communities',
      kind: 'community',
      platform: 'reddit',
      marketingChannel: 'reddit',
      topics: ['specific conversations', 'community'],
      audienceDescription: 'Specific active conversations — genuine participation only.',
      coverageStatus: 'unmonitored',
      integrationMethod: 'research_link',
    }),
    base({
      id: 'CH_mastodon',
      title: 'Mastodon',
      kind: 'platform',
      platform: 'mastodon',
      marketingChannel: 'mastodon',
      topics: ['technical', 'scholarly'],
      audienceDescription: 'Technical or scholarly readers.',
      coverageStatus: 'unknown',
      integrationMethod: 'api',
    }),
  ];
}
