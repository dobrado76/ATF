import type { MarketingRoleKey } from './types.js';

export type MarketingRoleDefinition = {
  key: MarketingRoleKey;
  templateKey: string;
  /** Compatible legacy/alternate template keys that can fulfil this role. */
  aliasTemplateKeys: string[];
  title: string;
  summary: string;
};

export const MARKETING_ROLE_DEFINITIONS: readonly MarketingRoleDefinition[] = [
  {
    key: 'marketing_manager',
    templateKey: 'marketing_manager',
    aliasTemplateKeys: ['marketing_coordinator'],
    title: 'Marketing Manager',
    summary: 'Strategy, channels, campaign planning, delegation, calendar and reporting.',
  },
  {
    key: 'audience_channel_researcher',
    templateKey: 'audience_channel_researcher',
    aliasTemplateKeys: ['research_analyst'],
    title: 'Audience & Channel Researcher',
    summary: 'Community discovery, coverage gaps and opportunity assessment.',
  },
  {
    key: 'content_writer',
    templateKey: 'content_writer',
    aliasTemplateKeys: ['writing_partner'],
    title: 'Content Writer & Editor',
    summary: 'Articles, posts, replies and newsletter drafts with voice fidelity.',
  },
  {
    key: 'campaign_analyst',
    templateKey: 'campaign_analyst',
    aliasTemplateKeys: [],
    title: 'Campaign Analyst',
    summary: 'Performance, attribution, channel comparison and improvement proposals.',
  },
  {
    key: 'advisor',
    templateKey: 'advisor',
    aliasTemplateKeys: [],
    title: 'Advisor',
    summary: 'Independent assessment of strategically significant campaigns. Cannot authorise publication.',
  },
];

/**
 * Assign roles to employees. One employee may cover multiple roles.
 * Does not force creating redundant employees.
 */
export function assignMarketingRoles(input: {
  available: Array<{ employeeId: string; templateKey?: string; title?: string }>;
  required?: MarketingRoleKey[];
}): Array<{ role: MarketingRoleKey; employeeId?: string; notes?: string }> {
  const required = input.required ?? (['marketing_manager', 'audience_channel_researcher', 'content_writer', 'campaign_analyst'] as MarketingRoleKey[]);
  const used = new Set<string>();
  const assignments: Array<{ role: MarketingRoleKey; employeeId?: string; notes?: string }> = [];

  for (const role of required) {
    const def = MARKETING_ROLE_DEFINITIONS.find((d) => d.key === role)!;
    const keys = [def.templateKey, ...def.aliasTemplateKeys];
    const match =
      input.available.find((e) => e.templateKey && keys.includes(e.templateKey) && !used.has(e.employeeId)) ??
      input.available.find((e) => e.templateKey && keys.includes(e.templateKey)) ??
      input.available.find((e) => !used.has(e.employeeId));
    if (match) {
      used.add(match.employeeId);
      assignments.push({
        role,
        employeeId: match.employeeId,
        notes: match.templateKey && !keys.includes(match.templateKey) ? 'Multi-role coverage — same employee fulfils several functions.' : undefined,
      });
    } else {
      assignments.push({ role, notes: 'Unstaffed — apply Marketing templates or assign an existing employee to multiple roles.' });
    }
  }
  return assignments;
}

export function roleMayAuthorisePublication(role: MarketingRoleKey): boolean {
  return false; // Advisor and all marketing roles prepare only; human HITL publishes.
}
