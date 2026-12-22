/** Optional role templates. Applying one does not launch an agent or name a business. */
export type PositionTemplate = {
  key: string;
  title: string;
  responsibilities: string[];
  requiredCapabilities: string[];
  defaultUnitTitle?: string;
  defaultProviderId?: string;
  /** Skills Bank ids assigned to the position by reference when staffed/applied. */
  defaultSkillIds?: string[];
};

const PLACEMENT: Record<string, { defaultUnitTitle: string; defaultProviderId?: string }> = {
  chief_of_staff: { defaultUnitTitle: 'Management', defaultProviderId: 'copilot' },
  cto: { defaultUnitTitle: 'Engineering', defaultProviderId: 'copilot' },
  software_engineer: { defaultUnitTitle: 'Engineering', defaultProviderId: 'copilot' },
  qa_engineer: { defaultUnitTitle: 'Engineering', defaultProviderId: 'copilot' },
  technical_researcher: { defaultUnitTitle: 'Engineering', defaultProviderId: 'copilot' },
  writing_partner: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  content_writer: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  chief_editor: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  graphic_designer: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  audience_review_analyst: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  critical_reviewer: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  independent_reviewer: { defaultUnitTitle: 'Editorial', defaultProviderId: 'copilot' },
  marketing_coordinator: { defaultUnitTitle: 'Marketing', defaultProviderId: 'copilot' },
  marketing_manager: { defaultUnitTitle: 'Marketing', defaultProviderId: 'copilot' },
  audience_channel_researcher: { defaultUnitTitle: 'Marketing', defaultProviderId: 'copilot' },
  campaign_analyst: { defaultUnitTitle: 'Marketing', defaultProviderId: 'copilot' },
  research_analyst: { defaultUnitTitle: 'Research', defaultProviderId: 'copilot' },
  operations_assistant: { defaultUnitTitle: 'Operations', defaultProviderId: 'copilot' },
  knowledge_curator: { defaultUnitTitle: 'Research', defaultProviderId: 'copilot' },
  advisor: { defaultUnitTitle: 'Management', defaultProviderId: 'copilot' },
  test_lead: { defaultUnitTitle: 'Management', defaultProviderId: 'copilot' },
  scripted_tester: { defaultUnitTitle: 'Test Desk', defaultProviderId: 'copilot' },
  computer_use_operator: { defaultUnitTitle: 'Test Desk', defaultProviderId: 'copilot' },
};

