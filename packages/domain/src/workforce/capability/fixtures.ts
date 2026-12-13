/** Synthetic fixtures for capability checks. No private catalogue content. */

export const CAPABILITY_FIXTURES: Record<string, { id: string; title: string; body: string }> = {
  'release-facts': {
    id: 'release-facts',
    title: 'Release facts',
    body: [
      'Product: Harborlight Desk.',
      'Version: 1.2.0.',
      'Ships on: 15 March 2026.',
      'Change: offline calendar sync.',
      'Audience: existing subscribers.',
      'Do not invent pricing or partners.',
    ].join('\n'),
  },
  'doc-with-gaps': {
    id: 'doc-with-gaps',
    title: 'Fixture brief with inconsistencies',
    body: [
      'The launch is on Monday 10 March 2026.',
      'The same launch is scheduled for Tuesday 11 March 2026.',
      'Budget is $0 for paid ads.',
      'A later section says the paid ads budget is $5,000.',
      'Primary channel is the newsletter.',
      'A checklist item says “post only to Instagram Stories”.',
    ].join('\n'),
  },
  'arch-snippet': {
    id: 'arch-snippet',
    title: 'Architecture snippet',
    body: [
      'The renderer imports Node fs directly.',
      'Canonical library writes skip JSON Schema validation.',
      'A background job calls a paid API with no budget policy.',
    ].join('\n'),
  },
  'decision-problem': {
    id: 'decision-problem',
    title: 'Bounded decision',
    body: [
      'Decision: which publishing transport to use for one LinkedIn post.',
      'Options: Buffer, manual copy-paste, defer.',
      'Constraint: no paid X API.',
      'Uncertainty: Buffer free-tier queue may be full.',
    ].join('\n'),
  },
};
