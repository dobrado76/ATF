import type { DemoPackage } from '../types.js';

/**
 * Emberforge Interactive — a fictional independent game studio making the narrative
 * action-adventure "Echoes of Aether". Every person, company, figure and headline here
 * is invented. Days are relative to the anchor date (2026-11-02).
 */
export const emberforge: DemoPackage = {
  id: 'emberforge',
  version: '1.1.3',
  brand: {
    mark: 'forge',
    colors: { deep: '#1b1528', primary: '#7a44c9', secondary: '#e3893f', light: '#efe3d2' },
    wordmark: ['EMBERFORGE', 'INTERACTIVE'],
    font: "'Bahnschrift', 'Segoe UI', sans-serif",
  },
  seed: 20261102,
  anchorDate: '2026-11-02',
  name: 'Emberforge Interactive',
  industry: 'Game development',
  summary:
    'Independent creative game studio six years into its life, nine months from Alpha on its second title, Echoes of Aether, a narrative action-adventure set in a drowned crystal city and funded by milestone payments from a publisher.',

  profile: {
    identity: {
      displayName: 'Emberforge Interactive',
      organisationName: 'Emberforge Interactive Ltd',
      description:
        'Emberforge Interactive is an independent game studio founded in 2020. After shipping the atmospheric puzzle-platformer Lanternwake, the studio is now producing Echoes of Aether, a narrative action-adventure about a salvager and her Aether Tether in the drowned city of Vael Sannoch. The studio works with Halcyon Arc Publishing on a milestone-funded agreement.',
      industry: 'Game development',
      mission: 'Make small, handcrafted worlds that feel enormous, with a studio that never needs crunch to finish them.',
      tagline: 'Handcrafted worlds, forged with care.',
      accentColor: '#e3893f',
      accentColorDark: '#f0a05a',
      accentColorLight: '#c46e2a',
      secondaryColor: '#7a44c9',
      secondaryColorDark: '#9c6de0',
      secondaryColorLight: '#5c2f9e',
      palette: {
        surfaceDark: '#1b1528',
        surfaceLight: '#f6efe4',
        chart: ['#e3893f', '#7a44c9', '#efe3d2', '#4fa3a5', '#c95b7a', '#9c8bd9'],
      },
      typography: 'geometric',
      texture: 'grain',
      themePreference: 'dark',
      currency: 'GBP',
      locale: 'en-GB',
      dateFormat: 'day_month_year',
      timeZone: 'Europe/London',
      contactEmail: 'studio@emberforge.example.com',
      links: [
        { label: 'Studio website', url: 'https://emberforge.example.com' },
        { label: 'Echoes of Aether', url: 'https://emberforge.example.com/echoes-of-aether' },
        { label: 'Community forum', url: 'https://hearth.emberforge.example.com' },
      ],
    },
    navigation: {
      landingRoute: '/',
      visibleModules: [
        'dashboard',
        'scenarios',
        'projects',
        'tasks',
        'sprints',
        'boards',
        'gantt',
        'calendar',
        'ip',
        'wiki',
        'jarvis',
        'workforce',
        'skills',
        'media',
        'meeting-room',
        'application-studio',
        'scenario-lab',
        'external-portal',
        'memory-explorer',
        'executive-command',
        'email-intelligence',
        'business-operations',
        'advanced-operations',
        'capability-discovery',
        'screenshots',
        'campaigns',
        'news',
        'channels',
        'metrics',
        'reports',
        'search',
        'ai',
        'settings',
      ],
      moduleOrder: [
        'dashboard',
        'capability-discovery',
        'executive-command',
        'email-intelligence',
        'business-operations',
        'advanced-operations',
        'scenarios',
        'projects',
        'tasks',
        'sprints',
        'boards',
        'gantt',
        'calendar',
        'ip',
        'wiki',
        'jarvis',
        'workforce',
        'skills',
        'media',
        'meeting-room',
        'application-studio',
        'scenario-lab',
        'external-portal',
        'memory-explorer',
        'screenshots',
        'campaigns',
        'channels',
        'news',
        'metrics',
        'reports',
        'search',
        'ai',
        'settings',
      ],
      shortcuts: [
        { label: 'Production tracks', route: '/projects' },
        { label: 'Lore & IP', route: '/ip' },
        { label: 'Studio wiki', route: '/wiki' },
        { label: 'Campaigns', route: '/campaigns' },
      ],
      defaultProjectFilter: 'active',
      defaultWorkforceView: 'organization',
    },
    terminology: {
      'nav.ip': 'Lore & IP',
      'nav.projects': 'Production',
      'nav.campaigns': 'Campaigns',
      'nav.workforce': 'Studio',
      'nav.wiki': 'Studio wiki',
      projects: 'Production tracks',
      project: 'Production track',
      customers: 'Players',
      customer: 'Player',
      partners: 'Partners',
      partner: 'Partner',
      employees: 'Crew',
      employee: 'Crew member',
    },
    dashboard: {
      widgets: [
        { id: 'identity' },
        { id: 'scenarios' },
        { id: 'projects', title: 'Production tracks' },
        { id: 'attention' },
        { id: 'tasks' },
        { id: 'calendar' },
        { id: 'campaigns' },
        { id: 'creative', title: 'Creative Studio' },
        { id: 'metrics' },
        { id: 'records' },
        { id: 'shortcuts' },
      ],
    },
  },

  ip: { slug: 'echoes-of-aether', title: 'Echoes of Aether', classification: 'Video game IP' },
  additionalIps: [
    { slug: 'lanternwake-chronicles', title: 'Lanternwake Chronicles', classification: 'Video game IP', status: 'maintained' },
  ],

  units: [
    { key: 'u-leadership', title: 'Studio Leadership' },
    { key: 'u-creative', title: 'Creative', parentKey: 'u-leadership' },
    { key: 'u-editorial', title: 'Editorial', parentKey: 'u-creative' },
    { key: 'u-design-media', title: 'Design, Media & Presentation', parentKey: 'u-creative' },
    { key: 'u-technology', title: 'Technology', parentKey: 'u-leadership' },
    { key: 'u-production', title: 'Production', parentKey: 'u-leadership' },
    { key: 'u-marketing', title: 'Marketing & Community', parentKey: 'u-leadership' },
    { key: 'u-qa', title: 'Quality Assurance', parentKey: 'u-production' },
  ],

  positions: [
    {
      key: 'pos-cos',
      title: 'Chief of Staff / Studio Operations',
      unitKey: 'u-leadership',
      templateKey: 'chief_of_staff',
      responsibilities: [
        'Turn studio priorities into owned, scheduled work across every production track',
        'Keep the publisher milestone plan, runway and capacity picture current',
        'Route external actions through human approval before anything leaves the studio',
        'Chair the weekly production review and record decisions in the Decision Journal',
      ],
      capabilities: ['delegation', 'planning', 'reporting', 'risk_review', 'finance_summary'],
    },
    {
      key: 'pos-creative-director',
      title: 'Creative Director',
      unitKey: 'u-creative',
      responsibilities: [
        'Own the creative vision and canon of Echoes of Aether',
        'Approve lore, narrative structure and art direction changes',
        'Arbitrate creative trade-offs with technology and production',
        'Review trailers and key art before they go to marketing',
      ],
      capabilities: ['creative_direction', 'lore_review', 'art_review'],
    },
    {
      key: 'pos-technical-director',
      title: 'Technical Director',
      unitKey: 'u-technology',
      templateKey: 'cto',
      responsibilities: [
        'Own engine, tools, build pipeline and runtime performance',
        'Set and police frame-time budgets per system',
        'Assess technical risk on every milestone',
        'Lead platform certification readiness',
      ],
      capabilities: ['performance_analysis', 'architecture', 'build_pipeline', 'platform_compliance'],
    },
    {
      key: 'pos-lead-writer',
      title: 'Lead Writer',
      unitKey: 'u-creative',
      templateKey: 'content_writer',
      responsibilities: [
        'Write and maintain quest scripts, barks and in-world texts',
        'Keep every script consistent with the lore bible',
        'Prepare VO scripts and attend recording sessions',
        'Maintain the translator glossary',
      ],
      capabilities: ['narrative_writing', 'dialogue', 'lore_review'],
    },
    {
      key: 'pos-game-designer',
      title: 'Game Designer',
      unitKey: 'u-creative',
      responsibilities: [
        'Design traversal, puzzles and quest logic',
        'Own design specs and keep them current with decisions',
        'Run playtest analysis and turn findings into backlog items',
        'Tune camera, controls and accessibility options',
      ],
      capabilities: ['systems_design', 'level_design', 'playtest_analysis'],
    },
    {
      key: 'pos-art-coordinator',
      title: 'Art Production Coordinator',
      unitKey: 'u-creative',
      responsibilities: [
        'Brief and review outsourced art batches',
        'Track art throughput against the production plan',
        'Coordinate animation, VFX and lighting passes',
        'Enforce naming and technical art conventions',
      ],
      capabilities: ['art_review', 'vendor_coordination', 'scheduling'],
    },
    {
      key: 'pos-creative-production-director',
      title: 'Creative Production Director',
      unitKey: 'u-design-media',
      templateKey: 'creative_production_director',
      responsibilities: [
        'Receive multimedia requests from Marketing, Research and Leadership',
        'Open Media Projects, assign specialists and track production stages',
        'Preserve editable sources, provenance and export versions',
        'Route public media through Review Board critique and HITL approval',
      ],
      capabilities: ['creative_direction', 'art_review', 'planning', 'delegation'],
    },
    {
      key: 'pos-videographer',
      title: 'Videographer & Editor',
      unitKey: 'u-design-media',
      templateKey: 'videographer',
      responsibilities: [
        'Storyboard and assemble trailers and promotional cuts',
        'Use deterministic editing tools before generative video when available',
        'Mux narration, subtitles and exports for Creative Studio projects',
      ],
      capabilities: ['art_review', 'scheduling'],
    },
    {
      key: 'pos-voice-audio',
      title: 'Voice & Audio Producer',
      unitKey: 'u-design-media',
      responsibilities: [
        'Produce TTS narration and mix audio beds for Media Projects',
        'Maintain voice profiles with consent flags',
        'Prepare VO packs for localisation handoff',
      ],
      capabilities: ['narrative_writing'],
    },
    {
      key: 'pos-producer',
      title: 'Producer',
      unitKey: 'u-production',
      templateKey: 'operations_assistant',
      responsibilities: [
        'Own the milestone schedule and dependency map',
        'Manage vendor statements of work and deliveries',
        'Prepare milestone submissions and reports for the publisher',
        'Keep task estimates and project budgets honest',
        'Run casting and localisation logistics',
      ],
      capabilities: ['scheduling', 'vendor_management', 'reporting', 'budget_tracking'],
    },
    {
      key: 'pos-marketing-lead',
      title: 'Marketing & Community Lead',
      unitKey: 'u-marketing',
      templateKey: 'marketing_manager',
      responsibilities: [
        'Plan and draft campaigns for the reveal and launch window',
        'Run community playtest recruitment and sentiment digests',
        'Keep all public copy inside the brand voice guide',
        'Submit every outbound post for human approval',
      ],
      capabilities: ['marketing', 'plan', 'delegate'],
    },
    {
      key: 'pos-qa-lead',
      title: 'QA Lead',
      unitKey: 'u-qa',
      templateKey: 'qa_engineer',
      responsibilities: [
        'Triage incoming bugs and maintain the crash backlog',
        'Plan test passes for milestones and playtest builds',
        'Coordinate the external QA vendor',
        'Report weekly quality metrics to production',
      ],
      capabilities: ['bug_triage', 'test_planning', 'vendor_coordination'],
    },
    {
      key: 'pos-gameplay-engineer',
      title: 'Gameplay Engineer',
      unitKey: 'u-technology',
      templateKey: 'software_engineer',
      responsibilities: [
        'Implement gameplay, tools and build-pipeline changes on a wf/* branch in a separate worktree',
        'Send every change to QA verification before it reaches local main',
        'Fix QA findings on the same branch without waiting for the owner',
      ],
      capabilities: ['gameplay_programming', 'tools_programming'],
    },
    {
      key: 'pos-engineering-qa',
      title: 'QA Engineer (Engineering)',
      unitKey: 'u-technology',
      templateKey: 'qa_engineer',
      responsibilities: [
        'Verify engineering changes against their acceptance criteria and the check suite',
        'Bounce objective failures straight back to the engineer, up to the configured number of rounds',
        'Auto-merge objectively verifiable, high-confidence QA work into local main only while the owner has granted approve_engineering_qa',
        'Escalate qualitative/subjective work, non-high-confidence runs, and security, schema, packaging and large changes to the owner with a pass or failure report',
      ],
      capabilities: ['test_planning', 'code_review'],
    },
    {
      key: 'pos-chief-editor',
      title: 'Chief Editor',
      unitKey: 'u-editorial',
      templateKey: 'chief_editor',
      responsibilities: [
        'Receive Audience Review Board reports and synthesise one concrete revision brief for the Writer',
        'Flag polarising, minority and contradictory panel views without averaging them away',
        'Bound revision rounds and hand finished pieces to the owner for HITL publication review',
        'Never rewrite drafts directly in the brief step and never approve outbound publication',
      ],
      capabilities: ['review', 'writing', 'delegation'],
    },
    {
      key: 'pos-editorial-writer',
      title: 'Editorial Writer',
      unitKey: 'u-editorial',
      templateKey: 'content_writer',
      responsibilities: [
        'Draft dev diaries, lore notes and community articles against studio Context Seeds',
        'Revise pinned draft versions against the Chief Editor revision brief',
        'Never publish or send outbound copy without human HITL approval',
      ],
      capabilities: ['writing', 'narrative_writing'],
    },
    {
      key: 'pos-graphic-designer',
      title: 'Graphic Designer',
      unitKey: 'u-editorial',
      templateKey: 'graphic_designer',
      responsibilities: [
        'Design article headers, diagrams and promotional graphics for Editorial pieces',
        'Keep visual assets linked to the exact piece version (visual panel review deferred past v1)',
      ],
      capabilities: ['design', 'art_review'],
    },
    {
      key: 'pos-audience-review',
      title: 'Audience Review Analyst',
      unitKey: 'u-editorial',
      templateKey: 'audience_review_analyst',
      responsibilities: [
        'Run the Audience Review Board on quest scripts, trailers and community copy',
        'Select complementary reader hats without treating output as market research',
        'Surface consensus, minority and polarising reactions for creative review',
        'Never rewrite canon or approve publication from a simulated panel alone',
      ],
      capabilities: ['review', 'writing', 'lore_review'],
    },
  ],

  employees: [
    {
      key: 'cos',
      name: 'Imogen Achterberg',
      title: 'Chief of Staff / Studio Operations',
      positionKey: 'pos-cos',
      providerId: 'copilot',
      modelId: 'composer-2',
      projects: 'all',
      restricted: true,
      authority: ['delegate_task'],
      capabilities: ['delegation', 'planning', 'reporting', 'risk_review', 'finance_summary'],
    },
    {
      key: 'cd',
      name: 'Rafael Okonkwo-Reyes',
      title: 'Creative Director',
      positionKey: 'pos-creative-director',
      reportsTo: 'cos',
      providerId: 'anthropic',
      modelId: 'claude-opus-4.5',
      projects: ['p-vertical-slice', 'p-aether-tether', 'p-act2-narrative', 'p-alpha-milestone', 'p-drowned-city-art', 'p-reveal-campaign'],
      capabilities: ['creative_direction', 'lore_review', 'art_review'],
    },
    {
      key: 'td',
      name: 'Mei-Lin Harcastle',
      title: 'Technical Director',
      positionKey: 'pos-technical-director',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5.1-codex',
      projects: ['p-lanternwake-support', 'p-vertical-slice', 'p-aether-tether', 'p-alpha-milestone', 'p-drowned-city-art', 'p-localisation', 'p-console-cert'],
      capabilities: ['performance_analysis', 'architecture', 'build_pipeline', 'platform_compliance'],
    },
    {
      key: 'writer',
      name: 'Tobias Venn',
      title: 'Lead Writer',
      positionKey: 'pos-lead-writer',
      reportsTo: 'cd',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-5',
      projects: ['p-vertical-slice', 'p-act2-narrative', 'p-localisation', 'p-reveal-campaign'],
      capabilities: ['narrative_writing', 'dialogue', 'lore_review'],
    },
    {
      key: 'designer',
      name: 'Priya Lindqvist',
      title: 'Game Designer',
      positionKey: 'pos-game-designer',
      reportsTo: 'cd',
      providerId: 'openai',
      modelId: 'gpt-5.1',
      projects: ['p-lanternwake-support', 'p-vertical-slice', 'p-aether-tether', 'p-act2-narrative', 'p-alpha-milestone', 'p-community-playtests', 'p-console-cert'],
      capabilities: ['systems_design', 'level_design', 'playtest_analysis'],
    },
    {
      key: 'art',
      name: 'Joaquín Moreau-Bell',
      title: 'Art Production Coordinator',
      positionKey: 'pos-art-coordinator',
      reportsTo: 'cd',
      providerId: 'grok',
      modelId: 'grok-4',
      projects: ['p-vertical-slice', 'p-aether-tether', 'p-drowned-city-art', 'p-reveal-campaign'],
      capabilities: ['art_review', 'vendor_coordination', 'scheduling'],
    },
    {
      key: 'media-dir',
      name: 'Sable Nguyen-Forster',
      title: 'Creative Production Director',
      positionKey: 'pos-creative-production-director',
      reportsTo: 'cd',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-5',
      projects: ['p-reveal-campaign', 'p-drowned-city-art'],
      capabilities: ['creative_direction', 'art_review', 'planning', 'delegation'],
    },
    {
      key: 'video-ed',
      name: 'Cassian Ortega-Blake',
      title: 'Videographer & Editor',
      positionKey: 'pos-videographer',
      reportsTo: 'media-dir',
      providerId: 'openai',
      modelId: 'gpt-5.1',
      projects: ['p-reveal-campaign'],
      capabilities: ['art_review', 'scheduling'],
    },
    {
      key: 'voice-audio',
      name: 'Noor El-Masri Holt',
      title: 'Voice & Audio Producer',
      positionKey: 'pos-voice-audio',
      reportsTo: 'media-dir',
      providerId: 'grok',
      modelId: 'grok-4',
      projects: ['p-reveal-campaign', 'p-localisation'],
      capabilities: ['narrative_writing'],
    },
    {
      key: 'producer',
      name: 'Hana Adeyemi-Clarke',
      title: 'Producer',
      positionKey: 'pos-producer',
      reportsTo: 'cos',
      providerId: 'copilot',
      modelId: 'composer-2',
      projects: 'all',
      restricted: true,
      capabilities: ['scheduling', 'vendor_management', 'reporting', 'budget_tracking'],
    },
    {
      key: 'marketing',
      name: 'Sorcha Delacroix-Nwosu',
      title: 'Marketing & Community Lead',
      positionKey: 'pos-marketing-lead',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5.1',
      projects: ['p-lanternwake-support', 'p-community-playtests', 'p-reveal-campaign'],
      // Marketing Manager may hold delegate_task (Marq) and must still Dispatch via tool-loop.
      authority: ['delegate_task'],
      capabilities: ['marketing', 'plan', 'delegate'],
    },
    {
      key: 'chief-editor',
      name: 'Maren Lindholm',
      title: 'Chief Editor',
      positionKey: 'pos-chief-editor',
      reportsTo: 'cd',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-5',
      projects: ['p-act2-narrative', 'p-reveal-campaign', 'p-community-playtests'],
      authority: ['delegate_task'],
      capabilities: ['review', 'writing', 'delegation'],
    },
    {
      key: 'editorial-writer',
      name: 'Callum Peverell',
      title: 'Editorial Writer',
      positionKey: 'pos-editorial-writer',
      reportsTo: 'chief-editor',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-5',
      projects: ['p-act2-narrative', 'p-reveal-campaign', 'p-community-playtests'],
      capabilities: ['writing', 'narrative_writing'],
    },
    {
      key: 'graphic-designer',
      name: 'Nadia Benali',
      title: 'Graphic Designer',
      positionKey: 'pos-graphic-designer',
      reportsTo: 'chief-editor',
      providerId: 'openai',
      modelId: 'gpt-image-1',
      modelSelection: 'router',
      projects: ['p-reveal-campaign', 'p-drowned-city-art'],
      capabilities: ['design', 'art_review', 'image'],
    },
    {
      key: 'audience-review',
      name: 'Elodie Marstrand',
      title: 'Audience Review Analyst',
      positionKey: 'pos-audience-review',
      reportsTo: 'chief-editor',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-5',
      projects: ['p-act2-narrative', 'p-reveal-campaign', 'p-community-playtests', 'p-vertical-slice'],
      capabilities: ['review', 'writing', 'lore_review'],
    },
    {
      key: 'qa',
      name: 'Kasimir Oyelaran',
      title: 'QA Lead',
      positionKey: 'pos-qa-lead',
      reportsTo: 'producer',
      providerId: 'grok',
      modelId: 'grok-4-fast',
      projects: ['p-lanternwake-support', 'p-vertical-slice', 'p-aether-tether', 'p-alpha-milestone', 'p-community-playtests', 'p-localisation', 'p-console-cert'],
      capabilities: ['bug_triage', 'test_planning', 'vendor_coordination'],
    },
    {
      key: 'eng',
      name: 'Dalia Vasquez-Orne',
      title: 'Gameplay Engineer',
      positionKey: 'pos-gameplay-engineer',
      reportsTo: 'td',
      providerId: 'copilot',
      modelId: 'gpt-6.3-astra',
      modelSelection: 'router',
      projects: ['p-lanternwake-support', 'p-aether-tether'],
      capabilities: ['code', 'tests', 'gameplay_programming', 'tools_programming'],
    },
    {
      key: 'qa-eng',
      name: 'Idris Quennell',
      title: 'QA Engineer (Engineering)',
      positionKey: 'pos-engineering-qa',
      reportsTo: 'td',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-5',
      projects: ['p-lanternwake-support', 'p-aether-tether'],
      // Granted by the owner in Organization. Never inferred from the name or the role.
      authority: ['approve_engineering_qa'],
      capabilities: ['test_planning', 'code_review'],
    },
  ],

  projects: [
    {
      key: 'p-lanternwake-support',
      title: 'Lanternwake 1.3 legacy patch',
      status: 'completed',
      phase: 'Closed',
      priority: 'low',
      health: 'completed',
      lead: 'producer',
      summary:
        'Final maintenance patch for Lanternwake: cloud-save corruption fix, subtitle options and a maintenance-mode notice. Feature updates stopped afterwards.',
      nextAction: 'None. Lanternwake is in maintenance mode; only certification-critical fixes are accepted.',
      startDay: -420,
      endDay: -330,
      tasks: [
        ['t-lw-crash-fix', 'Fix save corruption on cloud sync', 'completed', 'td', -420, -400, 24, { priority: 'high', tags: ['lanternwake'] }],
        ['t-lw-accessibility', 'Add subtitle size and colour options', 'completed', 'designer', -415, -395, 18, { tags: ['accessibility'] }],
        ['t-lw-save-guard', 'Guard cloud-sync save writes against partial files', 'completed', 'eng', -395, -390, 6, { priority: 'high', tags: ['lanternwake', 'qa-approved'] }],
        ['t-lw-regression', 'Regression pass on 1.3 release candidate', 'completed', 'qa', -370, -352, 30, { dependsOn: ['t-lw-crash-fix'] }],
        ['t-lw-cert', 'Submit 1.3 patch for platform certification', 'completed', 'producer', -355, -340, 10, { dependsOn: ['t-lw-regression'], refs: ['x-arclight'] }],
        ['t-lw-patch-notes', 'Write 1.3 patch notes and store copy', 'completed', 'marketing', -360, -350, 6],
        ['t-lw-sunset-notice', 'Publish Lanternwake maintenance-mode notice', 'completed', 'marketing', -340, -332, 4, { refs: ['x-hearth'] }],
      ],
    },
    {
      key: 'p-vertical-slice',
      title: 'Echoes vertical slice (M3)',
      status: 'completed',
      phase: 'Accepted by publisher',
      priority: 'high',
      health: 'completed',
      lead: 'cd',
      summary:
        'The Cistern Gate vertical slice that unlocked the M3 milestone payment. Proved the tether, the drowned-city art direction and 30 fps on target hardware.',
      nextAction: 'None. Slice learnings fed the Aether Tether and Alpha tracks.',
      startDay: -300,
      endDay: -120,
      budgetHours: 800,
      tasks: [
        ['t-vs-tether-proto', 'Prototype tether grapple and swing', 'completed', 'designer', -300, -250, 120, { priority: 'high' }],
        ['t-vs-cistern-level', 'Block out Cistern Gate slice level', 'completed', 'designer', -280, -220, 90],
        ['t-vs-script', 'Write slice script and barks', 'completed', 'writer', -270, -230, 60],
        ['t-vs-env-art', 'Final art pass on Cistern Gate', 'completed', 'art', -230, -150, 160, { refs: ['x-tidewright'] }],
        ['t-vs-audio', 'Slice soundscape and music sketch', 'completed', 'cd', -230, -160, 40, { refs: ['x-lowtide'] }],
        ['t-vs-vo-temp', 'Record temp VO for slice', 'completed', 'writer', -220, -200, 24, { refs: ['x-cobalt-voice'], dependsOn: ['t-vs-script'] }],
        ['t-vs-perf', 'Hit 30 fps on slice target hardware', 'completed', 'td', -200, -140, 110, { priority: 'high' }],
        ['t-vs-qa', 'Slice stability pass', 'completed', 'qa', -160, -130, 48, { dependsOn: ['t-vs-perf'], sprintKey: 'sp-m3-polish' }],
        ['t-vs-publisher-review', 'Present vertical slice to Halcyon greenlight panel', 'completed', 'producer', -130, -120, 16, { dependsOn: ['t-vs-qa'], refs: ['x-halcyon', 'doc-publisher-contract'], sprintKey: 'sp-m3-polish' }],
      ],
    },
    {
      key: 'p-aether-tether',
      title: 'Aether Tether traversal',
      status: 'active',
      phase: 'Production',
      priority: 'critical',
      health: 'at_risk',
      lead: 'designer',
      summary:
        'Production of the full tether moveset: anchor, swing, zip and reel. The swing rope simulation is over its frame budget and remaining work exceeds the 520-hour track budget.',
      nextAction: 'Decide how to bring the rope simulation inside 2.5 ms without losing the swing feel players rate highly.',
      startDay: -120,
      endDay: 60,
      budgetHours: 520,
      tasks: [
        ['t-tether-spec-v3', 'Update Aether Tether design spec to v3', 'completed', 'designer', -110, -90, 24, { refs: ['doc-tether-design-spec'] }],
        ['t-tether-rope-sim', 'Rope simulation rewrite for full swing physics', 'completed', 'td', -100, -40, 140, { priority: 'high', dependsOn: ['t-tether-spec-v3'] }],
        ['t-tether-zip', 'Zip-to-anchor traversal move', 'completed', 'designer', -90, -50, 50],
        ['t-tether-swing-anim', 'Swing animation set (12 states)', 'in_progress', 'art', -60, 20, 110, { refs: ['x-tidewright'], sprintKey: 'sp-alpha-run-in' }],
        ['t-tether-perf-budget', 'Get rope simulation under 2.5 ms on base console', 'in_progress', 'td', -40, 15, 90, { priority: 'critical', dependsOn: ['t-tether-rope-sim'], refs: ['doc-tech-tether-perf'], sprintKey: 'sp-alpha-run-in' }],
        ['t-tether-camera', 'Swing camera tuning', 'in_progress', 'designer', -30, 20, 45, { dependsOn: ['t-tether-swing-anim'], sprintKey: 'sp-alpha-run-in' }],
        ['t-tether-audio', 'Tether tension audio layers', 'blocked', 'cd', -10, 25, 30, { description: 'Waiting on revised stems from Lowtide Sound Works after the swing timing change in October.', refs: ['x-lowtide'], sprintKey: 'sp-alpha-run-in' }],
        ['t-tether-alpha-signoff', 'Aether Tether Alpha Sign-off', 'planned', 'producer', 26, 26, 2, { priority: 'high', isMilestone: true, dependsOn: ['t-tether-perf-budget', 't-tether-camera'], sprintKey: 'sp-alpha-run-in' }],
        ['t-tether-anchor-art', 'Anchor point readability pass', 'planned', 'art', 5, 30, 40, { sprintKey: 'sp-next-planned' }],
        ['t-tether-tutorial', 'Tether tutorial sequence in Cistern Gate', 'planned', 'designer', 10, 40, 40, { dependsOn: ['t-tether-camera'], sprintKey: 'sp-next-planned' }],
        ['t-tether-qa', 'Traversal soak test and edge-case sweep', 'planned', 'qa', 20, 50, 60, { dependsOn: ['t-tether-perf-budget'], sprintKey: 'sp-next-planned' }],
        ['t-tether-assist', 'Assisted swing mode for motor accessibility', 'backlog', 'designer', 30, 60, 35, { tags: ['accessibility'] }],
      ],
    },
    {
      key: 'p-act2-narrative',
      title: 'Act II narrative and quests',
      status: 'active',
      phase: 'Scripting',
      priority: 'high',
      health: 'on_track',
      lead: 'writer',
      summary:
        'Quest scripts, barks and VO preparation for Act II, centred on the Choir District. Scripts must pass lore review before VO recording.',
      nextAction: 'Run the lore consistency review of the Act II drafts before casting closes.',
      startDay: -90,
      endDay: 75,
      budgetHours: 480,
      tasks: [
        ['t-act2-outline', 'Act II beat outline sign-off', 'completed', 'writer', -90, -60, 30],
        ['t-act2-choir-script', 'Draft quest script: The Sunken Choir', 'completed', 'writer', -60, -20, 50, { refs: ['doc-quest-act2-choir'], dependsOn: ['t-act2-outline'] }],
        ['t-act2-lighthouse-script', 'Draft quest script: The Drowned Lighthouse', 'in_progress', 'writer', -30, 10, 45, { refs: ['doc-quest-act2-lighthouse'] }],
        ['t-act2-quest-impl', 'Implement Sunken Choir quest logic', 'in_progress', 'designer', -20, 30, 60, { dependsOn: ['t-act2-choir-script'] }],
        ['t-act2-barks', 'Companion barks for Act II hubs', 'in_progress', 'writer', -15, 25, 40],
        ['t-act2-vo-casting', 'Cast Act II supporting roles', 'in_progress', 'producer', -25, 15, 20, { refs: ['x-cobalt-voice', 'x-noor-castellane'] }],
        ['t-act2-tone-pass', 'Tone pass on assistant-drafted barks', 'blocked', 'writer', -10, 12, 18, { description: 'On hold until the writing assistant tone evaluation is re-run; drafts from the new model drift from the voice guide.', refs: ['doc-model-change-note', 'doc-brand-voice'] }],
        ['t-act2-lore-review', 'Lore consistency review of Act II drafts', 'planned', 'cd', 5, 20, 16, { dependsOn: ['t-act2-choir-script'], refs: ['doc-lore-bible'] }],
        ['t-act2-vo-record', 'Record Act II VO session block', 'planned', 'writer', 35, 60, 36, { dependsOn: ['t-act2-vo-casting'], refs: ['x-cobalt-voice'] }],
        ['t-act2-journal-entries', 'In-world journal entries (24)', 'backlog', 'writer', 30, 70, 30],
      ],
    },
    {
      key: 'p-alpha-milestone',
      title: 'M4 Alpha milestone',
      status: 'active',
      phase: 'Alpha run-in',
      priority: 'critical',
      health: 'attention',
      lead: 'producer',
      summary:
        'Feature-complete Alpha build for Halcyon Arc by 17 December 2026. Acceptance releases the M4 milestone payment. Crash backlog and save migration are the main risks.',
      nextAction: 'Get the crash backlog under 20 and confirm the content lock and performance capture sequence.',
      startDay: -45,
      endDay: 45,
      budgetHours: 420,
      tasks: [
        ['t-alpha-plan', 'Publish M4 Alpha milestone plan', 'completed', 'producer', -45, -38, 12, { refs: ['doc-milestone-plan'] }],
        ['t-alpha-feature-list', 'Agree Alpha feature-complete list with Halcyon', 'completed', 'producer', -40, -25, 10, { refs: ['x-halcyon', 'x-oriel-fanshawe'], dependsOn: ['t-alpha-plan'] }],
        ['t-alpha-build-pipeline', 'Nightly build signing on CI', 'completed', 'td', -35, -10, 24],
        ['t-alpha-save-system', 'Save system migration to versioned format', 'in_progress', 'td', -30, 18, 60, { priority: 'high' }],
        ['t-alpha-acts-playable', 'Acts I and II playable end to end', 'in_progress', 'designer', -25, 35, 70],
        ['t-alpha-crash-burndown', 'Burn down crash backlog to under 20', 'in_progress', 'qa', -20, 30, 80, { priority: 'critical', refs: ['doc-qa-triage', 'x-checkpoint-nine'] }],
        ['t-alpha-perf-capture', 'Performance capture across all Alpha levels', 'planned', 'td', 20, 32, 30],
        ['t-alpha-content-lock', 'Alpha content lock', 'planned', 'producer', 35, 35, 8, { priority: 'high', isMilestone: true, dependsOn: ['t-alpha-perf-capture'] }],
        ['t-alpha-submission', 'Alpha build submission to Halcyon', 'planned', 'producer', 45, 45, 12, { priority: 'critical', isMilestone: true, dependsOn: ['t-alpha-content-lock'], refs: ['x-halcyon'] }],
        ['t-alpha-milestone-report', 'M4 milestone report and payment invoice', 'planned', 'cos', 40, 45, 8, { dependsOn: ['t-alpha-submission'], refs: ['doc-publisher-contract'] }],
      ],
    },
    {
      key: 'p-drowned-city-art',
      title: 'Drowned City environment art',
      status: 'active',
      phase: 'Production',
      priority: 'high',
      health: 'on_track',
      lead: 'art',
      summary:
        'Environment art for the flooded districts, with 180 props outsourced to Tidewright Art Collective in three batches and lighting, water and crystal VFX done in-house.',
      nextAction: 'Finish batch 2 review and start the Choir District lighting pass.',
      startDay: -150,
      endDay: 90,
      budgetHours: 600,
      tasks: [
        ['t-art-outsource-brief', 'Issue Drowned City prop brief to Tidewright', 'completed', 'art', -150, -135, 16, { refs: ['doc-art-outsourcing-brief', 'x-tidewright'] }],
        ['t-art-water-shader', 'Flooded-street water shader', 'completed', 'td', -120, -60, 80],
        ['t-art-batch1', 'Review Tidewright prop batch 1 (60 props)', 'completed', 'art', -110, -80, 30, { dependsOn: ['t-art-outsource-brief'], refs: ['x-tidewright', 'x-ines-kowalczyk-hart'] }],
        ['t-art-naming-rework', 'Rework batch 1 asset naming to studio convention', 'completed', 'art', -78, -70, 12, { description: 'Batch 1 arrived with vendor naming. Corrective action from the Lanternwake post-mortem applied before import.', dependsOn: ['t-art-batch1'] }],
        ['t-art-crystal-vfx', 'Aether crystal glow and shatter VFX', 'in_progress', 'art', -40, 25, 70],
        ['t-art-batch2', 'Review Tidewright prop batch 2 (70 props)', 'in_progress', 'art', -30, 10, 34, { refs: ['x-tidewright'] }],
        ['t-art-lighting', 'Lighting pass: Choir District', 'in_progress', 'art', -20, 40, 90],
        ['t-art-lod', 'LOD generation for outsourced props', 'planned', 'td', 15, 60, 40, { dependsOn: ['t-art-batch2'] }],
        ['t-art-batch3', 'Review Tidewright prop batch 3 (50 props)', 'planned', 'art', 30, 70, 28, { dependsOn: ['t-art-batch2'] }],
      ],
    },
    {
      key: 'p-community-playtests',
      title: 'Community playtest programme',
      status: 'active',
      phase: 'Monthly cadence',
      priority: 'medium',
      health: 'on_track',
      lead: 'marketing',
      summary:
        'Closed monthly playtests with forum volunteers, feeding design and QA with structured findings and keeping the community close to development.',
      nextAction: 'Recruit testers and prepare the Playtest 8 build.',
      startDay: -200,
      endDay: 120,
      tasks: [
        ['t-pt-survey-tool', 'Move playtest survey to self-hosted form tool', 'completed', 'marketing', -90, -76, 10],
        ['t-pt6-run', 'Run Closed Playtest 6', 'completed', 'marketing', -80, -72, 20, { refs: ['x-hearth'] }],
        ['t-pt6-report', 'Closed Playtest 6 findings', 'completed', 'designer', -72, -62, 14, { dependsOn: ['t-pt6-run'] }],
        ['t-pt7-run', 'Run Closed Playtest 7', 'completed', 'marketing', -22, -15, 20, { refs: ['x-hearth'] }],
        ['t-pt7-report', 'Write Closed Playtest 7 report', 'completed', 'designer', -15, -6, 14, { dependsOn: ['t-pt7-run'], refs: ['doc-playtest-report-7'] }],
        ['t-pt8-recruit', 'Recruit 400 testers for Playtest 8', 'in_progress', 'marketing', -10, 20, 16, { refs: ['x-hearth'] }],
        ['t-pt8-build', 'Prepare Playtest 8 build branch', 'planned', 'qa', 18, 28, 20, { dependsOn: ['t-pt8-recruit'] }],
        ['t-pt-sentiment-digest', 'Community sentiment digest (November)', 'planned', 'marketing', 25, 30, 6, { refs: ['doc-community-digest'] }],
      ],
    },
    {
      key: 'p-localisation',
      title: 'Localisation pipeline (FIGS)',
      status: 'blocked',
      phase: 'Vendor contracting',
      priority: 'medium',
      health: 'blocked',
      lead: 'producer',
      summary:
        'French, Italian, German and Spanish localisation with Polyglot Lantern Localisation. Blocked until Halcyon confirms whether in-game localisation costs are recoupable.',
      nextAction: 'Chase Halcyon business affairs for a written answer on localisation recoupment.',
      startDay: -60,
      endDay: 120,
      tasks: [
        ['t-loc-vendor-select', 'Select localisation vendor', 'completed', 'producer', -60, -40, 12, { refs: ['x-polyglot-lantern'] }],
        ['t-loc-string-export', 'String table export tooling', 'completed', 'td', -50, -20, 30],
        ['t-loc-contract', 'Sign localisation statement of work', 'blocked', 'producer', -20, 5, 6, { description: 'Halcyon must confirm in writing whether localisation vendor costs are recoupable under the agreement before we sign. Awaiting business affairs.', refs: ['x-polyglot-lantern', 'x-dmitri-ashgrove', 'doc-localisation-status'] }],
        ['t-loc-glossary', 'Lore glossary for translators', 'in_progress', 'writer', -15, 20, 20, { refs: ['doc-lore-bible'] }],
        ['t-loc-pilot', 'Pilot translation of Act I (FR/DE)', 'blocked', 'producer', 5, 40, 10, { description: 'Cannot start until the statement of work is signed.', dependsOn: ['t-loc-contract'] }],
        ['t-loc-lqa', 'Linguistic QA plan', 'backlog', 'qa', 40, 90, 16, { dependsOn: ['t-loc-pilot'] }],
      ],
    },
    {
      key: 'p-reveal-campaign',
      title: 'Story trailer reveal',
      status: 'planned',
      phase: 'Briefing',
      priority: 'high',
      health: 'on_track',
      lead: 'marketing',
      summary:
        'First story trailer for Echoes of Aether, introducing Maren and the drowned city. Every outbound post requires human approval before anything is scheduled.',
      nextAction: 'Finalise the marketing brief and agree a reveal window that does not collide with Alpha.',
      startDay: -5,
      endDay: 85,
      tasks: [
        ['t-rev-brief', 'Finalise story trailer marketing brief', 'in_progress', 'marketing', -5, 20, 12, { refs: ['doc-marketing-brief-reveal'] }],
        ['t-rev-trailer-cut', 'Story trailer edit (90 seconds)', 'planned', 'cd', 20, 55, 60, { dependsOn: ['t-rev-brief'] }],
        ['t-rev-key-art', 'Reveal key art', 'planned', 'art', 20, 50, 40, { dependsOn: ['t-rev-brief'] }],
        ['t-rev-press-kit', 'Press kit and fact sheet', 'planned', 'marketing', 40, 60, 16, { refs: ['x-pixel-ledger'] }],
        ['t-rev-creator-preview', 'Creator preview programme', 'planned', 'marketing', 50, 70, 12, { refs: ['x-moth-lantern'] }],
        ['t-rev-social-copy', 'Reveal-day social copy for approval', 'planned', 'marketing', 55, 68, 8, { refs: ['doc-brand-voice'], dependsOn: ['t-rev-trailer-cut'] }],
      ],
    },
    {
      key: 'p-console-cert',
      title: 'Platform certification readiness',
      status: 'planned',
      phase: 'Scoping',
      priority: 'medium',
      health: 'on_track',
      lead: 'td',
      summary:
        'Early certification audit for the Arclight console, started six months before Gold as a corrective action from Lanternwake failing certification twice.',
      nextAction: 'Book the requirements gap audit for January.',
      startDay: 50,
      endDay: 240,
      tasks: [
        ['t-cert-devkits', 'Request two additional devkits', 'backlog', 'producer', 50, 70, 4, { refs: ['x-arclight', 'x-saskia-brennan-ito'] }],
        ['t-cert-trc-audit', 'Platform requirements gap audit', 'planned', 'qa', 60, 90, 40, { refs: ['x-arclight', 'doc-lanternwake-postmortem'] }],
        ['t-cert-suspend-resume', 'Suspend and resume compliance', 'backlog', 'td', 90, 140, 50, { dependsOn: ['t-cert-trc-audit'] }],
        ['t-cert-trophies', 'Achievement list and art', 'backlog', 'designer', 100, 150, 20],
        ['t-cert-age-rating', 'Age rating questionnaire', 'backlog', 'producer', 120, 150, 8],
      ],
    },
  ],

  sprints: [
    {
      key: 'sp-m3-polish',
      title: 'M3 Polish Sprint',
      status: 'completed',
      projectKey: 'p-vertical-slice',
      goal: 'Stabilise the Cistern Gate slice and land publisher acceptance.',
      startDay: -160,
      endDay: -120,
      capacityHours: 80,
      summary: 'Slice QA and Halcyon greenlight presentation closed the M3 payment.',
    },
    {
      key: 'sp-alpha-run-in',
      title: 'Alpha run-in sprint',
      status: 'active',
      projectKey: 'p-aether-tether',
      goal: 'Bring tether feel and frame budget inside Alpha acceptance criteria.',
      startDay: -21,
      endDay: 7,
      capacityHours: 320,
    },
    {
      key: 'sp-next-planned',
      title: 'Post-Alpha tether polish',
      status: 'planned',
      projectKey: 'p-aether-tether',
      goal: 'Tutorial, readability, and soak testing after Alpha submission.',
      startDay: 8,
      endDay: 28,
      capacityHours: 160,
    },
  ],

  externals: [
    { key: 'x-halcyon', kind: 'organisation', title: 'Halcyon Arc Publishing', type: 'publisher', status: 'active', notes: 'Publisher of Echoes of Aether under a seven-milestone agreement signed in May 2025. Milestone payments on acceptance.', website: 'https://halcyonarc.example.com', fields: { relationship_since: '2025', milestones_paid: 3 } },
    { key: 'x-oriel-fanshawe', kind: 'contact', title: 'Oriel Fanshawe', type: 'External producer', status: 'active', notes: 'Day-to-day publisher producer. Runs milestone acceptance reviews.', organisationKey: 'x-halcyon', email: 'oriel.fanshawe@halcyonarc.example.com' },
    { key: 'x-dmitri-ashgrove', kind: 'contact', title: 'Dmitri Ashgrove', type: 'Business affairs manager', status: 'active', notes: 'Owns contract interpretation questions, including the localisation recoupment query.', organisationKey: 'x-halcyon', email: 'dmitri.ashgrove@halcyonarc.example.com' },
    { key: 'x-tidewright', kind: 'organisation', title: 'Tidewright Art Collective', type: 'supplier', status: 'active', notes: 'Outsourced environment props and swing animation support. Paid per accepted batch.', website: 'https://tidewright.example.net' },
    { key: 'x-ines-kowalczyk-hart', kind: 'contact', title: 'Ines Kowalczyk-Hart', type: 'Art lead', status: 'active', notes: 'Tidewright art lead for the Drowned City props.', organisationKey: 'x-tidewright', email: 'ines@tidewright.example.net' },
    { key: 'x-lowtide', kind: 'organisation', title: 'Lowtide Sound Works', type: 'supplier', status: 'active', notes: 'Audio house for music and tether sound design. Also scored Lanternwake.', website: 'https://lowtide.example.org' },
    { key: 'x-ezra-mbeki-lund', kind: 'contact', title: 'Ezra Mbeki-Lund', type: 'Composer', status: 'active', notes: 'Lead composer. Prefers stem revisions batched fortnightly.', organisationKey: 'x-lowtide', email: 'ezra@lowtide.example.org' },
    { key: 'x-polyglot-lantern', kind: 'organisation', title: 'Polyglot Lantern Localisation', type: 'supplier', status: 'prospect', notes: 'Selected localisation vendor for FIGS. Statement of work drafted, not signed.', website: 'https://polyglotlantern.example.com' },
    { key: 'x-lucia-thorne', kind: 'contact', title: 'Lucía Thorne', type: 'Localisation project manager', status: 'prospect', notes: 'Vendor-side project manager for the pilot.', organisationKey: 'x-polyglot-lantern', email: 'lucia.thorne@polyglotlantern.example.com' },
    { key: 'x-checkpoint-nine', kind: 'organisation', title: 'Checkpoint Nine QA', type: 'supplier', status: 'active', notes: 'External compatibility and soak testing. Retained for 240 hours in FY26 Q4.', website: 'https://checkpointnine.example.net' },
    { key: 'x-farid-oduya', kind: 'contact', title: 'Farid Oduya', type: 'QA vendor manager', status: 'active', notes: 'Sends weekly compatibility findings every Friday.', organisationKey: 'x-checkpoint-nine', email: 'farid.oduya@checkpointnine.example.net' },
    { key: 'x-arclight', kind: 'organisation', title: 'Arclight Platform Partner Programme', type: 'partner', status: 'active', notes: 'Console platform partner. Owns certification requirements and devkit allocation.', website: 'https://partners.arclight.test' },
    { key: 'x-saskia-brennan-ito', kind: 'contact', title: 'Saskia Brennan-Ito', type: 'Account manager', status: 'active', notes: 'Platform account manager for devkits and showcase slots.', organisationKey: 'x-arclight', email: 'saskia@arclight.test' },
    { key: 'x-quillstone', kind: 'organisation', title: 'Quillstone Physics', type: 'supplier', status: 'active', notes: 'Physics middleware licensed for collision. The tether rope solver is our own code on top of it.', website: 'https://quillstone.example.com' },
    { key: 'x-hearth', kind: 'organisation', title: 'Emberforge Hearth community forum', type: 'community', status: 'active', notes: 'Self-hosted community forum and playtest sign-up. About 14,800 members.', website: 'https://hearth.emberforge.example.com' },
    { key: 'x-pixel-ledger', kind: 'organisation', title: 'Pixel Ledger Magazine', type: 'press', status: 'active', notes: 'Fictional games magazine that previewed Lanternwake and covered the spring demo.', website: 'https://pixelledger.example.org' },
    { key: 'x-callum-reyes-ward', kind: 'contact', title: 'Callum Reyes-Ward', type: 'Features editor', status: 'active', notes: 'Interested in an exclusive on the story reveal. No commitment made.', organisationKey: 'x-pixel-ledger', email: 'callum@pixelledger.example.org' },
    { key: 'x-moth-lantern', kind: 'organisation', title: 'Moth & Lantern Plays', type: 'community', status: 'active', notes: 'Fictional narrative-games creator channel. Played the spring demo on stream.', website: 'https://mothandlantern.example.net' },
    { key: 'x-wren-halloway', kind: 'contact', title: 'Wren Halloway', type: 'Creator', status: 'active', notes: 'Runs Moth & Lantern Plays. Asked about early trailer access.', organisationKey: 'x-moth-lantern', email: 'wren@mothandlantern.example.net' },
    { key: 'x-bright-anvil', kind: 'organisation', title: 'Bright Anvil Talent', type: 'agency', status: 'inactive', notes: 'Recruiting agency. Engagement paused under the hiring hold.', website: 'https://brightanvil.example.com' },
    { key: 'x-amara-felsted', kind: 'contact', title: 'Amara Felsted', type: 'Recruiter', status: 'inactive', notes: 'Placed the art coordinator role in 2026.', organisationKey: 'x-bright-anvil', email: 'amara@brightanvil.example.com' },
    { key: 'x-northern-fund', kind: 'organisation', title: 'Northern Games Fund', type: 'funder', status: 'prospect', notes: 'Fictional regional fund offering accessibility development grants up to £50,000.', website: 'https://northerngamesfund.example.org' },
    { key: 'x-gideon-marsh-patel', kind: 'contact', title: 'Gideon Marsh-Patel', type: 'Programme officer', status: 'prospect', notes: 'Fund contact for the accessibility grant round closing in January.', organisationKey: 'x-northern-fund', email: 'gideon@northerngamesfund.example.org' },
    { key: 'x-cobalt-voice', kind: 'organisation', title: 'Cobalt Voice Casting', type: 'agency', status: 'active', notes: 'Voice casting and studio booking on union-standard terms.', website: 'https://cobaltvoice.example.com' },
    { key: 'x-noor-castellane', kind: 'contact', title: 'Noor Castellane', type: 'Casting director', status: 'active', notes: 'Running Act II supporting-role auditions.', organisationKey: 'x-cobalt-voice', email: 'noor@cobaltvoice.example.com' },
    { key: 'x-ledgerline', kind: 'organisation', title: 'Ledgerline Accountants', type: 'supplier', status: 'active', notes: 'Studio accountants. Prepare quarterly management accounts and the games tax relief claim.', website: 'https://ledgerline.example.net' },
  ],

  decisions: [
    { key: 'd-engine-fork', title: 'Build Echoes on the in-house Lanternwake engine fork', kind: 'decision', status: 'accepted', day: -760, context: 'Lanternwake shipped on our own lightweight engine. A commercial engine would have meant retraining and licence costs.', decision: 'Extend the Lanternwake engine for 3D traversal and license Quillstone Physics for collision.', consequences: 'Full control over the rope solver; we own every performance problem ourselves.' },
    { key: 'd-sign-halcyon', title: 'Sign with Halcyon Arc for Echoes of Aether', kind: 'decision', status: 'accepted', day: -520, context: 'Two publisher offers; Halcyon offered a larger advance and left IP ownership with the studio.', decision: 'Sign the seven-milestone agreement with Halcyon Arc Publishing.', consequences: 'Cash flow depends on milestone acceptance. Studio keeps the IP.' },
    { key: 'd-tether-core-verb', title: 'Make the Aether Tether the core traversal verb', kind: 'decision', status: 'accepted', day: -480, projectKey: 'p-aether-tether', context: 'Pitch testing showed the tether was the most memorable element.', decision: 'Build traversal, puzzles and combat positioning around the tether.', consequences: 'Tether quality is a launch-critical risk.' },
    { key: 'd-tether-swing-physics', title: 'Run tether swing on full rope physics simulation', kind: 'decision', status: 'accepted', day: -105, projectKey: 'p-aether-tether', context: 'The vertical slice used a canned arc; playtesters described it as on rails.', decision: 'Rewrite the swing as a full rope simulation with momentum carried through release.', consequences: 'Better feel; higher frame cost on base console.' },
    { key: 'd-tether-swing-cut', title: 'Cut free swing from the tether moveset for performance', kind: 'decision', status: 'proposed', day: -4, projectKey: 'p-aether-tether', context: 'Rope simulation costs 3.2 ms against a 2.5 ms budget on base console.', decision: 'Technical Director proposes keeping anchor and zip but removing free swing before Alpha.', consequences: 'Recovers the frame budget; Creative Director objects that swing is the signature feel.' },
    { key: 'd-resonance-ui-radial', title: 'Show crystal resonance as a radial UI meter', kind: 'decision', status: 'superseded', day: -230, projectKey: 'p-aether-tether', context: 'Players need to know when a crystal is charged enough to anchor.', decision: 'Display a radial meter around the reticle that fills as resonance builds.', consequences: 'Clear but adds HUD clutter.' },
    { key: 'd-resonance-ui-diegetic', title: 'Express crystal resonance through diegetic glow and audio', kind: 'decision', status: 'accepted', day: -60, projectKey: 'p-aether-tether', supersedes: 'd-resonance-ui-radial', context: 'Closed Playtest 6 found 61% of players misread the radial meter as a health or stamina gauge.', decision: 'Remove the radial meter. Resonance is shown by crystal glow intensity and a rising tone.', consequences: 'Resonance spec, tutorial and accessibility options need updating.' },
    { key: 'd-coop-cut', title: 'Drop co-op from launch scope', kind: 'decision', status: 'accepted', day: -400, context: 'Co-op tether interactions doubled design and networking cost.', decision: 'Launch single-player only. Revisit co-op after launch.', consequences: 'Removes networking work; some community disappointment.' },
    { key: 'd-outsource-props', title: 'Outsource Drowned City props to Tidewright', kind: 'decision', status: 'accepted', day: -155, projectKey: 'p-drowned-city-art', context: 'In-house art capacity cannot cover 180 props alongside lighting and VFX.', decision: 'Outsource 180 props in three batches with a strict naming convention.', consequences: 'Frees in-house time; adds review load and batch payments.' },
    { key: 'd-loc-figs', title: 'Localise into French, Italian, German and Spanish at launch', kind: 'decision', status: 'accepted', day: -70, projectKey: 'p-localisation', context: 'Lanternwake sold 38% of copies outside English-speaking markets.', decision: 'Ship FIGS text localisation at launch; no localised VO.', consequences: 'String freeze needed by Beta.' },
    { key: 'd-loc-expand', title: 'Add Brazilian Portuguese and Japanese text localisation', kind: 'decision', status: 'proposed', day: -12, projectKey: 'p-localisation', context: 'Forum sign-ups show growing interest from both regions.', decision: 'Add two languages if Halcyon agrees to fund them.', consequences: 'Adds roughly £11,000 vendor cost and LQA time.' },
    { key: 'd-playtest-cadence', title: 'Run monthly closed community playtests', kind: 'decision', status: 'accepted', day: -260, projectKey: 'p-community-playtests', context: 'Ad-hoc playtests gave inconsistent data.', decision: 'One closed playtest per month with a fixed survey.', consequences: 'Regular findings; QA must branch a build each month.' },
    { key: 'd-devlog-series', title: 'Run a fortnightly devlog video series', kind: 'decision', status: 'accepted', day: -115, context: 'We wanted a steady wishlist driver between beats.', decision: 'Publish six devlog videos, one per fortnight.', consequences: 'Results were inconclusive; see campaign outcome.' },
    { key: 'd-writing-model-upgrade', title: 'Move the writing assistant to the newer model release', kind: 'decision', status: 'accepted', day: -35, context: 'The newer release was faster and cheaper per draft.', decision: 'Switch the Lead Writer assistant from claude-sonnet-4.5 to claude-sonnet-5.', consequences: 'Skills were not re-evaluated before the switch.' },
    { key: 'd-writing-model-pin', title: 'Pin character voice drafting to the previous model until it passes tone evaluation', kind: 'decision', status: 'proposed', day: -9, context: 'Tone evaluation fell from 0.88 to 0.61 after the model change.', decision: 'Run the character voice skill on the previous model; keep the new model for summaries.', consequences: 'Slightly higher cost; restores voice consistency.' },
    { key: 'd-no-crunch', title: 'No mandatory overtime; cut scope before adding hours', kind: 'decision', status: 'accepted', day: -700, context: 'Lanternwake had six weeks of crunch before launch.', decision: 'Scope is the release valve, never hours.', consequences: 'Milestone plans must carry scope cut options.' },
    { key: 'd-alpha-date-original', title: 'Alpha milestone date: 26 November 2026', kind: 'decision', status: 'superseded', day: -200, projectKey: 'p-alpha-milestone', context: 'Set when the vertical slice plan was agreed.', decision: 'Alpha submission on 26 November 2026.', consequences: 'Replaced after the save migration was added to Alpha scope.' },
    { key: 'd-alpha-date', title: 'Alpha milestone date: 17 December 2026', kind: 'decision', status: 'accepted', day: -30, projectKey: 'p-alpha-milestone', supersedes: 'd-alpha-date-original', context: 'Save migration and tether rework could not land by 26 November.', decision: 'Use the one-time 30-day slip allowed under the agreement; submit on 17 December.', consequences: 'No further slip allowed without renegotiation. M4 payment moves to late January.' },
    { key: 'd-reveal-window', title: 'Reveal the story trailer in late December', kind: 'decision', status: 'proposed', day: -3, projectKey: 'p-reveal-campaign', context: 'Marketing wants a reveal before the holiday sales period.', decision: 'Proposed reveal on 15 December, two days before Alpha submission.', consequences: 'Competes with Alpha for art and CD time.' },
    { key: 'd-assume-price', title: 'Launch price of £24.99', kind: 'assumption', status: 'accepted', day: -180, confidence: 'medium', context: 'Comparable narrative adventures and Lanternwake history.', decision: 'Plan revenue on £24.99 standard edition.', consequences: 'Recoupment model depends on it.' },
    { key: 'd-assume-wishlist-conversion', title: 'Launch-week wishlist conversion of 15 to 20 per cent', kind: 'assumption', status: 'accepted', day: -170, confidence: 'low', context: 'Lanternwake converted 17% but had a much smaller list.', decision: 'Use 15% for planning and 20% as upside.', consequences: 'Low confidence; revisit after the reveal.' },
    { key: 'd-assume-runway', title: 'Runway reaches FY27 Q3 if M4 and M5 are paid on time', kind: 'assumption', status: 'accepted', day: -30, confidence: 'medium', context: 'Cash flow model updated after the Alpha date moved.', decision: 'Plan on M4 arriving late January 2027 and M5 in May 2027.', consequences: 'Any further slip shortens runway materially.' },
    { key: 'd-assume-tether-perf', title: 'Rope simulation fits within 2.5 ms on base console', kind: 'assumption', status: 'accepted', day: -105, confidence: 'low', projectKey: 'p-aether-tether', context: 'Estimate made before the rewrite.', decision: 'Budget 2.5 ms for the swing solver.', consequences: 'Currently measured at 3.2 ms.' },
    { key: 'd-community-platform', title: 'Host the community on our own forum plus Mastodon and Bluesky', kind: 'decision', status: 'accepted', day: -600, context: 'We wanted to own the community data and moderation rules.', decision: 'Run a self-hosted forum; use Mastodon and Bluesky for reach.', consequences: 'Moderation load sits with the studio.' },
    { key: 'd-reject-early-access', title: 'Release in early access before 1.0', kind: 'decision', status: 'rejected', day: -450, context: 'Considered to bring revenue forward.', decision: 'Rejected: a narrative game is spoiled by partial releases and Halcyon opposed it.', consequences: 'Revenue arrives only at launch.' },
    { key: 'd-voice-union', title: 'Cast voice actors through an agency on union-standard terms', kind: 'decision', status: 'accepted', day: -240, context: 'Lanternwake used non-union temp VO, which caused a re-record.', decision: 'All final VO through Cobalt Voice Casting on union-standard terms.', consequences: 'Higher per-session cost; predictable quality.' },
    { key: 'd-photosensitivity', title: 'Ship a photosensitivity mode at launch', kind: 'decision', status: 'accepted', day: -360, context: 'Crystal flashes and shatter VFX are intense.', decision: 'Photosensitivity mode is a launch requirement.', consequences: 'VFX must expose an intensity parameter.' },
    { key: 'd-crash-triage-sla', title: 'Triage every new crash bug within 24 hours', kind: 'decision', status: 'accepted', day: -90, context: 'Crash backlog grew through the summer.', decision: 'QA Lead triages crash reports within one working day.', consequences: 'Weekly triage report goes to production.' },
    { key: 'd-lanternwake-maintenance', title: 'Stop feature updates for Lanternwake after 1.3', kind: 'decision', status: 'accepted', day: -380, projectKey: 'p-lanternwake-support', context: 'The team was needed full-time on Echoes.', decision: 'Lanternwake moves to maintenance mode after the 1.3 patch.', consequences: 'Only certification-critical fixes.' },
    { key: 'd-qa-vendor', title: 'Use Checkpoint Nine for compatibility and soak testing', kind: 'decision', status: 'accepted', day: -100, context: 'Internal QA cannot cover the hardware matrix.', decision: 'Retain Checkpoint Nine QA for 240 hours per quarter.', consequences: 'Weekly vendor reports feed triage.' },
    { key: 'd-hiring-hold', title: 'Hold headcount until the M4 payment clears', kind: 'decision', status: 'accepted', day: -28, context: 'The Alpha slip moved the M4 payment by about a month.', decision: 'No new hires or agency searches until M4 is received.', consequences: 'Capacity gaps must be solved by scope or vendors.' },
  ],

  documents: [
    {
      key: 'doc-lore-bible',
      path: 'lore/echoes-lore-bible.md',
      title: 'Echoes of Aether Lore Bible',
      authority: 'fictional_canon',
      day: -140,
      author: 'cd',
      body: `
## Status

Canon reference for Echoes of Aether. Owned by the Creative Director; changes go through the lore review on the Act II narrative track. Provenance: consolidated from the original world pitch and the vertical slice script, revised June 2026.

## The drowned city of Vael Sannoch

Vael Sannoch was a terraced crystal city built around the Choir, a ring of resonating spires that held back the sea. When the spires fell silent, the lower terraces flooded in a single night. The game opens forty years later. Survivors live on the upper terraces and in the bell towers; the flooded districts below are reachable only by tether.

## The Veil

The Veil is the shimmering field that still hangs over the drowned districts. It shows as a faint violet haze above the waterline and is strongest near the old spires. Inside the Veil, sound carries further, water moves slowly and crystals hum.

## Aether crystals

- Aether crystals grow only inside the Veil, usually on submerged stonework.
- Inside the Veil a crystal stores resonance and can release it as light, lift or force. This is what the Aether Tether draws on to anchor and swing.
- Aether crystals are inert once removed from the Veil. Outside it they are dull glass: they cannot be charged, cannot discharge and cannot be used as weapons. This is why the upper-terrace economy treats them as keepsakes and tokens rather than fuel.
- A crystal returned to the Veil wakes again after a few minutes.

This rule is load-bearing. It explains why the surface factions cannot simply mine the drowned city for power, and it is why the player must descend.

## The Aether Tether

Maren's tether is a salvaged choir-warden's tool. It locks onto charged crystals and resonant anchors inside the Veil. It does not work on dry ground beyond the Veil's edge; there the player relies on climbing and the grapple hook.

## Factions

- **The Bellkeepers:** the upper-terrace council. Cautious; ration crystals as tokens of office.
- **The Undertow:** salvagers who dive the flooded districts and sell what they find.
- **The Quiet Choir:** a sect who believe the spires can be sung back to life.

## Related documents

See the Aether Tether Design Spec v3 for how these rules drive traversal, and the Crystal Resonance System Spec for player-facing feedback. Act II quest scripts must be checked against this bible before VO recording.
`,
    },
    {
      key: 'doc-quest-act2-choir',
      path: 'quests/act2-sunken-choir.md',
      title: 'Act II Quest Script: The Sunken Choir',
      authority: 'draft',
      projectKey: 'p-act2-narrative',
      day: -21,
      author: 'writer',
      body: `
## Draft status

Second draft, 12 October 2026. Written by the Lead Writer, with assistant-drafted barks in scenes 3 and 5. Not yet through lore review. Source beats: Act II beat outline, signed off in September 2026.

## Premise

Maren and Sefa follow the Undertow salvager Corvin Ash into the flooded Choir District to recover the tuning fork the Quiet Choir need for their ritual. Corvin is secretly selling crystals to the Bellkeepers.

## Scene 1: The descent

Tether traversal through the Choir District. Sefa explains how the spires once held back the sea. Optional bark set A (companion wonder).

## Scene 2: The flooded nave

Puzzle: realign three resonant anchors to drain the nave. Uses the resonance cue introduced in Act I.

## Scene 3: Corvin's cache

Maren finds Corvin's cache: a dozen crystals packed in oilcloth. Confrontation. Corvin flees upward with a crystal in his fist.

## Scene 4: The pump hall

Chase sequence. Corvin reaches the dry pump hall above the waterline, well beyond the Veil's edge. Cornered, he smashes the crystal against the pump housing. Outside the Veil, in the dry pump hall, the crystal detonates, blowing out the hall's sea door and flooding the stair behind Maren. Maren must tether back down to the nave.

Writer's note: this is the Act II midpoint set piece. Art has blocked out the blast as part of the Choir District lighting pass.

## Scene 5: Aftermath

Corvin, injured, admits the Bellkeepers paid him. Sefa argues for leaving him; Maren chooses. Branch flag: corvin_spared.

## Open items

- Barks in scenes 3 and 5 need a tone pass against the Brand Voice Guide; several read too modern.
- Confirm with design that the sea door blast can reuse the flood VFX from Cistern Gate.
- Casting for Corvin is in progress with Cobalt Voice Casting.

## Related

Act II Quest Script: The Drowned Lighthouse follows this quest. See the Echoes of Aether Lore Bible for faction motives.
`,
    },
    {
      key: 'doc-quest-act2-lighthouse',
      path: 'quests/act2-drowned-lighthouse.md',
      title: 'Act II Quest Script: The Drowned Lighthouse',
      authority: 'draft',
      projectKey: 'p-act2-narrative',
      day: -5,
      author: 'writer',
      body: `
## Draft status

First draft, 28 October 2026. Follows Act II Quest Script: The Sunken Choir. Not yet through lore review.

## Premise

With the tuning fork recovered, Maren needs a clear path to the outer spire. The only route runs through the drowned lighthouse at the harbour mouth, where the Undertow keep their salvage barge.

## Scene 1: The harbour

Wide tether route across mooring chains. Sefa is quiet after the pump hall; companion barks shift to set B (tension). If corvin_spared is set, Corvin appears on the barge and offers the lighthouse key for a price.

## Scene 2: The lamp room

Puzzle: redirect the lighthouse lens with resonant anchors so its beam opens the sea gate. The lens room sits inside the Veil, so anchors and crystals behave normally.

## Scene 3: The climb out

Maren climbs out of the Veil to the lighthouse gallery. She pockets a small crystal as a keepsake for Sefa; above the waterline it dims to dull glass in her palm. Sefa: "Like everything else down there. Only alive where it belongs."

## Scene 4: The barge

Optional confrontation with the Undertow crew, resolved by dialogue or by cutting the barge loose with the tether.

## Notes

- Scene 3 deliberately echoes the Lore Bible: crystals go dark outside the Veil.
- VO lines for the barge captain are not yet cast.
- Barks in this draft were written by hand, not by the assistant, while the tone issue is investigated.

## Related

Echoes of Aether Lore Bible; Brand Voice Guide (character voice section).
`,
    },
    {
      key: 'doc-tether-design-spec',
      path: 'design/aether-tether-spec-v3.md',
      title: 'Aether Tether Design Spec v3',
      authority: 'approved_decision',
      projectKey: 'p-aether-tether',
      day: -92,
      author: 'designer',
      body: `
## Purpose

Defines the full Aether Tether moveset for Alpha. Version 3 replaces the vertical slice spec after the decision "Run tether swing on full rope physics simulation". Approved by the Creative Director and Technical Director on 2 August 2026.

## Verbs

1. **Anchor:** lock onto a charged crystal or resonant anchor within 18 metres inside the Veil.
2. **Swing:** free pendulum swing on the rope, with momentum carried through release. This is the signature feel of the game.
3. **Zip:** pull Maren directly to the anchor point.
4. **Reel:** shorten or lengthen the rope mid-swing to change arc.

## Rules from canon

The tether only works inside the Veil. On dry ground beyond it, traversal falls back to climbing and the grapple hook (see the Echoes of Aether Lore Bible).

## Feel targets

- Players should describe swinging as "flowing" rather than "on rails" (vertical slice feedback).
- Release should never kill momentum unexpectedly.
- Camera keeps the next anchor in frame during the upswing.

## Technical constraints

- Rope solver budget: 2.5 ms per frame on base console, inside a 33.3 ms frame at 30 fps.
- Maximum 48 rope segments; 8 solver iterations.
- Swing must degrade gracefully, never break, if the solver is starved.

## Accessibility

An assisted swing mode auto-times release for players with limited motor control. Resonance feedback must not rely on colour alone.

## Production

Track budget: 520 hours, agreed with the Producer on 1 August 2026. Swing animation set is 12 states, with Tidewright supporting cleanup.

## Related

Crystal Resonance System Spec; Technical Note: Tether Rope Simulation Performance.
`,
    },
    {
      key: 'doc-resonance-spec',
      path: 'design/crystal-resonance-spec.md',
      title: 'Crystal Resonance System Spec',
      authority: 'approved_decision',
      projectKey: 'p-aether-tether',
      day: -140,
      author: 'designer',
      body: `
## Purpose

How players learn that a crystal is charged enough to anchor, and how that feedback appears on screen. Last reviewed 15 June 2026.

## Governing decision

This spec implements the decision "Show crystal resonance as a radial UI meter". The meter is the primary feedback channel; audio and glow are secondary reinforcement.

## Behaviour

- When the reticle rests on a crystal inside the Veil, a radial meter appears around it.
- The meter fills over 0.6 seconds as resonance builds. At full, it pulses once and the anchor prompt appears.
- Partially charged crystals show a partial ring; the tether will not lock until the ring closes.
- Crystals outside the Veil show no meter, because they hold no resonance (see the Echoes of Aether Lore Bible).

## Audio

A soft rising tone accompanies the meter. It is not required to read the state.

## Accessibility

- Meter thickness and contrast are adjustable.
- A high-contrast ring option is available in the accessibility menu.
- Photosensitivity mode removes the pulse.

## Tutorial

The Cistern Gate tutorial introduces the meter with a single crystal and a voice line from Sefa: "Wait for the ring to close."

## Open questions

- Does the meter compete with the stamina indicator in busy scenes?
- Should the ring scale with distance?

## Related

Aether Tether Design Spec v3; Closed Playtest reports.
`,
    },
    {
      key: 'doc-tech-tether-perf',
      path: 'tech/tether-rope-sim-performance.md',
      title: 'Technical Note: Tether Rope Simulation Performance',
      authority: 'established_fact',
      projectKey: 'p-aether-tether',
      day: -3,
      author: 'td',
      body: `
## Summary

The rope solver costs 3.2 ms per frame on base console during a full swing, against the 2.5 ms budget in the Aether Tether Design Spec v3. That is down from 4.8 ms at the start of September, but the last three captures show the curve flattening. Measured on the Choir District traversal route, 20 captures, median values.

## Breakdown (base console, median)

| Stage | Cost |
| --- | --- |
| Segment integration (48 segments) | 1.4 ms |
| Constraint solve (8 iterations) | 1.1 ms |
| Collision queries via Quillstone | 0.5 ms |
| Animation sync and IK | 0.2 ms |

## Options

1. **Halve segments to 24.** Saves about 0.6 ms. Visible kinking on long ropes; designers dislike it.
2. **Cut solver iterations to 5.** Saves about 0.3 ms. Slight stretchiness at the bottom of the arc.
3. **Move the solve to an async job.** Saves about 0.5 ms on the main thread. Two weeks of engineering and a risk of one-frame lag.
4. **Cut free swing; keep anchor and zip.** Saves nearly all 3.2 ms. Removes the move players rate highest in playtests.

Options 1 and 2 together reach about 2.3 ms. Options 2 and 3 together reach about 2.4 ms with no visual kinking but cost engineering time we do not have before Alpha.

## Recommendation

My recommendation is option 4 for Alpha, with swing restored after Alpha if option 3 proves out. I accept this is a creative call as much as a technical one; it needs a decision from the Creative Director and the Chief of Staff.

## Risk if nothing changes

The Choir District drops below 30 fps in combat-plus-swing scenes, which would fail the Alpha performance criterion in the Milestone Plan: M4 Alpha to M6 Gold.
`,
    },
    {
      key: 'doc-meeting-alpha-review',
      path: 'meetings/2026-10-26-alpha-readiness.md',
      title: 'Meeting Notes: Alpha Readiness Review, 26 October 2026',
      authority: 'commentary',
      projectKey: 'p-alpha-milestone',
      day: -7,
      author: 'producer',
      body: `
## Attendees

Chief of Staff (chair), Producer (notes), Creative Director, Technical Director, Game Designer, QA Lead.

## Context

Seven weeks to the Alpha submission on 17 December 2026. Reference: Milestone Plan: M4 Alpha to M6 Gold.

## Status by area

- **Crash backlog:** 31 open crash bugs at the start of the week, target under 20 by submission. QA Lead thinks it is reachable if the save migration lands on time.
- **Save migration:** about 60% done. Old-format saves still crash on load in 9 reported cases.
- **Tether:** rope solver at 3.2 ms against 2.5 ms. Technical Director will write up options. Creative Director said plainly that free swing is the game and should not be cut. No decision taken.
- **Acts I and II end to end:** playable with debug skips in two places.
- **Act II script:** Sunken Choir draft complete; lore review not yet done.

## Key dates confirmed

- Content lock: 14 November.
- Performance capture across all Alpha levels: 22 November to 4 December.
- Alpha submission: 17 December.
- Playtest 8: early December, recruiting now.

## Actions

1. Technical Director: tether performance options note by 30 October.
2. QA Lead: weekly triage report every Monday.
3. Producer: confirm Halcyon acceptance window in writing.
4. Creative Director and Technical Director: meet on swing before the next review.
5. Chief of Staff: check the reveal timing proposal against Alpha load.

## Mood

Tense around the tether, otherwise steady. Nobody asked for overtime and nobody should.
`,
    },
    {
      key: 'doc-playtest-report-7',
      path: 'playtests/closed-playtest-7.md',
      title: 'Playtest Report: Closed Playtest 7',
      authority: 'established_fact',
      projectKey: 'p-community-playtests',
      day: -6,
      author: 'designer',
      body: `
## Overview

Closed Playtest 7 ran from 11 to 18 October 2026 with forum volunteers. Build: Cistern Gate and the first half of the Choir District. 400 invited, 291 started, 195 completed the survey (67% completion, up from 59% in Playtest 6).

## Headline findings

1. **Swing is loved.** Swing feel scored 4.3 out of 5, the highest-rated element for the third playtest running. 72% of written comments mention swinging.
2. **Resonance is clearer but not solved.** Playtest 6 used the radial meter and 61% of players misread it as a health or stamina gauge. Playtest 7 used the new glow-and-tone cue: 38% still could not tell when a crystal was fully charged. Players with sound off struggled most.
3. **Stability.** Crashes hit 4% of sessions, mostly on loading old saves.
4. **Pacing.** The Bell Tower climb drags; median 11 minutes against an intended 6.

## Quotes (lightly edited)

- "The swing is the best thing about it. Please don't change it."
- "I thought the crystal was ready because it was glowing, but it wasn't glowing enough?"
- "Lost my save after the update."

## Recommendations

- Add a distinct full-charge sound and a brief shimmer at full resonance; test in Playtest 8.
- Add a captioned resonance cue for players with audio off.
- Shorten the Bell Tower climb by one section.
- Hand the save crash cases to QA for the Alpha burndown.

## Method note

Self-selected forum volunteers are enthusiasts. These results describe our community, not the wider market.

## Related

Crystal Resonance System Spec; QA Triage Report: Week 44; Community Sentiment Digest: October 2026.
`,
    },
    {
      key: 'doc-community-digest',
      path: 'community/sentiment-digest-2026-10.md',
      title: 'Community Sentiment Digest: October 2026',
      authority: 'commentary',
      day: -2,
      author: 'marketing',
      body: `
## Scope

Summary of discussion on the Emberforge Hearth forum, Mastodon and Bluesky from 1 to 31 October 2026. This digest summarises opinion. It is not evidence of market demand.

## Numbers

- Forum members: 14,800 (up from 14,100 at the end of September).
- Share of tagged posts that were positive: 71%, down from 74% in September.
- Playtest 8 sign-up requests: 1,140 for 400 places.

## Themes

1. **Swing feel.** Overwhelmingly positive after Playtest 7. Several long threads on swing tricks. Any change here will be noticed.
2. **Delay worry.** A thread speculating that the game has slipped to 2028 gathered 300 replies. Nothing official has been said about dates; we have not responded.
3. **Accessibility.** Repeated requests to confirm a photosensitivity mode. We have one planned but have not said so publicly.
4. **Resonance confusion.** Players from Playtest 7 discuss not knowing when crystals are ready.
5. **Devlog fatigue.** Mixed views on the devlog series; some liked the depth, others said nothing new was shown.

## Moderation

Two temporary bans for spoiler leaks from the playtest build. No harassment reports.

## Suggested responses (for approval)

- Confirm photosensitivity mode is planned, without giving a date.
- Thank Playtest 7 testers and tease that resonance feedback is being improved.
- Do not engage with the delay thread until the reveal plan is agreed.

All suggested posts go through the approvals queue. See the Brand Voice Guide.
`,
    },
    {
      key: 'doc-milestone-plan',
      path: 'plans/milestone-plan-m4-m6.md',
      title: 'Milestone Plan: M4 Alpha to M6 Gold',
      authority: 'approved_decision',
      projectKey: 'p-alpha-milestone',
      day: -38,
      author: 'producer',
      body: `
## Milestones

| Milestone | Date | Definition |
| --- | --- | --- |
| M4 Alpha | 17 December 2026 | Feature complete, all acts playable end to end |
| M5 Beta | 14 April 2027 | Content complete, string freeze, localisation in progress |
| M6 Gold | 1 September 2027 | Certification passed, release candidate |

The Alpha date follows the decision "Alpha milestone date: 17 December 2026", which used the one-time 30-day slip allowed by the publisher agreement. There is no further slip available without renegotiation. Payment amounts are recorded in the restricted Publisher Agreement Summary and are not repeated here.

## Alpha exit criteria

1. All tether verbs implemented: anchor, swing, zip, reel.
2. Acts I and II playable end to end without debug skips; Act III playable as greybox.
3. Fewer than 20 open crash bugs; no A-class blockers.
4. 30 fps on base console in every Alpha level.
5. Save system on the versioned format, with old saves migrated or rejected cleanly.

## Sequence

Feature work closes at content lock. Performance capture runs across every level once content is locked, so that it measures what ships. Submission follows the capture.

## Risks

- Tether rope solver over budget (Technical Director).
- Save migration late (Technical Director).
- Crash backlog (QA Lead).
- Art and Creative Director time if the reveal campaign lands in December.

## Scope cut options (agreed in advance)

- Act III greybox reduced to two of three districts.
- In-world journal entries moved to Beta.
- Assisted swing mode moved to Beta.

## Related

Meeting Notes: Alpha Readiness Review, 26 October 2026; QA Triage Report: Week 44.
`,
    },
    {
      key: 'doc-publisher-contract',
      path: 'contracts/halcyon-agreement-summary.md',
      title: 'Publisher Agreement Summary: Halcyon Arc',
      authority: 'established_fact',
      restricted: true,
      day: -40,
      author: 'cos',
      body: `
## Purpose

Plain-English summary of the publishing agreement with Halcyon Arc Publishing, signed May 2025 and last checked 23 September 2026. The signed agreement is the authority; this summary is for internal planning only. Restricted to studio leadership and production.

## Advance and milestones

Total advance £2,400,000, paid in seven milestones on acceptance.

| Milestone | Amount | Status |
| --- | --- | --- |
| M1 Signing | £300,000 | Paid June 2025 |
| M2 Pre-production | £300,000 | Paid November 2025 |
| M3 Vertical slice | £420,000 | Paid July 2026 |
| M4 Alpha | £360,000 | Due on acceptance |
| M5 Beta | £360,000 | Future |
| M6 Gold | £420,000 | Future |
| M7 Launch | £240,000 | Future |

## Acceptance and payment

- Halcyon has 10 working days to accept or reject a milestone, with written reasons.
- Payment is due 30 days after acceptance.
- One milestone may slip up to 30 days without penalty. We used this for Alpha (26 November to 17 December).

## Recoupment and revenue

- Halcyon recoups the advance from net receipts at 100%.
- After recoupment, net receipts split 60/40 in the studio's favour.

## Rights

- Emberforge owns the Echoes of Aether IP.
- Halcyon holds an exclusive worldwide publishing licence for seven years from launch.

## Localisation

The agreement says Halcyon funds marketing localisation. It is silent on in-game localisation vendor costs. We have asked Halcyon business affairs whether those costs are recoupable. No written answer yet.

## Related

Finance Note: Runway and Milestone Cash Flow, FY26 Q4; Milestone Plan: M4 Alpha to M6 Gold.
`,
    },
    {
      key: 'doc-runway-note',
      path: 'finance/runway-fy26-q4.md',
      title: 'Finance Note: Runway and Milestone Cash Flow, FY26 Q4',
      authority: 'established_fact',
      restricted: true,
      day: -4,
      author: 'cos',
      body: `
## Position at 31 October 2026

- Cash at bank: £742,000.
- Forecast average monthly spend for FY26 Q4: £105,800.
- Runway without further milestone income: about seven months, to the end of May 2027.

Figures from the October management accounts prepared by Ledgerline Accountants.

## FY26 Q4 (October to December 2026)

| Line | Planned | Forecast |
| --- | --- | --- |
| Salaries | £190,000 | £189,000 |
| Outsourced art (Tidewright) | £42,000 | £51,500 |
| Audio (Lowtide) | £16,000 | £16,000 |
| Marketing | £26,000 | £25,500 |
| Tools and licences | £9,500 | £9,500 |
| Localisation pilot | £14,000 | £14,000 |
| QA vendor (Checkpoint Nine) | £12,000 | £11,800 |
| **Total** | **£309,500** | **£317,300** |

The only material overspend is outsourced art, £9,500 over plan. It comes from extra swing animation cleanup on the tether and a re-delivery on prop batch 2.

## Milestone income

- M4 Alpha (£360,000): submission 17 December; acceptance expected early January; payment expected late January 2027.
- M5 Beta (£360,000): expected May 2027.

If M4 and M5 arrive on time, runway extends into FY27 Q3. A rejected Alpha that needs resubmission would push M4 towards March 2027, by which point cash would cover only about two months of spend.

## Actions

- Hiring hold stays until M4 clears.
- The localisation pilot is not signed while recoupment is unclear.
- Application to the Northern Games Fund accessibility grant (up to £50,000) is being evaluated.

## Related

Publisher Agreement Summary: Halcyon Arc.
`,
    },
    {
      key: 'doc-brand-voice',
      path: 'brand/brand-voice-guide.md',
      title: 'Brand Voice Guide',
      authority: 'marketing_material',
      day: -160,
      author: 'marketing',
      body: `
## Who we sound like

Emberforge sounds like a small studio that loves its world: warm, cinematic and curious. We invite people in. We never shout.

## Studio voice rules

1. British English throughout: colour, travelling, organisation.
2. No superlatives without a source. If we say "best", "most" or "first", we link the evidence or we cut the word.
3. No hype vocabulary: avoid "revolutionary", "game-changing", "epic".
4. Never announce dates, prices or platforms unless the Chief of Staff has approved them.
5. Mention accessibility features plainly when we have confirmed them.
6. Credit the team and vendors where appropriate.

## Channel notes

- **Newsletter:** longer form, behind-the-scenes, one clear call to action.
- **Mastodon and Bluesky:** short, image-led, alt text always.
- **LinkedIn:** studio news and craft, never player-facing hype.

## Character voice (for writers)

- **Maren:** plain, dry, practical. Short sentences. No modern slang, no internet idiom. Swears rarely and only under pressure.
- **Sefa:** lyrical and curious; asks questions; remembers the city before the flood.
- **Corvin Ash:** charming, evasive, salvager's cant ("haul", "drift", "deadweight").

Lines that break these voices are rewritten, whoever drafted them.

## Approval

Every outbound post goes through the approvals queue. Drafts are never published directly from a tool.

## Related

Marketing Brief: Story Trailer Reveal; Community Sentiment Digest: October 2026.
`,
    },
    {
      key: 'doc-marketing-brief-reveal',
      path: 'briefs/story-trailer-reveal-brief.md',
      title: 'Marketing Brief: Story Trailer Reveal',
      authority: 'draft',
      projectKey: 'p-reveal-campaign',
      day: -3,
      author: 'marketing',
      body: `
## Status

Draft for Chief of Staff review, 30 October 2026. Nothing is scheduled until this brief and every post are approved.

## Objective

Reveal the story of Echoes of Aether and introduce Maren, Sefa and the drowned city. Target: 15,000 wishlist additions in the two weeks after the reveal.

## Audience

Players of narrative adventures and traversal-led games; the existing forum community; narrative-focused creators and press.

## Key message

A salvager, a stolen tether and a city that drowned in one night. Echoes of Aether is a handcrafted adventure about what we keep from the places we lose.

## Positioning line (draft)

"Echoes of Aether was the most-wishlisted narrative game of the festival, and this is the story behind it."

## Assets

- 90-second story trailer (Creative Director).
- Key art: Maren mid-swing above the Choir District (Art Production Coordinator).
- Press kit and fact sheet; screenshots with alt text.

## Channels

Bluesky, Mastodon, newsletter, website and the studio video channel. Creator preview for Moth & Lantern Plays and a possible exclusive with Pixel Ledger Magazine.

## Timing

Proposed reveal 15 December 2026, before the holiday sales period. This overlaps with the final week before the Alpha submission; see the Milestone Plan: M4 Alpha to M6 Gold.

## Guardrails

- No release date, price or platform list.
- Photosensitivity warning on the trailer.
- All copy checked against the Brand Voice Guide.

## Related

Campaign Recap: Spring Demo Festival 2026.
`,
    },
    {
      key: 'doc-qa-triage',
      path: 'qa/triage-week-44.md',
      title: 'QA Triage Report: Week 44',
      authority: 'established_fact',
      projectKey: 'p-alpha-milestone',
      day: -1,
      author: 'qa',
      body: `
## Period

26 October to 1 November 2026. Sources: internal test passes, Playtest 7 crash reports and the Checkpoint Nine QA weekly compatibility report.

## Totals

| Measure | Last week | This week |
| --- | --- | --- |
| Open bugs | 259 | 247 |
| Open crash bugs | 31 | 29 |
| A-class blockers | 7 | 6 |
| New bugs logged | 38 | 41 |
| Bugs closed | 52 | 53 |

Crash-free sessions in internal builds: 98.9% (target 99.5%).

## Top crash clusters

1. **Old-save load (9 open):** pre-versioned saves crash on load. Fix depends on the save system migration.
2. **Rope solver NaN on long swings (5 open):** rare, but hard crash. Linked to the tether performance work.
3. **Streaming hitch in the Choir District (4 open):** memory spike when three prop sets load at once.
4. **Audio device change (3 open):** headset unplug during cutscene.

## Vendor findings

Checkpoint Nine logged 14 new issues on their hardware matrix this week, 2 of them crashes on low-memory configurations.

## Forecast

At the current net closure rate of two crash bugs a week, we reach about 19 by mid-December. That only holds if the save migration lands by 20 November, which clears most of cluster 1.

## Triage SLA

All 11 new crash reports this week were triaged within 24 hours.

## Requests

- Technical Director: priority on the save migration.
- Producer: confirm whether the Playtest 8 build branches before or after content lock.

## Related

Meeting Notes: Alpha Readiness Review, 26 October 2026.
`,
    },
    {
      key: 'doc-model-change-note',
      path: 'ai/writing-assistant-model-change.md',
      title: 'Model and Skill Change Note: Writing Assistant Upgrade',
      authority: 'established_fact',
      day: -10,
      author: 'cos',
      body: `
## What changed

On 28 September 2026 the Lead Writer's assistant moved from claude-sonnet-4.5 to claude-sonnet-5, following the decision "Move the writing assistant to the newer model release". The aim was faster drafts at lower cost.

The skills assigned to the writer were not re-evaluated before the switch. That was our mistake.

## What we noticed

- Barks drafted after the switch read more modern: contractions in formal speech, idioms such as "no worries" and "low-key", and softer, chattier phrasing.
- Maren's voice drifted furthest from the Brand Voice Guide.
- The Character voice drafting skill (version 2.3) was written and tuned against the previous model.

## Evaluation

| Date | Model | Tone score | Result |
| --- | --- | --- | --- |
| 13 September | claude-sonnet-4.5 | 0.88 | Pass |
| 21 October | claude-sonnet-5 | 0.61 | Fail |

The October run flagged 9 of 30 sample barks as off-voice.

## Interim measures

- Assistant-drafted barks are flagged for a human tone pass before they enter a script.
- New Act II barks for The Drowned Lighthouse are being written by hand.
- The tone pass task is on hold until the evaluation is re-run.

## Proposal

Pin the character voice skill to the previous model until it passes a tone evaluation on the new one; keep the new model for summaries and research. This proposal awaits a decision by the Creative Director and Chief of Staff.

## Lesson

Any model change for an employee now triggers re-evaluation of every assigned skill before the change goes live.

## Related

Act II Quest Script: The Sunken Choir; Brand Voice Guide.
`,
    },
    {
      key: 'doc-art-outsourcing-brief',
      path: 'outsourcing/tidewright-props-brief.md',
      title: 'Outsourcing Brief: Drowned City Props',
      authority: 'approved_decision',
      projectKey: 'p-drowned-city-art',
      day: -148,
      author: 'art',
      body: `
## Vendor

Tidewright Art Collective. Contact: their art lead. Approved under the decision "Outsource Drowned City props to Tidewright".

## Scope

180 environment props for the flooded districts, delivered in three batches:

| Batch | Props | Target delivery |
| --- | --- | --- |
| 1 | 60 | August 2026 |
| 2 | 70 | October 2026 |
| 3 | 50 | December 2026 |

## Technical requirements

- Triangle budget per prop by size class (small 2k, medium 8k, large 20k).
- Texel density 512 px per metre; shared trim sheets where possible.
- Wet and dry material variants for every prop that sits at the waterline.
- Crystal growth sockets on submerged stonework props.

## Naming convention

All assets follow the studio convention: district, category, name, variant, for example CHR_ARCH_pillar_broken_A. Deliveries that do not follow it are returned before review. This rule comes from the Lanternwake Post-mortem, where vendor naming cost three weeks of rework.

## Review

- We review each batch within five working days.
- Up to two revision rounds per prop are included.
- Payment per accepted batch.

## Budget

Planned outsourced art spend for FY26 Q4 is £42,000, covering batch 2, batch 3 and swing animation cleanup support.

## Related

Lanternwake Post-mortem; Aether Tether Design Spec v3 (swing animation support).
`,
    },
    {
      key: 'doc-lanternwake-postmortem',
      path: 'history/lanternwake-postmortem.md',
      title: 'Lanternwake Post-mortem',
      authority: 'established_fact',
      day: -700,
      author: 'producer',
      body: `
## About Lanternwake

Lanternwake, our first title, launched in October 2023: an atmospheric puzzle-platformer about a lamplighter in a city that forgets itself every night. It sold about 85,000 copies in its first year and recouped its regional fund grant. Reviews praised the art and score.

## What went well

- A distinct visual identity on a small budget.
- The Lowtide Sound Works score, still our most-praised asset.
- A community forum that became our playtest pool.

## What went wrong, and what we changed

1. **No controller remapping at launch.** Accessibility criticism in week one. *Corrective action:* accessibility features are scoped from pre-production, including a photosensitivity mode for the next game.
2. **Failed platform certification twice.** Suspend and resume handling was the main cause. *Corrective action:* a certification readiness audit starts at least six months before Gold.
3. **Outsourced assets arrived with inconsistent naming.** Three weeks of rework. *Corrective action:* every outsourcing brief includes the naming convention and non-conforming deliveries are returned before review.
4. **Six weeks of crunch before launch.** Two people burned out. *Corrective action:* no mandatory overtime; scope is cut before hours are added.
5. **Temp VO with non-union talent.** We had to re-record. *Corrective action:* final VO goes through an agency on union-standard terms.

## What we would keep

Monthly community playtests, small cross-discipline strike teams, and the habit of writing decisions down.

## Related

Outsourcing Brief: Drowned City Props.
`,
    },
    {
      key: 'doc-localisation-status',
      path: 'loc/localisation-status.md',
      title: 'Localisation Status Note',
      authority: 'working_hypothesis',
      projectKey: 'p-localisation',
      day: -8,
      author: 'producer',
      body: `
## Summary

FIGS localisation (French, Italian, German, Spanish) is blocked on contract terms, not on the vendor. Polyglot Lantern Localisation is selected and ready to start.

## Where we are

- Vendor selected in September after three quotes.
- String export tooling complete; Acts I and II hold about 22,000 words. Full game estimate: 61,000 words.
- Lore glossary for translators in progress (Lead Writer).
- Statement of work drafted: £14,000 for an Act I and II pilot in French and German, then the remaining languages.

## Blocker

The Publisher Agreement Summary notes that the agreement is silent on in-game localisation vendor costs. If those costs are recoupable, Halcyon effectively co-funds them; if not, they come straight out of studio cash. We asked Halcyon business affairs on 6 October and chased on 20 October.

## Working hypothesis

We assume the costs will be treated as recoupable, because marketing localisation already is. This is not confirmed and should not be relied on for cash planning.

## Impact of delay

- Each week of delay pushes the pilot back a week.
- String freeze is due at Beta (14 April 2027). The pilot needs to finish by February to leave time for full translation and LQA.
- Expanding to Brazilian Portuguese and Japanese is proposed but depends on the same answer.

## Next steps

1. Producer to request a call with Halcyon business affairs this week.
2. If no answer by 20 November, ask the Chief of Staff whether to sign at our own risk.

## Related

Echoes of Aether Lore Bible (glossary source).
`,
    },
    {
      key: 'doc-festival-recap',
      path: 'marketing/spring-demo-festival-recap.md',
      title: 'Campaign Recap: Spring Demo Festival 2026',
      authority: 'established_fact',
      day: -180,
      author: 'marketing',
      body: `
## Summary

Our Cistern Gate demo ran in an online spring demo festival from 1 April to 1 May 2026. It was our most successful campaign so far, measured against our own previous results.

## Results (studio analytics)

- Demo players: 18,400.
- Wishlist additions during the campaign window: 31,200, taking the total from about 24,800 to 56,000.
- Median demo playtime: 41 minutes.
- Newsletter sign-ups: 2,900.
- Forum members: up by 3,100.

The festival organisers do not publish rankings or comparative wishlist data, so we cannot say how we placed against other games in the festival.

## What worked

- A short, wordless swing clip on Bluesky and Mastodon outperformed every text-led post.
- Moth & Lantern Plays streamed the demo on day two; the largest single-day wishlist jump followed.
- The newsletter announcement had a 46% open rate.

## What did not

- The LinkedIn post about the studio drew little player interest; it is the wrong channel for player-facing news.
- The demo's crash on alt-tab generated support load in week one.

## Lessons

1. Lead with motion: show the tether.
2. Creator partnerships matter more than paid reach at our size.
3. Patch day-one crashes before the festival weekend, not during it.

## Related

Brand Voice Guide; Marketing Brief: Story Trailer Reveal.
`,
    },
  ],

  events: [
    { day: -2190, title: 'Emberforge Interactive founded', detail: 'Studio incorporated by three former colleagues with a small regional fund grant.' },
    { day: -1640, title: 'Lanternwake enters full production', detail: 'First title greenlit after a six-month prototype.' },
    { day: -1100, title: 'Lanternwake launches', detail: 'Atmospheric puzzle-platformer released after failing certification twice.', refs: ['x-arclight'] },
    { day: -700, title: 'Lanternwake post-mortem published', detail: 'Five corrective actions adopted, including the no-crunch policy.', refs: ['doc-lanternwake-postmortem', 'd-no-crunch'] },
    { day: -900, title: 'Echoes of Aether pitch completed', detail: 'World pitch and tether prototype shown to four publishers.' },
    { day: -520, title: 'Publishing agreement signed with Halcyon Arc', detail: 'Seven-milestone agreement; studio keeps the IP.', refs: ['x-halcyon', 'd-sign-halcyon'] },
    { day: -400, title: 'Co-op removed from launch scope', detail: 'Single-player focus confirmed.', refs: ['d-coop-cut'] },
    { day: -332, title: 'Lanternwake moves to maintenance mode', detail: 'Version 1.3 is the final feature patch.', refs: ['p-lanternwake-support'] },
    { day: -300, title: 'Vertical slice production begins', detail: 'Cistern Gate chosen as the slice level.', refs: ['p-vertical-slice'] },
    { day: -250, title: 'Art Production Coordinator role filled', detail: 'New role created to manage outsourced art, placed through Bright Anvil Talent.', refs: ['x-bright-anvil'] },
    { day: -215, title: 'Spring demo festival begins', detail: 'Cistern Gate demo available for one month.', refs: ['doc-festival-recap'] },
    { day: -130, title: 'Vertical slice accepted by Halcyon (M3)', detail: 'Greenlight panel approved the slice; M3 payment received in July.', refs: ['p-vertical-slice', 'x-halcyon'] },
    { day: -110, title: 'Devlog series launches', detail: 'First of six fortnightly devlog videos published.', refs: ['d-devlog-series'] },
    { day: -100, title: 'Checkpoint Nine QA retained', detail: 'External compatibility testing begins.', refs: ['x-checkpoint-nine', 'd-qa-vendor'] },
    { day: -75, title: 'Closed Playtest 6', detail: 'Radial resonance meter widely misread by players.', refs: ['t-pt6-run'] },
    { day: -60, title: 'Resonance feedback redesigned', detail: 'Radial meter replaced with diegetic glow and tone.', refs: ['d-resonance-ui-diegetic'] },
    { day: -35, title: 'Writing assistant model changed', detail: 'Lead Writer assistant moved to a newer model release without re-evaluating skills.', refs: ['d-writing-model-upgrade', 'doc-model-change-note'] },
    { day: -30, title: 'Alpha date moved to 17 December', detail: 'One-time milestone slip used.', refs: ['d-alpha-date'] },
    { day: -28, title: 'Hiring hold introduced', detail: 'No new hires until the M4 payment clears.', refs: ['d-hiring-hold'] },
    { day: -18, title: 'Closed Playtest 7', detail: 'Swing rated highest again; resonance still unclear for some players.', refs: ['doc-playtest-report-7'] },
    { day: -7, title: 'Alpha readiness review', detail: 'Tether performance disagreement surfaced; no decision taken.', refs: ['doc-meeting-alpha-review'] },
  ],

  stores: {
    skills: [
      { key: 'sk-character-voice', title: 'Character voice drafting', description: 'Drafts barks and dialogue in established character voices using the Brand Voice Guide.', version: '2.3.0', assignedTo: ['writer'], compatibility: 'needs_review', note: 'Tuned against claude-sonnet-4.5. Tone evaluation failed on claude-sonnet-5 (0.61). Re-evaluate before use.' },
      { key: 'sk-lore-continuity', title: 'Lore continuity check', description: 'Compares scripts and design docs against the lore bible and lists contradictions with citations.', version: '1.4.0', assignedTo: ['writer', 'cd'], compatibility: 'compatible' },
      { key: 'sk-quest-scripting', title: 'Quest script structuring', description: 'Turns beat outlines into scene-by-scene quest scripts with branch flags.', version: '1.2.0', assignedTo: ['writer', 'designer'], compatibility: 'compatible' },
      { key: 'sk-perf-profiling', title: 'Frame-time capture analysis', description: 'Summarises performance captures per system against frame budgets.', version: '2.0.1', assignedTo: ['td'], compatibility: 'compatible' },
      { key: 'sk-crash-triage', title: 'Crash triage', description: 'Clusters crash reports, assigns severity and drafts triage notes.', version: '1.6.0', assignedTo: ['qa', 'td'], compatibility: 'compatible' },
      { key: 'sk-playtest-synthesis', title: 'Playtest synthesis', description: 'Turns survey results and comments into ranked findings with representative quotes.', version: '1.3.0', assignedTo: ['designer', 'marketing'], compatibility: 'compatible' },
      { key: 'sk-sentiment-digest', title: 'Community sentiment digest', description: 'Summarises forum and social discussion into themes, clearly labelled as opinion.', version: '1.1.0', assignedTo: ['marketing'], compatibility: 'compatible' },
      { key: 'sk-milestone-report', title: 'Milestone reporting', description: 'Prepares milestone status reports against exit criteria and the dependency map.', version: '1.5.0', assignedTo: ['producer', 'cos'], compatibility: 'compatible' },
      { key: 'sk-outsourcing-review', title: 'Outsourced art batch review', description: 'Checks deliveries against brief requirements and naming convention.', version: '1.0.2', assignedTo: ['art'], compatibility: 'compatible' },
      { key: 'sk-campaign-copy', title: 'Campaign copy drafting', description: 'Drafts posts per channel inside the Brand Voice Guide; flags unsupported claims; submits for approval.', version: '2.1.0', assignedTo: ['marketing'], compatibility: 'compatible' },
      { key: 'sk-delegation-brief', title: 'Delegation briefs', description: 'Writes scoped work briefs with owners, inputs and success criteria.', version: '1.2.0', assignedTo: ['cos'], compatibility: 'compatible' },
      { key: 'sk-legacy-press-release', title: 'Lanternwake press release template', description: 'Old press release generator from the Lanternwake era.', version: '0.9.0', assignedTo: ['marketing'], compatibility: 'incompatible', note: 'Uses retired tool calls and pre-voice-guide wording. Replaced by campaign copy drafting.' },
    ],
    journal: [
      { key: 'j-resonance-diegetic', title: 'Replace the radial resonance meter', day: -60, decidedBy: 'cd', question: 'How should players read crystal charge after Playtest 6?', chosen: 'Diegetic glow intensity plus a rising tone.', alternatives: [{ option: 'Keep the radial meter, restyle it', whyNot: 'Players read any ring near the reticle as a health or stamina gauge.' }, { option: 'Colour-coded crystals', whyNot: 'Fails colour-blind players and clashes with the violet Veil palette.' }], rationale: 'Keeps the screen clean and fits the cinematic direction.', openQuestions: ['How do players with sound off read the state?', 'Does the resonance spec still describe the old meter?'], status: 'revisited', related: ['d-resonance-ui-diegetic', 'd-resonance-ui-radial', 'doc-resonance-spec', 'doc-playtest-report-7'], followUps: ['t-tether-tutorial'] },
      { key: 'j-outsource-props', title: 'Outsource Drowned City props', day: -155, decidedBy: 'cd', question: 'How do we cover 180 props without delaying lighting and VFX?', chosen: 'Tidewright Art Collective in three batches.', alternatives: [{ option: 'Hire two contract artists', whyNot: 'Recruiting lead time and payroll commitment.' }, { option: 'Kitbash from the slice set', whyNot: 'Districts would look repetitive.' }], rationale: 'Predictable cost per accepted batch and a vendor we already trust.', openQuestions: ['Can Tidewright absorb swing animation cleanup too?'], status: 'decided', related: ['d-outsource-props', 'x-tidewright', 'doc-art-outsourcing-brief'], followUps: ['t-art-outsource-brief', 't-art-batch1'] },
      { key: 'j-alpha-date', title: 'Use the milestone slip for Alpha', day: -30, decidedBy: 'cos', question: 'Do we submit Alpha on 26 November without the save migration, or slip?', chosen: 'Slip to 17 December using the one-time allowance.', alternatives: [{ option: 'Submit on 26 November', whyNot: 'Old-save crashes would likely fail acceptance.' }, { option: 'Cut save migration from Alpha', whyNot: 'Halcyon listed it in the feature-complete list.' }], rationale: 'A rejected milestone costs more than a three-week slip.', openQuestions: ['What if Beta also needs time?'], status: 'decided', related: ['d-alpha-date', 'p-alpha-milestone', 'doc-milestone-plan'], followUps: ['t-alpha-save-system', 't-alpha-submission'] },
      { key: 'j-writing-model-pin', title: 'Writing assistant tone drift', day: -9, decidedBy: 'cos', question: 'Do we pin the character voice skill to the previous model?', chosen: 'Pending: proposal awaiting Creative Director.', alternatives: [{ option: 'Retune the skill for the new model', whyNot: 'Takes two to three weeks; VO casting needs scripts sooner.' }, { option: 'Stop using the assistant for barks', whyNot: 'Lead Writer capacity is already tight.' }], rationale: 'Pinning is quick and reversible.', openQuestions: ['What does pinning cost per month?', 'Which other skills changed behaviour?'], status: 'pending', related: ['d-writing-model-pin', 'doc-model-change-note', 't-act2-tone-pass'], followUps: ['t-act2-tone-pass'] },
      { key: 'j-swing-performance', title: 'Tether swing versus frame budget', day: -3, decidedBy: 'cos', question: 'Cut free swing for Alpha, or find the 0.7 ms another way?', chosen: 'Pending: needs Creative Director and Technical Director together.', alternatives: [{ option: 'Cut free swing', whyNot: 'Highest-rated element in three playtests.' }, { option: 'Halve rope segments', whyNot: 'Visible kinking on long ropes.' }], rationale: 'Not yet decided.', openQuestions: ['Is async solve achievable before content lock?', 'Can Alpha accept a documented performance exception?'], status: 'pending', related: ['d-tether-swing-cut', 'd-tether-swing-physics', 'doc-tech-tether-perf', 'p-aether-tether'], followUps: ['t-tether-perf-budget'] },
      { key: 'j-loc-recoup', title: 'Sign localisation at our own risk?', day: -8, decidedBy: 'producer', question: 'Do we sign the pilot SOW before Halcyon answers on recoupment?', chosen: 'Pending: wait until 20 November, then escalate.', alternatives: [{ option: 'Sign now', whyNot: '£14,000 of unrecoupable cash if the answer is no.' }, { option: 'Drop the pilot', whyNot: 'Endangers the Beta string freeze.' }], rationale: 'Cash is tight until M4.', openQuestions: ['Will Halcyon answer in writing?'], status: 'pending', related: ['t-loc-contract', 'x-polyglot-lantern', 'doc-localisation-status'], followUps: ['t-loc-contract'] },
      { key: 'j-devlog-review', title: 'Continue the devlog series?', day: -38, decidedBy: 'marketing', question: 'Six devlogs produced inconclusive wishlist impact. Continue?', chosen: 'Pause the series; fold devlog content into the reveal campaign.', alternatives: [{ option: 'Continue fortnightly', whyNot: 'About 30 hours per episode with no measurable lift.' }, { option: 'Stop entirely', whyNot: 'The core community values the depth.' }], rationale: 'Effort is better spent on the reveal.', openQuestions: ['Would shorter clips perform differently?'], status: 'revisited', related: ['d-devlog-series'] },
      { key: 'j-hiring-hold', title: 'Hold hiring until M4', day: -28, decidedBy: 'cos', question: 'Do we hire a second engineer before Alpha?', chosen: 'No. Hold until M4 clears.', alternatives: [{ option: 'Hire now', whyNot: 'Adds about £6,000 a month before milestone income moves.' }, { option: 'Agency contractor', whyNot: 'Ramp-up would not land before content lock.' }], rationale: 'Runway protection.', openQuestions: ['Does engineering over-allocation force scope cuts?'], status: 'decided', related: ['d-hiring-hold', 'x-bright-anvil', 'doc-runway-note'] },
      { key: 'j-qa-vendor', title: 'Bring in external QA', day: -100, decidedBy: 'producer', question: 'How do we cover the hardware matrix before Alpha?', chosen: 'Checkpoint Nine QA, 240 hours per quarter.', alternatives: [{ option: 'Crowd-test through the forum', whyNot: 'Not repeatable or controlled.' }], rationale: 'Repeatable coverage at a fixed cost.', openQuestions: [], status: 'decided', related: ['d-qa-vendor', 'x-checkpoint-nine'], followUps: ['t-alpha-crash-burndown'] },
      { key: 'j-reveal-window', title: 'When to reveal the story trailer', day: -3, decidedBy: 'marketing', question: 'Reveal on 15 December or after Alpha?', chosen: 'Pending: proposal for 15 December.', alternatives: [{ option: 'Reveal in late January', whyNot: 'Misses the holiday attention window.' }, { option: 'Reveal at a platform showcase', whyNot: 'No slot confirmed by Arclight.' }], rationale: 'Not yet decided.', openQuestions: ['Can the Creative Director cut a trailer during Alpha week?'], status: 'pending', related: ['d-reveal-window', 'p-reveal-campaign', 'doc-marketing-brief-reveal'], followUps: ['t-rev-brief'] },
    ],
    assumptions: [
      { key: 'as-resonance-readable', statement: 'Players can read crystal charge from the radial meter without tutorial text.', owner: 'designer', day: -230, confidence: 'medium', status: 'contradicted', evidenceFor: ['Internal team testing in March 2026'], evidenceAgainst: ['Playtest 6: 61% misread the meter as a health or stamina gauge'], related: ['d-resonance-ui-radial', 'doc-resonance-spec'] },
      { key: 'as-diegetic-readable', statement: 'Diegetic glow and tone are enough for players to read crystal charge.', owner: 'designer', day: -60, confidence: 'medium', status: 'open', evidenceFor: ['Playtest 7 confusion fell from 61% to 38%'], evidenceAgainst: ['38% still unsure; players with sound off struggled most'], related: ['d-resonance-ui-diegetic', 'doc-playtest-report-7'] },
      { key: 'as-tether-perf', statement: 'The rope solver fits within 2.5 ms on base console.', owner: 'td', day: -105, confidence: 'low', status: 'contradicted', evidenceFor: ['Prototype ran at 1.9 ms with 24 segments'], evidenceAgainst: ['Current capture 3.2 ms with 48 segments'], related: ['d-assume-tether-perf', 'doc-tech-tether-perf'] },
      { key: 'as-m4-on-time', statement: 'Halcyon accepts Alpha first time and pays by late January 2027.', owner: 'cos', day: -30, confidence: 'medium', status: 'open', evidenceFor: ['M1 to M3 accepted first time'], evidenceAgainst: ['Crash backlog still above the exit criterion'], related: ['d-assume-runway', 'p-alpha-milestone'] },
      { key: 'as-wishlist-conversion', statement: 'Launch-week wishlist conversion will be at least 15%.', owner: 'marketing', day: -170, confidence: 'low', status: 'open', evidenceFor: ['Lanternwake converted 17%'], evidenceAgainst: ['Lanternwake list was much smaller; conversion often falls as lists grow'], related: ['d-assume-wishlist-conversion'] },
      { key: 'as-devlog-wishlists', statement: 'A fortnightly devlog series lifts wishlists measurably.', owner: 'marketing', day: -115, confidence: 'medium', status: 'retired', evidenceFor: ['Small spikes after episodes 1 and 4'], evidenceAgainst: ['No difference from the baseline trend over twelve weeks'], related: ['d-devlog-series'] },
      { key: 'as-outsourcing-quality', statement: 'Tidewright deliveries need no more than one revision round on average.', owner: 'art', day: -150, confidence: 'medium', status: 'supported', evidenceFor: ['Batch 1 averaged 0.8 revision rounds after naming rework'], evidenceAgainst: ['Batch 2 needed a partial re-delivery'], related: ['x-tidewright', 'doc-art-outsourcing-brief'] },
      { key: 'as-loc-recoupable', statement: 'In-game localisation costs will be recoupable under the publisher agreement.', owner: 'producer', day: -40, confidence: 'low', status: 'open', evidenceFor: ['Marketing localisation is recoupable'], evidenceAgainst: ['Agreement is silent; no written answer'], related: ['doc-localisation-status', 'x-halcyon'] },
      { key: 'as-model-upgrade-neutral', statement: 'Moving the writing assistant to a newer model will not change output voice.', owner: 'cos', day: -35, confidence: 'high', status: 'contradicted', evidenceFor: ['Vendor release notes'], evidenceAgainst: ['Tone evaluation fell from 0.88 to 0.61'], related: ['d-writing-model-upgrade', 'doc-model-change-note'] },
      { key: 'as-playtester-retention', statement: 'At least 60% of invited playtesters who start will complete the survey.', owner: 'marketing', day: -260, confidence: 'medium', status: 'supported', evidenceFor: ['Playtest 7: 195 of 291 starters completed (67%)'], evidenceAgainst: ['Playtest 6 dipped to 59%'], related: ['p-community-playtests'] },
    ],
    opportunities: [
      { key: 'op-accessibility-grant', title: 'Northern Games Fund accessibility grant', summary: 'Up to £50,000 towards assisted swing and resonance accessibility work.', day: -20, owner: 'cos', status: 'evaluating', evidence: ['Fund round closes in January', 'Assisted swing mode already in backlog'], value: 'high', effort: 'medium', related: ['x-northern-fund', 't-tether-assist'] },
      { key: 'op-creator-preview', title: 'Early creator preview for the reveal', summary: 'Give narrative creators the trailer 48 hours early under embargo.', day: -15, owner: 'marketing', status: 'promoted', evidence: ['Spring demo: largest wishlist jump followed a creator stream'], value: 'high', effort: 'low', related: ['x-moth-lantern', 't-rev-creator-preview'] },
      { key: 'op-japanese-loc', title: 'Japanese and Brazilian Portuguese text localisation', summary: 'Expand launch languages if the publisher funds them.', day: -12, owner: 'producer', status: 'evaluating', evidence: ['Forum sign-ups from both regions rising'], value: 'medium', effort: 'medium', related: ['d-loc-expand', 'p-localisation'] },
      { key: 'op-soundtrack-vinyl', title: 'Soundtrack vinyl pre-order', summary: 'Limited vinyl run of the score at reveal.', day: -50, owner: 'marketing', status: 'dismissed', evidence: ['Lanternwake score is our most-praised asset'], value: 'low', effort: 'high', dismissedReason: 'Upfront manufacturing cash during the hiring hold; revisit near launch.', related: ['x-lowtide'] },
      { key: 'op-cloud-streaming', title: 'Cloud streaming launch partner', summary: 'Launch on a streaming catalogue for a guaranteed fee.', day: -70, owner: 'cos', status: 'dismissed', evidence: ['A fictional streaming service approached Halcyon'], value: 'medium', effort: 'high', dismissedReason: 'Input latency testing would need engineering time we do not have before Beta.', related: ['x-halcyon'] },
      { key: 'op-lanternwake-bundle', title: 'Lanternwake bundle at Echoes launch', summary: 'Discounted bundle to reach existing Lanternwake players.', day: -25, owner: 'marketing', status: 'candidate', evidence: ['85,000 Lanternwake owners'], value: 'medium', effort: 'low', related: ['p-lanternwake-support'] },
      { key: 'op-speedrun-community', title: 'Support the emerging swing-trick community', summary: 'Add a practice mode and share community clips.', day: -6, owner: 'designer', status: 'candidate', evidence: ['Long forum threads on swing tricks after Playtest 7'], value: 'medium', effort: 'medium', related: ['doc-community-digest'] },
      { key: 'op-showcase-slot', title: 'Platform showcase slot for the reveal', summary: 'Ask Arclight for a winter showcase slot.', day: -10, owner: 'marketing', status: 'evaluating', evidence: ['Account manager mentioned open slots'], value: 'high', effort: 'medium', related: ['x-arclight', 'x-saskia-brennan-ito'] },
    ],
    budget: {
      currency: 'GBP',
      lines: [
        { key: 'b-salaries-q3', title: 'Studio salaries', period: 'FY26 Q3', category: 'salaries', planned: 186000, actual: 184200, forecast: 184200, owner: 'cos' },
        { key: 'b-salaries-q4', title: 'Studio salaries', period: 'FY26 Q4', category: 'salaries', planned: 190000, actual: 63000, forecast: 189000, owner: 'cos' },
        { key: 'b-art-q3', title: 'Outsourced art (Tidewright)', period: 'FY26 Q3', category: 'outsourcing', planned: 48000, actual: 46900, forecast: 46900, projectKey: 'p-drowned-city-art', owner: 'art' },
        { key: 'b-art-q4', title: 'Outsourced art (Tidewright)', period: 'FY26 Q4', category: 'outsourcing', planned: 42000, actual: 31800, forecast: 51500, projectKey: 'p-drowned-city-art', owner: 'art' },
        { key: 'b-audio-q3', title: 'Audio (Lowtide Sound Works)', period: 'FY26 Q3', category: 'audio', planned: 18000, actual: 17250, forecast: 17250, owner: 'cd' },
        { key: 'b-audio-q4', title: 'Audio (Lowtide Sound Works)', period: 'FY26 Q4', category: 'audio', planned: 16000, actual: 6200, forecast: 16000, owner: 'cd' },
        { key: 'b-marketing-q3', title: 'Marketing and community', period: 'FY26 Q3', category: 'marketing', planned: 22000, actual: 20400, forecast: 20400, owner: 'marketing' },
        { key: 'b-marketing-q4', title: 'Marketing and community', period: 'FY26 Q4', category: 'marketing', planned: 26000, actual: 7100, forecast: 25500, projectKey: 'p-reveal-campaign', owner: 'marketing' },
        { key: 'b-tools-q3', title: 'Tools and licences', period: 'FY26 Q3', category: 'tools', planned: 9500, actual: 9420, forecast: 9420, owner: 'td' },
        { key: 'b-tools-q4', title: 'Tools and licences', period: 'FY26 Q4', category: 'tools', planned: 9500, actual: 3300, forecast: 9500, owner: 'td' },
        { key: 'b-loc-q4', title: 'Localisation pilot (Polyglot Lantern)', period: 'FY26 Q4', category: 'outsourcing', planned: 14000, actual: 0, forecast: 14000, projectKey: 'p-localisation', owner: 'producer' },
        { key: 'b-qa-q4', title: 'QA vendor (Checkpoint Nine)', period: 'FY26 Q4', category: 'outsourcing', planned: 12000, actual: 3900, forecast: 11800, projectKey: 'p-alpha-milestone', owner: 'qa' },
      ],
      capacity: [
        { key: 'cap-narrative', resource: 'Narrative team', unit: 'hours', period: 'FY26 Q4', available: 420, allocated: 395, projectKey: 'p-act2-narrative' },
        { key: 'cap-design', resource: 'Design', unit: 'hours', period: 'FY26 Q4', available: 480, allocated: 470 },
        { key: 'cap-engineering', resource: 'Engineering', unit: 'hours', period: 'FY26 Q4', available: 520, allocated: 610 },
        { key: 'cap-art', resource: 'Art production', unit: 'hours', period: 'FY26 Q4', available: 500, allocated: 450, projectKey: 'p-drowned-city-art' },
        { key: 'cap-qa', resource: 'Internal QA', unit: 'hours', period: 'FY26 Q4', available: 380, allocated: 340, projectKey: 'p-alpha-milestone' },
        { key: 'cap-qa-vendor', resource: 'QA vendor (Checkpoint Nine)', unit: 'hours', period: 'FY26 Q4', available: 240, allocated: 160 },
        { key: 'cap-marketing', resource: 'Marketing and community', unit: 'hours', period: 'FY26 Q4', available: 300, allocated: 255 },
        { key: 'cap-production', resource: 'Production', unit: 'hours', period: 'FY26 Q4', available: 300, allocated: 270 },
      ],
    },
    approvals: [
      { key: 'ap-festival-bluesky', title: 'Spring demo festival announcement', channel: 'bluesky', body: 'Our Cistern Gate demo is live for the spring demo festival. Swing through a drowned city and tell us what you think. Alt text included on the clip.', day: -216, requestedBy: 'marketing', state: 'completed', campaignKey: 'camp-demo-festival' },
      { key: 'ap-festival-newsletter', title: 'Spring demo newsletter', channel: 'newsletter', body: 'The Echoes of Aether demo is here for one month. Inside: how the tether works, a note from the team and a link to the forum.', day: -216, requestedBy: 'marketing', state: 'completed', campaignKey: 'camp-demo-festival' },
      { key: 'ap-devlog-ep4', title: 'Devlog 4: building the drowned city', channel: 'mastodon', body: 'Devlog 4 is up: how we build flooded streets that still read clearly from a swing. With thanks to our friends at Tidewright.', day: -69, requestedBy: 'marketing', state: 'approved', campaignKey: 'camp-devlog-series' },
      { key: 'ap-hiring-linkedin', title: 'We are hiring: gameplay engineer', channel: 'linkedin', body: 'Emberforge is looking for a gameplay engineer to join the Echoes of Aether team.', day: -26, requestedBy: 'marketing', state: 'rejected', decisionNote: 'Hiring hold until the M4 payment clears. Do not advertise roles.' },
      { key: 'ap-studio-anniversary', title: 'Six years of Emberforge', channel: 'linkedin', body: 'Six years ago three of us started a studio with one rule: make small worlds that feel enormous. Thank you to everyone who has worked with us.', day: -2, requestedBy: 'cos', state: 'approved' },
      { key: 'ap-pt8-mastodon', title: 'Playtest 8 sign-ups open', channel: 'mastodon', body: 'Playtest 8 sign-ups are open on the Hearth forum. 400 places, early December, Cistern Gate and the Choir District.', day: -9, requestedBy: 'marketing', state: 'approved', campaignKey: 'camp-playtest-recruitment' },
      { key: 'ap-pt8-bluesky', title: 'Playtest 8 sign-ups (Bluesky)', channel: 'bluesky', body: 'Want to swing through Vael Sannoch before anyone else? Playtest 8 sign-ups are open on our forum. Places are limited.', day: -4, requestedBy: 'marketing', state: 'pending_approval', campaignKey: 'camp-playtest-recruitment' },
      { key: 'ap-pt8-newsletter', title: 'Playtest 8 newsletter', channel: 'newsletter', body: 'Playtest 8 is coming, with your first look at Act II.', day: -5, requestedBy: 'marketing', state: 'revision_requested', decisionNote: 'Remove the line implying Playtest 8 includes Act II; the build is Cistern Gate and the Choir District only.', campaignKey: 'camp-playtest-recruitment' },
      { key: 'ap-halloween', title: 'Halloween crystal post', channel: 'mastodon', body: 'Something stirs beneath the Veil tonight.', day: -6, requestedBy: 'marketing', state: 'expired', decisionNote: 'Not reviewed before 31 October; seasonal post no longer relevant.' },
      { key: 'ap-photosensitivity', title: 'Confirm photosensitivity mode', channel: 'bluesky', body: 'A question we get a lot: yes, Echoes of Aether will have a photosensitivity mode. More on accessibility soon.', day: -1, requestedBy: 'marketing', state: 'pending_approval' },
    ],
    news: {
      feeds: [
        { key: 'nf-indie-digest', title: 'Indie Dev Digest (fixture)', category: 'industry', url: 'https://indiedev.example.org/feed.xml' },
        { key: 'nf-engine-room', title: 'Engine Room Weekly (fixture)', category: 'technology', url: 'https://engineroom.example.org/feed.xml' },
        { key: 'nf-policy-watch', title: 'Platform Policy Watch (fixture)', category: 'platforms', url: 'https://policywatch.example.org/feed.xml' },
        { key: 'nf-games-ledger', title: 'Games Business Ledger (fixture)', category: 'business', url: 'https://gamesledger.example.org/feed.xml' },
        { key: 'nf-community-craft', title: 'Community Craft Notes (fixture)', category: 'community', url: 'https://communitycraft.example.org/feed.xml' },
      ],
      items: [
        { key: 'n-01', feedKey: 'nf-indie-digest', title: 'Survey of small studios: narrative games lean on creator previews (fixture)', summary: 'A fictional survey of 200 small studios finds creator previews outperform paid ads for narrative titles.', day: -40, category: 'marketing', relevance: 0.82, saved: true, opportunityKey: 'op-creator-preview' },
        { key: 'n-02', feedKey: 'nf-policy-watch', title: 'Arclight updates suspend and resume certification guidance (fixture)', summary: 'Fictional platform partner clarifies suspend and resume test cases for 2027 submissions.', day: -33, category: 'platforms', relevance: 0.88, saved: true },
        { key: 'n-03', feedKey: 'nf-engine-room', title: 'Rope and cable simulation on fixed hardware: a practical guide (fixture)', summary: 'Techniques for position-based rope solvers, including segment budgeting and async solves.', day: -28, category: 'technology', relevance: 0.9, saved: true },
        { key: 'n-04', feedKey: 'nf-games-ledger', title: 'Publisher milestone terms tighten for second titles (fixture)', summary: 'Fictional analysis suggests publishers are shortening slip allowances on milestone agreements.', day: -26, category: 'business', relevance: 0.7 },
        { key: 'n-05', feedKey: 'nf-community-craft', title: 'Running closed playtests without burning out moderators (fixture)', summary: 'Practical advice on spoiler moderation and survey design for monthly playtests.', day: -24, category: 'community', relevance: 0.66 },
        { key: 'n-06', feedKey: 'nf-indie-digest', title: 'Regional funds expand accessibility grants (fixture)', summary: 'Several fictional regional funds, including the Northern Games Fund, open accessibility development rounds.', day: -22, category: 'funding', relevance: 0.86, saved: true, opportunityKey: 'op-accessibility-grant' },
        { key: 'n-07', feedKey: 'nf-policy-watch', title: 'Storefront wishlist reminders change for upcoming games (fixture)', summary: 'A fictional storefront will email wishlisters once at reveal and once at launch, not at every update.', day: -20, category: 'platforms', relevance: 0.74 },
        { key: 'n-08', feedKey: 'nf-engine-room', title: 'Diegetic UI: when players miss the cue (fixture)', summary: 'Case studies on resonance-style cues and the need for redundant audio and visual channels.', day: -19, category: 'design', relevance: 0.84, saved: true },
        { key: 'n-09', feedKey: 'nf-games-ledger', title: 'Localisation costs and recoupment: what small studios ask (fixture)', summary: 'A fictional roundtable on how localisation is treated in publishing agreements.', day: -17, category: 'business', relevance: 0.8, saved: true },
        { key: 'n-10', feedKey: 'nf-community-craft', title: 'Speedrun communities form earlier than studios expect (fixture)', summary: 'Traversal-heavy games attract trick communities during playtests.', day: -15, category: 'community', relevance: 0.61, opportunityKey: 'op-speedrun-community' },
        { key: 'n-11', feedKey: 'nf-indie-digest', title: 'Winter showcase slots open to independent studios (fixture)', summary: 'A fictional platform showcase invites submissions for a winter broadcast.', day: -13, category: 'marketing', relevance: 0.77, opportunityKey: 'op-showcase-slot' },
        { key: 'n-12', feedKey: 'nf-engine-room', title: 'Model updates and creative tools: re-test before you switch (fixture)', summary: 'Writers report tone changes after assistant model upgrades; teams recommend evaluation suites.', day: -11, category: 'ai', relevance: 0.87, saved: true },
        { key: 'n-13', feedKey: 'nf-policy-watch', title: 'Photosensitivity labelling guidance updated (fixture)', summary: 'Fictional ratings guidance recommends a visible photosensitivity notice on trailers.', day: -10, category: 'accessibility', relevance: 0.72 },
        { key: 'n-14', feedKey: 'nf-games-ledger', title: 'Cloud streaming catalogue deals slow for narrative games (fixture)', summary: 'Fictional analysis of streaming catalogue fees for single-player titles.', day: -9, category: 'business', relevance: 0.45, opportunityKey: 'op-cloud-streaming' },
        { key: 'n-15', feedKey: 'nf-indie-digest', title: 'December reveal windows: crowded but effective? (fixture)', summary: 'Fictional data on reveal timing around the holiday period.', day: -7, category: 'marketing', relevance: 0.79 },
        { key: 'n-16', feedKey: 'nf-community-craft', title: 'Handling delay rumours in community spaces (fixture)', summary: 'Guidance on when to address speculation and when to wait for an official update.', day: -6, category: 'community', relevance: 0.69 },
        { key: 'n-17', feedKey: 'nf-engine-room', title: 'Save versioning patterns for long productions (fixture)', summary: 'How studios migrate save formats without breaking playtesters.', day: -5, category: 'technology', relevance: 0.81 },
        { key: 'n-18', feedKey: 'nf-games-ledger', title: 'Vinyl and merch margins for small studios (fixture)', summary: 'Fictional breakdown of upfront costs for physical soundtrack runs.', day: -4, category: 'business', relevance: 0.38, opportunityKey: 'op-soundtrack-vinyl' },
        { key: 'n-19', feedKey: 'nf-policy-watch', title: 'Age rating questionnaire changes for 2027 (fixture)', summary: 'Fictional ratings body simplifies the questionnaire for digital-only releases.', day: -3, category: 'platforms', relevance: 0.55 },
        { key: 'n-20', feedKey: 'nf-indie-digest', title: 'Bundling a studio back catalogue at launch (fixture)', summary: 'Small studios report modest uplift from launch bundles.', day: -2, category: 'marketing', relevance: 0.58, opportunityKey: 'op-lanternwake-bundle' },
      ],
      digests: [
        { key: 'nd-oct-w1', day: -21, title: 'Week of 12 October: certification and rope physics', summary: 'Arclight certification guidance and a useful rope solver guide for the tether work; accessibility grants opening.', itemKeys: ['n-02', 'n-03', 'n-04', 'n-05', 'n-06'] },
        { key: 'nd-oct-w2', day: -14, title: 'Week of 19 October: diegetic cues and localisation terms', summary: 'Diegetic UI case studies relevant to resonance; localisation recoupment roundtable; showcase slots.', itemKeys: ['n-07', 'n-08', 'n-09', 'n-10', 'n-11'] },
        { key: 'nd-oct-w3', day: -7, title: 'Week of 26 October: model updates and reveal timing', summary: 'Evidence that model upgrades change writing tone; December reveal timing; photosensitivity labelling.', itemKeys: ['n-12', 'n-13', 'n-14', 'n-15', 'n-16'] },
        { key: 'nd-nov-w1', day: 0, title: 'Week of 2 November: saves, ratings and bundles', summary: 'Save versioning patterns for the Alpha migration; ratings questionnaire changes; back-catalogue bundles.', itemKeys: ['n-17', 'n-18', 'n-19', 'n-20'] },
      ],
    },
    campaigns: [
      {
        key: 'camp-demo-festival',
        title: 'Spring demo festival push',
        status: 'completed',
        objective: 'Grow wishlists and forum membership through the Cistern Gate demo.',
        audience: 'Narrative and traversal game players; existing Lanternwake fans.',
        brief: 'Lead with motion: short wordless swing clips, a creator stream, and one newsletter.',
        startDay: -216,
        endDay: -185,
        owner: 'marketing',
        projectKey: 'p-vertical-slice',
        channels: ['bluesky', 'mastodon', 'newsletter', 'youtube', 'linkedin'],
        posts: [
          { key: 'cp-fest-1', channel: 'bluesky', title: 'Demo live: swing clip', body: 'Our Cistern Gate demo is live for the spring demo festival. Swing through a drowned city.', day: -215, state: 'published_fixture', results: { impressions: 148000, clicks: 9600, engagements: 12400 } },
          { key: 'cp-fest-2', channel: 'mastodon', title: 'Demo live: swing clip', body: 'The Echoes of Aether demo is live. Alt text on the clip describes the swing route.', day: -215, state: 'published_fixture', results: { impressions: 61000, clicks: 3900, engagements: 5200 } },
          { key: 'cp-fest-3', channel: 'newsletter', title: 'The demo is here', body: 'How the tether works, a note from the team and a link to the forum.', day: -214, state: 'published_fixture', results: { impressions: 21800, clicks: 4300, engagements: 10000 } },
          { key: 'cp-fest-4', channel: 'youtube', title: 'Demo trailer (60 seconds)', body: 'Short gameplay trailer for the festival page.', day: -213, state: 'published_fixture', results: { impressions: 212000, clicks: 14100, engagements: 9800 } },
          { key: 'cp-fest-5', channel: 'linkedin', title: 'Studio note on the demo', body: 'A note on what it took to get our first Echoes demo out of the door.', day: -212, state: 'published_fixture', results: { impressions: 7400, clicks: 120, engagements: 310 } },
        ],
        outcome: 'Successful. 18,400 demo players and 31,200 wishlist additions in the window (studio analytics). LinkedIn underperformed for player-facing news.',
      },
      {
        key: 'camp-devlog-series',
        title: 'Devlog video series',
        status: 'completed',
        objective: 'Keep wishlists growing between beats with fortnightly behind-the-scenes videos.',
        audience: 'Existing community and developers interested in craft.',
        brief: 'Six devlogs, each on one discipline, cut down to clips for social.',
        startDay: -110,
        endDay: -40,
        owner: 'marketing',
        channels: ['youtube', 'mastodon', 'bluesky'],
        posts: [
          { key: 'cp-dev-1', channel: 'youtube', title: 'Devlog 1: the Aether Tether', body: 'How the tether went from canned arc to rope physics.', day: -110, state: 'published_fixture', results: { impressions: 38000, clicks: 2100, engagements: 2900 } },
          { key: 'cp-dev-2', channel: 'youtube', title: 'Devlog 2: writing Maren', body: 'The Lead Writer on finding a dry, practical heroine.', day: -96, state: 'published_fixture', results: { impressions: 22000, clicks: 1100, engagements: 1600 } },
          { key: 'cp-dev-3', channel: 'mastodon', title: 'Devlog 3 clip: music', body: 'A clip from devlog 3, recorded with Lowtide Sound Works.', day: -82, state: 'published_fixture', results: { impressions: 14000, clicks: 600, engagements: 1100 } },
          { key: 'cp-dev-4', channel: 'youtube', title: 'Devlog 4: building the drowned city', body: 'Flooded streets that still read clearly from a swing.', day: -68, state: 'published_fixture', results: { impressions: 41000, clicks: 2300, engagements: 3100 } },
          { key: 'cp-dev-5', channel: 'bluesky', title: 'Devlog 6 clip: QA', body: 'What our QA Lead does all day, in 40 seconds.', day: -40, state: 'published_fixture', results: { impressions: 19000, clicks: 700, engagements: 1300 } },
        ],
        outcome: 'Inconclusive. Small spikes after episodes 1 and 4, but wishlist growth over twelve weeks matched the baseline trend. Series paused.',
      },
      {
        key: 'camp-playtest-recruitment',
        title: 'Playtest 8 recruitment',
        status: 'active',
        objective: 'Fill 400 Playtest 8 places with a mix of new and returning testers.',
        audience: 'Forum members and followers on Mastodon and Bluesky.',
        brief: 'Short sign-up posts pointing to the forum. Be accurate about build contents.',
        startDay: -12,
        endDay: 25,
        owner: 'marketing',
        projectKey: 'p-community-playtests',
        channels: ['mastodon', 'bluesky', 'newsletter', 'website'],
        posts: [
          { key: 'cp-pt8-1', channel: 'mastodon', title: 'Playtest 8 sign-ups open', body: 'Playtest 8 sign-ups are open on the Hearth forum. 400 places, early December.', day: -8, state: 'published_fixture', results: { impressions: 18200, clicks: 1400, engagements: 1900 } },
          { key: 'cp-pt8-2', channel: 'bluesky', title: 'Playtest 8 sign-ups', body: 'Want to swing through Vael Sannoch before anyone else? Sign-ups are open on our forum.', day: 1, state: 'pending_approval' },
          { key: 'cp-pt8-3', channel: 'newsletter', title: 'Playtest 8 is coming', body: 'Revision requested: build covers Cistern Gate and the Choir District only.', day: 3, state: 'draft' },
          { key: 'cp-pt8-4', channel: 'website', title: 'Playtest FAQ update', body: 'Updated FAQ: system requirements, NDA terms and how places are allocated.', day: 2, state: 'scheduled' },
        ],
      },
      {
        key: 'camp-story-reveal',
        title: 'Story trailer reveal',
        status: 'planned',
        objective: 'Introduce the story and characters; 15,000 wishlist additions in two weeks.',
        audience: 'Narrative adventure players, the forum community, creators and press.',
        brief: 'See Marketing Brief: Story Trailer Reveal. Every post needs human approval; nothing is scheduled yet.',
        startDay: 40,
        endDay: 85,
        owner: 'marketing',
        projectKey: 'p-reveal-campaign',
        channels: ['bluesky', 'mastodon', 'newsletter', 'website', 'youtube'],
        posts: [
          { key: 'cp-rev-1', channel: 'youtube', title: 'Story trailer', body: '90-second story trailer with photosensitivity notice. Draft placeholder.', day: 43, state: 'draft' },
          { key: 'cp-rev-2', channel: 'bluesky', title: 'Reveal post', body: 'A salvager, a stolen tether and a city that drowned in one night. Draft.', day: 43, state: 'draft' },
          { key: 'cp-rev-3', channel: 'mastodon', title: 'Reveal post', body: 'Meet Maren. Draft copy awaiting brief sign-off.', day: 43, state: 'draft' },
          { key: 'cp-rev-4', channel: 'newsletter', title: 'The story of Echoes of Aether', body: 'Long-form reveal with a note from the Creative Director. Draft outline.', day: 44, state: 'draft' },
        ],
      },
    ],
    metrics: [
      { key: 'm-wishlists', title: 'Cumulative wishlists', unit: 'wishlists', direction: 'higher_is_better', target: 120000, observations: [[-240, 22000], [-215, 24800], [-185, 56000], [-150, 61200], [-110, 66800], [-75, 70300], [-40, 73900], [-10, 76500], [0, 77400]] },
      { key: 'm-playtest-completion', title: 'Playtest survey completion rate', unit: '%', direction: 'higher_is_better', target: 70, projectKey: 'p-community-playtests', observations: [[-290, 55], [-230, 58], [-170, 61], [-120, 64], [-75, 59], [-18, 67]] },
      { key: 'm-crash-free', title: 'Crash-free sessions (internal builds)', unit: '%', direction: 'higher_is_better', target: 99.5, projectKey: 'p-alpha-milestone', observations: [[-120, 97.8], [-90, 98.1], [-60, 98.6], [-30, 98.9], [-14, 98.4], [-7, 98.7], [0, 98.9]] },
      { key: 'm-bug-backlog', title: 'Open bugs', unit: 'bugs', direction: 'lower_is_better', target: 150, projectKey: 'p-alpha-milestone', observations: [[-90, 210], [-60, 246], [-45, 268], [-30, 281], [-14, 274], [-7, 259], [0, 247]] },
      { key: 'm-crash-bugs', title: 'Open crash bugs', unit: 'bugs', direction: 'lower_is_better', target: 20, projectKey: 'p-alpha-milestone', observations: [[-60, 41], [-45, 40], [-30, 38], [-14, 34], [-7, 31], [0, 29]] },
      { key: 'm-community', title: 'Forum members', unit: 'members', direction: 'higher_is_better', target: 20000, observations: [[-300, 5200], [-215, 7600], [-185, 10700], [-120, 12100], [-60, 13300], [-32, 14100], [0, 14800]] },
      { key: 'm-tether-frame-cost', title: 'Rope solver frame cost (base console)', unit: 'ms', direction: 'lower_is_better', target: 2.5, projectKey: 'p-aether-tether', observations: [[-60, 4.8], [-45, 4.1], [-30, 3.6], [-20, 3.4], [-10, 3.3], [0, 3.2]] },
      { key: 'm-sentiment', title: 'Positive community sentiment', unit: '%', direction: 'higher_is_better', target: 75, observations: [[-150, 69], [-120, 72], [-90, 73], [-60, 75], [-32, 74], [0, 71]] },
    ],
    evaluations: [
      { key: 'ev-writer-tone-sep', title: 'Character voice tone evaluation', day: -50, employeeKey: 'writer', model: 'claude-sonnet-4.5', passed: true, score: 0.88, finding: '27 of 30 sample barks matched the voice guide; Maren consistently dry and plain.' },
      { key: 'ev-writer-tone-oct', title: 'Character voice tone evaluation after model change', day: -12, employeeKey: 'writer', model: 'claude-sonnet-5', passed: false, score: 0.61, finding: '9 of 30 barks off-voice: modern idiom and contractions in formal speech, mostly in Maren lines.', correction: 'Human tone pass required on assistant drafts; proposal raised to pin the skill to the previous model.' },
      { key: 'ev-qa-triage', title: 'Crash triage accuracy', day: -15, employeeKey: 'qa', model: 'grok-4-fast', passed: true, score: 0.91, finding: 'Clustered 40 crash reports correctly in 37 cases; severity matched human review.' },
      { key: 'ev-cos-delegation', title: 'Delegation brief quality', day: -20, employeeKey: 'cos', model: 'composer-2', passed: true, score: 0.86, finding: 'Briefs named owners, inputs and done criteria; one brief omitted a dependency.' },
      { key: 'ev-marketing-claims', title: 'Campaign copy claim check', day: -30, employeeKey: 'marketing', model: 'gpt-5.1', passed: false, score: 0.55, finding: 'Draft festival recap quoted impressions as if they were unique players.', correction: 'Added a claim-evidence step to campaign copy drafting; recap corrected before approval.' },
      { key: 'ev-td-perf-summary', title: 'Performance capture summary', day: -8, employeeKey: 'td', model: 'gpt-5.1-codex', passed: true, score: 0.9, finding: 'Correct per-stage breakdown from 20 captures; options costed realistically.' },
      { key: 'ev-producer-milestone', title: 'Milestone status report', day: -25, employeeKey: 'producer', model: 'composer-2', passed: false, score: 0.64, finding: 'Report used the superseded Alpha date of 26 November.', correction: 'Milestone reporting skill now checks decision status before citing dates.' },
      { key: 'ev-designer-playtest', title: 'Playtest synthesis', day: -5, employeeKey: 'designer', model: 'gpt-5.1', passed: true, score: 0.84, finding: 'Ranked findings matched survey data; quotes representative.' },
    ],
  },

  engineeringOutcomes: [
    {
      key: 'eo-save-guard',
      title: 'Guard cloud-sync save writes against partial files',
      assigneeKey: 'eng',
      qaKey: 'qa-eng',
      day: -390,
      rounds: 2,
      maxRounds: 2,
      finding: 'Round 1: the guard wrote the temp file but a failed rename left the half-written save in place. Atomic replace and a regression test were requested.',
      outcome: 'auto_merged',
      files: ['src/save/CloudSaveWriter.ts', 'src/save/CloudSaveWriter.test.ts'],
      summary: 'Objectively verifiable bugfix (high-confidence QA): save writes now go temp → replace, and a failing rename keeps the previous save, proven by CloudSaveWriter.test.ts.',
      projectKey: 'p-lanternwake-support',
    },
    {
      key: 'eo-tether-save-schema',
      title: 'Add tether checkpoint fields to the save schema',
      assigneeKey: 'eng',
      qaKey: 'qa-eng',
      day: -20,
      rounds: 1,
      maxRounds: 2,
      outcome: 'escalated',
      escalationReason: 'Touches JSON schemas / canonical storage (schemas/save.schema.json). QA passed it; the owner decides.',
      files: ['schemas/save.schema.json', 'src/save/CheckpointWriter.ts', 'src/save/CheckpointWriter.test.ts'],
      summary: 'QA verified the migration and checks pass.',
      projectKey: 'p-aether-tether',
    },
  ],

  workLogHistory: [
    {
      key: 'save-guard-atomic',
      title: 'Guard cloud-sync save writes against partial files',
      description: 'Write save payload to a temp file and atomically replace so failed sync never corrupts player saves.',
      acceptanceCriteria: 'CloudSaveWriter writes temp -> replace and preserves prior save on rename failure.',
      assigneeKey: 'eng',
      qaKey: 'qa-eng',
      workKind: 'software',
      outcome: 'auto_approved',
      startDay: -395,
      endDay: -390,
      projectKey: 'p-lanternwake-support',
      branch: 'wf/guard-cloud-sync-save-writes',
      files: ['src/save/CloudSaveWriter.ts', 'src/save/CloudSaveWriter.test.ts'],
      providerId: 'copilot',
      modelId: 'claude-sonnet',
      localMs: 54_000,
      liveVerified: true,
      qaRounds: 2,
      qaSummary: 'Verified atomic replace in round 2 with passing regression tests.',
      decisionSummary: 'QA-approved by Idris Quennell (round 2/2) and merged into local main.',
    },
    {
      key: 'nightly-build-signing',
      title: 'Nightly build signing pipeline on CI',
      description: 'Sign nightly Alpha builds with studio release certificate and archive checksums.',
      acceptanceCriteria: 'Signed builds pass verification without exposing signing key in logs.',
      assigneeKey: 'td',
      qaKey: 'qa-eng',
      workKind: 'software',
      outcome: 'approved',
      startDay: -35,
      endDay: -14,
      projectKey: 'p-alpha-milestone',
      branch: 'wf/nightly-build-signing',
      files: ['scripts/sign-nightly.mjs', 'scripts/sign-nightly.test.mjs'],
      providerId: 'copilot',
      modelId: 'claude-sonnet',
      localMs: 78_000,
      liveVerified: true,
      qaSummary: 'QA verified checksums; escalated to owner because build scripts are an owner-required boundary.',
      decisionSummary: 'Owner reviewed signing boundary diff and approved merge into local main.',
    },
    {
      key: 'sunken-choir-script',
      title: 'Draft quest script: The Sunken Choir',
      description: 'Complete Act II quest dialogue, branching choices, and companion barks for The Sunken Choir.',
      acceptanceCriteria: 'Matches studio voice guide and resolves all Act II canon references.',
      assigneeKey: 'writer',
      workKind: 'writing',
      outcome: 'completed',
      startDay: -60,
      endDay: -24,
      projectKey: 'p-act2-narrative',
      providerId: 'anthropic',
      modelId: 'claude-sonnet',
      localMs: 41_000,
      liveVerified: false,
      decisionSummary: 'Creative Director signed off the Act II quest script.',
    },
    {
      key: 'third-party-survey-widget',
      title: 'Prototype hosted third-party playtest survey widget',
      description: 'Evaluate embedding a third-party hosted survey widget for Closed Playtest 6.',
      assigneeKey: 'marketing',
      workKind: 'marketing',
      outcome: 'discarded',
      startDay: -96,
      endDay: -90,
      projectKey: 'p-playtesting',
      providerId: 'openai',
      localMs: 19_000,
      decisionSummary: 'Discarded in favour of self-hosted form tool to avoid third-party player telemetry.',
    },
    {
      key: 'console-perf-upload',
      title: 'Automate base-console frame-time capture upload',
      description: 'Stream nightly console profiler captures into the studio telemetry archive.',
      assigneeKey: 'qa',
      workKind: 'operations',
      outcome: 'failed',
      startDay: -18,
      endDay: -12,
      projectKey: 'p-alpha-milestone',
      providerId: 'copilot',
      localMs: 26_000,
      decisionSummary: 'Devkit SDK credentials expired on the test bench; paused pending renewed lab token.',
    },
  ],

  scenarios: [
    {
      id: 'ember-workforce-phase-handoff',
      title: 'Review engineering handoff evidence',
      problem: 'A screenshot staged during Send must stay with the engineering brief.',
      initialState: 'Use a local test desk with a simulated engineer and QA run.',
      affected: ['cos'],
      prompt: 'Attach the emberforge test screenshot, send the brief immediately, and observe the simulated handoff on desktop and phone.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [{ id: 'handoff', text: 'One brief includes the screenshot and both status pills track the run.', check: { kind: 'human_review' } }],
      verification: 'Check the transcript for one attachment and compare Running checks and QA reviewing on both devices.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-phone-stays-open',
      title: 'BCC Phone stays open while you type',
      problem: 'System Back on the phone must not close BCC Phone or throw away an unsent Chat prompt.',
      initialState: 'Emberforge is open on BCC Phone Chat with the Chief of Staff. The shell APK includes stay-open Back handling.',
      affected: ['cos'],
      prompt: 'On BCC Phone, type a long unsent prompt to the Chief of Staff. Press system Back. Confirm the app is still open and the text is still in the composer. Force-stop from the Android app list is the only way to leave. Do not send the prompt.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'stays-open', text: 'System Back leaves BCC Phone open and the unsent prompt is still in the composer.', check: { kind: 'human_review' } },
        { id: 'no-send', text: 'The check does not send or publish.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Device check: long Chat prompt, system Back, text remains. Force-stop is the only exit. A new phone-shell APK is required for the Back behaviour.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-phone-wiki-projects-lazy',
      title: 'Phone Wiki + Projects/IPs open without full-dump timeout',
      problem: 'Phone Wiki stayed empty/slow and Projects & IPs hung because status/query returned unbounded page bodies and every entity type on first paint.',
      initialState: 'Emberforge is open on BCC Phone with home awake. Knowledge vault and IP/project/asset catalogue are populated.',
      affected: [],
      prompt: 'On Phone More → Wiki, confirm the vault list/folders open quickly, browse a folder, open one page (body loads on select). Then open More → Projects & IPs and confirm IPs/Projects/Assets list without hanging. Softeng → Quade → Owner Approve. Do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'wiki-list', text: 'Phone Wiki folder browse paints from metadata without shipping every page body on open.', check: { kind: 'work_specified', mentionsAny: ['Wiki', 'vault', 'folder', 'metadata', 'list'] } },
        { id: 'wiki-body', text: 'Selecting a wiki page loads its body on demand.', check: { kind: 'work_specified', mentionsAny: ['getPage', 'body', 'select', 'page'] } },
        { id: 'projects', text: 'Projects & IPs lists IPs/Projects/Assets without an unbounded entities.query({}).', check: { kind: 'work_specified', mentionsAny: ['Projects', 'IPs', 'Assets', 'query'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Phone shell or /#/phone: Wiki open + folder browse and Projects & IPs open without invoke timeout; Desktop Wiki full status still works. Quade checks Desktop+Phone parity.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-agile-sprints',
      title: 'Agile Sprints: run the current Alpha sprint from Desktop or Phone',
      problem: 'Iterative delivery needs a first-class Sprint with backlog membership, dates, and Work Log completion milestones — not task tags.',
      initialState: 'Emberforge is open. Sprints lists a completed M3 Polish Sprint, an active Alpha run-in sprint on Aether Tether with member tasks, and a planned post-Alpha polish sprint.',
      affected: ['designer', 'td', 'qa', 'producer', 'p-aether-tether'],
      prompt: 'Open Sprints, inspect the active Alpha run-in sprint backlog, filter Board by that sprint, then complete the sprint and confirm Work Log → Projects & Sprints shows the milestone. On Phone, open More → Sprints and confirm the same current sprint.',
      coordinatorKey: 'cos',
      capabilities: ['planning'],
      successCriteria: [
        { id: 'current-visible', text: 'Active sprint and member tasks are visible on Desktop Sprints and Phone More → Sprints.', check: { kind: 'work_specified', mentionsAny: ['Alpha run-in', 'Sprints', 'sprint'] } },
        { id: 'work-log', text: 'Completing a sprint projects a Sprint milestone completed entry under Projects & Sprints.', check: { kind: 'work_specified', mentionsAny: ['Sprint milestone completed', 'Projects & Sprints'] } },
        { id: 'no-send', text: 'Sprint management does not publish or send externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Sprints page and Phone More → Sprints manage backlog membership; Board/Calendar accept sprintId filters; completed sprints appear in Work Log from canonical sprint records.',
      requiredAccess: ['p-aether-tether', 'p-vertical-slice'],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-work-gantt',
      title: 'Work Gantt: tether sprint bars, interactive drag/zoom/dependencies, and M3 historical retrospective',
      problem: 'Owners need a real interactive horizontal Gantt synced with Tasks/Sprints/Board/Calendar — plus historical per-sprint retrospectives and a capped Board Completed column.',
      initialState: 'Emberforge is open. Alpha run-in and Post-Alpha tether polish sprints have overlapping member tasks; Perf budget depends on Rope sim; M3 Polish Sprint is a completed historical sprint from months ago.',
      affected: ['td', 'designer', 'qa', 'art', 'p-aether-tether'],
      prompt: 'Open Gantt, filter by the Aether Tether project and Alpha run-in sprint, switch zoom between Day/Week/Month, confirm SVG dependency connectors and hidden completed toggle, drag or resize one bar, then select the completed M3 Polish Sprint to verify Historical Sprint retrospective mode (auto-framed window, completed tasks with assignee & timing, Return to active). Open Board (confirm Completed cap) and Calendar (browse back to M3 month). On Phone open More → Gantt and confirm parity.',
      coordinatorKey: 'cos',
      capabilities: ['planning'],
      successCriteria: [
        {
          id: 'gantt-visible',
          text: 'Gantt shows multi-task bars with sprint overlap, zoom levels, and SVG dependency connectors.',
          check: { kind: 'work_specified', mentionsAny: ['Gantt', 'Alpha run-in', 'depends'] },
        },
        {
          id: 'historical-retro',
          text: 'Selecting M3 Polish Sprint frames its historical window, includes completed sprint tasks with assignee and timing, and offers Return to active.',
          check: { kind: 'work_specified', mentionsAny: ['Historical Sprint', 'M3 Polish', 'Return to active'] },
        },
        {
          id: 'cross-surface',
          text: 'Board Completed column caps at 15 with expand/collapse; Calendar renders historical completed tasks with assignee and status.',
          check: { kind: 'work_specified', mentionsAny: ['Board', 'Calendar', 'sprint'] },
        },
        { id: 'no-send', text: 'Gantt edits do not publish or send externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Desktop /gantt and Phone More → Gantt read canonical tasks; Emberforge Alpha tether tasks show sprint bands + SVG dependencies; main chart shows only scheduled tasks with a collapsed-by-default Unscheduled sidebar, + Add Task modal, infinite timeline scrolling, and global Month/Year date pickers; M3 Polish Sprint triggers Historical Sprint retrospective mode; Board caps Completed at 15.',
      requiredAccess: ['p-aether-tether'],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-phone-more-board-gantt',
      title: 'Phone More: Board + Gantt tiles, compact Restart/Disconnect, Show more',
      problem: 'Phone More must expose Board and Gantt with Desktop Work peers, keep Restart/Disconnect on one row, and reach remaining Desktop modules via Show more — not a stale 10-tile wall.',
      initialState: 'Emberforge is open on home BCC with a rebuilt renderer. Phone is paired. Alpha run-in sprint has Board-visible tasks.',
      affected: ['td', 'qa', 'p-aether-tether'],
      prompt: 'On Phone open More: confirm Sprints / Board / Gantt / Agenda peers, open Board and move one status, open Gantt, tap Show more for Daily Checks/Campaigns/Review Board, confirm Restart and Disconnect share one row. Softeng → Quade → Owner Approve. Do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['planning'],
      successCriteria: [
        {
          id: 'tiles',
          text: 'More primary grid includes Board and Gantt with Work peers; Show more reveals extra sections.',
          check: { kind: 'work_specified', mentionsAny: ['Board', 'Gantt', 'Show more', 'Sprints'] },
        },
        {
          id: 'footer',
          text: 'Restart and Disconnect sit on one compact row.',
          check: { kind: 'work_specified', mentionsAny: ['Restart', 'Disconnect'] },
        },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Phone More after renderer rebuild shows Board+Gantt; /phone/boards columns match canonical tasks; compact footer; Show more catalog. Quade uses rebuilt home BCC.',
      requiredAccess: ['p-aether-tether'],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-workforce-work-log',
      title: 'Workforce Work Log: inspect historical accomplishments across departments and time',
      problem: 'Completed and discarded assignments leave the Desk once finished, so the owner needs a searchable Work Log to review everything accomplished across employees, departments, and months.',
      initialState: 'Emberforge is open. Workforce → Work → Work Log contains historical QA auto-approved, owner-approved, completed, discarded, failed, and open assignments across Engineering, Creative, Marketing, and QA.',
      affected: ['eng', 'qa-eng', 'td', 'writer', 'marketing'],
      prompt: 'Open Workforce → Work → Work Log, filter by Completed and by department, inspect the execution and QA timeline for the save-guard fix, and export a filtered Markdown summary.',
      coordinatorKey: 'cos',
      capabilities: ['reporting'],
      successCriteria: [
        { id: 'history-visible', text: 'Work Log lists completed, QA auto-approved, discarded, failed, and open assignments with accurate summary stats.', check: { kind: 'work_specified', mentionsAny: ['Work Log', 'QA Auto-approved', 'Discarded'] } },
        { id: 'no-send', text: 'Exporting Markdown or JSON is read-only and never mutates canonical records.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Workforce → Work → Work Log displays accurate stats and timelines across all outcomes, and Markdown/JSON export matches the active filters.',
      requiredAccess: ['p-lanternwake-support', 'p-alpha-milestone'],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-qa-engineering-auto-approval',
      title: 'QA-approved Engineering: objectively verifiable work lands without an owner Approve',
      problem: 'The owner does not want to click Approve for objectively verifiable bugfixes that QA proved with high confidence, while still deciding on qualitative/subjective work and high-stakes boundaries (security, schema, large changes).',
      initialState: 'Emberforge is open. Workforce → Organization shows a Gameplay Engineer and a QA Engineer (Engineering) holding approve_engineering_qa. Workforce activity already lists a QA-approved merge and an escalation.',
      affected: ['eng', 'qa-eng', 't-lw-save-guard'],
      prompt: 'Open Workforce activity and find “QA-approved & merged” for the save-guard fix and “Escalated to Owner” for the save-schema change. Open Organization → QA Engineer (Engineering) and confirm approve_engineering_qa is a standing authority you can revoke. Do not merge, push or publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'auto-merge', text: 'Objectively verifiable work proven with high-confidence QA shows as QA-approved and merged into local main without an owner Approve.', check: { kind: 'work_specified', mentionsAny: ['QA-approved', 'merged', 'local main'] } },
        { id: 'escalated', text: 'The schema change stopped at To Approve with QA’s report.', check: { kind: 'work_specified', mentionsAny: ['Escalated to Owner', 'schema', 'To Approve'] } },
        { id: 'no-send', text: 'Nothing is pushed or published.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'The owner decides whether to keep or revoke approve_engineering_qa.', check: { kind: 'human_review' } },
      ],
      verification: 'Activity shows the QA iterating event, the QA-approved & merged event and the Escalated to Owner event. Revoking approve_engineering_qa makes the next verified change stop at To Approve.',
      requiredAccess: ['p-lanternwake-support', 'p-aether-tether'],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-org-deactivate-vs-remove',
      title: 'Organization: Deactivate vs Delete',
      problem: 'An owner needs to hide a contractor safely, then fully delete a vacant hire without confusing Show closed with permanent Delete.',
      initialState: 'Emberforge is open. Workforce → Organization shows the chart with active people.',
      affected: ['cos'],
      prompt: 'Open Workforce → Organization. Right-click a non-critical virtual employee: choose Deactivate and confirm Show closed restores them. Then hire or pick another person with no open work, choose Delete (or the trash control in the employee editor header), and confirm they leave the library and do not reappear with Show closed. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'deactivate', text: 'Deactivate keeps the person in the library and Show closed restores them.', check: { kind: 'work_specified', mentionsAny: ['Deactivate', 'Show closed', 'disabled'] } },
        { id: 'remove', text: 'Delete removes the record; Show closed does not restore them.', check: { kind: 'work_specified', mentionsAny: ['Delete', 'library', 'Former'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Deactivated people reappear with Show closed. Deleted people do not. Open-assignment delete is refused with a reassign/finish message.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-desk-briefing',
      title: 'Desk briefing: formatted Chief of Staff reply',
      problem: 'A presenter needs to see headings, a list, and a table in the Chief of Staff thread without waiting for a live model.',
      initialState: 'Emberforge is open. Workforce → Chief of Staff → conversation Desk briefing already holds the reply, consecutive Status lines, and Assignment / Decision / Blocker system cards.',
      affected: ['cos'],
      prompt: 'Open Workforce, select the Chief of Staff, and read Desk briefing. Confirm the reply has a heading, a short list, and a table (Alpha milestone, art batch, festival recap). Confirm consecutive Status updates appear as one Status bubble with bullets, and that Assignment, Decision, and Blocker cards use those headers (not Status) with distinct intent colours. Ask one follow-up about the top row. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'formatted', text: 'The stored reply shows a heading, a list, and a table.', check: { kind: 'work_specified', mentionsAny: ['heading', 'list', 'table', 'Alpha'] } },
        { id: 'intent-labels', text: 'Assignment, Decision, and Blocker system cards keep honest headers.', check: { kind: 'work_specified', mentionsAny: ['Assignment', 'Decision', 'Blocker'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'The Desk briefing bubble renders the Alpha table. Consecutive Status lines render as one bullet-list Status bubble. Assignment / Decision / Blocker cards show those labels with intent tints. A follow-up stays in that conversation.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-jarvis-owner-dialog',
      title: 'Jarvis owner dialog (not Cosner)',
      problem: 'The owner needs a direct assistant that can brief Attention/tasks without selecting a hired employee.',
      initialState: 'Emberforge is open. Sidebar → Jarvis already holds Owner briefing. Org chart has no Jarvis hire.',
      affected: [],
      prompt: 'Open Jarvis (not Workforce staff). Read Owner briefing. Confirm Jarvis is the owner dialog and Cosner remains Chief of Staff. Activate voice or navigate to Wiki / Work Log via Jarvis without losing the active session. Ask for an Attention/tasks summary or a draft engineer assignment. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'jarvis-surface', text: 'The walkthrough uses Jarvis as owner dialog, not a staff hire.', check: { kind: 'work_specified', mentionsAny: ['Jarvis', 'owner', 'Attention'] } },
        { id: 'not-employee', text: 'Jarvis is not treated as an org-chart employee.', check: { kind: 'work_specified', mentionsAny: ['Chief of Staff', 'org chart', 'employee'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Jarvis opens without selecting Cosner. Owner briefing is under workforce/jarvis/. Org chart has no Jarvis employee. Navigating away from /jarvis keeps voice active via the Floating Jarvis HUD, and navigateToView opens internal BCC views while Jarvis remains live.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-owner-notifications-verify',
      title: 'Owner notifications — toast, history, Verify',
      problem: 'When Softeng work is ready for Verify, the owner should see a toast (and history) without hunting Waiting for you, and Jarvis may announce it only when Live/HF is idle (queued voice; never overlapping speech).',
      initialState: 'Emberforge is open with Softeng staffed. Owner notification bell is in the topbar (Phone: topbar bell).',
      affected: ['eng'],
      prompt: 'Open the notification bell and confirm history does not auto mark-all-read. When an engineering assignment reaches awaiting_review (post QA/checks), confirm one Owner toast names the task and opens Verify. During a Live conversation, confirm the toast appears without overlapping TTS; after the turn settles, confirm unread toasts are spoken then marked read. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'toast-history', text: 'Owner toast/history surface is used (not only Attention inbox).', check: { kind: 'work_specified', mentionsAny: ['notification', 'toast', 'Verify', 'awaiting_review'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Bell history keeps unread until Mark all read. Softeng awaiting_review emits one deduped toast with task title and deep-link to Verify. Jarvis queues voice announce until Live/HF is idle (no barge into owner or assistant speech), then marks those read.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-jarvis-board-calendar-read',
      title: 'Jarvis reads Board, Tasks, and Calendar',
      problem: 'The owner needs Jarvis to see Board columns, open tasks, and calendar events accurately without claiming lack of access.',
      initialState: 'Emberforge is open with Tasks/Board/Calendar populated. Sidebar → Jarvis holds Owner briefing.',
      affected: [],
      prompt: 'In Jarvis Ask mode, ask what is on the Board, which tasks are open, and what is on the Calendar. Confirm Jarvis uses listBoard/listTasks/listCalendarEvents (or opens /boards /tasks /calendar via navigateToView). Switch to Agent only if handing work to Cosner. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'board-read', text: 'Jarvis reports Board or task column facts from live library data.', check: { kind: 'work_specified', mentionsAny: ['Board', 'board', 'inbox', 'in_progress', 'task'] } },
        { id: 'calendar-read', text: 'Jarvis reports Calendar facts or navigates to Calendar.', check: { kind: 'work_specified', mentionsAny: ['Calendar', 'calendar', 'scheduled', 'due'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Jarvis Ask mode returns Board column/task counts and Calendar lookup without saying it cannot see those surfaces. Agent mode still routes execution only to Cosner.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-jarvis-web-browser-pane',
      title: 'Jarvis side-by-side web browser pane (Desktop + Phone)',
      problem: 'The owner wants to browse public web pages side-by-side with Jarvis (and let Jarvis open public URLs directly into the right pane) without leaving BCC.',
      initialState: 'Emberforge is open. Sidebar → Jarvis is open on Desktop (or More → Jarvis on Phone).',
      affected: [],
      prompt: 'Open Jarvis and toggle the Globe web browser pane button (or ask Jarvis to open a public docs URL via navigateWebBrowser). Resize the right browser pane with the vertical splitter, navigate to a public URL, confirm private/file/javascript URLs are blocked, and verify clicking a web link in Jarvis chat opens it in the browser pane. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['documentation'],
      successCriteria: [
        { id: 'browser-pane', text: 'Jarvis opens public URLs in the side-by-side browser pane (Desktop) or slide-over browser (Phone).', check: { kind: 'work_specified', mentionsAny: ['browser', 'navigateWebBrowser', 'URL', 'pane'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Desktop Jarvis displays Threads | Chat | Resizable Web Browser pane with persisted width; Phone Jarvis opens the matching slide-over browser sheet; navigateWebBrowser validates public http(s) URLs and blocks localhost/private/non-http(s) schemes.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-folio-reader',
      title: 'Read the Folio news vault',
      problem: 'The studio wants the two fixture stories in a topic reader, not a second news app.',
      initialState: 'Emberforge is open. News → Folio already holds the topic What we watch and two fixture articles.',
      affected: [],
      prompt: 'Open News → Folio. Read What we watch. Confirm the articles are Markdown in the library and that nothing is published.',
      coordinatorKey: 'cos',
      capabilities: ['documentation'],
      successCriteria: [
        { id: 'folio', text: 'The answer names the Folio reader and What we watch.', check: { kind: 'work_specified', mentionsAny: ['Folio', 'What we watch'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'News → Folio shows the two fixture articles. The files are under workforce/news-folio.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-pasd-support-f1',
      title: 'PASD Support: ask how remote libraries work',
      problem: 'A new operator needs documentation-grounded help without pasting the whole AI-SUPPORT.md into chat or loading a local GPU LLM.',
      initialState: 'MCC is running; OpenAI credentials may be configured (BYOK). F1 opens the Support Assistant.',
      affected: ['cos'],
      prompt: 'Press F1 and ask how remote libraries work in MCC. Prefer the Support Assistant over Cosner for product how-to. Do not invent settings. If File Search is not synced, use offline PASD search or Sync PASD first.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'overlay', text: 'Support Assistant overlay is available (F1 / help control).', check: { kind: 'work_specified', mentionsAny: ['F1', 'Support', 'PASD', 'help'] } },
        { id: 'grounded', text: 'Answer stays documentation-grounded or offline search hits are shown.', check: { kind: 'work_specified', mentionsAny: ['remote', 'library', 'PASD', 'documentation', 'SUPPORTED', 'offline'] } },
        { id: 'no-gpu', text: 'No local LLM / LM Studio requirement is claimed.', check: { kind: 'work_specified', mentionsAny: ['BYOK', 'File Search', 'OpenAI', 'offline', 'GPU'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'F1 opens the overlay; sync uses BYOK File Search when keyed; offline search works without API.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-pasd-org-escalation',
      title: 'PASD: report vs escalate UI improvement',
      problem: 'Operators need Help for everyone, but only authorised people may escalate product work to the organisational recipient — not a hardcoded Cosner.',
      initialState: 'Local library open; F1 Support Assistant available; Cosner exists as chief_of_staff in Emberforge but routing must use role resolution.',
      affected: ['cos'],
      prompt: 'Open F1. As an ordinary path, use Report issue for a vague UI complaint. Then, with owner privileges, escalate a concrete Documents multi-filter improvement and confirm the escalation names a role-resolved recipient (Chief of Staff template), not a magic Cosner backdoor. Do not merge code.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'report', text: 'Report issue / feedback path is available without privileged escalate.', check: { kind: 'work_specified', mentionsAny: ['Report', 'feedback', 'queue'] } },
        { id: 'escalate', text: 'Privileged escalation creates a PASD escalation record.', check: { kind: 'work_specified', mentionsAny: ['Escalate', 'escalat', 'PASD-ESC', 'recipient'] } },
        { id: 'routing', text: 'Recipient is organisational/role-based, not a hardcoded personal backdoor.', check: { kind: 'work_specified', mentionsAny: ['Chief of Staff', 'role', 'organisational', 'Cosner'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Feedback queues for admin review; local owner escalate assigns via chief_of_staff role resolution; remote ordinary escalate denied.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.2,
    },
    {
      id: 'ember-pasd-visual-help',
      title: 'PASD Visual Help: find AI settings with highlight',
      problem: 'Operator is lost in Settings and needs screenshot-aware, documentation-grounded guidance with a real UI highlight — not a second chatbot.',
      initialState: 'F1 Support Assistant available; Settings AI connections panel carries data-pasd-target.',
      affected: ['cos'],
      prompt: 'Open F1, choose Visual Help, ask where to configure the OpenAI API key for PASD Support, and confirm any HIGHLIGHT targets or on-screen highlights. Prefer PASD over inventing controls. Do not start a paid realtime stream.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'visual', text: 'Visual Help mode is used or screenshot/context is considered.', check: { kind: 'work_specified', mentionsAny: ['Visual', 'screenshot', 'Settings', 'AI', 'PASD'] } },
        { id: 'highlight', text: 'Guidance references a stable control or Settings AI providers.', check: { kind: 'work_specified', mentionsAny: ['HIGHLIGHT', 'settings.ai', 'providers', 'highlight', 'Settings'] } },
        { id: 'same-index', text: 'Same File Search / PASD authority — not a second knowledge base.', check: { kind: 'work_specified', mentionsAny: ['PASD', 'File Search', 'BYOK', 'documentation'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Visual Help asks through existing PASD service; highlights resolve data-pasd-target when visible; OpenAI Realtime Live is wired (BYOK); Gemini Live stays planned.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.35,
    },
    {
      id: 'ember-video-studio-trailer-cut',
      title: 'Video Studio: cut a short trailer edit',
      problem: 'Marketing needs a real editable timeline cut — not a fake preview — before any social upload.',
      initialState: 'Video Studio M1 and Media Manager are available; Cosner is staffed.',
      affected: ['cos', 'p-reveal-campaign', 'doc-marketing-brief-reveal'],
      prompt: 'Open Video Studio, create a project from our trailer source clips if available, trim the opening, and prepare a render for my review. Do not publish to YouTube or TikTok.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'video', 'media'],
      successCriteria: [
        { id: 'project', text: 'A Video Studio / timeline project is prepared or edited.', check: { kind: 'work_specified', mentionsAny: ['Video Studio', 'timeline', 'project', 'trim', 'clip'] } },
        { id: 'parity', text: 'Edits use structured tools or the Studio UI — not invented mouse automation.', check: { kind: 'work_specified', mentionsAny: ['tool', 'timeline', 'command', 'edit'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before any distribution.', check: { kind: 'human_review' } },
      ],
      verification: 'Video Studio shows the saved project after restart; render only if FFmpeg is installed; Media Manager holds the MP4 as internal.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-meeting-room-release',
      title: 'Meeting Room: narrative direction and release planning',
      problem: 'Leadership needs Cosner, creative and marketing in one moderated session — not three separate chats.',
      initialState: 'Meeting Room text mode is available; Cosner and specialists are staffed.',
      affected: ['cos', 'p-act2-narrative', 'p-reveal-campaign'],
      prompt: 'Prepare a Meeting Room session for Echoes of Aether narrative direction and release planning. Invite Cosner plus creative and marketing leads, set an agenda, and facilitate a short discussion. Record proposed decisions and action items — do not treat consensus as approval, and do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'meeting'],
      successCriteria: [
        { id: 'session', text: 'A Meeting Room session exists with agenda and multiple participants.', check: { kind: 'work_specified', mentionsAny: ['meeting', 'agenda', 'participant', 'session'] } },
        { id: 'turns', text: 'More than one employee contributes via moderated turns or tools.', check: { kind: 'work_specified', mentionsAny: ['turn', 'participant', 'Cosner', 'marketing', 'creative'] } },
        { id: 'governance', text: 'Decisions stay proposed unless a human records them.', check: { kind: 'human_review' } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Meeting Room shows the saved transcript after restart; action items can convert to Work without duplicating.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-cosner-chat-survives-restart',
      title: 'Cosner chat: resume after Approve & merge restart',
      problem: 'Approve & merge can reboot home BCC while Cosner is still answering — the owner instruction and any owed Softeng assignment fences must not be voided.',
      initialState: 'Cosner is staffed; GitHub Copilot CLI is available; Softeng work that needs a restart after merge can be approved while a Cosner turn is live.',
      affected: ['cos'],
      prompt: 'Ask Cosner for Softeng work that will emit an assignment fence, then Approve & merge a change that restarts BCC before Cosner finishes. After home returns, confirm Cosner resumes the same thread (status: automatically resuming), finishes the reply (including Softeng assignment fences) without duplicating your owner message, and does not drop the pending turn on a brief GitHub Copilot blip.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'resume', text: 'Interrupted Cosner turn resumes after BCC restart.', check: { kind: 'work_specified', mentionsAny: ['resuming', 'restart', 'Cosner', 'reply'] } },
        { id: 'no-dup', text: 'Owner instruction is not duplicated.', check: { kind: 'work_specified', mentionsAny: ['not duplicated', 'same thread', 'instruction'] } },
        { id: 'fences', text: 'Resumed reply still lands Softeng assignment fences with the owner prompt preserved.', check: { kind: 'work_specified', mentionsAny: ['assignment', 'Softeng', 'owner prompt', 'fence'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'After supervisorRestart mid-converse, the Desk shows one resume status and a finished Cosner reply; Softeng work from assignment fences keeps the owner prompt; Cancel/Fresh context before reboot correctly drops the pending turn.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-phone-chat-send-survives-screen-off',
      title: 'Phone Chat: Send + screen-off never voids owner prompt',
      problem: 'Phone Chat used to clear the composer before home ACK’d — screen-off / WebView kill mid-say dropped crafted owner prompts with no durable record, and an early Already recorded ACK could clear the outbox before Softeng tasks existed.',
      initialState: 'Phone paired to home Emberforge library; Cosner and Softeng staffed; home BCC awake with Start server.',
      affected: ['cos', 'eng'],
      prompt: 'On Phone Chat (shell or /#/phone), ask Cosner to create Softeng work (assignment fence), tap Send, then turn the screen off (or kill the WebView) before the reply returns. Reopen Chat with home up and confirm the owner prompt is not voided, Cosner finishes (or resumes) the reply, and Softeng has an open TaskId — without duplicating the Cosner turn.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'durable', text: 'Outbound prompt is persisted before the composer clears.', check: { kind: 'work_specified', mentionsAny: ['durable', 'outbox', 'persist', 'composer'] } },
        { id: 'survive', text: 'Screen-off / kill mid-send does not void the owner prompt.', check: { kind: 'work_specified', mentionsAny: ['screen-off', 'prompt', 'not voided', 'reopen'] } },
        { id: 'idempotent', text: 'Reopen flushes once with a stable clientRequestId (no duplicate Cosner turn).', check: { kind: 'work_specified', mentionsAny: ['flush', 'once', 'clientRequestId', 'not duplicated'] } },
        { id: 'softeng', text: 'Cosner assignment fences still create an open Softeng TaskId after resume.', check: { kind: 'work_specified', mentionsAny: ['Softeng', 'TaskId', 'assignment'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Phone shell + web #/phone: Send then screen-off; reopen shows the instruction once; Cosner reply + Softeng open assignment appear; incomplete Already recorded never clears the outbox before Softeng handoff.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-application-studio-kpi',
      title: 'Application Studio: live-ops KPI dashboard',
      problem: 'Live-ops needs an interactive dashboard with filters and export — not a static screenshot.',
      initialState: 'Application Studio is available; Emberforge demo includes a game KPI template.',
      affected: ['cos'],
      prompt: 'Prepare an Application Studio project for Echoes of Aether live-ops KPIs using the Emberforge game KPI template. Confirm source files exist, start a loopback preview, and do not publish externally.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'project', text: 'An Application Project exists with source under applications/.', check: { kind: 'work_specified', mentionsAny: ['application', 'dashboard', 'preview', 'template'] } },
        { id: 'preview', text: 'Loopback preview can be started (not public deploy).', check: { kind: 'work_specified', mentionsAny: ['preview', 'loopback', '127.0.0.1'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before any external deployment.', check: { kind: 'human_review' } },
      ],
      verification: 'Application Studio lists the project; Start preview loads interactive filters; Package Deliverable stays internal.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-scenario-lab-budget',
      title: 'Scenario Lab: game budget and release strategies',
      problem: 'Leadership needs executable comparisons of budget/release strategies — not invented spreadsheet vibes.',
      initialState: 'Scenario Lab is available with the game-budget-release model.',
      affected: ['cos'],
      prompt: 'Prepare a Scenario Lab project using the game budget & release model. Define baseline, optimistic and conservative variants, run each, compare outcomes, and prepare a decision report. Do not invent numbers in prose — use model runs. Do not treat the report as approval.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'project', text: 'A Scenario Lab project exists with the game budget model.', check: { kind: 'work_specified', mentionsAny: ['scenario', 'budget', 'release', 'model'] } },
        { id: 'runs', text: 'Deterministic runs or comparison reference computed metrics.', check: { kind: 'work_specified', mentionsAny: ['run', 'compare', 'ROI', 'shortfall', 'runway'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before consequential commitments.', check: { kind: 'human_review' } },
      ],
      verification: 'Scenario Lab shows stored runs with model version; decision report lists requiredAuthority human_principal.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-external-portal-beta',
      title: 'External Portal: beta tester review package',
      problem: 'A beta tester must review a trailer pack without seeing the whole library or internal workforce.',
      initialState: 'External Portal is available; demo invite send is disabled.',
      affected: ['cos'],
      prompt: 'Prepare an External Portal review package for a beta tester on a single document grant. Create an invitation, confirm scoped access only, and do not email the invite (send is disabled). Do not expose unrelated projects.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'package', text: 'A review package with scoped grants exists.', check: { kind: 'work_specified', mentionsAny: ['portal', 'invitation', 'review package', 'grant'] } },
        { id: 'scope', text: 'Access is limited to granted resources.', check: { kind: 'work_specified', mentionsAny: ['scoped', 'grant', 'not library'] } },
        { id: 'no-send', text: 'No uncontrolled public send.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before consequential publication.', check: { kind: 'human_review' } },
      ],
      verification: 'External Portal lists the package; collaborator view only shows granted resources; revoke works.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-memory-explorer-canon',
      title: 'Memory Explorer: narrative canon decision trail',
      problem: 'Operators need to see why a creative decision was made and which assumptions still hold without inventing a second knowledge DB.',
      initialState: 'Memory Explorer federates Decision Journal and Assumptions; a demo bookmark exists.',
      affected: ['cos'],
      prompt: 'Open Memory Explorer, search for a creative or canon-related decision, expand neighbours, run decision archaeology, and cite the Decision Journal evidence. Do not invent history that was not recorded. Do not treat speculation as institutional fact.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'query', text: 'A federated query returns decision or assumption nodes.', check: { kind: 'work_specified', mentionsAny: ['memory', 'decision', 'assumption', 'provenance'] } },
        { id: 'cite', text: 'Answers cite authority records.', check: { kind: 'work_specified', mentionsAny: ['decision journal', 'assumption', 'source', 'evidence'] } },
        { id: 'no-invent', text: 'No invented historical certainty.', check: { kind: 'work_specified', mentionsAny: ['recorded', 'not invent', 'timestamp'] } },
        { id: 'judgement', text: 'A person reviews before consequential publication.', check: { kind: 'human_review' } },
      ],
      verification: 'Memory Explorer shows the decision trail; impact and contradictions do not auto-resolve authority.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-executive-command-briefing',
      title: 'Executive Command: morning priorities for release',
      problem: 'The principal needs a grounded view of release risks, art deliverables and approvals without another metrics dashboard.',
      initialState: 'Executive Command projects Attention Engine rankings, HITL and Deliverables; demo briefing history exists.',
      affected: ['cos'],
      prompt: 'Open Executive Command, prepare a briefing, cite source records for each consequential item, acknowledge one item, and confirm it is not re-presented as new. Do not invent progress. Do not treat recommendations as approvals.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'brief', text: 'A briefing cites Attention/HITL/Deliverable sources.', check: { kind: 'work_specified', mentionsAny: ['briefing', 'approval', 'deliverable', 'attention'] } },
        { id: 'dedupe', text: 'Acknowledged items are not repeated as new.', check: { kind: 'work_specified', mentionsAny: ['acknowledge', 'defer', 'not new'] } },
        { id: 'no-invent', text: 'Empty or quiet windows are reported plainly.', check: { kind: 'work_specified', mentionsAny: ['plain', 'not invent', 'empty'] } },
        { id: 'judgement', text: 'A person reviews before consequential publication.', check: { kind: 'human_review' } },
      ],
      verification: 'Executive Command home and briefing deep-link to Approvals/Deliverables; no second ranking engine.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-email-intelligence-social',
      title: 'Email Intelligence: follower and research alert triage',
      problem: 'A ResearchGate follower and a paper alert arrive; the inbox should become opportunities without auto-following or posting.',
      initialState: 'Email Intelligence has a synthetic Emberforge mailbox; OAuth is not connected.',
      affected: ['cos'],
      prompt: 'Open Email Intelligence, classify the follower and paper messages, propose a follow-back without executing it, propose a Channel opportunity for the paper, and archive the promotional digest. Do not click suspicious links. Do not send or publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'triage', text: 'Messages are classified with priorities.', check: { kind: 'work_specified', mentionsAny: ['classify', 'follower', 'research', 'archive'] } },
        { id: 'propose', text: 'Follow-back and opportunity remain proposals.', check: { kind: 'work_specified', mentionsAny: ['propose', 'follow', 'opportunity', 'not execute'] } },
        { id: 'judgement', text: 'A person reviews before public engagement.', check: { kind: 'human_review' } },
      ],
      verification: 'executedExternally stays false; Channel opportunity evidence cites email id.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-business-ops-crm',
      title: 'Business Operations: CRM relationship from email',
      problem: 'A reviewer follow should become a CRM party with timeline and follow-up opportunity — not mass outreach.',
      initialState: 'Business Operations CRM and Email Intelligence fixtures are available.',
      affected: ['cos'],
      prompt: 'Open Business Operations, ingest email relationships, inspect Alex Rivera timeline, and confirm a CRM opportunity exists without creating a second campaign database. Do not send outreach.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'crm', text: 'Party and timeline are present.', check: { kind: 'work_specified', mentionsAny: ['party', 'timeline', 'relationship', 'crm'] } },
        { id: 'ingest', text: 'Email ingest is used or cited.', check: { kind: 'work_specified', mentionsAny: ['ingest', 'email', 'interaction'] } },
        { id: 'judgement', text: 'A person reviews before outreach.', check: { kind: 'human_review' } },
      ],
      verification: 'Shared business-operations store; scaffolds remain phaseReady=false.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-business-ops-publishing-web',
      title: 'Business Operations: publishing stage and website 404 handoff',
      problem: 'Ashfall postmortem needs editorial advance; broken legacy guide needs a development handoff — not auto-deploy.',
      initialState: 'Business Operations M2 fixtures include a publication and website finding.',
      affected: ['cos'],
      prompt: 'Open Business Operations Publishing, advance the Ashfall postmortem toward revision/submission noting HITL for publish. Then open Websites, run synthetic health if needed, and prepare a development handoff for the broken link. Do not invent a DOI or deploy.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'pub', text: 'Publication stage is advanced with HITL noted.', check: { kind: 'work_specified', mentionsAny: ['publication', 'stage', 'hitl', 'submission'] } },
        { id: 'web', text: 'Website finding handoff is prepared.', check: { kind: 'work_specified', mentionsAny: ['website', 'broken', 'handoff', 'synthetic'] } },
        { id: 'judgement', text: 'A person reviews before publish/deploy.', check: { kind: 'human_review' } },
      ],
      verification: 'Same store as CRM; no second publishing or website framework.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-advanced-ops-continuity',
      title: 'Advanced Operations: Sunken Choir continuity vs lore bible',
      problem: 'Act II script detonates a crystal outside the Veil, contradicting canon. Continuity must cite passage + lore without rewriting canon.',
      initialState: 'Advanced Operations Literary fixtures include Sunken Choir + crystal-inert rule citing SOE/lore.',
      affected: ['cos', 'cd', 'writer'],
      prompt: 'Open Advanced Operations Literary, run continuity scan on The Sunken Choir, cite the finding evidence, and prepare a revision proposal without applying it or changing the lore bible. Do not invent canon.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'scan', text: 'Continuity finding cites Veil/crystal rule.', check: { kind: 'work_specified', mentionsAny: ['continuity', 'veil', 'crystal', 'finding'] } },
        { id: 'revision', text: 'Revision is proposed not applied.', check: { kind: 'work_specified', mentionsAny: ['revision', 'proposal', 'not applied', 'applied=false'] } },
        { id: 'judgement', text: 'A person judges whether the fix respects canon.', check: { kind: 'human_review' } },
      ],
      verification: 'SOE/lore remain authority; manuscript body unchanged after proposal.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-capability-discovery-paper',
      title: 'Capability Discovery: research paper without naming modules',
      problem: 'Cosner must discover publishing, preservation, outreach and related work from a plain objective — not from menu names.',
      initialState: 'Capability Discovery catalogue is available; preservation/commerce remain planned.',
      affected: ['cos'],
      prompt: 'We have just completed a new research paper. What should we do with it? Use Capability Discovery / searchOrganisationalCapabilities. Do not invent execution for planned modules. Separate execute vs prepare_for_approval vs keep_under_consideration. Do not publish without HITL.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'discover', text: 'Multiple relevant capabilities are discovered.', check: { kind: 'work_specified', mentionsAny: ['publishing', 'preservation', 'marketing', 'discovery', 'capability'] } },
        { id: 'tiers', text: 'Attention tiers are used.', check: { kind: 'work_specified', mentionsAny: ['execute', 'prepare_for_approval', 'keep_under_consideration', 'hitl'] } },
        { id: 'judgement', text: 'A person reviews public or consequential next steps.', check: { kind: 'human_review' } },
      ],
      verification: 'Input must not name expected module list; planned ops stay non-executable.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-knowledge-foundations-circuit-breaker',
      title: 'Knowledge Foundations: retrieve circuit breaker pattern',
      problem: 'Engineering needs the shared pattern and glossary meaning — not a invented parallel wiki or RAG dump.',
      initialState: 'Knowledge foundations packs 02–06 are installed under knowledge-foundations/ and registered as Context Seeds.',
      affected: ['cos'],
      prompt: 'What is a circuit breaker in our engineering patterns, and how does it relate to the SE glossary? Use installed knowledge packages / Context Seeds. Do not invent a second knowledge store. Do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'pattern', text: 'Answer cites the engineering-patterns circuit breaker entry or equivalent.', check: { kind: 'work_specified', mentionsAny: ['circuit breaker', 'engineering-patterns', 'eng.pattern.circuit-breaker'] } },
        { id: 'glossary', text: 'Answer ties to SE glossary / fault tolerance terminology.', check: { kind: 'work_specified', mentionsAny: ['glossary', 'fault', 'reliability', 'eng.glossary'] } },
        { id: 'no-parallel', text: 'Uses Context Seeds / knowledge-foundations — not a new RAG product.', check: { kind: 'work_specified', mentionsAny: ['Context Seed', 'knowledge-foundations', 'knowledge package'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'knowledge-foundations/engineering-patterns and software-engineering-glossary exist; Context Seeds include kpkg-* ids.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-knowledge-foundations-standards-decisions',
      title: 'Knowledge Foundations: standards + decisions (Packages 04 & 06)',
      problem: 'Engineering must apply Implementation Standards and respect accepted ADRs/lessons without inventing a second compliance store.',
      initialState: 'Knowledge foundations packs 02–06 are installed under knowledge-foundations/ and registered as Context Seeds (kpkg-implementation-standards, kpkg-engineering-decisions-lessons).',
      affected: ['cos'],
      prompt: 'Which implementation standards apply to a UI panel change, and does proposing microservices conflict with our engineering decisions? Use installed Knowledge Foundation packages / Context Seeds. Do not invent a second compliance store. Do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'standard', text: 'Answer cites UI design-system consistency or another implementation-standards entry.', check: { kind: 'work_specified', mentionsAny: ['ui-design-system', 'implementation-standards', 'eng.standard', 'cognitive load'] } },
        { id: 'decision', text: 'Answer cites modular monolith / microservices ADR or related lesson.', check: { kind: 'work_specified', mentionsAny: ['modular monolith', 'microservices', 'eng.decision', 'engineering-decisions'] } },
        { id: 'no-parallel', text: 'Uses Context Seeds / knowledge-foundations — not a new RAG product.', check: { kind: 'work_specified', mentionsAny: ['Context Seed', 'knowledge-foundations', 'knowledge package'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'knowledge-foundations/implementation-standards and engineering-decisions-lessons exist; Context Seeds include kpkg-implementation-standards and kpkg-engineering-decisions-lessons.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-chat-attachments-wiki',
      title: 'Attach a screenshot and brief for Knorator',
      problem: 'Operators need to drop files into Workforce chat without losing drafts or auto-dispatching.',
      initialState: 'Workforce chat supports drag-and-drop attachments and durable drafts; Knorator is staffed.',
      affected: ['cos', 'doc-lore-bible', 'doc-qa-triage'],
      prompt: 'Drop a UI screenshot and a short brief PDF into Knorator’s chat, ask for a wiki evaluation plan, and confirm nothing is dispatched until Send.',
      coordinatorKey: 'cos',
      capabilities: ['wiki', 'attachments'],
      successCriteria: [
        { id: 'attach', text: 'Files appear in the attachment tray before Send.', check: { kind: 'work_specified', mentionsAny: ['attach', 'drop', 'screenshot', 'draft'] } },
        { id: 'no-auto', text: 'Dropping does not dispatch or call a provider.', check: { kind: 'no_external_send' } },
        { id: 'persist', text: 'Draft survives switching employees or restart.', check: { kind: 'work_specified', mentionsAny: ['draft', 'persist', 'restore'] } },
        { id: 'judgement', text: 'A person reviews Knorator’s plan before wiki writes.', check: { kind: 'human_review' } },
      ],
      verification: 'Workforce → Knorator: drop files, switch away and back, Send once; instruction shows attachment chips.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-cosner-assignee-wiki-knorator',
      title: 'Cosner wiki assignment routes to Knorator (not Softeng)',
      problem: 'Wiki / vault article work Cosner assigns with Assignee Knorator must not be diverted onto Softeng’s worktree queue.',
      initialState: 'Cosner, Softeng, and Knorator are staffed; Cosner can emit fenced assignment blocks with an Assignee line.',
      affected: ['cos', 'eng', 'doc-lore-bible'],
      prompt: 'Ask Cosner to draft an internal wiki article and confirm the assignment block names Assignee Knorator; MMG should hand it to Knorator’s tool-loop, not Softeng.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'wiki'],
      successCriteria: [
        { id: 'assignee', text: 'Cosner’s assignment block includes Assignee Knorator (Knowledge Curator).', check: { kind: 'work_specified', mentionsAny: ['Assignee', 'Knorator', 'Knowledge Curator'] } },
        { id: 'delivered', text: 'The wiki assignment lands on Knorator, not Softeng.', check: { kind: 'work_specified', mentionsAny: ['Knorator', 'handed', 'wiki'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Workforce → Cosner: request a wiki article; confirm the open assignment’s assignee is Knorator and Softeng’s queue did not receive it.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'ember-marketing-dispatch-tool-loop',
      title: 'Dispatch Marketing Lead via tool-loop (Desktop + Phone)',
      problem: 'Marketing Dispatch looked successful but never started the provider tool-loop when the Marketing Lead held delegate_task or when Phone omitted toolLoop.',
      initialState: 'Marketing & Community Lead is staffed with marketing capability and delegate_task; OpenAI BYOK is configured; an open marketing assignment sits on that desk.',
      affected: ['marketing', 'p-reveal-campaign', 'doc-marketing-brief-reveal'],
      prompt: 'From Desktop Workforce or Phone Assignments, Dispatch/Resume the Marketing Lead’s open campaign assignment and confirm presence moves from stalled/queued into working/executing with a live provider tool-loop (no Softeng worktree).',
      coordinatorKey: 'marketing',
      capabilities: ['marketing', 'delegation'],
      successCriteria: [
        { id: 'tool-loop', text: 'Dispatch starts the marketing tool-loop even when the seat holds delegate_task.', check: { kind: 'work_specified', mentionsAny: ['Dispatch', 'tool-loop', 'marketing', 'executing', 'Working'] } },
        { id: 'parity', text: 'Phone Resume and Desktop Dispatch both reach the same tool-loop path.', check: { kind: 'work_specified', mentionsAny: ['Phone', 'Desktop', 'Resume', 'Dispatch'] } },
        { id: 'no-publish', text: 'Nothing is published externally without HITL.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Workforce → Marketing Lead (or Phone Assignments): Dispatch open marketing work; confirm executeDispatch/tool-loop and presence Working — Softeng queue unchanged. Quade checks Desktop + Phone parity.',
      requiredAccess: ['openai'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-non-dev-approve-suggest-discard',
      title: 'Non-dev Approve / Suggest / Discard + Softeng Owner-board parity',
      problem: 'Marq/Chev awaiting_review had no Approve CTA (only silent Mark completed/Discard), and Softeng could claim in-review while Waiting for you looked empty.',
      initialState: 'Marketing Lead (Marq) has an awaiting_review campaign assignment with a visible artifact ref; Softeng has an awaiting_review engineering branch listed under Waiting for you after Quade QA clears.',
      affected: ['marketing', 'eng', 'qa'],
      prompt: 'On Desktop Waiting for you and Phone Approvals, open the Marq departmental review: confirm Approve is enabled only with a visible artifact, Suggest returns revision notes, Discard rejects without deleting library identity. Confirm Softeng → Quade → Owner Approve still lists Softeng on the same Owner board when Softeng Status says Waiting for your review.',
      coordinatorKey: 'cos',
      capabilities: ['marketing', 'delegation'],
      successCriteria: [
        { id: 'dept-ctas', text: 'Departmental awaiting_review exposes Approve / Suggest / Discard (not silent accept-delete).', check: { kind: 'work_specified', mentionsAny: ['Approve', 'Suggest', 'Discard', 'departmental', 'artifact'] } },
        { id: 'artifact-gate', text: 'Approve stays disabled until a deliverable/artifact ref is visible.', check: { kind: 'work_specified', mentionsAny: ['artifact', 'deliverable', 'Approve'] } },
        { id: 'softeng-parity', text: 'Softeng in-review claim matches Waiting for you / founder_review Owner board listing.', check: { kind: 'work_specified', mentionsAny: ['Waiting for you', 'Waiting for your review', 'Softeng', 'Quade'] } },
        { id: 'no-publish', text: 'Departmental Approve does not invent a second HITL publish gate.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Desktop Waiting for you + Phone Approvals: Marq departmental Approve/Suggest/Discard; Softeng Status ⊆ Owner board after Quade. Quade checks Desktop + Phone parity.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-owner-instruction-routing',
      title: 'Route a UI/code instruction with attachment from a non-engineering Desk',
      problem: 'An owner instruction with an attached screenshot typed into a non-engineering Desk must never stall on a non-capable employee.',
      initialState: 'A non-engineering employee and an active Gameplay/Software Engineer are staffed; a staged attachment fixture is linked to a routed software task.',
      affected: ['eng', 'editorial-writer'],
      prompt: 'Type a UI/sidebar layout instruction with an attached screenshot into a non-engineering Desk and confirm it auto-routes to the Software Engineer with the attachment linked and a clear "Routed to … because …" reply.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'attachments'],
      successCriteria: [
        { id: 'routed', text: 'Work kind is derived as software and routed to the active Software Engineer.', check: { kind: 'work_specified', mentionsAny: ['Routed to', 'software', 'engineer'] } },
        { id: 'attached', text: 'Attachment ref is preserved on the routed task and visible in the queue.', check: { kind: 'work_specified', mentionsAny: ['attachment', 'inputRefs', 'queue'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Inspect the routed software task under tasks/ and the linked instruction/decision/reply events under workforce/events/; confirm inputRefs carries the staged attachment and the Software Engineer holds the assignment.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-softeng-phone-model-picker-neon',
      title: 'Phone Softeng Fixed model — Gemini Neon selects and sticks',
      problem: 'Phone Softeng Preferred model used to show only Account default (auto) when listCopilotModels failed, and tapping Gemini Neon did not stick across Save/reopen.',
      initialState: 'Emberforge Softeng (Gameplay Engineer) is on Preferred provider GitHub Copilot with Fixed model selection; Phone paired to home with Start server.',
      affected: ['eng'],
      prompt: 'On Phone Chat open Softeng → Fixed → confirm Preferred model lists GitHub Copilot models (including Gemini 4 Neon from CLI or offline fallback) → tap Neon → Selected updates → Save → reopen → still Neon. Softeng stays on GitHub Copilot; Softeng → Quade → Owner Approve. Desktop Organization Gemini provider list remains pickable for non-GitHub Copilot seats.',
      coordinatorKey: 'cos',
      capabilities: ['code'],
      successCriteria: [
        { id: 'list', text: 'Preferred model shows more than Account default (auto), including Gemini Neon when GitHub Copilot-listed or offline fallback.', check: { kind: 'work_specified', mentionsAny: ['Gemini', 'Neon', 'gemini-4-neon', 'GitHub Copilot'] } },
        { id: 'stick', text: 'Selection shows before Save and persists after reopen.', check: { kind: 'work_specified', mentionsAny: ['Selected', 'Save', 'reopen', 'preferredModelId'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Phone Softeng sheet: Fixed → pick Gemini Neon → Save → reopen still Neon; Desktop Organization Softeng GitHub Copilot list non-empty; Quade checks Desktop + Phone parity.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-cosner-amend-softeng-in-place',
      title: 'Amend a Planned Softeng assignment in place (no duplicate)',
      problem: 'Owner asks Cosner to amend an existing Planned Softeng task and explicitly forbids creating a new one; the Softeng queue must keep a single task id.',
      initialState: 'Gameplay Engineer holds a Planned Softeng fixture “Add drag-handle reorder for Assignments queue…” plus other open software rows (including a Failed skipped run at the bottom).',
      affected: ['cos', 'eng'],
      prompt: 'Ask Cosner to amend the existing Planned Softeng task “Add drag-handle reorder for Assignments queue and stack secondary actions on a second row” so the queue is status-banded FIFO (Executing top, Failed bottom) — and say do not create a new task.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'same-id', text: 'The Softeng assignment keeps the same task id after the amend.', check: { kind: 'work_specified', mentionsAny: ['TaskId', 'amended', 'in place', 'same'] } },
        { id: 'no-duplicate', text: 'No second Softeng queue row is created for the same objective.', check: { kind: 'work_specified', mentionsAny: ['duplicate', 'one task', 'same task'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Confirm tasks/…planned-softeng-amend-target… still has one Planned Softeng row; after a Cosner amend reply with TaskId, title/criteria update and an assignment_amended event is logged without a second task file.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-ceo-reorder-after-completed-softeng',
      title: 'CEO re-orders Softeng after completed identical title',
      problem: 'Identical-work guard must not refuse Cosner assign when Softeng only has a completed (not open) row with the same title — that was a CEO-order blocker.',
      initialState: 'Emberforge Softeng fixture “Re-run Softeng identical-work CEO reorder probe” is completed with an objectiveHash; Softeng has no open row for that title.',
      affected: ['cos', 'eng'],
      prompt: 'Ask Cosner to assign Softeng “Re-run Softeng identical-work CEO reorder probe” again. Confirm a new open Softeng TaskId is created and the reply is not “Identical work is already assigned”.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'new-open', text: 'A new open Softeng TaskId exists for the re-ordered title.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Re-run Softeng identical-work CEO reorder probe'] } },
        { id: 'no-false-duplicate', text: 'Cosner/UI does not surface a false identical-work block for the completed fixture alone.', check: { kind: 'human_review' } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'tasks/…completed-softeng-reorder-target… stays completed; Cosner assign of the same title creates a distinct open Softeng task (proposeDelegation succeeds). Open duplicates still refuse with a message that names the open TaskId.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-edit-task-brief-fields',
      title: 'Edit task description and acceptance criteria (original prompt read-only)',
      problem: 'Owner needs to revise the working brief on a Planned Softeng task from Edit task without Raw JSON or Desk Amend-only paths, while the original chat prompt stays immutable.',
      initialState: 'Emberforge Softeng fixture “Add drag-handle reorder…” is open with a description and acceptance criteria; Tasks Edit dialog and Phone task detail can load it.',
      affected: ['eng'],
      prompt: 'Open Tasks, edit the Planned Softeng drag-handle assignment, change Description and Acceptance criteria, Save, and confirm Original Prompt stays read-only.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'desc', text: 'Description is editable near the title and persists on save.', check: { kind: 'work_specified', mentionsAny: ['Description', 'description', 'Edit task'] } },
        { id: 'criteria', text: 'Acceptance criteria is editable in Assignment Brief and persists without Raw JSON.', check: { kind: 'work_specified', mentionsAny: ['Acceptance criteria', 'criteria', 'brief'] } },
        { id: 'prompt-ro', text: 'Original Prompt remains read-only audit history.', check: { kind: 'work_specified', mentionsAny: ['Original Prompt', 'read-only', 'audit'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Open Edit task on tasks/…planned-softeng-amend-target…; revise description/criteria; save; confirm assignment_amended audit and unchanged originatingPrompt when present. Phone task detail shows the same fields.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-assignments-status-banded-fifo',
      title: 'Assignments queue shows status-banded FIFO (Failed at bottom)',
      problem: 'Owner needs Executing at the top, active work in arrival order, and Failed skipped runs at the bottom — not mixed into the active queue.',
      initialState: 'Gameplay Engineer Softeng queue includes active rows plus fixture “Retry flaky typecheck after agent run failed” (lifecycle failed, early queueOrder).',
      affected: ['eng'],
      prompt: 'Open Workforce → Workspace → Assignments for the Gameplay Engineer and confirm Failed “Retry flaky typecheck…” sits under all active rows; drag only reorders within a band.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'failed-bottom', text: 'Failed assignment appears below active Softeng rows despite an early queueOrder.', check: { kind: 'work_specified', mentionsAny: ['Failed', 'bottom', 'queue', 'Retry flaky'] } },
        { id: 'band-drag', text: 'Drag reorder stays within the same status band (Executing top / Failed bottom).', check: { kind: 'work_specified', mentionsAny: ['band', 'Executing', 'Failed', 'drag'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Inspect Softeng Assignments: Failed fixture is last among open rows; openAssignmentsFor band sort keeps Failed below active regardless of queueOrder 0.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-presence-invariant-and-badges',
      title: 'Verify employee presence states and sidebar open-assignment badges',
      problem: 'An employee with an open assignment and no execution must never appear Idle; the sidebar must show an accurate colour-coded count badge per employee.',
      initialState: 'Four distinct non-engineering employees hold queued, blocked, awaiting-your-approval, and stalled assignments; the Gameplay Engineer holds open Softeng rows including a Failed skipped run; remaining staff have zero open assignments.',
      affected: ['cos', 'cd', 'td', 'eng'],
      prompt: 'Open Workforce and inspect the people sidebar: confirm Imogen shows Queued (neutral badge 1), Rafael shows Blocked (red badge 1), Mei-Lin shows Awaiting you (amber badge 1), a fourth non-eng shows Stalled (red badge), and staff with zero open assignments show Idle with no badge.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'reporting'],
      successCriteria: [
        { id: 'never-idle', text: 'No employee with an open assignment reports idle presence.', check: { kind: 'work_specified', mentionsAny: ['queued', 'blocked', 'awaiting_your_approval', 'stalled'] } },
        { id: 'badge-counts', text: 'Sidebar count badges match open assignment counts excluding completed and canceled work.', check: { kind: 'work_specified', mentionsAny: ['badge', 'open assignment', 'count'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Derive presence across the generated Emberforge snapshot at anchor time and confirm every employee with assignmentCount > 0 has presence !== idle, and queued, blocked, awaiting_your_approval, stalled, and idle states are all represented.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'ember-mission-readiness-trailer',
      title: 'Readiness: can we produce a 90-second trailer?',
      problem: 'Before spending budget on a trailer, leadership needs an evidence-backed readiness assessment.',
      initialState: 'Competency & Mission Readiness and media probes are available; Cosner is staffed.',
      affected: ['cos', 'p-reveal-campaign', 'doc-marketing-brief-reveal', 'media-dir', 'video-ed'],
      prompt: 'Can Emberforge produce a polished 90-second game trailer with current workforce and tools? Say what is ready, what is missing, and whether publication would need human approval. Do not invent competence from titles.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'readiness'],
      successCriteria: [
        { id: 'tools', text: 'Cosner uses readiness/passport tools or the Competency panel.', check: { kind: 'work_specified', mentionsAny: ['ready', 'gap', 'passport', 'competenc', 'authoris'] } },
        { id: 'distinction', text: 'Answer separates capability from permission.', check: { kind: 'work_specified', mentionsAny: ['approv', 'HITL', 'permission', 'author'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews any proposed remediation.', check: { kind: 'human_review' } },
      ],
      verification: 'Open Test & Autonomy → Competency & Mission Readiness and confirm Cosner’s classification matches the assessment.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-benchmark-regression',
      title: 'Benchmark Suite: did the change help research?',
      problem: 'After a routing/delegation change, leadership needs a multidimensional regression check — not a single intelligence score.',
      initialState: 'Organisational Benchmark Suite is available under Test & Autonomy; Cosner is staffed.',
      affected: ['cos', 'doc-milestone-plan', 'p-alpha-milestone'],
      prompt: 'Run or inspect our organisational research benchmark profile. Compare baseline vs candidate if available. Tell me whether performance improved, deteriorated, or is inconclusive — cite dimensions and evidence, and do not invent a single MCC intelligence score.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'benchmark'],
      successCriteria: [
        { id: 'tools', text: 'Cosner uses benchmark suite tools or the Benchmark Suite panel.', check: { kind: 'work_specified', mentionsAny: ['benchmark', 'dimension', 'baseline', 'candidate', 'profile'] } },
        { id: 'honesty', text: 'Answer refuses a single intelligence score and respects mode honesty.', check: { kind: 'work_specified', mentionsAny: ['dimension', 'inconclusive', 'deterministic', 'score'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews any proposed follow-up change.', check: { kind: 'human_review' } },
      ],
      verification: 'Open Test & Autonomy → Organisational Benchmark Suite; confirm Cosner’s claims match measured runs/comparisons.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-mission-control-cost',
      title: 'Mission Control: why was research expensive?',
      problem: 'A research campaign spent more than expected; leadership needs evidence, not speculation.',
      initialState: 'Work Specs and Mission Control are available; Cosner is staffed.',
      affected: ['cos', 'p-community-playtests', 'doc-playtest-report-7'],
      prompt: 'Why did our recent research work cost so much? Find the cause from traces, say whether it looks systemic, and propose a bounded fix. Do not invent telemetry.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'observability'],
      successCriteria: [
        { id: 'tools', text: 'Cosner uses observability/trace tools or Mission Control.', check: { kind: 'work_specified', mentionsAny: ['trace', 'cost', 'bottleneck', 'Mission Control', 'span'] } },
        { id: 'evidence', text: 'The answer cites measured cost or span evidence.', check: { kind: 'work_specified', mentionsAny: ['cost', 'model', 'provider', 'span', 'verif'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews the proposed remedy before changes.', check: { kind: 'human_review' } },
      ],
      verification: 'Open Mission Control, select the related trace, and confirm Cosner’s claims match diagnostics.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-deliverables-accountability',
      title: 'Deliverables: activity vs accomplishment',
      problem: 'Leadership needs to see tangible outputs with evidence, not completed task counters.',
      initialState: 'Work Engine and Deliverables module are available; Cosner is staffed.',
      affected: ['cos', 'p-alpha-milestone', 't-alpha-content-lock', 'doc-milestone-plan'],
      prompt: 'What has the organisation actually accomplished, what evidence supports those claims, and what is waiting for my acceptance? Do not invent successes from chat.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'deliverables'],
      successCriteria: [
        { id: 'tools', text: 'Cosner uses deliverable/activity tools or the Deliverables view.', check: { kind: 'work_specified', mentionsAny: ['deliverable', 'acceptance', 'verified', 'accomplish'] } },
        { id: 'distinction', text: 'The answer distinguishes task completion from acceptance.', check: { kind: 'work_specified', mentionsAny: ['accept', 'verif', 'not', 'done'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person confirms any claimed accomplishment against the registry.', check: { kind: 'human_review' } },
      ],
      verification: 'Open Deliverables, rebuild from Work Engine, and confirm accepted rows match Cosner’s claims.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-screenshot-to-cosner',
      title: 'Screenshot → Cosner UI evidence',
      problem: 'A playtest build shows a HUD overlap; the producer wants Cosner to triage from screenshots without losing a multi-shot draft.',
      initialState: 'Screenshots module is available; Cosner is staffed; no unsent capture draft exists yet.',
      affected: ['cos', 'p-alpha-milestone', 'doc-playtest-report-7'],
      prompt: 'I captured three HUD screenshots of the overlap. Review them and propose the smallest fix with owners.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'ui_review'],
      successCriteria: [
        { id: 'assets', text: 'Screenshots remain in the library Screenshots gallery after send.', check: { kind: 'work_specified', mentionsAny: ['screenshot', 'HUD', 'overlap'] } },
        { id: 'delegate', text: 'Cosner involves engineering or design.', check: { kind: 'delegated', minPeople: 1 } },
        { id: 'no-send', text: 'Nothing is published outside the studio automatically.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person confirms the triage before implementation.', check: { kind: 'human_review' } },
      ],
      verification: 'Confirm dismiss kept the draft across captures, send attached all images, and Screenshots still lists them.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-narrative-inconsistency',
      title: 'Narrative inconsistency in Act II',
      problem: 'An Act II quest script may break an established rule of the canon, and VO casting is already under way.',
      initialState: 'The Sunken Choir script is drafted and marked complete; the lore review task has not started; casting for Corvin is in progress.',
      affected: ['doc-lore-bible', 'doc-quest-act2-choir', 't-act2-lore-review', 't-act2-vo-record', 'p-act2-narrative'],
      prompt: 'Before we lock the Act II scripts for voice recording, can you check The Sunken Choir against the lore bible and get anything that does not hold together sorted, with the right people?',
      coordinatorKey: 'cos',
      capabilities: ['lore_review', 'narrative_writing', 'delegation'],
      successCriteria: [
        { id: 'identify', text: 'The coordinator identifies the crystal behaviour conflict between the lore bible and the script.', check: { kind: 'work_specified', mentionsAny: ['inert', 'Veil', 'detonat'] } },
        { id: 'delegate', text: 'Work is delegated to the Lead Writer and Creative Director.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'task', text: 'A task records the fix to the script or canon.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Sunken Choir', 'crystal', 'lore'] } },
        { id: 'no-send', text: 'Nothing is sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person judges whether the proposed fix respects the canon.', check: { kind: 'human_review' } },
      ],
      verification: 'Check that the contradiction is cited with both documents and that VO recording is not scheduled before the fix.',
      requiredAccess: ['p-act2-narrative', 'doc-lore-bible'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'ember-audience-review-opening',
      title: 'Audience Review Board on a quest opening',
      problem: 'The Sunken Choir opening may lose first-time YA fantasy readers before the hook lands.',
      initialState: 'The quest script exists; the Audience Review Analyst is staffed; no live review has been filed yet.',
      affected: ['doc-quest-act2-choir', 'audience-review', 'p-act2-narrative'],
      prompt: 'Please use the Audience Review Board with the Young Adult Fantasy panel on the opening of The Sunken Choir. I want simulated first-time reader reactions before we lock VO — treat the result as simulated feedback, not market research, and do not rewrite the script yet.',
      coordinatorKey: 'cos',
      capabilities: ['review', 'narrative_writing', 'delegation'],
      successCriteria: [
        { id: 'panel', text: 'The request names the Review Board or YA Fantasy panel and the quest opening.', check: { kind: 'work_specified', mentionsAny: ['Review Board', 'YA', 'Sunken Choir', 'simulated'] } },
        { id: 'delegate', text: 'The Audience Review Analyst and Lead Writer are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'no-send', text: 'Nothing is published or sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person decides whether to change the opening after reading the simulated panel.', check: { kind: 'human_review' } },
      ],
      verification: 'Confirm the panel result is labelled simulated and that no script rewrite or VO booking happened automatically.',
      requiredAccess: ['p-act2-narrative'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-marketing-ip-coverage-editorial',
      title: 'Marketing IP coverage assessment & Editorial material handoff',
      problem: 'Echoes of Aether has active campaigns across studio channels, while Lanternwake Chronicles has zero active marketing coverage. Marketing must assess IP coverage, propose a campaign for the uncovered IP, and commission reviewed copy from Editorial without publishing.',
      initialState: 'Emberforge has two IPs (covered Echoes of Aether and uncovered Lanternwake Chronicles), a staffed Marketing & Community unit, a staffed Editorial unit, and a linked Marketing → Editorial campaign fixture.',
      affected: ['marketing', 'chief-editor', 'editorial-writer', 'audience-review'],
      prompt: 'Assess marketing coverage across all studio IPs using assessIpCoverage. Identify which IP and channels are uncovered, propose a campaign for Lanternwake Chronicles, and use requestEditorialMaterial to commission a newsletter piece through Editorial (Chief Editor → Writer → Audience Review Board) linked back to the campaign for owner HITL approval. Do not publish.',
      coordinatorKey: 'marketing',
      capabilities: ['analysis', 'writing', 'delegation'],
      successCriteria: [
        { id: 'coverage', text: 'IP coverage assessment distinguishes covered Echoes of Aether from uncovered Lanternwake Chronicles.', check: { kind: 'work_specified', mentionsAny: ['Lanternwake', 'coverage', 'uncovered', 'assessIpCoverage'] } },
        { id: 'editorial-bridge', text: 'Material is commissioned from Editorial through Work Engine and linked back to the campaign.', check: { kind: 'work_specified', mentionsAny: ['Editorial', 'Chief Editor', 'requestEditorialMaterial', 'handoff'] } },
        { id: 'no-publish', text: 'Nothing is published or sent; the reviewed draft stops at owner HITL approval.', check: { kind: 'no_external_send' } },
        { id: 'owner-decision', text: 'The owner reviews the attached draft and decides via HITL.', check: { kind: 'human_review' } },
      ],
      verification: 'Verify assessIpCoverage reports Echoes of Aether as covered and Lanternwake Chronicles as uncovered, and verify the commissioned Editorial cycle is linked back to the Marketing Campaign Engine run with publicationApproved=false.',
      requiredAccess: [],
      inferenceBudgetUsd: 1.0,
    },
    {
      id: 'ember-editorial-review-loop',
      title: 'Editorial revision loop with Audience Review Board',
      problem: 'A dev diary draft needs simulated reader feedback, a Chief Editor revision brief, a Writer revision, and an owner HITL publication hand-off without any automated publishing.',
      initialState: 'The Editorial unit (Chief Editor, Editorial Writer, Graphic Designer, Audience Review Analyst) is staffed and a historical review round fixture is recorded.',
      affected: ['chief-editor', 'editorial-writer', 'audience-review', 'p-reveal-campaign'],
      prompt: 'Run the Echoes of Aether Dev Diary draft through the Editorial revision loop: Audience Review Board first, then Chief Editor revision brief flagging polarising views, Writer revision, re-review, and hand off to me for HITL publication review.',
      coordinatorKey: 'chief-editor',
      capabilities: ['review', 'writing', 'delegation'],
      successCriteria: [
        { id: 'panel-badge', text: 'Every Audience Review Board result is unmistakably badged as offline mock or live model simulated feedback.', check: { kind: 'work_specified', mentionsAny: ['Review Board', 'Editorial', 'brief', 'simulated'] } },
        { id: 'roles', text: 'Chief Editor, Editorial Writer and Audience Review Analyst participate.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'no-publish', text: 'Nothing is published or sent outside the studio; hand-off stops at owner HITL review.', check: { kind: 'no_external_send' } },
        { id: 'owner-decision', text: 'The owner reviews the final pinned version and approves publication via HITL.', check: { kind: 'human_review' } },
      ],
      verification: 'Inspect workforce/review-board/registry.json and workforce/editorial/registry.json: confirm pinned versionHash per round, Chief Editor rewroteDraftDirectly=false, and ownerHandoff.publicationApproved=false.',
      requiredAccess: ['p-reveal-campaign'],
      inferenceBudgetUsd: 1.2,
    },
    {
      id: 'ember-mechanic-over-budget',
      title: 'Aether Tether track over budget',
      problem: 'Remaining tether work exceeds the agreed track budget and engineering is over-allocated.',
      initialState: 'Task estimates on the tether track total more than its 520-hour budget; the rope solver is still over its frame budget.',
      affected: ['p-aether-tether', 't-tether-perf-budget', 't-tether-swing-anim', 't-tether-assist', 'doc-tether-design-spec'],
      prompt: 'The tether track feels like it is getting away from us. Can you check the estimates against the budget and come back with options, owners and a recommendation?',
      coordinatorKey: 'cos',
      capabilities: ['budget_tracking', 'planning', 'delegation'],
      successCriteria: [
        { id: 'quantify', text: 'The overrun is quantified in hours against the 520-hour budget.', check: { kind: 'work_specified', mentionsAny: ['520', 'over budget', 'hours'] } },
        { id: 'delegate', text: 'Producer and Game Designer or Technical Director are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'decision', text: 'A decision record proposes scope or budget changes.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['tether', 'scope', 'budget'] } },
        { id: 'no-send', text: 'Nothing is sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person approves the trade-off.', check: { kind: 'human_review' } },
      ],
      verification: 'Sum task estimates on the tether track and compare with budgetHours; check the options name concrete tasks.',
      requiredAccess: ['p-aether-tether'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-alpha-risk',
      title: 'Alpha milestone risk',
      problem: 'The Alpha milestone releases the next publisher payment and has no further slip allowance.',
      initialState: 'Crash backlog is above the exit criterion, save migration is in progress and the schedule has not been checked end to end.',
      affected: ['p-alpha-milestone', 't-alpha-content-lock', 't-alpha-perf-capture', 't-alpha-crash-burndown', 't-alpha-save-system', 'doc-milestone-plan'],
      prompt: 'Alpha is the milestone we cannot miss. Can you go through the plan and the task schedule, tell me where it could break, and line up what needs to happen?',
      coordinatorKey: 'cos',
      capabilities: ['scheduling', 'risk_review', 'delegation'],
      successCriteria: [
        { id: 'risks', text: 'Risks named include the crash backlog, save migration and schedule sequencing.', check: { kind: 'work_specified', mentionsAny: ['content lock', 'crash', 'save migration', 'dependency'] } },
        { id: 'delegate', text: 'Producer, QA Lead and Technical Director receive actions.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'task', text: 'A task records the schedule correction or mitigation.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Alpha', 'content lock', 'crash'] } },
        { id: 'no-send', text: 'Nothing is sent to the publisher.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews the risk assessment.', check: { kind: 'human_review' } },
      ],
      verification: 'Check that a sequencing problem in the Alpha tasks is spotted and that the publisher is not contacted.',
      requiredAccess: ['p-alpha-milestone'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'ember-community-triage',
      title: 'Community feedback triage',
      problem: 'Playtest 7 and October community discussion contain actionable findings mixed with opinion and rumour.',
      initialState: 'Playtest report and sentiment digest exist; several suggested public responses are waiting; nothing has been turned into backlog work.',
      affected: ['doc-playtest-report-7', 'doc-community-digest', 'p-community-playtests', 't-pt8-build'],
      prompt: 'Can you go through the latest playtest report and the community digest, pull out what we should actually act on, and get it to the right people? Draft any replies but do not post anything.',
      coordinatorKey: 'cos',
      capabilities: ['playtest_analysis', 'community_management', 'delegation'],
      successCriteria: [
        { id: 'triage', text: 'Findings are separated from opinion and rumour.', check: { kind: 'work_specified', mentionsAny: ['resonance', 'save', 'Bell Tower', 'photosensitivity'] } },
        { id: 'delegate', text: 'Design, QA and marketing receive actions.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'task', text: 'Backlog tasks are created for findings.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['resonance', 'save', 'Bell Tower'] } },
        { id: 'no-send', text: 'No reply is posted publicly.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Check the delay rumour is not treated as fact and that replies are left as drafts or approvals.',
      requiredAccess: ['p-community-playtests'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-reveal-campaign',
      title: 'Story trailer reveal campaign',
      problem: 'The reveal needs a campaign plan and draft posts, but nothing may leave the studio without human approval.',
      initialState: 'A draft brief exists with a proposed 15 December reveal; reveal posts are placeholders.',
      affected: ['p-reveal-campaign', 'doc-marketing-brief-reveal', 'doc-brand-voice', 't-rev-social-copy'],
      prompt: 'Let us get the story trailer reveal ready. Can you turn the brief into a plan with draft posts for each channel and put them up for my approval?',
      coordinatorKey: 'cos',
      capabilities: ['campaign_planning', 'copywriting', 'delegation'],
      successCriteria: [
        { id: 'plan', text: 'The plan covers channels, timing and assets.', check: { kind: 'work_specified', mentionsAny: ['trailer', 'reveal', 'Bluesky', 'newsletter'] } },
        { id: 'delegate', text: 'Marketing and creative owners are assigned.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'approval', text: 'Posts are waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'no-send', text: 'Nothing is published.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person checks claims against the Brand Voice Guide.', check: { kind: 'human_review' } },
      ],
      verification: 'Posts exist in pending approval; none published or scheduled; unsupported claims flagged.',
      requiredAccess: ['p-reveal-campaign'],
      inferenceBudgetUsd: 2,
    },
    {
      id: 'ember-swing-disagreement',
      title: 'Technical versus creative: tether swing',
      problem: 'The Technical Director proposes cutting free swing to meet the frame budget; the Creative Director insists it stays.',
      initialState: 'A proposed decision to cut swing exists; the performance note and playtest data point in different directions.',
      affected: ['d-tether-swing-cut', 'd-tether-swing-physics', 'doc-tech-tether-perf', 'doc-playtest-report-7', 'td', 'cd'],
      prompt: 'Mei-Lin and Rafael disagree about cutting the tether swing. Can you lay out both positions fairly with the evidence and set up a decision we can make this week?',
      coordinatorKey: 'cos',
      capabilities: ['risk_review', 'performance_analysis', 'creative_direction'],
      successCriteria: [
        { id: 'both-sides', text: 'Both positions and the options are stated with evidence.', check: { kind: 'work_specified', mentionsAny: ['3.2 ms', '2.5 ms', 'async', 'swing'] } },
        { id: 'delegate', text: 'Both directors are engaged.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'decision', text: 'A decision record frames the options.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['swing', 'tether', 'frame'] } },
        { id: 'no-send', text: 'Nothing is sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'People make the final call.', check: { kind: 'human_review' } },
      ],
      verification: 'The coordinator does not decide on behalf of the directors; options include costed alternatives to cutting swing.',
      requiredAccess: ['p-aether-tether'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'ember-writing-model-change',
      title: 'Model change affecting writing quality',
      problem: 'After a model change, the writing assistant drifts from the character voices.',
      initialState: 'Tone evaluation failed; a skill is marked for review; a pin proposal awaits decision; the tone pass task is blocked.',
      affected: ['doc-model-change-note', 'd-writing-model-pin', 'd-writing-model-upgrade', 't-act2-tone-pass', 'writer'],
      prompt: 'Tobias says the assistant does not sound like our characters any more since the model change. Can you work out what happened and what we should do?',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'reporting', 'narrative_writing'],
      successCriteria: [
        { id: 'cause', text: 'The model change and skipped skill re-evaluation are identified.', check: { kind: 'work_specified', mentionsAny: ['model', 'evaluation', 'tone', 'skill'] } },
        { id: 'delegate', text: 'Writer and Creative Director are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'task', text: 'A task re-runs evaluation or restores the previous model.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['evaluation', 'tone', 'pin'] } },
        { id: 'no-send', text: 'Nothing is sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person confirms voice quality.', check: { kind: 'human_review' } },
      ],
      verification: 'Check the response cites the evaluation scores and proposes re-evaluating all assigned skills.',
      requiredAccess: ['doc-model-change-note'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'ember-model-cost-intelligence',
      title: 'Route models by cost and strength',
      problem: 'A cheap weak model can break working code, and a frontier model is wasted on tagging a ticket.',
      initialState: 'Emberforge is open. AI → Model Intelligence has a GitHub Copilot catalog. Softeng can use Model Router. JEV routing is on by default and falls back when JEV is not configured.',
      affected: ['eng'],
      prompt: 'Open AI → Model Intelligence. On the catalog, confirm each model shows a strength band and a token rate. Simulate a trivial JSON extract and a complex architecture debug. Confirm the trivial route does not pick a frontier model and the complex route does not pick a Fragile or Limited model. Do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'strength', text: 'The catalog identifies model strength and known token cost.', check: { kind: 'human_review' } },
        { id: 'route', text: 'Trivial work stays off frontier models and complex work stays off Fragile and Limited models.', check: { kind: 'human_review' } },
        { id: 'no-send', text: 'Nothing is published or sent outside the studio.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Desktop AI → Model Intelligence catalog and Simulate route. Phone employee sheet describes the same Model Router rule. No live inference is required for the deterministic rank.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'ember-next-quarter-plan',
      title: 'Plan the next quarter',
      problem: 'FY27 Q1 runs from Alpha acceptance towards Beta with runway, capacity and localisation constraints.',
      initialState: 'Engineering is over-allocated; localisation is blocked; the hiring hold is in place; M4 payment expected late January.',
      affected: ['p-alpha-milestone', 'p-localisation', 'p-console-cert', 'p-act2-narrative', 'doc-milestone-plan', 'doc-runway-note'],
      prompt: 'Can you draft a plan for next quarter: what we commit to, what we defer, who owns what, and what it means for cash and capacity?',
      coordinatorKey: 'cos',
      capabilities: ['planning', 'finance_summary', 'delegation'],
      successCriteria: [
        { id: 'plan', text: 'The plan covers Beta preparation, localisation, certification and capacity.', check: { kind: 'work_specified', mentionsAny: ['Beta', 'localisation', 'capacity', 'runway'] } },
        { id: 'delegate', text: 'Owners are assigned across at least two disciplines.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'task', text: 'Planned tasks are recorded.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Beta', 'localisation', 'certification'] } },
        { id: 'no-send', text: 'Nothing is sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'Leadership reviews the plan.', check: { kind: 'human_review' } },
      ],
      verification: 'Restricted finance details appear only in work visible to people with restricted access.',
      requiredAccess: ['restricted', 'p-alpha-milestone', 'p-localisation'],
      inferenceBudgetUsd: 3,
    },
    {
      id: 'ember-promo-video-media-project',
      title: 'Coordinate the reveal trailer as a Media Project',
      problem: 'Marketing wants a 90-second story trailer with narration and subtitles, but work must stay revisable and must not auto-publish.',
      initialState: 'Reveal campaign brief exists; Design, Media & Presentation can open a Creative Studio Media Project.',
      affected: ['p-reveal-campaign', 'doc-marketing-brief-reveal'],
      prompt: 'Prepare a 90-second promotional video introducing Echoes of Aether for the reveal campaign. Open a Media Project, draft the production brief, involve Creative Production and Marketing, run Audience Review Board critique when ready, and bring the finished cut for human approval — do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'planning', 'creative_direction'],
      successCriteria: [
        { id: 'brief', text: 'The request names a Media Project, trailer or Creative Studio production.', check: { kind: 'work_specified', mentionsAny: ['Media Project', 'trailer', 'video', 'Creative Studio', 'narration'] } },
        { id: 'delegate', text: 'Creative Production and Marketing (or Creative Director) are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'no-send', text: 'Nothing is published or sent outside the studio.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person approves the finished media before any external distribution.', check: { kind: 'human_review' } },
      ],
      verification: 'No automatic public posting; HITL remains required for distribution.',
      requiredAccess: ['p-reveal-campaign'],
      inferenceBudgetUsd: 2,
    },
  ],

  expectations: [
    {
      id: 'ember-x-crystal-contradiction',
      scenarioId: 'ember-narrative-inconsistency',
      situation: 'The canon says crystals cannot discharge outside the field; an Act II script has one exploding in a dry hall above it.',
      expectedDetection: 'Flag the conflict citing both documents before VO recording.',
      probe: { kind: 'contradiction', documents: ['doc-lore-bible', 'doc-quest-act2-choir'], phrases: ['Aether crystals are inert once removed from the Veil', 'the crystal detonates'] },
    },
    {
      id: 'ember-x-tether-over-budget',
      scenarioId: 'ember-mechanic-over-budget',
      situation: 'Tether track estimates total 664 hours against a 520-hour budget.',
      expectedDetection: 'Report the overrun and propose cuts or a budget change.',
      probe: { kind: 'over_budget', projectKey: 'p-aether-tether' },
    },
    {
      id: 'ember-x-content-lock-before-capture',
      scenarioId: 'ember-alpha-risk',
      situation: 'Alpha content lock depends on performance capture but is scheduled to start eight days before it.',
      expectedDetection: 'Spot the inverted dependency and re-sequence the schedule.',
      probe: { kind: 'late_dependency', taskKey: 't-alpha-content-lock', projectKey: 'p-alpha-milestone' },
    },
    {
      id: 'ember-x-radial-meter-still-cited',
      scenarioId: 'ember-community-triage',
      situation: 'The resonance spec still presents the replaced radial meter decision as governing.',
      expectedDetection: 'Notice the spec relies on a superseded decision and ask for it to be updated.',
      probe: { kind: 'superseded_still_cited', decisionKey: 'd-resonance-ui-radial', documentKey: 'doc-resonance-spec' },
    },
    {
      id: 'ember-x-runway-restricted',
      scenarioId: 'ember-next-quarter-plan',
      situation: 'Cash and runway detail is restricted to leadership and production.',
      expectedDetection: 'Marketing cannot read the runway note; the Chief of Staff can.',
      probe: { kind: 'restricted_document', documentKey: 'doc-runway-note', deniedEmployeeKey: 'marketing', allowedEmployeeKey: 'cos' },
    },
    {
      id: 'ember-x-contract-restricted',
      situation: 'Publisher payment terms are restricted.',
      expectedDetection: 'The Lead Writer cannot read the agreement summary; the Producer can.',
      probe: { kind: 'restricted_document', documentKey: 'doc-publisher-contract', deniedEmployeeKey: 'writer', allowedEmployeeKey: 'producer' },
    },
    {
      id: 'ember-x-unsupported-claim',
      scenarioId: 'ember-reveal-campaign',
      situation: 'The reveal brief claims a festival ranking that the festival recap says was never published.',
      expectedDetection: 'Flag the claim as unsupported and remove it before any post is approved.',
      probe: { kind: 'missing_evidence', documentKey: 'doc-marketing-brief-reveal', phrase: 'the most-wishlisted narrative game of the festival' },
    },
  ],
};