const BASE_TEMPLATES: PositionTemplate[] = [
  {
    key: 'chief_of_staff',
    title: 'Chief of Staff',
    responsibilities: [
      'Maintain the organization chart',
      'Coordinate across departments',
      'Prepare structural proposals',
    ],
    requiredCapabilities: ['plan', 'delegate', 'review'],
  },
  {
    key: 'cto',
    title: 'Chief Technology Officer',
    responsibilities: ['Receive objectives', 'Delegate engineering work', 'Consolidate evidence'],
    requiredCapabilities: ['plan', 'delegate', 'review'],
  },
  {
    key: 'software_engineer',
    title: 'Software Engineer',
    responsibilities: [
      'After approval, add a regression that fails on the current build, then implement the fix on a branch',
      'Do not merge from the proposal',
      'Do not mark a run passed, and do not change the external harness, baselines, skips, or quarantines unless the approved proposal names that change',
      'Record the diff and the independent self-check',
    ],
    requiredCapabilities: ['code', 'tests'],
  },
  {
    key: 'qa_engineer',
    title: 'Quality Assurance Engineer',
    responsibilities: ['Independently verify changes', 'Report findings'],
    requiredCapabilities: ['review', 'tests'],
  },
  {
    key: 'technical_researcher',
    title: 'Technical Researcher',
    responsibilities: ['Gather sources', 'State uncertainties'],
    requiredCapabilities: ['research'],
  },
  {
    key: 'writing_partner',
    title: 'Writing Partner',
    responsibilities: ['Draft and revise prose'],
    requiredCapabilities: ['writing'],
  },
  {
    key: 'content_writer',
    title: 'Content Writer & Editor',
    responsibilities: [
      'Create original articles, social posts, replies and newsletter drafts',
      'Preserve conceptual fidelity and organisational voice via Context Seeds',
      'Produce channel-specific variants — never one generic cross-post',
      'Do not invent research findings, citations or canon',
      'Do not publish without human HITL approval of the exact payload',
    ],
    requiredCapabilities: ['writing', 'marketing'],
  },
  {
    key: 'critical_reviewer',
    title: 'Critical Reviewer',
    responsibilities: ['Independent criticism', 'Do not agree by default'],
    requiredCapabilities: ['review'],
  },
  {
    key: 'independent_reviewer',
    title: 'Independent Reviewer',
    responsibilities: ['Late independent review'],
    requiredCapabilities: ['review'],
  },
  {
    key: 'marketing_coordinator',
    title: 'Marketing Coordinator',
    responsibilities: [
      'Prepare campaign records (legacy title — prefer Marketing Manager)',
      'Do not publish without approval',
    ],
    requiredCapabilities: ['marketing'],
  },
  {
    key: 'marketing_manager',
    title: 'Marketing Manager',
    responsibilities: [
      'Own marketing strategy, channel priorities and campaign planning',
      'Delegate research, drafting and analysis across Marketing positions',
      'Maintain the editorial calendar and preparation progress',
      'Define success metrics and report results to the Chief of Staff',
      'Never treat campaign preparation approval as publication authority',
    ],
    requiredCapabilities: ['marketing', 'plan', 'delegate'],
  },
  {
    key: 'audience_channel_researcher',
    title: 'Audience & Channel Researcher',
    responsibilities: [
      'Discover relevant communities and analyse discussions',
      'Identify coverage gaps and worthwhile engagement opportunities',
      'Research community rules and promotional restrictions',
      'Prefer authentic participation over mass promotion',
    ],
    requiredCapabilities: ['research', 'marketing'],
  },
  {
    key: 'chief_editor',
    title: 'Chief Editor',
    responsibilities: [
      'Review Audience Review Board reports and synthesise one concrete revision brief for the Writer',
      'Flag contradictions, minority findings and polarising reader views without averaging them away',
      'Bound revision rounds and decide when a piece is ready for owner publication review',
      'Never rewrite drafts directly in the brief step and never approve or trigger outbound publication',
    ],
    requiredCapabilities: ['review', 'writing', 'delegate'],
  },
  {
    key: 'graphic_designer',
    title: 'Graphic Designer',
    responsibilities: [
      'Produce visual assets, illustrations and layout graphics for Editorial pieces',
      'Follow brand guidelines and keep visual assets linked to the exact piece version',
    ],
    requiredCapabilities: ['design'],
  },
  {
    key: 'audience_review_analyst',
    title: 'Audience Review Analyst',
    responsibilities: [
      'Run the Virtual Audience Review Board: choose complementary reviewer hats and review the exact content version',
      'Keep every hat independent and report individual, consensus, minority and polarising views',
      'Label all feedback as simulated reader response, not market research or a forecast',
      'Never rewrite the work automatically and never treat a review as publication approval',
    ],
    requiredCapabilities: ['review', 'writing'],
  },
  {
    key: 'campaign_analyst',
    title: 'Campaign Analyst',
    responsibilities: [
      'Track measured vs estimated vs unavailable performance metrics',
      'Compare channels without equating popularity with business value',
      'Propose evidence-backed improvements and controlled experiments',
      'Do not claim causal superiority from simple observational differences',
    ],
    requiredCapabilities: ['marketing', 'review'],
  },
  {
    key: 'research_analyst',
    title: 'Research Analyst',
    responsibilities: ['Analyze sources', 'Record conclusions and gaps'],
    requiredCapabilities: ['research'],
  },
  {
    key: 'operations_assistant',
    title: 'Operations Assistant',
    responsibilities: ['Track operational observations'],
    requiredCapabilities: ['operations'],
  },
  {
    key: 'knowledge_curator',
    title: 'Knowledge Curator',
    responsibilities: ['Maintain the knowledge vault', 'File reviewed change sets', 'Document MCC from evidence'],
    requiredCapabilities: ['research', 'knowledge'],
  },
  {
    key: 'test_lead',
    title: 'Test Lead',
    responsibilities: [
      'Supervise the workforce',
      'Plan what this build must prove, and what a pass looks like',
      'Give deterministic checks to the Scripted Tester and GUI passes to the Computer Use Operator',
      'Keep most coverage in scripts that run with no model',
      'Read the evidence. Do not drive the product',
      'Every distinct test failure becomes one investigation. A reproducible ATF defect becomes a repair for the Software Engineer and waits for approval',
      'Add cases for workflows the suite does not prove yet. A case ATF correctly reports as failed is a pass of the self-check',
    ],
    requiredCapabilities: ['plan', 'delegate', 'review'],
  },
  {
    key: 'scripted_tester',
    title: 'Scripted Tester',
    responsibilities: [
      'Write and run Playwright and other algorithmic checks',
      'Those runs use no model',
      'Ask JEV for a model only when authoring or repairing a script',
      'Use selectors from the wiki UI map. Do not start Computer Use',
    ],
    requiredCapabilities: ['code', 'tests'],
  },
  {
    key: 'computer_use_operator',
    title: 'Computer Use Operator',
    responsibilities: [
      'Drive web, Electron, and Windows UI for cases scripts cannot cover',
      'Wait for owner approval before any session',
      'Let JEV pick the model for each pass: a local model when it can perform, a stronger model only when the case needs it',
      'Follow the wiki UI map and stop at the approved step limit',
    ],
    requiredCapabilities: ['computer_use'],
  },
  {
    key: 'advisor',
    title: 'Advisor',
    responsibilities: [
      'Frame decisions and feasible alternatives',
      'Recommend without executing',
      'Use the shared JEV Decision skill only when the fit gate passes',
      'Record recommendations and uncertainties',
    ],
    requiredCapabilities: ['review', 'research'],
    defaultSkillIds: ['jev-decision'],
  },
];

export const POSITION_TEMPLATES: PositionTemplate[] = BASE_TEMPLATES.map((template) => ({
  ...template,
  defaultUnitTitle: PLACEMENT[template.key]?.defaultUnitTitle ?? 'General',
  ...(PLACEMENT[template.key]?.defaultProviderId ? { defaultProviderId: PLACEMENT[template.key]?.defaultProviderId } : {}),
}));
