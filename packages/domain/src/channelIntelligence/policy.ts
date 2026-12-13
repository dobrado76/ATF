import type { ChannelOpportunity, ChannelRules, EngagementMethod } from './types.js';

/**
 * Community participation checks. Goal: welcome, relevant contribution —
 * not "avoid detection as spam".
 */
export type ParticipationAssessment = {
  ok: boolean;
  warnings: string[];
  blockers: string[];
  recommendLink: boolean;
  recommendedMethod: EngagementMethod;
};

export function assessParticipation(input: {
  rules: ChannelRules;
  opportunity: Pick<
    ChannelOpportunity,
    'type' | 'valuableWithoutLink' | 'engagementMethod' | 'discussionUrl' | 'potentialContribution'
  >;
  preferContributionWithoutLink: boolean;
}): ParticipationAssessment {
  const warnings: string[] = [];
  const blockers: string[] = [];
  const { rules, opportunity, preferContributionWithoutLink } = input;

  if (rules.linkPolicy === 'forbidden' && !opportunity.valuableWithoutLink) {
    blockers.push('Community forbids promotional links; contribution must stand without a link.');
  }
  if (rules.allowsSelfPromotion === false && opportunity.type === 'content_distribution') {
    blockers.push('Self-promotion is not permitted in this community.');
  }
  if (rules.linkPolicy === 'discouraged') {
    warnings.push('Links are discouraged — lead with substance; disclose affiliation if relevant.');
  }
  if (rules.linkPolicy === 'restricted') {
    warnings.push('Links may be restricted — check community rules and disclose affiliation.');
  }
  if (rules.requiresDisclosure === true) {
    warnings.push('Disclose organisational affiliation when contributing.');
  }
  if (!opportunity.potentialContribution?.trim()) {
    warnings.push('Define the non-promotional value of the contribution before drafting.');
  }
  if (opportunity.type === 'community_participation' && !opportunity.discussionUrl) {
    warnings.push('Community participation should reference a specific discussion when available.');
  }

  const recommendLink =
    rules.linkPolicy === 'allowed' &&
    rules.allowsSelfPromotion !== false &&
    !(preferContributionWithoutLink && opportunity.valuableWithoutLink);

  const recommendedMethod: EngagementMethod =
    opportunity.engagementMethod ??
    (opportunity.type === 'community_participation'
      ? 'discuss'
      : opportunity.type === 'content_distribution'
        ? 'publish_article'
        : 'share_research');

  return {
    ok: blockers.length === 0,
    warnings,
    blockers,
    recommendLink,
    recommendedMethod,
  };
}

export function defaultRulesForPlatform(platform?: string): ChannelRules {
  const p = (platform ?? '').toLowerCase();
  if (p === 'reddit') {
    return {
      allowsSelfPromotion: 'unknown',
      requiresDisclosure: true,
      linkPolicy: 'restricted',
      notes: 'Subreddit rules vary. Repeated unsolicited mass engagement and unauthorised automation are prohibited. Prefer genuine participation; never evade moderation.',
      sourceUrl: 'https://support.reddithelp.com/',
    };
  }
  if (p === 'linkedin') {
    return {
      allowsSelfPromotion: true,
      requiresDisclosure: false,
      linkPolicy: 'allowed',
      notes: 'Short professional insights; avoid spammy repetition.',
    };
  }
  if (p.includes('forum') || p.includes('philosophy')) {
    return {
      allowsSelfPromotion: false,
      requiresDisclosure: true,
      linkPolicy: 'discouraged',
      notes: 'Substantive arguments first. Links only when they add evidence.',
    };
  }
  if (p === 'newsletter' || p === 'mmg_website' || p === 'owned') {
    return {
      allowsSelfPromotion: true,
      requiresDisclosure: false,
      linkPolicy: 'allowed',
      notes: 'Owned or editorial channel — distribution under HITL still required.',
    };
  }
  return {
    allowsSelfPromotion: 'unknown',
    requiresDisclosure: 'unknown',
    linkPolicy: 'unknown',
    notes: 'Review community rules before participating.',
  };
}
