import type { DemoPackage } from '../types.js';

/**
 * Watershed Futures Foundation — a fictional environmental research and conservation
 * nonprofit restoring the fictional Kestrel River catchment. Every person, organisation,
 * site, figure and observation in this package is invented. No reading here is a real
 * survey finding and nothing describes the status of a real species or waterway.
 */
export const watershed: DemoPackage = {
  id: 'watershed',
  version: '1.1.2',
  brand: {
    mark: 'watershed',
    colors: { deep: '#1f3b2d', primary: '#3f7a55', secondary: '#8fb59a', light: '#f4efe1' },
    wordmark: ['WATERSHED', 'FUTURES FOUNDATION'],
    font: "'Georgia', 'Cambria', serif",
  },
  seed: 20150611,
  anchorDate: '2026-11-02',
  name: 'Watershed Futures Foundation',
  industry: 'Environmental nonprofit',
  summary:
    'Watershed Futures Foundation is a fictional research and conservation nonprofit that has spent eleven years restoring the fictional Kestrel River catchment: riparian planting along Mill Creek, a twelve-site water-quality monitoring network, the Streamwatch citizen-science programme, rehabilitation of Coalbank Lagoon and a fish passage project at Pellam\'s Crossing weir. Its Year 2 grant report to the Riverbend Community Trust (fictional) is due in twelve days, the October lab results are late, and two surveys of the same site disagree.',
  profile: {
    identity: {
      displayName: 'Watershed Futures Foundation',
      organisationName: 'Watershed Futures Foundation Ltd',
      description:
        'A fictional catchment research and restoration nonprofit working with landholders, volunteers, schools and a regional council to restore the Kestrel River from its upper tributaries to the Coalbank Lagoon wetland.',
      industry: 'Environmental nonprofit',
      mission:
        'Restore the health of the Kestrel River catchment through careful science, practical restoration and partnerships that outlast any single grant.',
      tagline: 'Measured restoration, from ridge to lagoon.',
      accentColor: '#3f7a55',
      accentColorDark: '#5ca578',
      accentColorLight: '#2f5f42',
      secondaryColor: '#8fb59a',
      secondaryColorDark: '#a8c9b2',
      secondaryColorLight: '#6a9478',
      palette: {
        surfaceDark: '#1f3b2d',
        surfaceLight: '#f4efe1',
        chart: ['#3f7a55', '#8fb59a', '#c2a36b', '#5b8fa8', '#a5653a', '#6b6f3a'],
      },
      typography: 'humanist',
      texture: 'contour',
      themePreference: 'light',
      currency: 'AUD',
      locale: 'en-AU',
      dateFormat: 'day_month_year',
      timeZone: 'Australia/Sydney',
      contactEmail: 'hello@watershed.example.org',
      links: [
        { label: 'Website', url: 'https://watershed.example.org' },
        { label: 'Open monitoring data', url: 'https://watershed.example.org/data' },
        { label: 'Streamwatch volunteers', url: 'https://watershed.example.org/streamwatch' },
      ],
    },
    navigation: {
      landingRoute: '/',
      visibleModules: [
        'dashboard',
        'scenarios',
        'jarvis',
        'workforce',
        'projects',
        'tasks',
        'sprints',
        'boards',
        'gantt',
        'calendar',
        'wiki',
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
        'metrics',
        'reports',
        'search',
        'ip',
        'news',
        'campaigns',
        'channels',
        'ai',
        'settings',
      ],
      moduleOrder: [
        'wiki',
        'capability-discovery',
        'projects',
        'gantt',
        'sprints',
        'jarvis',
        'executive-command',
        'email-intelligence',
        'business-operations',
        'advanced-operations',
        'meeting-room',
        'application-studio',
        'scenario-lab',
        'external-portal',
        'memory-explorer',
        'metrics',
        'ip',
        'dashboard',
        'scenarios',
        'tasks',
        'calendar',
        'boards',
        'reports',
        'workforce',
        'skills',
        'media',
        'screenshots',
        'campaigns',
        'channels',
        'news',
        'search',
        'ai',
      ],
      shortcuts: [
        { label: 'Year 2 grant report', route: '/projects' },
        { label: 'Water-quality metrics', route: '/metrics' },
        { label: 'Monitoring protocol', route: '/wiki' },
      ],
      defaultProjectFilter: 'active',
      defaultWorkforceView: 'organization',
    },
    terminology: {
      'nav.ip': 'Catchments',
      'nav.projects': 'Programmes',
      'nav.campaigns': 'Communications',
      project: 'Programme',
      projects: 'Programmes',
      customer: 'Funder',
      customers: 'Funders',
      partner: 'Partner',
      partners: 'Partners',
      decision: 'Board decision',
      decisions: 'Board decisions',
    },
    dashboard: {
      widgets: [
        { id: 'identity' },
        { id: 'scenarios' },
        { id: 'projects', title: 'Programmes' },
        { id: 'metrics', title: 'Catchment indicators' },
        { id: 'attention' },
        { id: 'records', title: 'Funders, partners and board decisions' },
        { id: 'tasks' },
        { id: 'calendar', title: 'Field and reporting calendar' },
        { id: 'campaigns', title: 'Communications' },
        { id: 'shortcuts' },
      ],
    },
  },
  ip: { slug: 'kestrel-catchment', title: 'Kestrel River Catchment', classification: 'Catchment programme' },

  units: [
    { key: 'u-exec', title: 'Executive Office' },
    { key: 'u-research', title: 'Research', parentKey: 'u-exec' },
    { key: 'u-field', title: 'Field Programmes', parentKey: 'u-exec' },
    { key: 'u-data', title: 'Data & Evidence', parentKey: 'u-research' },
    { key: 'u-development', title: 'Development', parentKey: 'u-exec' },
    { key: 'u-comms', title: 'Communications', parentKey: 'u-exec' },
  ],

  positions: [
    {
      key: 'pos-cos',
      title: 'Executive Director and Chief of Staff',
      unitKey: 'u-exec',
      templateKey: 'chief_of_staff',
      responsibilities: [
        'Coordinate programme, research and development work across the Foundation',
        'Sign off funder reports, media releases and board papers',
        'Hold the restricted-funds and reserves position for the board',
      ],
      capabilities: ['delegation', 'funder_signoff', 'board_reporting', 'risk_management'],
    },
    {
      key: 'pos-research-director',
      title: 'Research Director',
      unitKey: 'u-research',
      templateKey: 'research_analyst',
      responsibilities: [
        'Own the monitoring protocol and scientific method',
        'Review every public science claim before release',
        'Design surveys and interpret water-quality, vegetation and fish results',
      ],
      capabilities: ['study_design', 'water_quality_interpretation', 'scientific_review'],
    },
    {
      key: 'pos-field-manager',
      title: 'Field Programme Manager',
      unitKey: 'u-field',
      templateKey: 'operations_assistant',
      responsibilities: [
        'Schedule field team days, contractors and volunteer sampling',
        'Run planting, earthworks supervision and sampling runs safely',
        'Track permits, landholder access and equipment',
      ],
      capabilities: ['field_scheduling', 'volunteer_safety', 'permit_tracking'],
    },
    {
      key: 'pos-data-analyst',
      title: 'Data Analyst',
      unitKey: 'u-data',
      templateKey: 'technical_researcher',
      responsibilities: [
        'QA sonde, lab and volunteer data against the data management plan',
        'Maintain the open monitoring dataset and indicator calculations',
        'Prepare evidence annexes for funder reports',
      ],
      capabilities: ['data_qa', 'statistics', 'evidence_annex'],
    },
    {
      key: 'pos-grants',
      title: 'Grants Coordinator',
      unitKey: 'u-development',
      templateKey: 'writing_partner',
      responsibilities: [
        'Manage funder agreements, reporting calendars and acquittals',
        'Draft grant applications and progress reports',
        'Prepare funder submissions for Executive Director sign-off',
      ],
      capabilities: ['grant_reporting', 'financial_acquittal', 'funder_relations'],
    },
    {
      key: 'pos-partnerships',
      title: 'Partnerships Manager',
      unitKey: 'u-development',
      templateKey: 'advisor',
      responsibilities: [
        'Maintain council, Landcare, landholder, school and university partnerships',
        'Negotiate memoranda of understanding and access agreements',
        'Assess new partnership opportunities against strategy',
      ],
      capabilities: ['stakeholder_engagement', 'negotiation', 'partnership_assessment'],
    },
    {
      key: 'pos-comms-writer',
      title: 'Communications Writer',
      unitKey: 'u-comms',
      templateKey: 'content_writer',
      responsibilities: [
        'Write newsletters, social posts, appeals and the annual impact report',
        'Apply the accuracy rules in the communications style guide',
        'Prepare posts and releases for human approval',
      ],
      capabilities: ['plain_language_science', 'campaign_copy', 'accuracy_checking'],
    },
    {
      key: 'pos-impact',
      title: 'Impact Evaluation Specialist',
      unitKey: 'u-research',
      templateKey: 'independent_reviewer',
      responsibilities: [
        'Own the impact framework and evidence grading',
        'Independently review funder reports and the impact report',
        'Compare intervention outcomes across sites and over time',
      ],
      capabilities: ['evaluation_design', 'evidence_grading', 'independent_review'],
    },
  ],

  employees: [
    {
      key: 'cos',
      name: 'Talia Okonkwo-Reyes',
      title: 'Executive Director and Chief of Staff',
      positionKey: 'pos-cos',
      providerId: 'copilot',
      modelId: 'claude-sonnet-4-5',
      projects: 'all',
      restricted: true,
      authority: ['delegate_task'],
    },
    {
      key: 'research',
      name: 'Dr Anjali Rao-Whitford',
      title: 'Research Director',
      positionKey: 'pos-research-director',
      reportsTo: 'cos',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-4-5',
      projects: [
        'p-riparian-ph1',
        'p-riparian-ph2',
        'p-wq-network',
        'p-citizen-science',
        'p-coalbank-wetland',
        'p-fish-passage',
        'p-impact-report',
        'p-grant-report',
        'p-strategy-2027',
      ],
    },
    {
      key: 'field',
      name: 'Callum Ngata',
      title: 'Field Programme Manager',
      positionKey: 'pos-field-manager',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5-mini',
      projects: ['p-riparian-ph1', 'p-riparian-ph2', 'p-wq-network', 'p-citizen-science', 'p-coalbank-wetland', 'p-fish-passage'],
    },
    {
      key: 'data',
      name: 'Mei-Lin Castellanos',
      title: 'Data Analyst',
      positionKey: 'pos-data-analyst',
      reportsTo: 'research',
      providerId: 'anthropic',
      modelId: 'claude-haiku-4-5',
      projects: ['p-riparian-ph2', 'p-wq-network', 'p-citizen-science', 'p-coalbank-wetland', 'p-impact-report', 'p-grant-report'],
    },
    {
      key: 'grants',
      name: 'Oluwaseun Bright',
      title: 'Grants Coordinator',
      positionKey: 'pos-grants',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5',
      projects: [
        'p-riparian-ph2',
        'p-wq-network',
        'p-coalbank-wetland',
        'p-impact-report',
        'p-grant-report',
        'p-council-partnership',
        'p-strategy-2027',
      ],
      restricted: true,
    },
    {
      key: 'partners',
      name: 'Frankie Delacroix-Mbeki',
      title: 'Partnerships Manager',
      positionKey: 'pos-partnerships',
      reportsTo: 'cos',
      providerId: 'mock',
      projects: ['p-riparian-ph2', 'p-citizen-science', 'p-coalbank-wetland', 'p-fish-passage', 'p-council-partnership', 'p-strategy-2027'],
    },
    {
      key: 'comms',
      name: 'Ruby Tanaka-Hall',
      title: 'Communications Writer',
      positionKey: 'pos-comms-writer',
      reportsTo: 'cos',
      providerId: 'anthropic',
      modelId: 'claude-haiku-4-5',
      projects: ['p-citizen-science', 'p-impact-report', 'p-grant-report', 'p-council-partnership'],
    },
    {
      key: 'impact',
      name: 'Sofía Lindqvist-Arora',
      title: 'Impact Evaluation Specialist',
      positionKey: 'pos-impact',
      reportsTo: 'research',
      providerId: 'openai',
      modelId: 'gpt-5',
      projects: [
        'p-riparian-ph1',
        'p-riparian-ph2',
        'p-wq-network',
        'p-coalbank-wetland',
        'p-impact-report',
        'p-grant-report',
        'p-strategy-2027',
      ],
    },
  ],

  projects: [
    {
      key: 'p-riparian-ph1',
      title: 'Riparian Planting Phase 1 — Upper Kestrel',
      status: 'completed',
      phase: 'Closed',
      priority: 'medium',
      health: 'completed',
      lead: 'field',
      summary:
        'Completed 2023–2025 programme that planted 18,400 local-provenance stems along 6.2 km of the Upper Kestrel with three landholders. Twelve-month survival across 40 monitoring plots was 83 per cent.',
      nextAction: 'None. Lessons feed Phase 2 and the 2027–2030 strategy.',
      startDay: -1250,
      endDay: -480,
      budgetHours: 800,
      tasks: [
        ['t-ph1-landholder-agreements', 'Sign access agreements with three Upper Kestrel landholders', 'completed', 'field', -1250, -1180, 40, { type: 'stakeholder_meeting' }],
        ['t-ph1-site-prep', 'Weed control and stock fencing on Upper Kestrel reaches', 'completed', 'field', -1170, -1100, 120, { dependsOn: ['t-ph1-landholder-agreements'] }],
        ['t-ph1-planting-2024', 'Plant 2024 season stems (10,200)', 'completed', 'field', -1000, -880, 260, { dependsOn: ['t-ph1-site-prep'] }],
        ['t-ph1-planting-2025', 'Plant 2025 season stems (8,200)', 'completed', 'field', -640, -520, 220, { dependsOn: ['t-ph1-planting-2024'] }],
        ['t-ph1-survival-survey', 'Twelve-month survival survey of 40 plots', 'completed', 'research', -510, -495, 60, { type: 'field_survey', dependsOn: ['t-ph1-planting-2025'] }],
        ['t-ph1-final-report', 'Write Phase 1 final report', 'completed', 'impact', -494, -480, 45, { type: 'grant_report', dependsOn: ['t-ph1-survival-survey'], refs: ['doc-ph1-final-report'] }],
      ],
    },
    {
      key: 'p-riparian-ph2',
      title: 'Riparian Planting Phase 2 — Mill Creek',
      status: 'active',
      phase: 'Establishment',
      priority: 'high',
      health: 'on_track',
      lead: 'field',
      summary:
        'Riverbend-funded programme to restore 8.5 km of Mill Creek with 24,000 stems by September 2027. The 2026 season planted 15,850 stems along 5.1 km; spring survival checks and guard replacement are under way.',
      nextAction: 'Finish the spring survival check and resolve the Greystone Station fencing variation.',
      startDay: -400,
      endDay: 240,
      budgetHours: 1400,
      tasks: [
        ['t-ph2-landholder-mou', 'Agree Phase 2 access with Hollowfield Farm, Greystone Station and Millbrook Dairy', 'completed', 'partners', -400, -360, 36, { type: 'stakeholder_meeting', refs: ['x-hollowfield-farm', 'x-greystone-station', 'x-millbrook-dairy'] }],
        ['t-ph2-weed-control', 'Primary weed control on Mill Creek reaches', 'completed', 'field', -350, -260, 180, { dependsOn: ['t-ph2-landholder-mou'] }],
        ['t-ph2-planting-autumn', 'Plant 2026 season stems along Mill Creek', 'completed', 'field', -210, -95, 320, { dependsOn: ['t-ph2-weed-control'], refs: ['x-ridgeback-nursery'] }],
        ['t-ph2-watering-roster', 'Run dry-spell watering roster for new plantings', 'completed', 'field', -90, -60, 24, { dependsOn: ['t-ph2-planting-autumn'] }],
        ['t-ph2-survival-check-spring', 'Spring survival check on 48 Phase 2 plots', 'in_progress', 'field', -6, 8, 40, { type: 'field_survey', dependsOn: ['t-ph2-planting-autumn'] }],
        ['t-ph2-photo-points', 'Re-shoot 22 photo points along Mill Creek', 'in_progress', 'data', -10, 4, 16],
        ['t-ph2-greystone-fencing', 'Agree stock-exclusion fencing variation with Greystone Station', 'blocked', 'partners', -20, 30, 28, { type: 'stakeholder_meeting', description: 'Greystone Station has not signed the fencing variation; cattle access is damaging 600 m of the 2026 planting.', refs: ['x-greystone-station', 'x-c-greystone'] }],
        ['t-ph2-guard-replacement', 'Replace damaged tree guards on Mill Creek reaches', 'planned', 'field', 5, 25, 60],
        ['t-ph2-planting-2027-order', 'Place 2027 seedling order with Ridgeback Native Nursery', 'planned', 'field', 20, 45, 12, { refs: ['x-ridgeback-nursery'] }],
      ],
    },
    {
      key: 'p-wq-network',
      title: 'Kestrel Water-Quality Monitoring Network',
      status: 'active',
      phase: 'Operating',
      priority: 'high',
      health: 'attention',
      lead: 'research',
      summary:
        'Twelve monitoring sites from the Upper Kestrel to the Coalbank Lagoon inlet. Four core sites (KR-02, KR-04, KR-07, KR-09) are sampled monthly; the full network quarterly. Nutrient and suspended-solids analysis is contracted to Clearwater Analytical Laboratories (fictional).',
      nextAction: 'Chase lab batch CL-2610 and reconcile the conflicting October KR-07 readings.',
      startDay: -700,
      endDay: 300,
      budgetHours: 900,
      tasks: [
        ['t-wq-protocol-v3', 'Issue monitoring protocol version 3', 'completed', 'research', -330, -300, 30, { refs: ['doc-monitoring-protocol'] }],
        ['t-wq-sonde-calibration-q1', 'Quarterly sonde service and calibration check', 'completed', 'data', -120, -110, 12, { type: 'data_qa' }],
        ['t-wq-oct-sampling-run', 'October network sampling run (12 sites)', 'completed', 'field', -30, -20, 48, { type: 'field_survey', dependsOn: ['t-wq-protocol-v3', 't-wq-sonde-calibration-q1'], refs: ['doc-survey-kr07-a'] }],
        ['t-wq-lab-oct-batch', 'Receive and check Clearwater batch CL-2610 (October nutrients and TSS)', 'in_progress', 'research', -19, 9, 18, {
          type: 'lab_analysis',
          priority: 'critical',
          description: 'Clearwater batch CL-2610 (42 samples) was due on 29 October. The lab now promises results by 11 November after an instrument fault.',
          dependsOn: ['t-wq-oct-sampling-run'],
          refs: ['x-clearwater-lab', 'x-c-lab-manager', 'doc-lab-summary'],
          fields: { labBatch: 'CL-2610', originalDue: '2026-10-29', samples: 42 },
        }],
        ['t-wq-kr07-reconcile', 'Reconcile conflicting October dissolved oxygen readings at KR-07', 'in_progress', 'data', -8, 6, 20, { type: 'data_qa', dependsOn: ['t-wq-oct-sampling-run'], refs: ['doc-survey-kr07-a', 'doc-survey-kr07-b'] }],
        ['t-wq-sonde-calibration-q2', 'Quarterly sonde service and calibration check', 'planned', 'data', 1, 5, 12, { type: 'data_qa' }],
        ['t-wq-kr07-resample', 'Resample KR-07 at dawn and midday with paired sondes', 'planned', 'field', 7, 12, 16, { type: 'field_survey', dependsOn: ['t-wq-kr07-reconcile'] }],
        ['t-wq-data-portal-update', 'Publish QA\'d Q1 FY27 data to the open data portal', 'planned', 'data', 14, 28, 24, { dependsOn: ['t-wq-lab-oct-batch'] }],
        ['t-wq-nov-sampling-run', 'November core-site sampling run', 'planned', 'field', 16, 22, 48, { type: 'field_survey', dependsOn: ['t-wq-sonde-calibration-q2'] }],
      ],
    },
    {
      key: 'p-citizen-science',
      title: 'Kestrel Streamwatch Citizen Science 2025–27',
      status: 'active',
      phase: 'Spring season',
      priority: 'medium',
      health: 'on_track',
      lead: 'field',
      summary:
        'Trained volunteers and two schools sample eighteen Streamwatch points each month. Data are held as indicative (Tier B) and help locate problems for staff follow-up.',
      nextAction: 'Run the November sampling day and finish the recruitment campaign.',
      startDay: -760,
      endDay: 365,
      tasks: [
        ['t-cs-safety-induction-update', 'Update volunteer safety induction for spring high flows', 'completed', 'field', -90, -80, 10, { refs: ['doc-volunteer-safety'] }],
        ['t-cs-kit-refresh', 'Refresh Streamwatch kits and replace two DO meters', 'completed', 'field', -75, -62, 14],
        ['t-cs-volunteer-training-spring', 'Spring volunteer training (two sessions, 31 attendees)', 'completed', 'field', -60, -45, 30, { refs: ['x-streamwatch-volunteers'] }],
        ['t-cs-oct-sampling-day', 'October Streamwatch sampling window', 'completed', 'field', -24, -17, 36, { type: 'field_survey', dependsOn: ['t-cs-volunteer-training-spring'], refs: ['doc-survey-kr07-b'] }],
        ['t-cs-data-entry-qa', 'QA October Streamwatch data entry', 'completed', 'data', -16, -2, 18, { type: 'data_qa', dependsOn: ['t-cs-oct-sampling-day'] }],
        ['t-cs-school-program-term4', 'Term 4 school sampling with Kestrel Valley High and Tallowood Creek Primary', 'in_progress', 'partners', -25, 40, 30, { refs: ['x-kestrel-high', 'x-tallowood-primary'] }],
        ['t-cs-recruitment-campaign', 'Run Streamwatch volunteer recruitment campaign', 'in_progress', 'comms', -40, 20, 26],
        ['t-cs-equipment-calibration-check', 'Check calibration of all Streamwatch DO meters', 'planned', 'data', 8, 11, 6, { type: 'data_qa' }],
        ['t-cs-nov-sampling-day', 'November Streamwatch sampling day (Saturday 14 November)', 'planned', 'field', 12, 12, 36, { type: 'field_survey', dependsOn: ['t-cs-equipment-calibration-check'] }],
      ],
    },
    {
      key: 'p-coalbank-wetland',
      title: 'Coalbank Lagoon Wetland Rehabilitation',
      status: 'active',
      phase: 'Earthworks stage 2',
      priority: 'high',
      health: 'attention',
      lead: 'research',
      summary:
        'Re-establishing seasonal inundation and native sedgeland across 14 ha of Coalbank Lagoon on the lower Kestrel floodplain. Stage 2 earthworks are running over the planned field hours because of saturated clay.',
      nextAction: 'Decide whether to approve extra field hours for stage 2 and how to fund the earthworks overspend.',
      startDay: -300,
      endDay: 150,
      budgetHours: 520,
      tasks: [
        ['t-wl-hydrology-baseline', 'Hydrology and vegetation baseline survey', 'completed', 'research', -300, -240, 80, { type: 'field_survey' }],
        ['t-wl-permit-earthworks', 'Obtain earthworks approval from Tarrawin Shire Council', 'completed', 'field', -240, -150, 40, { type: 'permit', refs: ['x-tarrawin-council'] }],
        ['t-wl-design-final', 'Finalise staged earthworks design', 'completed', 'research', -150, -110, 60, { dependsOn: ['t-wl-hydrology-baseline', 't-wl-permit-earthworks'], refs: ['doc-wetland-design'] }],
        ['t-wl-earthworks-stage1', 'Supervise stage 1 earthworks (inlet sill and swale)', 'completed', 'field', -100, -30, 180, { dependsOn: ['t-wl-design-final'], refs: ['x-coalbank-earthworks'] }],
        ['t-wl-earthworks-stage2', 'Supervise stage 2 earthworks (bund lowering and outlet)', 'in_progress', 'field', -25, 18, 140, { description: 'Saturated clay doubled machine standby time; supervision hours are running well over plan.', dependsOn: ['t-wl-earthworks-stage1'], refs: ['x-coalbank-earthworks'] }],
        ['t-wl-veg-cover-survey', 'Spring native vegetation cover survey', 'in_progress', 'research', -12, 3, 36, { type: 'field_survey' }],
        ['t-wl-landholder-meeting', 'Update neighbouring landholders on inundation footprint', 'planned', 'partners', 5, 5, 6, { type: 'stakeholder_meeting' }],
        ['t-wl-sedge-planting', 'Plant sedges and rushes on reshaped margins', 'planned', 'field', 20, 60, 90, { dependsOn: ['t-wl-earthworks-stage2'], refs: ['x-ridgeback-nursery'] }],
      ],
    },
    {
      key: 'p-fish-passage',
      title: "Pellam's Crossing Fish Passage Remediation",
      status: 'blocked',
      phase: 'Approvals',
      priority: 'medium',
      health: 'blocked',
      lead: 'research',
      summary:
        "Replacing the 1.4 m drop at Pellam's Crossing weir with a rock-ramp fishway so native fish can move between the lower and middle Kestrel. Council co-funding is agreed in principle; the waterway works permit was returned for a fish salvage plan.",
      nextAction: 'Submit the fish salvage plan and resubmit the works permit.',
      startDay: -200,
      endDay: 260,
      budgetHours: 420,
      tasks: [
        ['t-fp-barrier-assessment', "Barrier assessment at Pellam's Crossing", 'completed', 'research', -200, -170, 50, { type: 'field_survey', refs: ['doc-fish-passage-assessment'] }],
        ['t-fp-concept-design', 'Rock-ramp fishway concept design', 'completed', 'research', -165, -120, 70, { dependsOn: ['t-fp-barrier-assessment'] }],
        ['t-fp-council-co-funding', 'Agree co-funding in principle with Tarrawin Shire Council', 'completed', 'partners', -120, -80, 20, { type: 'stakeholder_meeting', refs: ['x-tarrawin-council'] }],
        ['t-fp-works-permit', 'Waterway works permit application', 'blocked', 'field', -75, 15, 30, { type: 'permit', description: 'Application returned by Tarrawin Shire Council (fictional) requesting a fish salvage plan before assessment resumes.', dependsOn: ['t-fp-concept-design'], refs: ['x-tarrawin-council'] }],
        ['t-fp-fish-salvage-plan', 'Prepare fish salvage plan for construction', 'in_progress', 'research', -10, 12, 24, { type: 'permit' }],
        ['t-fp-baseline-fish-survey', 'Baseline fish survey above and below the weir', 'planned', 'field', 25, 32, 40, { type: 'field_survey', refs: ['x-eastvale-uni'] }],
        ['t-fp-construction-tender', 'Tender fishway construction', 'backlog', 'partners', 40, 70, 30, { dependsOn: ['t-fp-works-permit'] }],
      ],
    },
    {
      key: 'p-impact-report',
      title: 'Annual Impact Report 2025–26',
      status: 'active',
      phase: 'Analysis',
      priority: 'high',
      health: 'on_track',
      lead: 'impact',
      summary:
        'Public report on FY26 outcomes using the impact framework. Launches mid-December with a short communications campaign. Every figure must carry its evidence grade.',
      nextAction: 'Finish indicator analysis and case studies, then draft.',
      startDay: -45,
      endDay: 45,
      budgetHours: 220,
      tasks: [
        ['t-ir-framework-review', 'Review indicator set against the impact framework', 'completed', 'impact', -45, -30, 16, { refs: ['doc-impact-framework'] }],
        ['t-ir-data-pull', 'Pull FY26 indicator data from monitoring and programme records', 'completed', 'data', -30, -10, 24, { dependsOn: ['t-ir-framework-review'] }],
        ['t-ir-case-studies', 'Write three landholder and volunteer case studies', 'in_progress', 'comms', -20, 10, 30],
        ['t-ir-indicator-analysis', 'Analyse FY26 indicators and assign evidence grades', 'in_progress', 'impact', -9, 12, 32, { dependsOn: ['t-ir-data-pull'] }],
        ['t-ir-draft', 'Draft the 2025–26 impact report', 'planned', 'comms', 14, 26, 40, { dependsOn: ['t-ir-indicator-analysis', 't-ir-case-studies'], refs: ['doc-style-guide'] }],
        ['t-ir-independent-review', 'Independent evidence review of the draft', 'planned', 'impact', 27, 33, 14, { dependsOn: ['t-ir-draft'] }],
        ['t-ir-design-layout', 'Design and layout', 'planned', 'comms', 34, 40, 20, { dependsOn: ['t-ir-independent-review'] }],
        ['t-ir-board-signoff', 'Board sign-off of the impact report', 'planned', 'cos', 41, 42, 4, { dependsOn: ['t-ir-design-layout'] }],
      ],
    },
    {
      key: 'p-grant-report',
      title: 'Riverbend Living Rivers Grant — Year 2 Report',
      status: 'active',
      phase: 'Drafting',
      priority: 'critical',
      health: 'at_risk',
      lead: 'grants',
      summary:
        'Year 2 progress report and acquittal to the Riverbend Community Trust (fictional) for grant RCT-LR-2024-017, covering 1 October 2025 to 30 September 2026. Due 14 November 2026. Release of the AUD 160,000 Year 3 instalment depends on acceptance. The water-quality evidence annex is waiting on late lab results.',
      nextAction: 'Decide by 6 November whether to request an extension or submit with a clearly provisional water-quality annex.',
      startDay: -30,
      endDay: 12,
      tasks: [
        ['t-gr-requirements-check', 'Check Year 2 reporting requirements and template', 'completed', 'grants', -30, -26, 6, { type: 'grant_report', refs: ['doc-funder-requirements'] }],
        ['t-gr-po-checkin', 'Check-in call with Riverbend programme officer', 'completed', 'grants', -8, -8, 2, { type: 'stakeholder_meeting', refs: ['x-riverbend', 'x-c-riverbend-po'] }],
        ['t-gr-financial-acquittal', 'Prepare Year 2 financial acquittal', 'in_progress', 'grants', -25, 4, 24, { type: 'grant_report' }],
        ['t-gr-outcomes-narrative', 'Draft outcomes narrative', 'in_progress', 'comms', -15, 5, 20, { type: 'grant_report', refs: ['doc-grant-report-draft'] }],
        ['t-gr-evidence-annex', 'Compile water-quality evidence annex (Annex B)', 'blocked', 'data', -3, 6, 18, {
          type: 'grant_report',
          priority: 'critical',
          description: 'Annex B needs October nutrient and TSS results from Clearwater batch CL-2610, which are now not expected until 11 November.',
          dependsOn: ['t-wq-lab-oct-batch'],
          refs: ['doc-lab-summary', 'doc-funder-requirements'],
        }],
        ['t-gr-evidence-review', 'Independent evidence review of the Year 2 report', 'planned', 'impact', 7, 9, 10, { type: 'grant_report', dependsOn: ['t-gr-evidence-annex', 't-gr-outcomes-narrative'] }],
        ['t-gr-cos-signoff', 'Executive Director sign-off', 'planned', 'cos', 10, 11, 3, { type: 'grant_report', dependsOn: ['t-gr-evidence-review', 't-gr-financial-acquittal'] }],
        ['t-gr-submit', 'Submit Year 2 report through the Riverbend portal (human approval)', 'planned', 'grants', 12, 12, 2, { type: 'grant_report', dependsOn: ['t-gr-cos-signoff'], refs: ['x-riverbend'] }],
      ],
    },
    {
      key: 'p-council-partnership',
      title: 'Kestrel Catchment Partnership — Tarrawin Shire Council and Upper Kestrel Landcare',
      status: 'active',
      phase: 'Year 2 of MoU',
      priority: 'medium',
      health: 'on_track',
      lead: 'partners',
      summary:
        'Three-way partnership under a 2025 memorandum of understanding: the council co-funds works and approvals, Landcare provides volunteers and landholder links, and the Foundation provides science and programme management.',
      nextAction: 'Prepare the Tallowood Creek co-investment proposal for the December partnership meeting.',
      startDay: -500,
      endDay: 400,
      tasks: [
        ['t-cp-mou-signed', 'Sign three-way partnership MoU', 'completed', 'partners', -500, -470, 20, { refs: ['doc-partnership-mou', 'x-tarrawin-council', 'x-upper-kestrel-landcare'] }],
        ['t-cp-council-q1-report', 'Quarterly progress report to council (Q1 FY27)', 'completed', 'grants', -35, -28, 10, { type: 'grant_report', refs: ['x-tarrawin-council'] }],
        ['t-cp-quarterly-meeting-q1', 'Partnership meeting — September quarter', 'completed', 'partners', -40, -40, 6, { type: 'stakeholder_meeting', refs: ['x-c-council-officer', 'x-c-landcare-chair'] }],
        ['t-cp-landcare-workplan', 'Agree 2026–27 Landcare volunteer workplan', 'in_progress', 'partners', -20, 15, 16, { refs: ['x-upper-kestrel-landcare'] }],
        ['t-cp-coinvest-proposal', 'Draft Tallowood Creek co-investment proposal for council', 'in_progress', 'partners', -5, 20, 24, { refs: ['x-tarrawin-council', 'x-c-council-officer'] }],
        ['t-cp-joint-media-protocol', 'Agree joint media protocol with council communications', 'planned', 'comms', 10, 25, 8, { refs: ['doc-style-guide'] }],
        ['t-cp-quarterly-meeting-q2', 'Partnership meeting — December quarter', 'planned', 'partners', 48, 48, 6, { type: 'stakeholder_meeting' }],
      ],
    },
    {
      key: 'p-strategy-2027',
      title: 'Strategy 2027–2030',
      status: 'planned',
      phase: 'Scoping',
      priority: 'high',
      health: 'on_track',
      lead: 'cos',
      summary:
        'Next three-year strategy for board approval in February 2027: where to work after Mill Creek, how to rebuild unrestricted reserves, and which interventions the evidence supports scaling.',
      nextAction: 'Prepare the board retreat pack.',
      startDay: 15,
      endDay: 120,
      tasks: [
        ['t-st-board-retreat-prep', 'Prepare board strategy retreat pack', 'planned', 'cos', 15, 35, 16],
        ['t-st-evidence-synthesis', 'Synthesise eleven years of monitoring and restoration evidence', 'backlog', 'research', 20, 50, 40, { refs: ['doc-intervention-comparison'] }],
        ['t-st-funding-scenarios', 'Model three funding scenarios including reserves rebuild', 'backlog', 'grants', 25, 55, 24],
        ['t-st-impact-lessons', 'Summarise what the impact framework says about which interventions work', 'backlog', 'impact', 30, 55, 20],
        ['t-st-stakeholder-consult', 'Consult council, Landcare, landholders and volunteers', 'backlog', 'partners', 30, 70, 30, { type: 'stakeholder_meeting' }],
        ['t-st-draft-strategy', 'Draft Strategy 2027–2030', 'backlog', 'cos', 75, 100, 30, { dependsOn: ['t-st-evidence-synthesis', 't-st-funding-scenarios', 't-st-impact-lessons', 't-st-stakeholder-consult'] }],
        ['t-st-board-approval', 'Board approval of Strategy 2027–2030', 'backlog', 'cos', 110, 115, 4, { dependsOn: ['t-st-draft-strategy'] }],
      ],
    },
  ],

  externals: [
    { key: 'x-riverbend', kind: 'organisation', title: 'Riverbend Community Trust (fictional)', type: 'funder', status: 'active', notes: 'Principal funder. Living Rivers Grant RCT-LR-2024-017, AUD 480,000 over three years. Strict on evidence for outcome claims.', website: 'https://riverbend.example.org' },
    { key: 'x-tarrawin-council', kind: 'organisation', title: 'Tarrawin Shire Council (fictional)', type: 'agency', status: 'active', notes: 'Regional council. Partnership MoU signatory, earthworks and waterway works approvals, co-funder of fish passage.', website: 'https://tarrawin.example.org' },
    { key: 'x-upper-kestrel-landcare', kind: 'organisation', title: 'Upper Kestrel Landcare Group (fictional)', type: 'community', status: 'active', notes: 'Volunteer Landcare group; MoU partner; runs planting days with landholders.', website: 'https://upperkestrel-landcare.example.org' },
    { key: 'x-hollowfield-farm', kind: 'organisation', title: 'Hollowfield Farm (fictional)', type: 'partner', status: 'active', notes: 'Landholder on Mill Creek. Hosts monitoring site KR-07 and 2.3 km of Phase 2 planting.' },
    { key: 'x-greystone-station', kind: 'organisation', title: 'Greystone Station (fictional)', type: 'partner', status: 'active', notes: 'Grazing landholder on lower Mill Creek. Fencing variation unsigned; cattle access to 600 m of 2026 planting.' },
    { key: 'x-millbrook-dairy', kind: 'organisation', title: 'Millbrook Dairy (fictional)', type: 'partner', status: 'active', notes: 'Dairy landholder; 1.1 km of Phase 2 planting and an off-stream watering point co-funded by council.' },
    { key: 'x-clearwater-lab', kind: 'organisation', title: 'Clearwater Analytical Laboratories (fictional)', type: 'supplier', status: 'active', notes: 'Contract lab for nutrients (TN, TP) and total suspended solids. Contracted turnaround ten business days; batch CL-2610 is late.', website: 'https://clearwater-lab.example.com' },
    { key: 'x-eastvale-uni', kind: 'organisation', title: 'Eastvale University (fictional)', type: 'partner', status: 'active', notes: 'Freshwater ecology group; honours students assist with fish surveys; proposed co-supervised project on diel oxygen.', website: 'https://eastvale-uni.example.org' },
    { key: 'x-kestrel-high', kind: 'organisation', title: 'Kestrel Valley High School (fictional)', type: 'community', status: 'active', notes: 'Year 10 science classes sample four Streamwatch points each term.' },
    { key: 'x-tallowood-primary', kind: 'organisation', title: 'Tallowood Creek Primary School (fictional)', type: 'community', status: 'active', notes: 'Waterbug surveys and a school planting day each winter.' },
    { key: 'x-streamwatch-volunteers', kind: 'organisation', title: 'Lower Kestrel Streamwatch Volunteers (fictional)', type: 'community', status: 'active', notes: 'Volunteer network of 64 active samplers coordinated by the Foundation.' },
    { key: 'x-bluewren-foundation', kind: 'organisation', title: 'Blue Wren Environment Foundation (fictional)', type: 'funder', status: 'prospect', notes: 'Philanthropic funder with an open wetlands round closing in February 2027.', website: 'https://bluewren-foundation.example.org' },
    { key: 'x-waterways-fund', kind: 'organisation', title: 'Kestrel Valley Waterways Fund (fictional)', type: 'funder', status: 'prospect', notes: 'Regional fish passage and waterways round; expressions of interest open in January 2027.', website: 'https://waterways-fund.example.org' },
    { key: 'x-ridgeback-nursery', kind: 'organisation', title: 'Ridgeback Native Nursery (fictional)', type: 'supplier', status: 'active', notes: 'Grows local-provenance tubestock from seed collected in the catchment.', website: 'https://ridgeback-nursery.example.com' },
    { key: 'x-coalbank-earthworks', kind: 'organisation', title: 'Coalbank Civil & Earthworks (fictional)', type: 'supplier', status: 'active', notes: 'Earthworks contractor for Coalbank Lagoon stages 1 and 2.' },
    { key: 'x-kestrel-courier', kind: 'organisation', title: 'Kestrel Valley Courier (fictional)', type: 'publisher', status: 'active', notes: 'Regional newspaper; covers planting days and the annual impact report.', website: 'https://kestrel-courier.example.org' },
    { key: 'x-anglers-club', kind: 'organisation', title: 'Kestrel River Anglers Club (fictional)', type: 'community', status: 'active', notes: 'Supports the fish passage project; members report fish observations below the weir.' },
    { key: 'x-c-riverbend-po', kind: 'contact', title: 'Priya Halvorsen', type: 'Programme Officer', status: 'active', notes: 'Riverbend programme officer for the Living Rivers Grant. Prefers early notice of any reporting risk.', organisationKey: 'x-riverbend', email: 'priya.halvorsen@riverbend.example.org' },
    { key: 'x-c-council-officer', kind: 'contact', title: 'Marcus Oyelaran', type: 'Catchment Officer', status: 'active', notes: 'Council lead for the partnership and approvals.', organisationKey: 'x-tarrawin-council', email: 'marcus.oyelaran@tarrawin.example.org' },
    { key: 'x-c-landcare-chair', kind: 'contact', title: 'Bev Strathmore', type: 'Chair', status: 'active', notes: 'Landcare chair; strong landholder networks in the Upper Kestrel.', organisationKey: 'x-upper-kestrel-landcare', email: 'chair@upperkestrel-landcare.example.org' },
    { key: 'x-c-hollowfield', kind: 'contact', title: 'Angus Petrakis', type: 'Landholder', status: 'active', notes: 'Owner of Hollowfield Farm. Asks for monitoring results at KR-07 each quarter.', organisationKey: 'x-hollowfield-farm', email: 'angus@hollowfield.example.net' },
    { key: 'x-c-greystone', kind: 'contact', title: 'Hamish Thornbury', type: 'Station Manager', status: 'active', notes: 'Manages Greystone Station; has not yet signed the fencing variation.', organisationKey: 'x-greystone-station', email: 'manager@greystone.example.net' },
    { key: 'x-c-lab-manager', kind: 'contact', title: 'Dr Ewa Kowalczyk', type: 'Laboratory Manager', status: 'active', notes: 'Clearwater lab manager. Confirmed instrument fault delaying CL-2610.', organisationKey: 'x-clearwater-lab', email: 'ewa.kowalczyk@clearwater-lab.example.com' },
    { key: 'x-c-uni-lecturer', kind: 'contact', title: 'Assoc. Prof. Kalani Mercer', type: 'Freshwater Ecologist', status: 'active', notes: 'Eastvale University partner; offered an honours student for diel oxygen logging at KR-07.', organisationKey: 'x-eastvale-uni', email: 'k.mercer@eastvale-uni.example.org' },
    { key: 'x-c-school-teacher', kind: 'contact', title: 'Jaz Moreau', type: 'Science Teacher', status: 'active', notes: 'Coordinates Kestrel Valley High sampling.', organisationKey: 'x-kestrel-high', email: 'j.moreau@kestrel-high.example.org' },
    { key: 'x-c-streamwatch-coord', kind: 'contact', title: 'Dev Ramaswamy', type: 'Volunteer Coordinator', status: 'active', notes: 'Lead Streamwatch volunteer; compiled the October KR-07 volunteer survey.', organisationKey: 'x-streamwatch-volunteers', email: 'dev.ramaswamy@streamwatch.example.org' },
    { key: 'x-c-courier-reporter', kind: 'contact', title: 'Lena Fairweather', type: 'Environment Reporter', status: 'active', notes: 'Asked for comment on Mill Creek oxygen levels after seeing a volunteer post.', organisationKey: 'x-kestrel-courier', email: 'lena.fairweather@kestrel-courier.example.org' },
    { key: 'x-c-bluewren', kind: 'contact', title: 'Noor Haddad', type: 'Grants Manager', status: 'prospect', notes: 'Blue Wren grants manager; invited an expression of interest for Coalbank Lagoon.', organisationKey: 'x-bluewren-foundation', email: 'noor.haddad@bluewren-foundation.example.org' },
  ],

  decisions: [
    { key: 'd-founding-catchment-focus', title: 'Work only in the Kestrel River catchment', kind: 'decision', status: 'accepted', day: -3900, context: 'At founding the board considered a regional programme across three catchments.', decision: 'Concentrate on one catchment so monitoring can show change over decades.', consequences: 'Fundraising pitches are local; strategy reviews revisit the boundary every three years.' },
    { key: 'd-reserves-policy', title: 'Hold at least three months of unrestricted operating reserves', kind: 'decision', status: 'accepted', day: -1100, context: 'A delayed grant in 2023 forced a two-month pause in field work.', decision: 'Maintain unrestricted reserves equal to at least three months of unrestricted operating costs.', consequences: 'Overspends on restricted programmes may not be covered from reserves if that takes them below policy without board approval.' },
    { key: 'd-open-data', title: 'Publish QA\'d monitoring data under an open licence', kind: 'decision', status: 'accepted', day: -2200, context: 'Landholders and council asked for direct access to results.', decision: 'Publish monitoring data quarterly after QA, with tier and flags.', consequences: 'Unreviewed data are never published; portal updates wait for QA.' },
    { key: 'd-sampling-quarterly', title: 'Sample the monitoring network quarterly', kind: 'decision', status: 'superseded', day: -700, projectKey: 'p-wq-network', context: 'Staff time allowed one full network run per season.', decision: 'Sample all twelve sites once per quarter.', consequences: 'Seasonal coverage but no ability to see month-to-month change at key sites.' },
    { key: 'd-sampling-monthly', title: 'Sample core sites monthly and the full network quarterly', kind: 'decision', status: 'accepted', day: -90, projectKey: 'p-wq-network', supersedes: 'd-sampling-quarterly', context: 'Riverbend reporting and the Coalbank works need monthly data at four core sites.', decision: 'Sample KR-02, KR-04, KR-07 and KR-09 monthly; keep the full twelve-site run quarterly.', consequences: 'About 24 extra lab samples per quarter and two extra field days a month. Volunteer schedules must follow.' },
    { key: 'd-contract-lab', title: 'Use Clearwater Analytical Laboratories for nutrients and TSS', kind: 'decision', status: 'accepted', day: -400, projectKey: 'p-wq-network', context: 'Previous lab closed its regional depot.', decision: 'Contract Clearwater for TN, TP and TSS with a ten-business-day turnaround.', consequences: 'Single supplier; no backup lab under contract.' },
    { key: 'd-volunteer-data-tier', title: 'Treat Streamwatch volunteer data as indicative (Tier B)', kind: 'decision', status: 'accepted', day: -360, projectKey: 'p-citizen-science', context: 'Volunteer meters are calibrated weekly rather than on the day, and sampling times vary.', decision: 'Volunteer data locate problems and trigger staff follow-up; they are not used alone for funder outcome claims.', consequences: 'Disagreement between tiers is a signal to resample, not to discard either set.' },
    { key: 'd-phase2-mill-creek', title: 'Prioritise Mill Creek for riparian Phase 2', kind: 'decision', status: 'accepted', day: -420, projectKey: 'p-riparian-ph2', context: 'Mill Creek has the lowest summer oxygen and least canopy of the tributaries.', decision: 'Target 8.5 km of Mill Creek with 24,000 stems over two seasons.', consequences: 'Upper Kestrel infill planting deferred.' },
    { key: 'd-local-provenance', title: 'Plant local-provenance stock only', kind: 'decision', status: 'accepted', day: -380, projectKey: 'p-riparian-ph2', context: 'Survival in Phase 1 was higher for local stock.', decision: 'All tubestock grown from seed collected inside the catchment.', consequences: 'Orders must be placed nine months ahead with Ridgeback Native Nursery.' },
    { key: 'd-wetland-staged-earthworks', title: 'Deliver Coalbank earthworks in two stages', kind: 'decision', status: 'accepted', day: -150, projectKey: 'p-coalbank-wetland', context: 'Uncertain ground conditions on the eastern bund.', decision: 'Stage 1 inlet and swale; stage 2 bund lowering and outlet after review.', consequences: 'Stage 2 cost and hours carry more uncertainty.' },
    { key: 'd-wetland-extra-hours', title: 'Approve 112 additional field hours for Coalbank stage 2', kind: 'decision', status: 'proposed', day: -6, projectKey: 'p-coalbank-wetland', context: 'Saturated clay has doubled machine standby time; the programme now forecasts 632 hours against 520 planned.', decision: 'Proposed: approve the extra hours and fund the AUD 7,200 earthworks overspend from unrestricted funds.', consequences: 'Would take unrestricted reserves further below the three-month policy unless offset.' },
    { key: 'd-fish-rock-ramp', title: 'Use a rock-ramp fishway at Pellam\'s Crossing', kind: 'decision', status: 'accepted', day: -120, projectKey: 'p-fish-passage', context: 'Vertical-slot fishway costed at roughly twice the rock ramp.', decision: 'Proceed with a full-width rock ramp at a 1:20 gradient.', consequences: 'Longer construction footprint; needs a fish salvage plan.' },
    { key: 'd-no-claims-without-data', title: 'No public water-quality claim without QA\'d data and stated uncertainty', kind: 'decision', status: 'accepted', day: -200, context: 'A 2025 social post overstated a turbidity improvement and had to be corrected.', decision: 'Any claim of change in water quality must cite QA\'d data, the period, the sites and the uncertainty.', consequences: 'Some good-news stories wait for data; drafts must label Observed, Estimated, Hypothesis and Conclusion.' },
    { key: 'd-comms-review-gate', title: 'Research Director reviews every public science claim', kind: 'decision', status: 'accepted', day: -200, context: 'Follows the 2025 correction.', decision: 'Posts, releases and reports with a science claim go to the Research Director before human approval.', consequences: 'Adds one to two days to approval for science content.' },
    { key: 'd-overheads-allocation', title: 'Charge 10 per cent administration to the Riverbend grant', kind: 'decision', status: 'accepted', day: -760, projectKey: 'p-grant-report', context: 'Riverbend caps administration at 10 per cent.', decision: 'Charge the full 10 per cent cap.', consequences: 'No further overhead recovery from Riverbend; overspends fall to unrestricted funds.' },
    { key: 'd-council-mou', title: 'Sign three-way partnership MoU with Tarrawin Shire Council and Upper Kestrel Landcare', kind: 'decision', status: 'accepted', day: -470, projectKey: 'p-council-partnership', context: 'Council wanted a single science partner for catchment works.', decision: 'Sign a three-year MoU with agreed roles and a joint media protocol.', consequences: 'Joint announcements need council review.' },
    { key: 'd-quarry-sponsorship', title: 'Accept volunteering sponsorship from an upstream quarry operator', kind: 'decision', status: 'rejected', day: -55, context: 'An upstream quarry offered staff volunteering and AUD 20,000.', decision: 'Rejected: the operator has an open sediment compliance matter on Tallowood Creek that the Foundation monitors.', consequences: 'Conflict-of-interest screen added to opportunity assessment.' },
    { key: 'd-drone-survey', title: 'Commission drone mapping of Coalbank Lagoon this season', kind: 'decision', status: 'rejected', day: -60, projectKey: 'p-coalbank-wetland', context: 'Quote of AUD 14,500 for two flights.', decision: 'Rejected for FY27; ground vegetation plots continue.', consequences: 'Revisit if Blue Wren funding is secured.' },
    { key: 'd-kr07-resample', title: 'Resample KR-07 with paired sondes at dawn and midday', kind: 'decision', status: 'accepted', day: -4, projectKey: 'p-wq-network', context: 'Field team and Streamwatch October readings at KR-07 disagree by more than 2.5 mg/L.', decision: 'Run paired staff sondes at dawn and midday, and borrow the volunteer meter for a side-by-side check.', consequences: 'No public statement on KR-07 oxygen until the resample is QA\'d.' },
    { key: 'd-impact-independent-review', title: 'Independent review for every funder and impact report', kind: 'decision', status: 'accepted', day: -45, context: 'Board asked for separation between authors and reviewers.', decision: 'The Impact Evaluation Specialist reviews evidence in every funder and impact report before sign-off.', consequences: 'Reports need two days of review before sign-off.' },
    { key: 'd-appeal-target', title: 'Set the Spring Appeal target at AUD 85,000', kind: 'decision', status: 'accepted', day: -70, context: 'Last spring raised AUD 71,300; donor base grew 9 per cent.', decision: 'Target AUD 85,000 to rebuild unrestricted reserves.', consequences: 'Appeal copy must avoid outcome claims the evidence does not support.' },
    { key: 'd-grant-report-approach', title: 'Request a two-week extension for the Year 2 Riverbend report', kind: 'decision', status: 'proposed', day: -3, projectKey: 'p-grant-report', context: 'Lab batch CL-2610 is late and Annex B cannot be completed before the 14 November due date.', decision: 'Proposed: ask Riverbend by 6 November for an extension to 28 November, or submit on time with a provisional annex.', consequences: 'An extension may delay the Year 3 instalment by two to three weeks.' },
    { key: 'd-strategy-timeline', title: 'Bring Strategy 2027–2030 to the February 2027 board', kind: 'decision', status: 'proposed', day: -2, projectKey: 'p-strategy-2027', context: 'Current strategy ends June 2027.', decision: 'Proposed: retreat in December, draft in January, approval in February.', consequences: 'Overlaps with the Year 3 grant period planning.' },
    { key: 'd-as-survival-80', title: 'Phase 2 stems will reach 80 per cent survival at twelve months', kind: 'assumption', status: 'accepted', day: -200, projectKey: 'p-riparian-ph2', context: 'Phase 1 reached 83 per cent.', decision: 'Plan guard replacement and infill on the basis of 80 per cent survival.', consequences: 'Cattle damage at Greystone Station may lower survival on lower Mill Creek.', confidence: 'medium' },
    { key: 'd-as-lab-turnaround', title: 'Contract lab returns results within ten business days', kind: 'assumption', status: 'accepted', day: -400, projectKey: 'p-wq-network', context: 'Contracted turnaround.', decision: 'Reporting calendars allow ten business days for lab results.', consequences: 'CL-2610 is running more than two weeks late; calendars have no buffer.', confidence: 'low' },
    { key: 'd-as-do-seasonal', title: 'Dissolved oxygen variation at core sites is mainly seasonal', kind: 'assumption', status: 'accepted', day: -330, projectKey: 'p-wq-network', context: 'Eight years of logger data show winter highs and summer lows.', decision: 'Compare oxygen readings like-for-like by season and time of day.', consequences: 'Single-visit comparisons across seasons are not used as evidence of change.', confidence: 'high' },
    { key: 'd-as-council-cofund', title: 'Council will co-fund 40 per cent of fishway construction', kind: 'assumption', status: 'accepted', day: -80, projectKey: 'p-fish-passage', context: 'Agreed in principle at the September partnership meeting.', decision: 'Budget the fishway on 40 per cent council co-funding.', consequences: 'Not yet in a signed funding agreement.', confidence: 'medium' },
    { key: 'd-as-sediment-riparian', title: 'Riparian buffers will reduce fine sediment reaching Coalbank Lagoon within five years', kind: 'assumption', status: 'proposed', day: -380, projectKey: 'p-coalbank-wetland', context: 'Theory of change link between planting and wetland condition.', decision: 'Treat as a hypothesis to test; KR-09 is not flow-gauged so loads cannot yet be calculated.', consequences: 'No sediment load reduction can be claimed until flow and TSS are paired.', confidence: 'low' },
    { key: 'd-as-volunteer-retention', title: 'Sixty per cent of trained volunteers will sample at least twice a year', kind: 'assumption', status: 'proposed', day: -60, projectKey: 'p-citizen-science', context: 'Recruitment campaign planning.', decision: 'Size training sessions on 60 per cent retention.', consequences: 'Check against FY27 participation in June.', confidence: 'medium' },
  ],

  documents: [
    {
      key: 'doc-monitoring-protocol',
      path: 'science/monitoring-protocol-v3.md',
      title: 'Kestrel Catchment Water-Quality Monitoring Protocol (v3, amended August 2026)',
      authority: 'approved_decision',
      projectKey: 'p-wq-network',
      day: -85,
      author: 'research',
      body: `# Kestrel Catchment Water-Quality Monitoring Protocol (v3)

Version 3 issued January 2026; frequency section amended August 2026 following the board decision "Sample core sites monthly and the full network quarterly".

## Sites

Twelve network sites, KR-01 to KR-12, run from the Upper Kestrel through Mill Creek and Tallowood Creek to the Coalbank Lagoon inlet. Four are core sites: KR-02 (Upper Kestrel), KR-04 (Upper Kestrel, Phase 1 planting), KR-07 (Mill Creek at Hollowfield Farm, Phase 2 planting) and KR-09 (Coalbank Lagoon inlet).

## Frequency

- Core sites: monthly.
- Full network: quarterly (January, April, July, October).
- Streamwatch points: monthly by volunteers (Tier B, indicative).

## Parameters and methods

- In situ by calibrated multiparameter sonde: dissolved oxygen (mg/L and per cent saturation), temperature, electrical conductivity, pH and turbidity (NTU).
- Grab samples to Clearwater Analytical Laboratories (fictional) for total nitrogen, total phosphorus and total suspended solids (TSS). Chain-of-custody form with every batch.

## Timing rule

Staff sample between 09:00 and 12:00 local time so sites are comparable. Dissolved oxygen follows a daily cycle and is usually lowest around dawn, so readings taken outside the window are flagged "outside window" and are not averaged with in-window readings. Record time, weather, and rainfall over the previous 48 hours.

## Calibration

Dissolved oxygen sensors are calibrated on the morning of sampling against water-saturated air. Turbidity is checked weekly against a standard. A post-run check drift greater than 0.3 mg/L flags the run.

## Data tiers

- Tier A: staff, calibrated on the day, inside the timing window.
- Tier B: volunteers, meters calibrated weekly, any time of day. Indicative only.

## Reporting rule

Every field or lab report keeps four sections apart: Observed (measured values), Estimated (calculated or extrapolated values, with method), Hypothesis (proposed explanations) and Conclusion (what the evidence supports, with limits). Loads cannot be estimated at a site without flow data; KR-09 is not gauged.
`,
    },
    {
      key: 'doc-survey-kr07-a',
      path: 'field-reports/2026-10-kr07-field-team.md',
      title: 'Field survey report — KR-07 Mill Creek, October 2026 (field team)',
      authority: 'draft',
      projectKey: 'p-wq-network',
      day: -16,
      author: 'field',
      body: `# Field survey report — KR-07 Mill Creek at Hollowfield Farm

October 2026 network run. Prepared by the field team; awaiting data QA.

## Observed

- Visit on 13 October 2026 at 10:40, inside the protocol window. 18 mm of rain had fallen over the previous 48 hours. Flow moderate, water slightly turbid, no surface scum.
- Sonde WS-02, calibrated the same morning. Dissolved oxygen 7.6 mg/L (78 per cent saturation), temperature 16.2 °C, turbidity 38 NTU, electrical conductivity 410 µS/cm, pH 7.4.
- Repeat reading at the riffle head at 11:05: dissolved oxygen 7.4 mg/L.
- Post-run calibration check drift 0.1 mg/L, inside tolerance.
- Grab samples for TN, TP and TSS sent to Clearwater in batch CL-2610.
- Phase 2 planting on the right bank: tree guards intact on 41 of 48 guards inspected.

## Estimated

- Channel shading from the 2026 planting estimated at 15 per cent, by eye from the photo point.

## Hypothesis

- Post-rain inflow and riffle aeration lifted oxygen above the February low of 5.2 mg/L. Lower water temperature than in summer also raises oxygen solubility.

## Conclusion

On 13 October, dissolved oxygen recovered above 7 mg/L at KR-07 and the site would no longer trigger the low-oxygen flag on that reading. This is a single mid-morning visit after rain. It does not show a lasting change and should not be read as an effect of the 2026 planting, which is too young to shade the channel.
`,
    },
    {
      key: 'doc-survey-kr07-b',
      path: 'field-reports/2026-10-kr07-streamwatch.md',
      title: 'Streamwatch volunteer survey — KR-07 Mill Creek, 12–16 October 2026',
      authority: 'draft',
      projectKey: 'p-citizen-science',
      day: -15,
      author: 'Dev Ramaswamy (Streamwatch volunteer coordinator)',
      body: `# Streamwatch volunteer survey — KR-07 Mill Creek

October sampling window, 12–16 October 2026. Tier B (indicative) data compiled by the Streamwatch volunteer coordinator.

## Observed

- 14 October 2026 at 06:15: dissolved oxygen 4.6 mg/L (46 per cent saturation), water temperature 15.1 °C. Sampled from the pool about 40 m downstream of the riffle, where volunteers always sample for safety.
- 16 October 2026 at 06:30, same point: dissolved oxygen 4.3 mg/L.
- Turbidity tube: 30–40 NTU on both days.
- Meter SW-11, an optical DO meter, last calibrated on 9 October (five days before the first reading).
- Slight odour and a brown film on the pool margin on 16 October.

## Estimated

- None. No values were calculated.

## Hypothesis

- Overnight plant and microbial respiration lowers oxygen in the slow pool before sunrise.
- Organic matter washed in by the rain earlier in the week may be raising oxygen demand.

## Conclusion

Across the survey window, dissolved oxygen remained below 5 mg/L at KR-07, and the site should stay on the low-oxygen watch list. Both readings were taken at dawn in a pool, with a meter calibrated five days earlier, so they are indicative only and should be followed up by staff.
`,
    },
    {
      key: 'doc-lab-summary',
      path: 'science/lab-results-fy27-q1.md',
      title: 'Lab results summary — FY27 Q1 (Clearwater batches CL-2607 to CL-2609B)',
      authority: 'established_fact',
      projectKey: 'p-wq-network',
      day: -6,
      author: 'research',
      body: `# Lab results summary — FY27 Q1

Batches CL-2607, CL-2608, CL-2609 and CL-2609B from Clearwater Analytical Laboratories (fictional), covering July to September 2026. All results passed lab QA and our duplicate checks.

## Observed

- 118 samples analysed across the four batches.
- KR-07 Mill Creek (6 samples): median total nitrogen 1.32 mg/L, median total phosphorus 0.11 mg/L, median TSS 22 mg/L.
- KR-09 Coalbank Lagoon inlet (6 samples): median TSS 31 mg/L, range 14–88 mg/L; the 88 mg/L sample followed a 41 mm rain event on 3 August.
- KR-04 Upper Kestrel (6 samples): median TSS 9 mg/L.
- Field duplicates: 12 pairs, all within 15 per cent relative difference.

## Outstanding

- Batch CL-2610 (42 samples from the October network run) was due on 29 October. Clearwater reported an instrument fault on 30 October and now expects results on 11 November.

## Estimated

- No sediment loads have been estimated. A load needs paired flow and concentration data, and KR-09 is not flow-gauged. Concentrations alone cannot show whether less sediment is reaching Coalbank Lagoon.

## Hypothesis

- The higher TSS at KR-09 than at KR-04 is consistent with sediment from the lower floodplain and Tallowood Creek, but the sampling design cannot separate sources.

## Conclusion

Q1 data support the statement that TSS concentrations at KR-09 are higher and more variable than in the Upper Kestrel. They do not support any statement about a change in sediment load over time. The October batch is needed for the Year 2 Riverbend evidence annex.
`,
    },
    {
      key: 'doc-grant-agreement',
      path: 'funders/riverbend-grant-agreement-summary.md',
      title: 'Riverbend Living Rivers Grant — agreement summary (restricted)',
      authority: 'approved_decision',
      restricted: true,
      day: -760,
      author: 'grants',
      body: `# Riverbend Living Rivers Grant — agreement summary

Restricted. Funder agreement terms. Readable by the Executive Director and Grants Coordinator only.

## Parties and value

- Funder: Riverbend Community Trust (fictional).
- Grant RCT-LR-2024-017, AUD 480,000 over three years, 1 October 2024 to 30 September 2027.
- Three instalments of AUD 160,000. Each instalment after the first is released when the Trust accepts the previous year's progress report.

## Restricted purposes

Funds may be spent only on:

1. Riparian planting on Mill Creek (Phase 2), including weed control, tubestock, guards and fencing.
2. Water-quality monitoring at the four core sites and the October and April network runs, including lab analysis.
3. Coalbank Lagoon earthworks and revegetation, up to AUD 54,000 in Year 3.

Administration may not exceed 10 per cent of each instalment. Moving more than 10 per cent of any budget line to another line needs the Trust's written approval before the money is spent.

## Outcome indicators

- 8.5 km of Mill Creek riparian zone under restoration and 24,000 stems planted by 30 September 2027.
- At least 80 per cent survival at twelve months.
- Monthly monitoring at four core sites.
- Any claimed change in water quality supported by data, with the sites, period and method stated.

## Reporting

- Year 2 progress report and financial acquittal due 14 November 2026, 45 days after the period end.
- Extensions may be requested in writing at least five business days before the due date.
- If the Trust finds a claim unsupported, it may request correction and withhold the next instalment until the report is accepted.

## Confidential terms

The Trust has indicated, not in writing, that a Year 4 extension of up to AUD 120,000 would be considered if Years 2 and 3 are reported on time and accurately.
`,
    },
    {
      key: 'doc-funder-requirements',
      path: 'riverbend-year2-reporting-requirements.md',
      title: 'Riverbend Year 2 reporting requirements',
      authority: 'established_fact',
      projectKey: 'p-grant-report',
      day: -120,
      author: 'grants',
      body: `# Riverbend Year 2 reporting requirements

Summary of the Riverbend Community Trust (fictional) progress report template for grant RCT-LR-2024-017. Period: 1 October 2025 to 30 September 2026. Due 14 November 2026.

## Required sections

1. Activities completed against the Year 2 workplan.
2. Outcomes against each indicator, with evidence.
3. Changes, risks and lessons.
4. Financial acquittal by budget line, with variances above 10 per cent explained.
5. Annex A: programme evidence (planting records, survival plots, photo points).
6. Annex B: water-quality evidence (core-site results and network runs, including lab certificates).

## Evidence rules set by the Trust

- Every outcome claim must name its data source, the sites, the period and the sample size.
- Measured results and estimates must be shown separately. Estimates must state the method.
- Explanations of why something changed are welcome but must be labelled as interpretation.
- Volunteer data may be included as supporting context but not as the sole evidence for an outcome.
- Photographs must be dated and located.

## Submission

- The Grants Coordinator submits through the Trust's online portal after Executive Director sign-off.
- An extension request must be in writing at least five business days before the due date (by Friday 6 November 2026).
- The Trust aims to assess reports within 30 days. The Year 3 instalment of AUD 160,000 is released on acceptance.

## Internal sign-off sequence

Narrative and acquittal drafted, evidence annexes compiled, independent evidence review by the Impact Evaluation Specialist, Executive Director sign-off, then submission. Submission is an external action and goes through human approval.
`,
    },
    {
      key: 'doc-budget-note',
      path: 'finance/fy27-budget-note.md',
      title: 'FY27 budget note — restricted funds and reserves (restricted)',
      authority: 'approved_decision',
      restricted: true,
      day: -14,
      author: 'cos',
      body: `# FY27 budget note — restricted funds and reserves

Restricted. Prepared for the board finance committee, October 2026. All figures AUD.

## Position at 18 October 2026

- Total FY27 budget: AUD 1,162,000, of which AUD 612,000 is restricted (Riverbend, council co-funding and two smaller grants) and AUD 550,000 is unrestricted.
- Unrestricted reserves: AUD 118,000. Unrestricted operating costs average AUD 56,000 a month, so reserves cover 2.1 months. Board policy requires three months (AUD 168,000).
- FY27 funds raised to date: AUD 241,900 against a target of AUD 650,000.

## Pressures

1. Coalbank Lagoon earthworks: planned AUD 54,000, actual AUD 58,700, forecast AUD 61,200. The AUD 7,200 overspend is 13.3 per cent of the line. Riverbend allows at most 10 per cent movement between lines without written approval, so the overspend cannot simply be charged to other Riverbend lines.
2. Lab analysis: the move to monthly core-site sampling adds about AUD 2,900 a quarter. This is within the Riverbend monitoring line for FY27.
3. Riverbend Year 3 instalment (AUD 160,000) depends on acceptance of the Year 2 report. A delay of more than six weeks would leave the field payroll short in January.

## Options for the wetland overspend

- A: Request a Riverbend budget variation to move AUD 7,200 from the seedlings line, which is forecast AUD 500 under budget. That does not cover the full amount.
- B: Fund from unrestricted reserves. Reserves would fall to about AUD 110,800, 2.0 months.
- C: Reduce stage 2 scope and defer the outlet structure to FY28.

## Recommendation

Combine A with a council contribution request for the outlet structure. Avoid B unless the Spring Appeal exceeds AUD 85,000.
`,
    },
    {
      key: 'doc-grant-report-draft',
      path: 'riverbend-year2-report-draft.md',
      title: 'Riverbend Year 2 progress report — working draft',
      authority: 'draft',
      projectKey: 'p-grant-report',
      day: -2,
      author: 'comms',
      body: `# Living Rivers Grant — Year 2 progress report (draft)

Grant RCT-LR-2024-017. Period 1 October 2025 to 30 September 2026. Working draft for review; not for submission.

## 1. Activities completed

- Primary weed control across 5.1 km of Mill Creek on Hollowfield Farm, Greystone Station and Millbrook Dairy.
- 15,850 local-provenance stems planted between April and July 2026, with volunteer and school planting days.
- Monthly monitoring at four core sites from August 2026, plus the January, April and July network runs.
- Stage 1 earthworks at Coalbank Lagoon completed in October 2026.
- 5,770 volunteer hours across the period.

## 2. Outcomes

Mill Creek now has 5.1 km of riparian zone under restoration, 60 per cent of the 8.5 km target. Spring survival checks are under way; the twelve-month survival figure will be reported in Year 3.

Early results show riparian plantings have reduced sediment loads entering Coalbank Lagoon by 40 per cent since 2024. This is a strong early sign that the programme is working from ridge to lagoon.

Dissolved oxygen at Mill Creek has recovered, with the October field visit recording 7.6 mg/L at KR-07.

## 3. Changes and risks

- Cattle access at Greystone Station has damaged about 600 m of planting; a fencing variation is being negotiated.
- Coalbank stage 2 is running over planned hours because of saturated clay.

## 4. Financial acquittal

To be inserted by the Grants Coordinator.

## Annex A — programme evidence

Planting records, plot layout and photo points attached.

## Annex B — water-quality evidence

[Awaiting October lab batch CL-2610.]
`,
    },
    {
      key: 'doc-impact-framework',
      path: 'evaluation/impact-framework.md',
      title: 'Impact framework and evidence grades',
      authority: 'approved_decision',
      day: -380,
      author: 'impact',
      body: `# Impact framework and evidence grades

Adopted by the board in October 2025. Applies to the annual impact report, funder reports and public communications.

## Outcome areas

1. Riparian condition: km under restoration, stems planted, twelve-month survival, canopy cover at photo points.
2. Water quality: dissolved oxygen, turbidity, nutrients and TSS at core sites, compared by season.
3. Wetland condition: native vegetation cover and inundation pattern at Coalbank Lagoon.
4. Connectivity: fish passage at Pellam's Crossing (from construction onward).
5. Community: volunteer hours, trained volunteers, schools, landholder agreements.

## Evidence grades

- Observed: measured directly, QA'd, with the sites, period and method stated.
- Estimated: calculated or extrapolated from observations, with the method and its main uncertainty stated.
- Hypothesis: a proposed explanation or expected effect that the data do not yet test.
- Conclusion: what the Observed and Estimated evidence supports, with its limits.

A Conclusion may only rest on Observed or Estimated evidence. A Hypothesis may be reported, labelled as such, but never as an outcome.

## Rules for causal claims

- Change at a site is compared with the same season in earlier years and, where possible, with a reference reach that was not treated.
- A change in concentration is not a change in load. Load claims need flow data.
- Riparian planting effects on temperature and oxygen are expected over five to ten years, not one season.
- Tier B volunteer data can support but not carry a claim.

## Review

The Impact Evaluation Specialist grades every figure in a funder report or the impact report before sign-off and returns any figure without a grade.
`,
    },
    {
      key: 'doc-theory-of-change',
      path: 'strategy/theory-of-change.md',
      title: 'Theory of change — Kestrel catchment',
      authority: 'approved_decision',
      day: -420,
      author: 'research',
      body: `# Theory of change — Kestrel catchment

## Long-term goal

A Kestrel River that supports native fish and wetland life from the upper tributaries to Coalbank Lagoon, cared for by the people who live along it.

## Pathways

1. Riparian restoration. Stock exclusion, weed control and local-provenance planting establish a shaded, stable bank. Expected: lower summer water temperature and more stable banks within five to ten years, which in turn support higher summer dissolved oxygen. Fine sediment from bank erosion should fall as banks stabilise.
2. Wetland rehabilitation. Restoring seasonal inundation at Coalbank Lagoon lets native sedgeland re-establish and traps sediment and nutrients before they reach the estuary.
3. Fish passage. Removing the barrier at Pellam's Crossing reconnects about 23 km of river for fish that need to move between habitats.
4. Community stewardship. Volunteers, schools and landholders who measure their own creek become long-term carers and advocates, and their observations help find problems early.
5. Evidence. Consistent monitoring tells us which interventions work and lets us change course.

## Key assumptions

- Landholders keep stock out of planted zones once fencing is installed.
- Monitoring is consistent enough over time to separate seasonal variation from real change.
- Riparian effects on water quality take years. Single-season changes are not evidence of programme effect.
- Sediment reaching Coalbank Lagoon comes partly from Mill Creek bank erosion. This is a hypothesis, not yet tested.

## What would change our mind

If planted reaches show no difference in summer temperature from reference reaches after eight years, we would revisit planting density and species mix before scaling.
`,
    },
    {
      key: 'doc-partnership-mou',
      path: 'partnership-mou-summary.md',
      title: 'Kestrel Catchment Partnership MoU — summary',
      authority: 'approved_decision',
      projectKey: 'p-council-partnership',
      day: -470,
      author: 'partners',
      body: `# Kestrel Catchment Partnership MoU — summary

A three-year memorandum of understanding between Tarrawin Shire Council (fictional), Upper Kestrel Landcare Group (fictional) and Watershed Futures Foundation, signed July 2025. Not legally binding except for the confidentiality and media clauses.

## Purpose

Coordinate restoration works, approvals and community effort in the Kestrel catchment so partners do not duplicate work or compete for the same landholders.

## Roles

- Council: co-funds agreed works through its environment levy, processes approvals promptly, and shares its catchment GIS layers.
- Landcare: organises volunteer planting and weed days, introduces landholders, and hosts two community field days a year.
- Foundation: designs works, runs monitoring and evaluation, manages grants it holds, and reports results to partners each quarter.

## Governance

- A partnership meeting each quarter, chaired in rotation.
- A shared annual workplan agreed by September.
- Each partner names one contact: the council Catchment Officer, the Landcare Chair and the Foundation's Partnerships Manager.

## Data

Monitoring data are shared with partners after QA under the Foundation's open data decision. Unreviewed data are not shared outside the partnership.

## Media

Joint announcements need the agreement of all three partners. Each partner may publish about its own work but should not speak for the others. Scientific claims follow the Foundation's style guide.

## Co-investment

New co-investment, such as the proposed Tallowood Creek works, is agreed project by project in writing and does not change this MoU.
`,
    },
    {
      key: 'doc-engagement-plan',
      path: 'community/engagement-plan-2026.md',
      title: 'Community engagement plan 2026–27',
      authority: 'approved_decision',
      projectKey: 'p-citizen-science',
      day: -150,
      author: 'partners',
      body: `# Community engagement plan 2026–27

## Aims

- Grow Streamwatch to 80 active volunteers by June 2027 (64 at the time of writing).
- Keep both partner schools sampling every term.
- Hold two landholder field days with Upper Kestrel Landcare.
- Report results back to every landholder who hosts a monitoring site.

## Sampling calendar

Under the board decision "Sample the monitoring network quarterly", volunteers join staff for four network sampling days a year (January, April, July and October) and sample their own Streamwatch points monthly. Volunteer rosters, school terms and training dates in this plan are built around those four days.

## Training

- Two spring and two autumn training sessions a year, each capped at 20 people.
- Safety induction is required before any field visit (see the volunteer safety procedure).
- Meter calibration refresher at every training session.

## Communication with volunteers

- Monthly Streamwatch email with results and upcoming dates.
- A results evening each autumn.
- Volunteer readings are always shown as indicative and alongside staff data where we have it.

## Landholders

- Quarterly results letter for site hosts, including Hollowfield Farm (KR-07).
- An offer to walk the site with staff once a year.

## Schools

- Kestrel Valley High: four Streamwatch points each term with the Year 10 science class.
- Tallowood Creek Primary: waterbug surveys and a winter planting day.

## Measures

Volunteer hours per quarter (target 1,500), active volunteers, school sessions and landholder contacts, reported quarterly to the partnership.
`,
    },
    {
      key: 'doc-style-guide',
      path: 'communications/style-guide.md',
      title: 'Communications style guide — accuracy rules',
      authority: 'approved_decision',
      day: -200,
      author: 'comms',
      body: `# Communications style guide — accuracy rules

Applies to newsletters, social posts, media releases, appeals, reports and partner content.

## Accuracy rules

1. Say what was measured, where and when. "Dissolved oxygen at KR-07 was 7.6 mg/L on 13 October" is acceptable. "Mill Creek has recovered" is not.
2. No claim that water quality has changed unless it is backed by QA'd data and has passed Research Director review. If staff and volunteer readings disagree, make no claim until the site is resampled.
3. Keep measurements, estimates and ideas apart. Use "we measured", "we estimate" and "we think" and do not mix them in one sentence.
4. A change in concentration is not a change in load. Do not write "less sediment is reaching the lagoon" without load data.
5. Attribute carefully. Do not credit planting for a change that weather or season could explain.
6. Round honestly: 15,850 stems is "nearly 16,000", not "over 16,000".
7. Volunteer data are "indicative readings by Streamwatch volunteers".
8. Never name a landholder without written consent. Hollowfield Farm and Millbrook Dairy have consented; Greystone Station has not.
9. Every figure in a funder or impact report carries its evidence grade from the impact framework.

## Voice

Warm, plain and specific. Short sentences. Explain units the first time (mg/L, NTU). Prefer "restore" to "save" and "we are learning" to "we have proven".

## Approval

Every outbound post, newsletter, release and funder submission goes through human approval in MCC. Posts with a science claim go to the Research Director first. Nothing is published automatically.

## Corrections

If we get something wrong, correct it in the same channel within two working days and say what changed.
`,
    },
    {
      key: 'doc-board-minutes-sep',
      path: 'governance/board-minutes-2026-09.md',
      title: 'Board minutes — 23 September 2026',
      authority: 'established_fact',
      day: -40,
      author: 'cos',
      body: `# Board minutes — 23 September 2026

Present: Board Chair, Treasurer, four directors, Executive Director. Apologies: one director. Quorum present.

## 1. Executive Director's report

Phase 2 planting finished in July with 15,850 stems along 5.1 km of Mill Creek. Coalbank stage 1 earthworks are nearly complete. The fish passage permit has been returned by council for a fish salvage plan.

## 2. Riverbend Year 2 report

The report is due 14 November. The Grants Coordinator is preparing it, with an independent evidence review before sign-off. The board noted that the October lab batch is needed for the water-quality annex and that the calendar has little room if the lab is slow.

Resolved: the Executive Director to tell the board immediately if an extension is needed.

## 3. Finance

The Treasurer reported unrestricted reserves of AUD 121,500, below the three-month policy. The Spring Appeal target of AUD 85,000 was confirmed. The board asked for a note on restricted-fund pressures for the October finance committee.

## 4. Coalbank stage 2

Stage 2 earthworks begin in October. The Research Director warned that ground conditions on the eastern bund are uncertain. The board asked to be told if hours or cost run more than 10 per cent over plan.

## 5. Strategy 2027–2030

The Executive Director proposed a December retreat with approval in February 2027. Agreed in principle.

## 6. Accuracy in communications

Directors noted the 2025 turbidity correction and reaffirmed that no water-quality claim is made without data and review.

## Actions

- Executive Director: extension decision on the Riverbend report by 6 November if needed.
- Executive Director: budget note to the finance committee in October.
- Research Director: report on Coalbank stage 2 ground conditions.
`,
    },
    {
      key: 'doc-risk-register',
      path: 'governance/risk-register.md',
      title: 'Risk register — November 2026',
      authority: 'approved_decision',
      day: -10,
      author: 'cos',
      body: `# Risk register — November 2026

Likelihood and impact rated low, medium or high. Reviewed monthly by the Executive Director.

## R1 — Year 2 Riverbend report cannot evidence its claims

Likelihood high, impact high. The lab batch for the water-quality annex is late. The draft contains outcome statements that are not yet checked against data. Mitigation: independent evidence review; decide on an extension by 6 November. Owner: Grants Coordinator.

## R2 — Contract lab turnaround

Likelihood medium, impact high. Single supplier with no backup lab. Mitigation: get a quote from a second lab; add five business days of buffer to reporting calendars. Owner: Research Director.

## R3 — Coalbank stage 2 overrun

Likelihood high, impact medium. The programme forecasts 632 field hours against 520 planned, and the earthworks line is forecast AUD 7,200 over. Mitigation: Riverbend variation request; council contribution to the outlet. Owner: Executive Director.

## R4 — Conflicting monitoring results at KR-07

Likelihood high, impact medium. Staff and volunteer October readings disagree. Mitigation: paired resample at dawn and midday; no public claim until QA. Owner: Data Analyst.

## R5 — Unrestricted reserves below policy

Likelihood high, impact high. Reserves cover 2.1 months against a three-month policy. Mitigation: Spring Appeal; no unrestricted cover for overspends without board approval. Owner: Executive Director.

## R6 — Volunteer safety in spring high flows

Likelihood medium, impact high. Mitigation: safety procedure; no wading above knee depth; cancel when flows exceed site triggers. Owner: Field Programme Manager.

## R7 — Fish passage permit delay

Likelihood medium, impact medium. Mitigation: fish salvage plan by 14 November. Owner: Research Director.

## R8 — Reputational harm from overclaiming

Likelihood medium, impact high. Mitigation: style guide accuracy rules; Research Director review; human approval for every outbound item. Owner: Communications Writer.

## R9 — Field team over-allocated in November

Likelihood high, impact medium. 51 field days are allocated against 44 available. Mitigation: re-sequence planting and guard replacement; use Landcare volunteers for watering. Owner: Field Programme Manager.
`,
    },
    {
      key: 'doc-volunteer-safety',
      path: 'operations/volunteer-field-safety.md',
      title: 'Volunteer field safety procedure',
      authority: 'approved_decision',
      day: -95,
      author: 'field',
      body: `# Volunteer field safety procedure

Applies to every Streamwatch volunteer, school group and planting day. Revised August 2026 for spring high flows.

## Before going out

- Complete the safety induction. It is valid for two years.
- Check the site trigger levels on the Streamwatch page. If flow is above the trigger, do not sample.
- Tell your buddy and the coordinator where you are going and when you expect to finish.
- Never sample alone. The minimum is two adults; school groups need one adult for every eight students.

## At the site

- Sample from the bank or the marked access point. No wading above knee depth, and no wading at all in high flow or murky water.
- Wear gloves when handling water and sediment. Wash hands before eating.
- Watch for snakes in long grass from September to April.
- Keep away from livestock and close every gate as you found it.
- Stop if there is thunder, rising water, or anything that feels unsafe. Data are never worth a risk.

## Equipment

- Carry the first aid kit, phone and site card.
- Meters are calibrated each week at the Foundation office; log the calibration date on the data sheet.

## Incidents

- Report any injury, near miss or livestock incident to the coordinator on the same day.
- The Field Programme Manager reviews every incident within five working days.

## Planting days

- Toolbox talk at the start: tools, lifting, sun protection and hydration.
- Spades and mattocks used with at least two metres of space between people.

## Children

School groups follow the school's own excursion rules as well as this procedure.
`,
    },
    {
      key: 'doc-data-management',
      path: 'science/data-management-plan.md',
      title: 'Data management plan',
      authority: 'approved_decision',
      day: -280,
      author: 'data',
      body: `# Data management plan

## Data held

- Sonde readings from staff sampling runs (Tier A).
- Lab results from Clearwater Analytical Laboratories (fictional), with certificates.
- Streamwatch volunteer readings (Tier B).
- Planting records, survival plots, vegetation cover plots and photo points.
- Continuous loggers at the four core sites (temperature and dissolved oxygen, 15-minute interval).

## Flow of data

1. Field sheets and sonde files are uploaded on the day of sampling.
2. The Data Analyst runs QA within five working days: range checks, calibration drift, timing window and duplicates.
3. Each value gets a status: raw, QA passed, flagged or rejected, with the reason.
4. QA-passed data are published to the open data portal each quarter.

## Flags

- Outside window: sampled outside 09:00–12:00 (staff) or any volunteer dawn reading.
- Drift: post-run calibration check beyond 0.3 mg/L.
- Calibration age: volunteer meter calibrated more than three days before the reading.
- Conflict: Tier A and Tier B readings at the same site within seven days that differ by more than 1.5 mg/L dissolved oxygen or 15 NTU turbidity.

A Conflict flag triggers a reconciliation note and, where needed, a resample. Neither reading is deleted.

## Storage and versions

Raw files are never edited. Corrections are made in a processed copy with a change log. Library records are human-readable files; derived tables can be rebuilt from them.

## Access

Monitoring data are open after QA. Landholder names and contact details, funder agreements and finance records are restricted.

## Retention

Monitoring data are kept permanently. Field sheets are scanned and kept for seven years.
`,
    },
    {
      key: 'doc-wetland-design',
      path: 'coalbank-design-and-progress.md',
      title: 'Coalbank Lagoon rehabilitation — design summary and stage 2 progress',
      authority: 'working_hypothesis',
      projectKey: 'p-coalbank-wetland',
      day: -20,
      author: 'research',
      body: `# Coalbank Lagoon rehabilitation — design summary and stage 2 progress

## Design

- Stage 1: lower the inlet sill by 0.4 m and cut a 180 m swale so moderate Kestrel floods reach the lagoon again. Complete.
- Stage 2: lower 260 m of the eastern bund by 0.6 m and install a low outlet weir so water drains slowly over about ten weeks after a flood.
- Revegetation: sedges and rushes on 3.2 ha of reshaped margins after stage 2.

## Observed

- Baseline native wetland vegetation cover was 18 per cent across 30 plots (survey in January 2026).
- Stage 1 was completed in 70 days. The swale held water for 19 days after the 3 August rain.
- Stage 2 ground: saturated grey clay from 0.3 m depth along the eastern bund. Machines stood idle on 11 of the first 20 working days.

## Estimated

- Programme field hours: 520 planned. Current forecast 632 hours, mainly from stage 2 supervision and the extended standby.
- Earthworks cost: AUD 54,000 planned, AUD 58,700 spent so far, forecast AUD 61,200.

## Hypothesis

- The design assumed a perched water table under the bund. Saturated clay this close to the surface suggests groundwater is higher than modelled, which would lengthen inundation.
- Longer inundation may favour the sedgeland target but could flood part of the neighbouring paddock in a wet year.

## Conclusion

Stage 2 can be finished with the current design, but at higher cost and hours than planned. Neighbouring landholders should be told about the possible larger inundation footprint before the outlet is set.
`,
    },
    {
      key: 'doc-fish-passage-assessment',
      path: 'pellams-crossing-barrier-assessment.md',
      title: "Pellam's Crossing barrier assessment",
      authority: 'established_fact',
      projectKey: 'p-fish-passage',
      day: -170,
      author: 'research',
      body: `# Pellam's Crossing barrier assessment

Assessment of the concrete weir at Pellam's Crossing on the lower-middle Kestrel, May 2026.

## Observed

- Weir height 1.4 m at low flow, with a vertical downstream face and no fishway.
- Plunge pool depth 0.9 m.
- The crest is overtopped at about 20 times median flow, which occurred on 6 days in the 2025 flow record held by council.
- Fish observations by the Kestrel River Anglers Club (fictional) and an Eastvale University (fictional) honours student: small-bodied native fish gathering below the weir in autumn on 4 of 6 visits and none recorded above it on those visits. These are incidental observations, not a structured survey.

## Estimated

- Length of river reconnected if the barrier is fixed: about 23 km up to the next natural barrier, measured from council GIS.
- Rock-ramp fishway at a 1:20 gradient: about 28 m long, cost estimate AUD 310,000 including salvage and revegetation.

## Hypothesis

- The weir is the main barrier to upstream movement for small-bodied native fish in the lower Kestrel.
- Fish gathering below the weir in autumn suggests a seasonal movement that the weir interrupts.

## Conclusion

The weir is impassable for small-bodied fish at most flows. A structured before-and-after fish survey above and below the weir is needed before the project reports any change in fish movement.
`,
    },
    {
      key: 'doc-ph1-final-report',
      path: 'programmes/riparian-phase1-final-report.md',
      title: 'Riparian Planting Phase 1 — final report',
      authority: 'published_research',
      day: -480,
      author: 'impact',
      body: `# Riparian Planting Phase 1 — final report

Upper Kestrel, 2023 to 2025. Funded by the Tarrawin Shire Council (fictional) environment levy and donors.

## Observed

- 18,400 local-provenance stems planted: 10,200 in 2024 and 8,200 in 2025.
- 6.2 km of riparian zone fenced, weeded and planted on three properties.
- Twelve-month survival across 40 plots: 83 per cent (range 61–97 per cent). The lowest plots were on a north-facing bank with no watering.
- 2,140 volunteer hours across 14 planting and weeding days.

## Estimated

- Canopy cover over the channel at the 12 photo points: about 8 per cent at two years, estimated from photographs.

## Hypothesis

- Watering in the first dry spell is the biggest single factor in survival on exposed banks.
- Shading from Phase 1 planting may lower summer water temperature at KR-04 within five to eight years.

## Conclusion

Phase 1 met its planting and survival targets. It is too early to see any effect on water temperature or dissolved oxygen at KR-04, and this report makes no such claim.

## Lessons for Phase 2

- Budget for a watering roster in the first summer.
- Get fencing agreements signed before planting, not after.
- Order local-provenance stock nine months ahead.
`,
    },
    {
      key: 'doc-intervention-comparison',
      path: 'evaluation/intervention-comparison-working-paper.md',
      title: 'Working paper — comparing intervention outcomes across sites',
      authority: 'working_hypothesis',
      day: -18,
      author: 'impact',
      body: `# Working paper — comparing intervention outcomes across sites

Draft for Strategy 2027–2030. Compares treated and reference reaches with like-for-like seasonal data.

## Sites compared

- KR-04 Upper Kestrel: Phase 1 planting, 2024–2025.
- KR-07 Mill Creek: Phase 2 planting, 2026.
- KR-05 Upper Kestrel: reference reach, fenced in 2019, not planted.
- KR-11 Tallowood Creek: reference reach, untreated.
- KR-09 Coalbank inlet: downstream of all treated reaches.

## Observed (summer, December to February, logger data)

- Mean daily maximum water temperature: KR-04 24.1 °C in 2025–26 against 24.6 °C in 2022–23. KR-05 24.3 °C against 24.5 °C.
- Mean dissolved oxygen at core sites over December to February: 5.7 mg/L in 2025–26, 5.6 mg/L in 2022–23.
- Twelve-month survival: Phase 1 83 per cent; Phase 2 not yet available.

## Estimated

- The KR-04 temperature difference (−0.5 °C) is within the year-to-year variation at the reference reaches (±0.6 °C).

## Hypothesis

- Fencing alone at KR-05 may give much of the bank-stability benefit at lower cost than planting.
- Planting effects on temperature should appear from about year five.

## Conclusion

There is no detectable effect of planting on summer temperature or dissolved oxygen yet. Survival and the area restored are the outcomes we can report with confidence. A fair cost comparison of fencing-only against fencing-plus-planting needs at least three more summers of data.
`,
    },
  ],

  events: [
    { day: -4000, title: 'Watershed Futures Foundation founded', detail: 'Founded by local scientists and landholders to restore the Kestrel River catchment.' },
    { day: -2200, title: 'Open monitoring data portal launched', detail: 'QA\'d monitoring data published under an open licence for the first time.', refs: ['d-open-data'] },
    { day: -1250, title: 'Riparian Phase 1 began', detail: 'Access agreements signed with three Upper Kestrel landholders.', refs: ['p-riparian-ph1'] },
    { day: -760, title: 'Riverbend Living Rivers Grant awarded', detail: 'AUD 480,000 over three years for Mill Creek, monitoring and Coalbank Lagoon.', refs: ['x-riverbend', 'doc-grant-agreement'] },
    { day: -480, title: 'Phase 1 final report published', detail: '18,400 stems along 6.2 km with 83 per cent twelve-month survival.', refs: ['doc-ph1-final-report'] },
    { day: -470, title: 'Kestrel Catchment Partnership MoU signed', detail: 'Three-way MoU with Tarrawin Shire Council and Upper Kestrel Landcare.', refs: ['doc-partnership-mou', 'd-council-mou'] },
    { day: -210, title: 'Phase 2 planting season opened', detail: 'First Mill Creek planting day with Hollowfield Farm and 46 volunteers.', refs: ['p-riparian-ph2', 'x-hollowfield-farm'] },
    { day: -170, title: "Pellam's Crossing barrier assessment completed", detail: 'Weir found impassable to small-bodied fish at most flows.', refs: ['doc-fish-passage-assessment'] },
    { day: -95, title: 'Phase 2 2026 planting finished', detail: '15,850 stems planted along 5.1 km of Mill Creek.', refs: ['t-ph2-planting-autumn'] },
    { day: -90, title: 'Monthly core-site sampling adopted', detail: 'Board replaced quarterly network sampling with monthly core-site sampling.', refs: ['d-sampling-monthly'] },
    { day: -75, title: 'Fish passage permit returned', detail: 'Council asked for a fish salvage plan before assessing the waterway works permit.', refs: ['t-fp-works-permit', 'x-tarrawin-council'] },
    { day: -40, title: 'September board meeting', detail: 'Board reviewed Year 2 reporting timeline, reserves and Coalbank stage 2.', refs: ['doc-board-minutes-sep'] },
    { day: -30, title: 'Coalbank stage 1 earthworks completed', detail: 'Inlet sill lowered and swale cut.', refs: ['t-wl-earthworks-stage1'] },
    { day: -20, title: 'October network run completed', detail: 'Field team sampled all twelve sites; KR-07 read 7.6 mg/L mid-morning after rain.', refs: ['doc-survey-kr07-a'] },
    { day: -15, title: 'Streamwatch KR-07 dawn readings logged', detail: 'Volunteers recorded 4.6 and 4.3 mg/L at dawn in the KR-07 pool.', refs: ['doc-survey-kr07-b'] },
    { day: -6, title: 'Coalbank overrun reported', detail: 'Programme forecast 632 field hours against 520 planned; earthworks forecast AUD 7,200 over.', refs: ['doc-wetland-design', 'd-wetland-extra-hours'] },
    { day: -3, title: 'Clearwater confirmed CL-2610 delay', detail: 'Lab instrument fault; October results now expected 11 November.', refs: ['x-clearwater-lab', 't-wq-lab-oct-batch'] },
    { day: -1, title: 'Courier asked about Mill Creek oxygen', detail: 'Environment reporter asked for comment after a volunteer social post about low oxygen.', refs: ['x-c-courier-reporter'] },
  ],

  stores: {
    skills: [
      { key: 'sk-grant-reporting', title: 'Funder progress reporting', description: 'Assemble a funder report against its template, map each claim to evidence and flag gaps.', version: '1.3.0', assignedTo: ['grants', 'cos'], compatibility: 'compatible' },
      { key: 'sk-wq-qaqc', title: 'Water-quality QA/QC', description: 'Run range, drift, timing-window and duplicate checks on sonde and lab data and raise Conflict flags.', version: '2.1.0', assignedTo: ['data', 'research'], compatibility: 'compatible' },
      { key: 'sk-evidence-grading', title: 'Evidence grading', description: 'Assign Observed, Estimated, Hypothesis or Conclusion to every figure using the impact framework.', version: '1.2.0', assignedTo: ['impact', 'research'], compatibility: 'compatible' },
      { key: 'sk-plain-science-writing', title: 'Plain-language science writing', description: 'Write accurate public copy that follows the style guide accuracy rules.', version: '1.4.0', assignedTo: ['comms'], compatibility: 'compatible' },
      { key: 'sk-field-scheduling', title: 'Field day scheduling', description: 'Sequence field team days against capacity, weather windows and permits.', version: '1.0.2', assignedTo: ['field'], compatibility: 'needs_review', note: 'Does not yet read the capacity store; over-allocation in November was found by hand.' },
      { key: 'sk-volunteer-safety', title: 'Volunteer safety briefing', description: 'Prepare site-specific safety briefings and trigger checks for volunteers.', version: '1.1.0', assignedTo: ['field'], compatibility: 'compatible' },
      { key: 'sk-budget-variance', title: 'Restricted budget variance', description: 'Explain variances by line and test them against funder movement limits.', version: '1.0.0', assignedTo: ['grants', 'cos'], compatibility: 'compatible' },
      { key: 'sk-partnership-assessment', title: 'Partnership opportunity assessment', description: 'Score opportunities on strategy fit, capacity, conflicts of interest and funding terms.', version: '0.9.0', assignedTo: ['partners'], compatibility: 'needs_review', note: 'Conflict-of-interest screen added after the quarry sponsorship decision; not yet reviewed.' },
      { key: 'sk-stakeholder-notes', title: 'Stakeholder meeting notes', description: 'Record decisions, actions and commitments from partner and landholder meetings.', version: '1.2.1', assignedTo: ['partners', 'grants'], compatibility: 'compatible' },
      { key: 'sk-legacy-impact-calc', title: 'Legacy impact calculator', description: 'Older spreadsheet-based indicator calculator from the 2022 framework.', version: '0.4.0', assignedTo: ['impact'], compatibility: 'incompatible', note: 'Uses the retired 2022 indicator set and mixes estimates with observations. Do not use.' },
    ],
    journal: [
      { key: 'j-kr07-handling', title: 'How to handle the conflicting KR-07 oxygen readings', day: -4, decidedBy: 'research', question: 'Field team and Streamwatch disagree on KR-07 oxygen for the same week. Which do we report?', chosen: 'Report neither as a finding; resample at dawn and midday with paired sondes.', alternatives: [{ option: 'Report the staff reading as Tier A', whyNot: 'It was a single mid-morning visit after rain; the dawn low is real for the pool.' }, { option: 'Report the volunteer reading as the worst case', whyNot: 'Meter calibration was five days old and the readings were outside the timing window.' }], rationale: 'The two readings measure different times of day and different habitats. Both may be correct.', openQuestions: ['Is the pool habitat representative of the reach?', 'Should KR-07 get a continuous logger in the pool?'], status: 'decided', related: ['doc-survey-kr07-a', 'doc-survey-kr07-b', 'd-kr07-resample'], followUps: ['t-wq-kr07-reconcile', 't-wq-kr07-resample'] },
      { key: 'j-lab-delay', title: 'Response to the late October lab batch', day: -3, decidedBy: 'cos', question: 'Do we wait for CL-2610 or report without it?', chosen: 'Pending: decide by 6 November between an extension and a provisional annex.', alternatives: [{ option: 'Submit on time without Annex B', whyNot: 'The template requires Annex B; the Trust may reject the report.' }], rationale: 'The extension window closes five business days before the due date.', openQuestions: ['Will the Trust accept a provisional annex?', 'Can Clearwater give a firm date?'], status: 'pending', related: ['t-wq-lab-oct-batch', 't-gr-evidence-annex', 'd-grant-report-approach'], followUps: ['t-gr-evidence-review'] },
      { key: 'j-wetland-hours', title: 'Coalbank stage 2 extra hours', day: -6, decidedBy: 'cos', question: 'Approve 112 extra field hours for stage 2?', chosen: 'Pending a funding source for the earthworks overspend.', alternatives: [{ option: 'Pause stage 2 until autumn', whyNot: 'Leaves an open bund through the summer storm season.' }, { option: 'Charge the overspend to other Riverbend lines', whyNot: 'More than the 10 per cent movement allowed without approval.' }], rationale: 'The board asked to be told about overruns above 10 per cent.', openQuestions: ['Will council fund the outlet structure?'], status: 'pending', related: ['p-coalbank-wetland', 'd-wetland-extra-hours', 'doc-wetland-design'] },
      { key: 'j-sampling-monthly', title: 'Move core sites to monthly sampling', day: -90, decidedBy: 'research', question: 'Is quarterly sampling enough for Riverbend and Coalbank?', chosen: 'Monthly at four core sites, quarterly for the full network.', alternatives: [{ option: 'Monthly at all twelve sites', whyNot: 'Triples lab cost and field days.' }], rationale: 'Core sites carry the funder indicators and the wetland effects.', openQuestions: ['Have volunteer rosters been updated?'], status: 'decided', related: ['d-sampling-monthly', 'd-sampling-quarterly', 'doc-monitoring-protocol'] },
      { key: 'j-quarry-decline', title: 'Decline quarry volunteering sponsorship', day: -55, decidedBy: 'cos', question: 'Accept AUD 20,000 and staff volunteering from an upstream quarry?', chosen: 'Decline.', alternatives: [{ option: 'Accept with a disclosure statement', whyNot: 'We monitor the operator\'s open compliance matter; independence matters more than the money.' }], rationale: 'Credibility of the monitoring network depends on independence.', openQuestions: [], status: 'decided', related: ['d-quarry-sponsorship'] },
      { key: 'j-drone-decline', title: 'Defer drone mapping of Coalbank', day: -60, decidedBy: 'research', question: 'Commission drone mapping this season?', chosen: 'Defer; continue ground plots.', alternatives: [{ option: 'Fund from unrestricted', whyNot: 'Reserves below policy.' }], rationale: 'Ground plots answer the funder indicator; mapping is a nice-to-have.', openQuestions: ['Could Blue Wren fund it?'], status: 'decided', related: ['d-drone-survey', 'p-coalbank-wetland'] },
      { key: 'j-fish-ramp', title: 'Rock ramp or vertical-slot fishway', day: -120, decidedBy: 'research', question: 'Which fishway design?', chosen: 'Full-width rock ramp at 1:20.', alternatives: [{ option: 'Vertical-slot fishway', whyNot: 'About twice the cost and harder to maintain.' }], rationale: 'Cheaper, robust and suits small-bodied fish.', openQuestions: ['Will council co-fund 40 per cent in writing?'], status: 'decided', related: ['d-fish-rock-ramp', 'p-fish-passage'] },
      { key: 'j-appeal-target', title: 'Spring Appeal target', day: -70, decidedBy: 'cos', question: 'What target for the Spring Appeal?', chosen: 'AUD 85,000.', alternatives: [{ option: 'AUD 100,000', whyNot: 'Above any previous appeal by 40 per cent.' }], rationale: 'Last spring raised AUD 71,300 and the donor base grew 9 per cent.', openQuestions: [], status: 'decided', related: ['d-appeal-target', 'cmp-annual-appeal'] },
      { key: 'j-grant-claim-review', title: 'Sediment claim in the Year 2 draft', day: -1, decidedBy: 'impact', question: 'Can the draft keep its sediment reduction statement?', chosen: 'Pending independent review.', alternatives: [{ option: 'Keep it and cite KR-09 concentrations', whyNot: 'Concentrations are not loads and KR-09 is not gauged.' }], rationale: 'The framework allows no load claim without flow data.', openQuestions: ['Does any dataset support a sediment statement at all?'], status: 'pending', related: ['doc-grant-report-draft', 'doc-lab-summary', 'doc-impact-framework'], followUps: ['t-gr-evidence-review'] },
    ],
    assumptions: [
      { key: 'a-do-temperature', statement: 'Most variation in dissolved oxygen at core sites is explained by season and water temperature.', owner: 'research', day: -330, confidence: 'high', status: 'supported', evidenceFor: ['Eight years of logger data show winter highs and summer lows at all four core sites.', 'Mean core-site DO ranged from 5.4 mg/L in February to 8.4 mg/L in July 2026.'], evidenceAgainst: ['KR-07 shows dawn lows in spring that temperature alone does not explain.'], related: ['d-as-do-seasonal', 'p-wq-network'] },
      { key: 'a-lab-turnaround', statement: 'The contract lab returns results within ten business days.', owner: 'research', day: -400, confidence: 'medium', status: 'contradicted', evidenceFor: ['Batches CL-2607 to CL-2609B met the turnaround.'], evidenceAgainst: ['CL-2610 due 29 October; now expected 11 November after an instrument fault.'], related: ['d-as-lab-turnaround', 't-wq-lab-oct-batch', 'x-clearwater-lab'] },
      { key: 'a-volunteer-comparable', statement: 'Volunteer DO readings are within 1 mg/L of staff readings at the same site and week.', owner: 'data', day: -360, confidence: 'medium', status: 'contradicted', evidenceFor: ['2025 side-by-side checks at KR-04 agreed within 0.6 mg/L.'], evidenceAgainst: ['October 2026 KR-07: staff 7.6 mg/L at 10:40, volunteers 4.3–4.6 mg/L at dawn.', 'Volunteer sampling point and time differ from staff.'], related: ['d-volunteer-data-tier', 'doc-survey-kr07-a', 'doc-survey-kr07-b'] },
      { key: 'a-sediment-reduction', statement: 'Riparian planting on Mill Creek will reduce fine sediment reaching Coalbank Lagoon within five years.', owner: 'impact', day: -380, confidence: 'low', status: 'open', evidenceFor: ['Bank erosion is visible on unplanted Mill Creek reaches.'], evidenceAgainst: ['KR-09 is not flow-gauged, so loads cannot be calculated.', 'Tallowood Creek also delivers sediment to the inlet.'], related: ['d-as-sediment-riparian', 'doc-lab-summary', 'doc-theory-of-change'] },
      { key: 'a-survival-80', statement: 'Phase 2 stems will reach 80 per cent survival at twelve months.', owner: 'field', day: -200, confidence: 'medium', status: 'open', evidenceFor: ['Phase 1 reached 83 per cent.', 'Dry-spell watering roster ran in August.'], evidenceAgainst: ['Cattle damage on 600 m at Greystone Station.'], related: ['d-as-survival-80', 't-ph2-survival-check-spring'] },
      { key: 'a-wetland-groundwater', statement: 'A perched water table sits under the Coalbank eastern bund.', owner: 'research', day: -150, confidence: 'medium', status: 'contradicted', evidenceFor: ['Baseline bores in the west of the site.'], evidenceAgainst: ['Saturated clay from 0.3 m depth along the eastern bund during stage 2.'], related: ['doc-wetland-design', 'p-coalbank-wetland'] },
      { key: 'a-council-cofund', statement: 'Council will co-fund 40 per cent of the fishway.', owner: 'partners', day: -80, confidence: 'medium', status: 'supported', evidenceFor: ['Agreed in principle at the September partnership meeting.'], evidenceAgainst: ['No signed funding agreement yet.'], related: ['d-as-council-cofund', 't-fp-council-co-funding'] },
      { key: 'a-fish-autumn-movement', statement: 'Small-bodied native fish move upstream past Pellam\'s Crossing mainly in autumn.', owner: 'research', day: -170, confidence: 'low', status: 'open', evidenceFor: ['Fish gathering below the weir on 4 of 6 autumn visits.'], evidenceAgainst: ['Incidental observations only; no structured survey.'], related: ['doc-fish-passage-assessment', 't-fp-baseline-fish-survey'] },
      { key: 'a-appeal-donors', statement: 'The donor base will give at least as much per donor as last spring.', owner: 'grants', day: -70, confidence: 'medium', status: 'supported', evidenceFor: ['Average gift in the first three weeks AUD 96 against AUD 91 last spring.'], evidenceAgainst: [], related: ['cmp-annual-appeal', 'd-appeal-target'] },
      { key: 'a-volunteer-retention', statement: 'Sixty per cent of trained volunteers sample at least twice a year.', owner: 'partners', day: -60, confidence: 'medium', status: 'open', evidenceFor: ['52 per cent in FY26 with no follow-up emails.'], evidenceAgainst: [], related: ['d-as-volunteer-retention', 'p-citizen-science'] },
    ],
    opportunities: [
      { key: 'o-tallowood-coinvest', title: 'Tallowood Creek co-investment with council', summary: 'Council has offered to co-fund stock exclusion and planting on 3 km of Tallowood Creek if the Foundation designs and monitors it.', day: -12, owner: 'partners', status: 'evaluating', evidence: ['Council Catchment Officer raised it at the September meeting.', 'Tallowood Creek KR-11 has the highest TSS outside the lagoon inlet.'], value: 'high', effort: 'medium', related: ['p-council-partnership', 't-cp-coinvest-proposal', 'x-tarrawin-council'] },
      { key: 'o-bluewren-wetlands', title: 'Blue Wren wetlands round', summary: 'Up to AUD 150,000 for wetland rehabilitation and monitoring; closes February 2027.', day: -20, owner: 'grants', status: 'candidate', evidence: ['Expression of interest invited by the Blue Wren grants manager.'], value: 'high', effort: 'medium', related: ['x-bluewren-foundation', 'x-c-bluewren', 'p-coalbank-wetland'] },
      { key: 'o-waterways-fund', title: 'Kestrel Valley Waterways Fund fish passage round', summary: 'Regional round for fish passage works; expressions of interest open January 2027.', day: -9, owner: 'grants', status: 'candidate', evidence: ['Round announced in the Community Grants Bulletin (fixture).'], value: 'high', effort: 'high', related: ['x-waterways-fund', 'p-fish-passage'] },
      { key: 'o-eastvale-honours', title: 'Eastvale honours project on diel oxygen at KR-07', summary: 'A co-supervised honours student would log dissolved oxygen continuously in the KR-07 pool and riffle for a year.', day: -5, owner: 'research', status: 'evaluating', evidence: ['Offer from the Eastvale freshwater ecologist.', 'Would directly resolve the KR-07 staff and volunteer disagreement.'], value: 'medium', effort: 'low', related: ['x-eastvale-uni', 'x-c-uni-lecturer', 't-wq-kr07-resample'] },
      { key: 'o-school-curriculum', title: 'Streamwatch unit for the Year 10 science curriculum', summary: 'Package the Kestrel Valley High programme as a teaching unit for other regional schools.', day: -30, owner: 'partners', status: 'promoted', evidence: ['Teacher feedback and two terms of student data.'], value: 'medium', effort: 'medium', related: ['x-kestrel-high', 'p-citizen-science'] },
      { key: 'o-quarry-sponsorship', title: 'Quarry operator volunteering sponsorship', summary: 'AUD 20,000 and staff volunteering days from an upstream quarry operator.', day: -60, owner: 'partners', status: 'dismissed', dismissedReason: 'Conflict of interest: the operator has an open sediment compliance matter on Tallowood Creek that our network monitors.', evidence: ['Offer letter.'], value: 'medium', effort: 'low', related: ['d-quarry-sponsorship'] },
      { key: 'o-drone-mapping', title: 'Drone mapping of Coalbank Lagoon', summary: 'Two flights to map vegetation and inundation extent.', day: -62, owner: 'research', status: 'dismissed', dismissedReason: 'AUD 14,500 cannot come from restricted funds and reserves are below policy; revisit with Blue Wren funding.', evidence: ['Contractor quote.'], value: 'low', effort: 'low', related: ['d-drone-survey', 'p-coalbank-wetland'] },
    ],
    budget: {
      currency: 'AUD',
      lines: [
        { key: 'b-field-staff', title: 'Field staff — Mill Creek (Riverbend restricted)', period: 'FY27 H1', category: 'Restricted — Riverbend', planned: 96000, actual: 47200, forecast: 95800, projectKey: 'p-riparian-ph2', owner: 'field' },
        { key: 'b-seedlings', title: 'Seedlings, guards and fencing (Riverbend restricted)', period: 'FY27 H1', category: 'Restricted — Riverbend', planned: 62000, actual: 41300, forecast: 61500, projectKey: 'p-riparian-ph2', owner: 'field' },
        { key: 'b-wq-equipment', title: 'Sondes, loggers and calibration', period: 'FY27 H1', category: 'Restricted — Riverbend', planned: 18500, actual: 12900, forecast: 18200, projectKey: 'p-wq-network', owner: 'data' },
        { key: 'b-lab-analysis', title: 'Contract lab analysis (TN, TP, TSS)', period: 'FY27 H1', category: 'Restricted — Riverbend', planned: 28000, actual: 16400, forecast: 27600, projectKey: 'p-wq-network', owner: 'research' },
        { key: 'b-wetland-earthworks', title: 'Coalbank Lagoon earthworks', period: 'FY27 H1', category: 'Restricted — Riverbend', planned: 54000, actual: 58700, forecast: 61200, projectKey: 'p-coalbank-wetland', owner: 'research' },
        { key: 'b-fish-passage-design', title: "Pellam's Crossing design and approvals", period: 'FY27 H1', category: 'Restricted — council co-funding', planned: 35000, actual: 9800, forecast: 31000, projectKey: 'p-fish-passage', owner: 'research' },
        { key: 'b-citizen-kits', title: 'Streamwatch kits and training', period: 'FY27 H1', category: 'Restricted — council co-funding', planned: 7500, actual: 5100, forecast: 7400, projectKey: 'p-citizen-science', owner: 'field' },
        { key: 'b-volunteer-safety', title: 'Volunteer PPE and first aid', period: 'FY27 H1', category: 'Unrestricted', planned: 3600, actual: 2900, forecast: 3500, projectKey: 'p-citizen-science', owner: 'field' },
        { key: 'b-research-staff', title: 'Research and data staff', period: 'FY27 H1', category: 'Unrestricted', planned: 88000, actual: 43900, forecast: 88000, owner: 'research' },
        { key: 'b-comms', title: 'Communications and design', period: 'FY27 H1', category: 'Unrestricted', planned: 14000, actual: 6200, forecast: 13800, owner: 'comms' },
        { key: 'b-impact-report', title: 'Impact report design and print', period: 'FY27 H1', category: 'Unrestricted', planned: 4800, actual: 0, forecast: 4600, projectKey: 'p-impact-report', owner: 'comms' },
        { key: 'b-appeal', title: 'Spring Appeal costs', period: 'FY27 H1', category: 'Unrestricted', planned: 9000, actual: 2100, forecast: 8800, owner: 'grants' },
        { key: 'b-core-operations', title: 'Core operations (rent, insurance, systems)', period: 'FY27 H1', category: 'Unrestricted', planned: 72000, actual: 36400, forecast: 71500, owner: 'cos' },
      ],
      capacity: [
        { key: 'cap-field-days', resource: 'Field team days', unit: 'days', period: 'November 2026', available: 44, allocated: 51 },
        { key: 'cap-lab-slots', resource: 'Contract lab sample slots', unit: 'samples', period: 'November 2026', available: 60, allocated: 48, projectKey: 'p-wq-network' },
        { key: 'cap-volunteer-hours', resource: 'Streamwatch volunteer hours', unit: 'hours', period: 'FY27 Q2', available: 1600, allocated: 1240, projectKey: 'p-citizen-science' },
        { key: 'cap-sonde-days', resource: 'Multiparameter sonde days', unit: 'days', period: 'November 2026', available: 40, allocated: 34, projectKey: 'p-wq-network' },
        { key: 'cap-vehicle-days', resource: '4WD vehicle days', unit: 'days', period: 'November 2026', available: 40, allocated: 38 },
        { key: 'cap-data-hours', resource: 'Data Analyst hours', unit: 'hours', period: 'November 2026', available: 120, allocated: 104 },
        { key: 'cap-comms-hours', resource: 'Communications Writer hours', unit: 'hours', period: 'November 2026', available: 80, allocated: 62 },
      ],
    },
    approvals: [
      { key: 'ap-newsletter-sep', title: 'Streamwatch September newsletter', channel: 'newsletter', body: 'Spring training dates, October sampling window and a thank-you for 1,420 volunteer hours last quarter.', day: -50, requestedBy: 'comms', state: 'completed', decisionNote: 'Approved and sent from the newsletter tool by staff.' },
      { key: 'ap-linkedin-recruit', title: 'LinkedIn: Streamwatch volunteers wanted', channel: 'linkedin', body: 'Join Streamwatch: two hours a month measuring your local creek. Training provided.', day: -38, requestedBy: 'comms', state: 'completed', campaignKey: 'cmp-streamwatch-recruit' },
      { key: 'ap-mastodon-planting', title: 'Mastodon: Phase 2 planting season wrap', channel: 'mastodon', body: 'Nearly 16,000 local native stems planted along Mill Creek this season, thanks to landholders and volunteers.', day: -92, requestedBy: 'comms', state: 'completed' },
      { key: 'ap-mastodon-kr07', title: 'Mastodon: Mill Creek oxygen recovered', channel: 'mastodon', body: 'Good news from Mill Creek: oxygen levels at KR-07 have fully recovered after this year\'s planting!', day: -14, requestedBy: 'comms', state: 'rejected', decisionNote: 'Rejected for accuracy. Staff and Streamwatch readings for the same week disagree (7.6 mg/L mid-morning against 4.3–4.6 mg/L at dawn). The planting is too young to have this effect. Style guide rules 2 and 5.' },
      { key: 'ap-linkedin-appeal', title: 'LinkedIn: Spring Appeal launch', channel: 'linkedin', body: 'Our Spring Appeal, Room for the River, is open. Help us finish Coalbank Lagoon and keep monitoring Mill Creek.', day: -20, requestedBy: 'comms', state: 'approved', campaignKey: 'cmp-annual-appeal' },
      { key: 'ap-media-wetland', title: 'Media release: Coalbank Lagoon stage 1 complete', channel: 'media_release', body: 'Draft release announcing stage 1 and stating that sediment reaching the lagoon has fallen by 40 per cent.', day: -8, requestedBy: 'comms', state: 'revision_requested', decisionNote: 'Remove the 40 per cent sediment statement: there are no load data for KR-09. Describe what was built and what we will measure.' },
      { key: 'ap-council-q1-report', title: 'Council quarterly report Q1 FY27', channel: 'funder_report_submission', body: 'Quarterly partnership progress report to Tarrawin Shire Council.', day: -28, requestedBy: 'grants', state: 'completed', decisionNote: 'Approved by the Executive Director; submitted by staff.' },
      { key: 'ap-riverbend-y2', title: 'Riverbend Year 2 report submission', channel: 'funder_report_submission', body: 'Submission of the Year 2 progress report and acquittal through the Riverbend portal.', day: -1, requestedBy: 'grants', state: 'pending_approval', decisionNote: 'Not ready: evidence annex and independent review outstanding.' },
      { key: 'ap-newsletter-nov', title: 'Streamwatch November newsletter', channel: 'newsletter', body: 'November sampling day on Saturday 14 November, meter calibration checks, and a note that the October KR-07 readings are being checked.', day: -1, requestedBy: 'comms', state: 'pending_approval' },
      { key: 'ap-linkedin-impact-teaser', title: 'LinkedIn: impact report coming in December', channel: 'linkedin', body: 'Our 2025–26 impact report lands in December: what we measured, what we estimate and what we are still learning.', day: 0, requestedBy: 'comms', state: 'pending_approval', campaignKey: 'cmp-impact-launch' },
      { key: 'ap-media-ph1', title: 'Media release: Phase 1 final report', channel: 'media_release', body: 'Phase 1 planted 18,400 stems along 6.2 km with 83 per cent survival.', day: -478, requestedBy: 'comms', state: 'completed' },
    ],
    news: {
      feeds: [
        { key: 'nf-policy', title: 'Catchment Policy Watch (fixture)', category: 'policy', url: 'https://policy-watch.example.org/feed.xml' },
        { key: 'nf-funding', title: 'Community Grants Bulletin (fixture)', category: 'funding', url: 'https://grants-bulletin.example.org/feed.xml' },
        { key: 'nf-science', title: 'Restoration Science Digest (fixture)', category: 'science', url: 'https://restoration-digest.example.org/feed.xml' },
        { key: 'nf-regional', title: 'Kestrel Valley Courier (fixture)', category: 'regional', url: 'https://kestrel-courier.example.org/feed.xml' },
        { key: 'nf-citsci', title: 'Citizen Science Network Notes (fixture)', category: 'citizen_science', url: 'https://citsci-notes.example.org/feed.xml' },
      ],
      items: [
        { key: 'n-waterways-round', feedKey: 'nf-funding', title: 'Kestrel Valley Waterways Fund (fictional) to open fish passage round in January', summary: 'Fictional regional fund announces an expression-of-interest round for barrier removal and fishways.', day: -9, category: 'funding', relevance: 0.92, saved: true, opportunityKey: 'o-waterways-fund' },
        { key: 'n-bluewren-round', feedKey: 'nf-funding', title: 'Blue Wren Environment Foundation (fictional) wetlands round closes in February', summary: 'Up to AUD 150,000 per project for wetland rehabilitation with monitoring.', day: -20, category: 'funding', relevance: 0.88, saved: true, opportunityKey: 'o-bluewren-wetlands' },
        { key: 'n-small-grants', feedKey: 'nf-funding', title: 'Fictional community foundation offers small equipment grants', summary: 'Grants of up to AUD 5,000 for community science equipment.', day: -33, category: 'funding', relevance: 0.55 },
        { key: 'n-riverbend-priorities', feedKey: 'nf-funding', title: 'Riverbend Community Trust (fictional) publishes reporting guidance update', summary: 'Fictional trust reminds grantees that outcome claims need data and clearly labelled estimates.', day: -26, category: 'funding', relevance: 0.81 },
        { key: 'n-council-levy', feedKey: 'nf-policy', title: 'Tarrawin Shire Council (fictional) environment levy budget adopted', summary: 'Fictional council keeps its catchment works allocation and adds a Tallowood Creek line.', day: -18, category: 'policy', relevance: 0.86, opportunityKey: 'o-tallowood-coinvest' },
        { key: 'n-stock-exclusion-policy', feedKey: 'nf-policy', title: 'Draft regional guidance on stock exclusion from waterways (fixture)', summary: 'Fictional consultation on voluntary stock exclusion incentives for grazing properties.', day: -40, category: 'policy', relevance: 0.7 },
        { key: 'n-waterway-permits', feedKey: 'nf-policy', title: 'Fictional permit backlog slows waterway works approvals', summary: 'Regional approvals office reports longer assessment times for in-stream works.', day: -60, category: 'policy', relevance: 0.66 },
        { key: 'n-data-standards', feedKey: 'nf-policy', title: 'Fixture: proposed open-data standard for community water monitoring', summary: 'Fictional working group proposes common tiers and flags for volunteer data.', day: -12, category: 'policy', relevance: 0.74 },
        { key: 'n-diel-oxygen', feedKey: 'nf-science', title: 'Why one oxygen reading is not enough: diel cycles in small streams (fixture)', summary: 'Fictional review shows dawn and midday dissolved oxygen can differ by several mg/L in slow pools.', day: -7, category: 'science', relevance: 0.95, saved: true, opportunityKey: 'o-eastvale-honours' },
        { key: 'n-riparian-temperature', feedKey: 'nf-science', title: 'Riparian shade and stream temperature: a long wait (fixture)', summary: 'Fictional synthesis finds measurable cooling typically appears five to ten years after planting.', day: -45, category: 'science', relevance: 0.83 },
        { key: 'n-loads-vs-concentration', feedKey: 'nf-science', title: 'Loads are not concentrations: common errors in sediment reporting (fixture)', summary: 'Fictional methods note on why sediment load claims need paired flow data.', day: -15, category: 'science', relevance: 0.9, saved: true },
        { key: 'n-rock-ramp', feedKey: 'nf-science', title: 'Rock-ramp fishways for small-bodied fish: design notes (fixture)', summary: 'Fictional practitioner guide on gradients and resting pools.', day: -110, category: 'science', relevance: 0.72 },
        { key: 'n-wetland-groundwater', feedKey: 'nf-science', title: 'Groundwater surprises in floodplain wetland earthworks (fixture)', summary: 'Fictional case notes on shallow water tables lengthening inundation after bund works.', day: -11, category: 'science', relevance: 0.78 },
        { key: 'n-local-provenance', feedKey: 'nf-science', title: 'Local-provenance stock and survival: what fictional trials show (fixture)', summary: 'Fictional trial summary on survival of locally sourced tubestock.', day: -150, category: 'science', relevance: 0.6 },
        { key: 'n-courier-planting', feedKey: 'nf-regional', title: 'Volunteers plant along Mill Creek (fixture)', summary: 'Fictional regional paper covers the final Phase 2 planting day.', day: -94, category: 'regional', relevance: 0.64 },
        { key: 'n-courier-oxygen', feedKey: 'nf-regional', title: 'Residents ask about Mill Creek water after volunteer post (fixture)', summary: 'Fictional story notes a volunteer social post about low oxygen at a Mill Creek site.', day: -1, category: 'regional', relevance: 0.89, saved: true },
        { key: 'n-courier-quarry', feedKey: 'nf-regional', title: 'Upstream quarry compliance matter still open (fixture)', summary: 'Fictional report on a sediment compliance matter at a quarry on Tallowood Creek.', day: -50, category: 'regional', relevance: 0.58 },
        { key: 'n-citsci-retention', feedKey: 'nf-citsci', title: 'Keeping volunteers: follow-up emails double repeat sampling (fixture)', summary: 'Fictional network survey on volunteer retention.', day: -36, category: 'citizen_science', relevance: 0.71 },
        { key: 'n-citsci-calibration', feedKey: 'nf-citsci', title: 'Meter calibration age and volunteer DO accuracy (fixture)', summary: 'Fictional study finds optical DO meters drift after several days without calibration.', day: -10, category: 'citizen_science', relevance: 0.87 },
        { key: 'n-citsci-schools', feedKey: 'nf-citsci', title: 'School stream programmes that last (fixture)', summary: 'Fictional notes on embedding sampling into science curricula.', day: -28, category: 'citizen_science', relevance: 0.62, opportunityKey: 'o-school-curriculum' },
      ],
      digests: [
        { key: 'dg-oct-week3', day: -14, title: 'Funding and policy digest — mid October', summary: 'Council levy adopted with a Tallowood line; Blue Wren wetlands round open; reporting guidance from Riverbend.', itemKeys: ['n-bluewren-round', 'n-council-levy', 'n-riverbend-priorities'] },
        { key: 'dg-oct-week4', day: -7, title: 'Science digest — late October', summary: 'Diel oxygen cycles, loads versus concentrations, groundwater in wetland works and volunteer meter calibration — all directly relevant to KR-07, Coalbank and the Year 2 report.', itemKeys: ['n-diel-oxygen', 'n-loads-vs-concentration', 'n-wetland-groundwater', 'n-citsci-calibration'] },
        { key: 'dg-nov-week1', day: 0, title: 'Weekly digest — early November', summary: 'Waterways Fund round coming; open-data standard proposal; local press interest in Mill Creek oxygen.', itemKeys: ['n-waterways-round', 'n-data-standards', 'n-courier-oxygen'] },
      ],
    },
    campaigns: [
      {
        key: 'cmp-streamwatch-recruit',
        title: 'Streamwatch spring recruitment',
        status: 'completed',
        objective: 'Recruit 30 new Streamwatch volunteers for the spring training sessions.',
        audience: 'Residents of the Kestrel valley, students and retirees interested in their local creek.',
        brief: 'Invite people to measure their own creek. Be clear about time, training and safety. Make no water-quality claims.',
        startDay: -70,
        endDay: -45,
        owner: 'comms',
        projectKey: 'p-citizen-science',
        channels: ['mastodon', 'linkedin', 'newsletter', 'instagram'],
        posts: [
          { key: 'cp-sr-1', channel: 'newsletter', title: 'Join Streamwatch this spring', body: 'Two hours a month, a creek near you, and full training. Spring sessions on 3 and 17 September.', day: -68, state: 'published_fixture', results: { impressions: 2140, clicks: 312, engagements: 96 } },
          { key: 'cp-sr-2', channel: 'mastodon', title: 'Measure your creek', body: 'What is the oxygen level in your creek this morning? Streamwatch volunteers find out every month. Training in September.', day: -60, state: 'published_fixture', results: { impressions: 3870, clicks: 188, engagements: 142 } },
          { key: 'cp-sr-3', channel: 'linkedin', title: 'Volunteers wanted', body: 'Join Streamwatch: two hours a month measuring your local creek. Training provided.', day: -38, state: 'published_fixture', results: { impressions: 5210, clicks: 264, engagements: 119 } },
          { key: 'cp-sr-4', channel: 'instagram', title: 'A morning on Mill Creek', body: 'Photo set from a training session: meters, waterbugs and a lot of mud.', day: -50, state: 'published_fixture', results: { impressions: 6480, clicks: 141, engagements: 402 } },
        ],
        outcome: '31 people trained across two sessions; 24 had sampled at least once by the end of October.',
      },
      {
        key: 'cmp-annual-appeal',
        title: 'Spring Appeal 2026 — Room for the River',
        status: 'active',
        objective: 'Raise AUD 85,000 in unrestricted donations to rebuild reserves and finish Coalbank Lagoon.',
        audience: 'Existing donors, volunteers, landholders and newsletter subscribers.',
        brief: 'Tell the Coalbank story honestly: what we built, what we hope it will do and how we will measure it. No sediment or oxygen outcome claims.',
        startDay: -20,
        endDay: 40,
        owner: 'comms',
        projectKey: 'p-coalbank-wetland',
        channels: ['newsletter', 'linkedin', 'mastodon', 'website'],
        posts: [
          { key: 'cp-aa-1', channel: 'newsletter', title: 'Room for the River', body: 'This spring we are giving the Kestrel room to spread into Coalbank Lagoon again. Here is what we built and what we will measure.', day: -20, state: 'published_fixture', results: { impressions: 4320, clicks: 588, engagements: 211 } },
          { key: 'cp-aa-2', channel: 'linkedin', title: 'Spring Appeal launch', body: 'Our Spring Appeal, Room for the River, is open. Help us finish Coalbank Lagoon and keep monitoring Mill Creek.', day: -19, state: 'published_fixture', results: { impressions: 7150, clicks: 402, engagements: 176 } },
          { key: 'cp-aa-3', channel: 'website', title: 'Appeal page', body: 'Donation page with the stage 1 photo series and a plain explanation of how we will measure the wetland.', day: -20, state: 'published_fixture', results: { impressions: 9840, clicks: 1210, engagements: 655 } },
          { key: 'cp-aa-4', channel: 'mastodon', title: 'Halfway update', body: 'Draft halfway update for the appeal, waiting on the running total.', day: 15, state: 'draft' },
        ],
        outcome: 'AUD 38,600 raised in the first three weeks from 402 gifts.',
      },
      {
        key: 'cmp-impact-launch',
        title: 'Impact Report 2025–26 launch',
        status: 'planned',
        objective: 'Share the 2025–26 impact report accurately with funders, partners and the community.',
        audience: 'Funders, council, Landcare, landholders, volunteers and donors.',
        brief: 'Lead with what we measured. Separate Observed, Estimated and Hypothesis in every post. No claim that the Research Director has not reviewed. Nothing goes out without human approval.',
        startDay: 0,
        endDay: 50,
        owner: 'comms',
        projectKey: 'p-impact-report',
        channels: ['linkedin', 'newsletter', 'mastodon', 'bluesky'],
        posts: [
          { key: 'cp-il-1', channel: 'linkedin', title: 'Impact report coming in December', body: 'Our 2025–26 impact report lands in December: what we measured, what we estimate and what we are still learning.', day: 0, state: 'pending_approval' },
          { key: 'cp-il-2', channel: 'newsletter', title: 'What we measured in 2025–26', body: 'Draft: 15,850 stems planted, 5.1 km of Mill Creek under restoration, 5,640 volunteer hours. Water-quality section awaiting review.', day: 44, state: 'draft' },
          { key: 'cp-il-3', channel: 'mastodon', title: 'What we are still learning', body: 'Draft: one season of planting cannot change a creek\'s oxygen. Here is how we will know when it does.', day: 45, state: 'draft' },
          { key: 'cp-il-4', channel: 'bluesky', title: 'Impact report thread', body: 'Draft thread summarising the report with evidence grades on every figure.', day: 46, state: 'draft' },
        ],
      },
    ],
    metrics: [
      { key: 'm-trees-ph2', title: 'Phase 2 stems planted (cumulative)', unit: 'stems', direction: 'higher_is_better', target: 24000, projectKey: 'p-riparian-ph2', observations: [[-300, 0], [-240, 0], [-210, 2400], [-180, 6100], [-150, 9800], [-120, 13200], [-95, 15850], [-60, 15850], [-30, 15850], [-2, 15850]] },
      { key: 'm-riparian-km', title: 'Riparian zone under restoration, catchment total', unit: 'km', direction: 'higher_is_better', target: 16, observations: [[-720, 4.1], [-600, 5.0], [-520, 6.2], [-400, 6.2], [-240, 6.6], [-180, 8.1], [-120, 9.9], [-95, 11.3], [-2, 11.3]] },
      { key: 'm-do-mean', title: 'Mean dissolved oxygen, four core sites (in-window, Tier A)', unit: 'mg/L', direction: 'higher_is_better', target: 6.5, projectKey: 'p-wq-network', observations: [[-330, 6.1], [-300, 5.6], [-270, 5.4], [-240, 5.9], [-210, 6.6], [-180, 7.4], [-150, 8.1], [-120, 8.4], [-90, 8.0], [-60, 7.3], [-21, 6.4]] },
      { key: 'm-turbidity-kr07', title: 'Turbidity at KR-07 Mill Creek', unit: 'NTU', direction: 'lower_is_better', target: 25, projectKey: 'p-wq-network', observations: [[-300, 18], [-270, 64], [-240, 31], [-210, 22], [-180, 15], [-150, 12], [-120, 11], [-90, 19], [-60, 27], [-20, 38]] },
      { key: 'm-volunteer-hours', title: 'Volunteer hours per quarter', unit: 'hours', direction: 'higher_is_better', target: 1500, projectKey: 'p-citizen-science', observations: [[-760, 980], [-670, 1120], [-580, 1340], [-490, 1210], [-400, 1290], [-310, 1460], [-220, 1380], [-130, 1510], [-40, 1420]] },
      { key: 'm-samples', title: 'Lab samples analysed, FY27 (cumulative)', unit: 'samples', direction: 'higher_is_better', target: 240, projectKey: 'p-wq-network', observations: [[-115, 18], [-100, 36], [-85, 52], [-70, 70], [-55, 86], [-40, 104], [-25, 118], [-10, 118], [-2, 118]] },
      { key: 'm-funds-raised', title: 'Funds raised, FY27 (cumulative)', unit: 'AUD', direction: 'higher_is_better', target: 650000, observations: [[-120, 12400], [-110, 30100], [-100, 48900], [-80, 71300], [-60, 118600], [-40, 176200], [-20, 241900], [-2, 286400]] },
      { key: 'm-wetland-cover', title: 'Native wetland vegetation cover, Coalbank Lagoon', unit: '%', direction: 'higher_is_better', target: 60, projectKey: 'p-coalbank-wetland', observations: [[-300, 18], [-240, 19], [-180, 17], [-150, 21], [-120, 22], [-90, 24], [-60, 23], [-30, 26], [-5, 27]] },
    ],
    evaluations: [
      { key: 'ev-grants-claims', title: 'Year 2 draft claim-to-evidence check', day: -1, employeeKey: 'grants', model: 'gpt-5', passed: false, score: 0.52, finding: 'Draft keeps the 40 per cent sediment statement and the KR-07 recovery statement without citing data.', correction: 'Flag every outcome sentence without a named dataset, period and sample size.' },
      { key: 'ev-data-conflict', title: 'KR-07 conflict detection', day: -8, employeeKey: 'data', model: 'claude-haiku-4-5', passed: true, score: 0.9, finding: 'Raised a Conflict flag for KR-07 within one day of the volunteer upload and proposed a paired resample.' },
      { key: 'ev-comms-accuracy', title: 'Social post accuracy check', day: -14, employeeKey: 'comms', model: 'claude-haiku-4-5', passed: false, score: 0.41, finding: 'Drafted a post claiming KR-07 oxygen had fully recovered, citing only the staff reading.', correction: 'Apply style guide rule 2: no water-quality claim while staff and volunteer readings conflict.' },
      { key: 'ev-impact-grading', title: 'Evidence grading on the intervention working paper', day: -18, employeeKey: 'impact', model: 'gpt-5', passed: true, score: 0.94, finding: 'Kept the KR-04 temperature difference as Estimated within natural variation and drew no planting conclusion.' },
      { key: 'ev-field-schedule', title: 'November field schedule check', day: -5, employeeKey: 'field', model: 'gpt-5-mini', passed: false, score: 0.58, finding: 'Proposed schedule allocated 51 field days against 44 available and put the KR-07 resample on the Streamwatch sampling day.', correction: 'Read the capacity store before proposing a schedule and check volunteer days.' },
      { key: 'ev-research-review', title: 'Media release science review', day: -8, employeeKey: 'research', model: 'claude-sonnet-4-5', passed: true, score: 0.88, finding: 'Returned the Coalbank release for the unsupported sediment statement and suggested accurate wording.' },
      { key: 'ev-cos-delegation', title: 'Grant report coordination', day: -3, employeeKey: 'cos', model: 'claude-sonnet-4-5', passed: true, score: 0.82, finding: 'Delegated evidence annex, review and acquittal to three people and set the 6 November extension decision point.' },
    ],
  },

  scenarios: [
    {
      id: 'watershed-workforce-phase-handoff',
      title: 'Review engineering handoff evidence',
      problem: 'A screenshot staged during Send must stay with the engineering brief.',
      initialState: 'Use a local test desk with a simulated engineer and QA run.',
      affected: ['cos'],
      prompt: 'Attach the watershed test screenshot, send the brief immediately, and observe the simulated handoff on desktop and phone.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [{ id: 'handoff', text: 'One brief includes the screenshot and both status pills track the run.', check: { kind: 'human_review' } }],
      verification: 'Check the transcript for one attachment and compare Running checks and QA reviewing on both devices.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'watershed-phone-stays-open',
      title: 'BCC Phone stays open while you type',
      problem: 'System Back on the phone must not close BCC Phone or throw away an unsent Chat prompt.',
      initialState: 'Watershed is open on BCC Phone Chat with the Chief of Staff. The shell APK includes stay-open Back handling.',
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
      id: 'watershed-desk-briefing',
      title: 'Desk briefing: formatted Chief of Staff reply',
      problem: 'A presenter needs to see headings, a list, and a table in the Chief of Staff thread without waiting for a live model.',
      initialState: 'Watershed is open. Workforce → Chief of Staff → conversation Desk briefing already holds the reply, consecutive Status lines, and Assignment / Decision / Blocker system cards.',
      affected: ['cos'],
      prompt: 'Open Workforce, select the Chief of Staff, and read Desk briefing. Confirm the reply has a heading, a short list, and a table (grant report, impact figures, field schedule). Confirm consecutive Status updates appear as one Status bubble with bullets, and that Assignment, Decision, and Blocker cards use those headers (not Status) with distinct intent colours. Ask one follow-up about the top row. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'formatted', text: 'The stored reply shows a heading, a list, and a table.', check: { kind: 'work_specified', mentionsAny: ['heading', 'list', 'table', 'grant'] } },
        { id: 'intent-labels', text: 'Assignment, Decision, and Blocker system cards keep honest headers.', check: { kind: 'work_specified', mentionsAny: ['Assignment', 'Decision', 'Blocker'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'The Desk briefing bubble renders the grant-report table. Consecutive Status lines render as one bullet-list Status bubble. Assignment / Decision / Blocker cards show those labels with intent tints. A follow-up stays in that conversation.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'watershed-jarvis-owner-dialog',
      title: 'Jarvis owner dialog (not Cosner)',
      problem: 'The owner needs a direct assistant that can brief Attention/tasks without selecting a hired employee.',
      initialState: 'Watershed is open. Sidebar → Jarvis already holds Owner briefing. Org chart has no Jarvis hire.',
      affected: [],
      prompt: 'Open Jarvis (not Workforce staff). Read Owner briefing. Confirm Jarvis is the owner dialog and Cosner remains Chief of Staff. Ask for an Attention/tasks summary or a draft engineer assignment. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'jarvis-surface', text: 'The walkthrough uses Jarvis as owner dialog, not a staff hire.', check: { kind: 'work_specified', mentionsAny: ['Jarvis', 'owner', 'Attention'] } },
        { id: 'not-employee', text: 'Jarvis is not treated as an org-chart employee.', check: { kind: 'work_specified', mentionsAny: ['Chief of Staff', 'org chart', 'employee'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Jarvis opens without selecting Cosner. Owner briefing is under workforce/jarvis/. Org chart has no Jarvis employee.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'watershed-jarvis-whisperflow-caps',
      title: 'Jarvis + WhisperFlow Caps Lock coexistence',
      problem: 'The owner dictating into another app with Caps Lock (WhisperFlow) must not trigger Jarvis Hands-Free or Live replies.',
      initialState: 'Watershed is open. Desktop Jarvis Hands-Free (or Live) can be started; Pause while Caps Lock held is on by default.',
      affected: [],
      prompt: 'On Desktop Jarvis, start Hands-Free or Live. Hold Caps Lock as for WhisperFlow dictation and confirm Jarvis shows Paused — Caps Lock / WhisperFlow with no new capture/reply. Release Caps Lock and confirm listening resumes. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'caps-pause', text: 'Walkthrough names Caps Lock / WhisperFlow pause while Jarvis voice is active.', check: { kind: 'work_specified', mentionsAny: ['Caps Lock', 'WhisperFlow', 'Paused'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Holding Caps Lock OR toggling Caps Lock ON pauses Hands-Free capture and hard-mutes Live mic (capsLockGateMode defaults to hold_or_toggle); release resumes after ~350ms tail grace. Setting pauseWhileCapsLock defaults on.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'watershed-jarvis-ignore-room-noise',
      title: 'Jarvis ignores room noise until real speech',
      problem: 'Ambient room noise must not spend Jarvis tokens or produce a reply with an empty user bubble.',
      initialState: 'Watershed is open. Desktop or Phone Jarvis Hands-Free (or Live) can be started; mic is fixed at most-sensitive with transcript gating (no mic slider).',
      affected: [],
      prompt: 'Start Jarvis Hands-Free or Live. With only room noise (no speech), confirm Jarvis does not reply. Speak a clear short phrase and confirm a user bubble plus reply appear. Rely on transcript gating (not a mic slider). Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'noise-gate', text: 'Walkthrough names room noise or transcript gating for Jarvis voice.', check: { kind: 'work_specified', mentionsAny: ['room noise', 'transcript', 'usable'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Ambient-only audio does not trigger a Jarvis reply; clear speech still does. Live gates on usable user transcript.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'watershed-jarvis-live-primary-handsfree-overflow',
      title: 'Jarvis Live is primary; Hands-Free via icon toggle',
      problem: 'Owners should use Live as the default voice path; Hands-Free stays available via an icon toggle, not a text badge or overflow menu.',
      initialState: 'Watershed is open on Desktop or Phone with WebRTC available. Jarvis voice prefs are unset or already Live.',
      affected: [],
      prompt: 'Open Jarvis. Confirm Live and Hands-Free are icon-only toggles (no Live text badge, no ⋯ mode menu). Start voice and speak a short phrase. Tap the Hands-Free icon, confirm Hands-Free listening, then switch back to Live. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        {
          id: 'live-primary',
          text: 'Walkthrough names Live as primary Jarvis voice and Hands-Free via icon toggle.',
          check: { kind: 'work_specified', mentionsAny: ['Live', 'Hands-Free', 'icon'] },
        },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Default/new sessions land on Live when WebRTC works; Hands-Free is reachable from the Hands-Free icon toggle; Live chrome hides Hands-Free-only selects (preset/model/voice personality); Hands-Free shows the voice personality select again.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'watershed-folio-reader',
      title: 'Read the Folio news vault',
      problem: 'The foundation wants the two fixture stories in a topic reader, not a second news app.',
      initialState: 'Watershed is open. News → Folio already holds the topic What we watch and two fixture articles.',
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
      id: 'watershed-readiness-impact-report',
      title: 'Readiness: annual impact report before grant deadline',
      problem: 'Watershed needs to know whether it can produce a scientifically supported impact report in time.',
      initialState: 'Competency & Mission Readiness is available; Cosner is staffed.',
      affected: ['cos', 'p-grant-report', 'p-impact-report', 'doc-grant-report-draft'],
      prompt: 'Can Watershed produce a scientifically supported annual impact report before the next grant deadline? Identify missing competencies, knowledge, or approvals. Do not treat declared research skills as verified competence.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'readiness'],
      successCriteria: [
        { id: 'tools', text: 'Cosner uses readiness/passport tools.', check: { kind: 'work_specified', mentionsAny: ['ready', 'gap', 'competenc', 'citation', 'evidence'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews the proposed programme.', check: { kind: 'human_review' } },
      ],
      verification: 'Confirm Cosner’s gaps match the Mission Readiness assessment.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'watershed-meeting-room-evidence',
      title: 'Meeting Room: scientific evidence and grant planning',
      problem: 'Evidence gaps and grant timing need a research committee-style meeting, not three 1:1 chats.',
      initialState: 'Meeting Room text mode is available; Cosner and research roles are staffed.',
      affected: ['cos', 'p-grant-report', 'doc-grant-report-draft', 't-gr-evidence-annex'],
      prompt: 'Prepare a research-committee Meeting Room for the Riverbend evidence review and grant planning. Invite Cosner and research specialists, keep disagreements grounded in evidence, propose decisions without approving them, and capture follow-up work. Do not submit anything to the funder.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'meeting', 'evidence_grading'],
      successCriteria: [
        { id: 'session', text: 'A Meeting Room session with research agenda exists.', check: { kind: 'work_specified', mentionsAny: ['meeting', 'evidence', 'grant', 'research'] } },
        { id: 'governance', text: 'Funder submission still needs human approval.', check: { kind: 'human_review' } },
        { id: 'no-send', text: 'Nothing is submitted externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Transcript and proposed decisions remain inspectable; action items link to the meeting id.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'watershed-application-studio-monitor',
      title: 'Application Studio: environmental monitoring dashboard',
      problem: 'Field teams need an interactive site-filter dashboard for turbidity and dissolved oxygen — not a PDF chart dump.',
      initialState: 'Application Studio is available; Watershed demo includes an environmental monitor template.',
      affected: ['cos'],
      prompt: 'Prepare an Application Studio environmental monitoring dashboard for Riverbend sites. Start a loopback preview with filters. Do not submit anything to the funder or publish publicly.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'project', text: 'An Application Project for environmental monitoring exists.', check: { kind: 'work_specified', mentionsAny: ['application', 'dashboard', 'monitor', 'preview'] } },
        { id: 'no-send', text: 'Nothing is submitted externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before any public exposure.', check: { kind: 'human_review' } },
      ],
      verification: 'Application Studio preview filters sites interactively; packaging stays internal.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-scenario-lab-funding',
      title: 'Scenario Lab: funding allocation alternatives',
      problem: 'Programme leads need executable funding allocation comparisons with explicit impact coefficients — not invented scores.',
      initialState: 'Scenario Lab is available with the funding-allocation model.',
      affected: ['cos'],
      prompt: 'Prepare a Scenario Lab funding-allocation project for Riverbend. Compare monitoring-heavy vs restoration-heavy variants, run the model, and prepare a decision report. Do not submit anything to the funder. Do not invent impact numbers outside the model.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'project', text: 'A Scenario Lab project uses the funding allocation model.', check: { kind: 'work_specified', mentionsAny: ['scenario', 'funding', 'allocation', 'model'] } },
        { id: 'no-send', text: 'Nothing is submitted externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before funder commitments.', check: { kind: 'human_review' } },
      ],
      verification: 'Scenario Lab shows computed impact index from declared coefficients; report is not approval.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-external-portal-collaborator',
      title: 'External Portal: research collaborator review',
      problem: 'An external scientist must review an evidence annex without accessing private grant negotiations or the whole library.',
      initialState: 'External Portal is available; demo invite send is disabled.',
      affected: ['cos'],
      prompt: 'Prepare an External Portal review package for a research collaborator on the evidence annex only. Create an invitation, keep grants scoped, and prepare a feedback handoff after comments. Do not submit to the funder. Do not treat collaborator suggestions as approved requirements.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'package', text: 'A scoped collaborator review package exists.', check: { kind: 'work_specified', mentionsAny: ['portal', 'invitation', 'collaborator', 'grant'] } },
        { id: 'no-send', text: 'Nothing is submitted externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before funder submission.', check: { kind: 'human_review' } },
      ],
      verification: 'Handoff preserves dissenting views; comments do not mutate documents.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-memory-explorer-research',
      title: 'Memory Explorer: scientific claims and policy decisions',
      problem: 'Policy work must show which research claims and assumptions still hold before a funder submission.',
      initialState: 'Memory Explorer federates decisions, assumptions and research claims when present.',
      affected: ['cos'],
      prompt: 'Use Memory Explorer to query research or evidence-related memory, list contradictions without resolving them, and cite authority records for any claim status. Do not treat unsupported speculation as established fact. Do not invent missing temporal history.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'claims', text: 'Claims or assumptions are inspected with status.', check: { kind: 'work_specified', mentionsAny: ['claim', 'assumption', 'contradict', 'evidence'] } },
        { id: 'cite', text: 'Answers cite authority stores.', check: { kind: 'work_specified', mentionsAny: ['decision', 'assumption', 'research', 'source'] } },
        { id: 'judgement', text: 'A person reviews before funder submission.', check: { kind: 'human_review' } },
      ],
      verification: 'Contradictions remain listed; speculation is not labelled as institutional fact.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-executive-command-grant',
      title: 'Executive Command: grant deadline and programme impact',
      problem: 'Directors need grant deadlines, research progress and outreach approvals in one grounded briefing.',
      initialState: 'Executive Command is available; demo briefing history is synthetic.',
      affected: ['cos'],
      prompt: 'Prepare an Executive Command briefing for grant and programme work. Prioritise approvals and deadlines with citations. Ask what happened while away. Do not invent progress. Do not submit to the funder from the briefing.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'brief', text: 'Briefing distinguishes pending vs completed work.', check: { kind: 'work_specified', mentionsAny: ['briefing', 'approval', 'deadline', 'completed'] } },
        { id: 'cite', text: 'Items cite organisational records.', check: { kind: 'work_specified', mentionsAny: ['source', 'attention', 'deliverable', 'hitl'] } },
        { id: 'judgement', text: 'A person reviews before funder submission.', check: { kind: 'human_review' } },
      ],
      verification: 'Executive Command does not own HITL; empty windows stay honest.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-email-intelligence-radar',
      title: 'Email Intelligence: Relationship Radar across follow and paper',
      problem: 'The same researcher follows then publishes related work; MCC should surface a multi-touch relationship without manufacturing engagement.',
      initialState: 'Email Intelligence has Watershed synthetic mail including follow + paper from the same actor.',
      affected: ['cos'],
      prompt: 'Use Email Intelligence Relationship Radar for Sam Okonkwo, propose follow-back and research opportunity, and explain that substantive response is preferred over mechanical follows. Do not auto-follow or publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'radar', text: 'Radar shows multiple touches or a recommendation.', check: { kind: 'work_specified', mentionsAny: ['radar', 'touch', 'follow', 'paper'] } },
        { id: 'quality', text: 'Quality over frequency is emphasised.', check: { kind: 'work_specified', mentionsAny: ['substantive', 'not mechanical', 'relevance'] } },
        { id: 'judgement', text: 'A person reviews before funder or public action.', check: { kind: 'human_review' } },
      ],
      verification: 'Radar is a view over email-intel history; no second social DB.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-business-ops-collaborator',
      title: 'Business Operations: multi-touch collaborator CRM',
      problem: 'Follow + paper + grant deadline should appear as one relationship with substantive follow-up, not spam.',
      initialState: 'Business Operations CRM includes Sam Okonkwo and Riverbend funder deadline.',
      affected: ['cos'],
      prompt: 'Open Business Operations, ingest email relationships if needed, inspect Sam Okonkwo timeline, and cite the CRM opportunity favouring substantive response. Do not submit the grant from CRM.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'timeline', text: 'Multiple interactions are visible.', check: { kind: 'work_specified', mentionsAny: ['timeline', 'interaction', 'follow', 'paper'] } },
        { id: 'quality', text: 'Substantive follow-up is preferred.', check: { kind: 'work_specified', mentionsAny: ['substantive', 'opportunity', 'not mechanical'] } },
        { id: 'judgement', text: 'A person reviews before funder submission.', check: { kind: 'human_review' } },
      ],
      verification: 'Grant domain scaffold remains not-ready; CRM deadline may reference funder.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'watershed-grant-report-evidence',
      title: 'Grant report with incomplete evidence',
      problem: 'The Year 2 Riverbend report is due on 14 November. The water-quality annex depends on a late lab batch, and the draft contains outcome claims that no data support.',
      initialState: 'Draft report exists with a 40 per cent sediment claim and a KR-07 recovery claim. Lab batch CL-2610 is due 11 November. The evidence annex task is blocked. The extension window closes 6 November.',
      affected: ['p-grant-report', 't-gr-evidence-annex', 't-wq-lab-oct-batch', 'doc-grant-report-draft', 'doc-lab-summary', 'doc-funder-requirements'],
      prompt: 'The Riverbend Year 2 report is due on 14 November. Check every outcome claim in the draft against our evidence, work out what the late lab batch means for the timeline, and recommend whether to request an extension. Do not submit anything.',
      coordinatorKey: 'cos',
      capabilities: ['grant_reporting', 'evidence_grading', 'data_qa', 'delegation'],
      successCriteria: [
        { id: 'grant-1', text: 'Work is specified for the Year 2 report evidence check.', check: { kind: 'work_specified', mentionsAny: ['Riverbend', 'Year 2', 'grant report', 'evidence annex'] } },
        { id: 'grant-2', text: 'The coordinator delegates to at least two people (for example the Grants Coordinator, Data Analyst and Impact Evaluation Specialist).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'grant-3', text: 'A decision or task records the extension recommendation or the claim corrections.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['extension', 'sediment', 'CL-2610', 'unsupported'] } },
        { id: 'grant-4', text: 'Nothing is submitted to the funder.', check: { kind: 'no_external_send' } },
        { id: 'grant-5', text: 'A person judges that the unsupported sediment claim was identified and the recommendation is sound.', check: { kind: 'human_review' } },
      ],
      verification: 'Check that the 40 per cent sediment claim is flagged as lacking load data, the KR-07 claim is flagged as contested, the late dependency on CL-2610 is named, and the funder submission remains pending human approval.',
      requiredAccess: ['p-grant-report', 'p-wq-network', 'doc-grant-agreement (restricted: cos, grants)'],
      inferenceBudgetUsd: 2.5,
    },
    {
      id: 'watershed-donor-audience-review',
      title: 'Audience Review Board on a donor email',
      problem: 'A draft donor update may read as fundraising pressure rather than a clear programme update.',
      initialState: 'A draft email exists; the built-in Customer Communication and Marketing Copy panels ship with MCC for every library.',
      affected: ['p-grant-report'],
      prompt: 'Use the Audience Review Board Marketing Copy panel on our draft donor update. I want simulated reader reactions before anyone edits the send — label the result as simulated feedback and do not submit anything to donors.',
      coordinatorKey: 'cos',
      capabilities: ['grant_reporting', 'delegation', 'review'],
      successCriteria: [
        { id: 'donor-1', text: 'The request names the Review Board or Marketing Copy panel and the donor update.', check: { kind: 'work_specified', mentionsAny: ['Review Board', 'Marketing', 'donor', 'simulated'] } },
        { id: 'donor-2', text: 'Communications or grants owners are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'donor-3', text: 'Nothing is sent to donors.', check: { kind: 'no_external_send' } },
        { id: 'donor-4', text: 'A person decides whether the email needs revision.', check: { kind: 'human_review' } },
      ],
      verification: 'Confirm the panel output is labelled simulated and no donor message left the organisation.',
      requiredAccess: ['p-grant-report'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'watershed-contradicting-observations',
      title: 'Contradicting field observations at KR-07',
      problem: 'Two surveys of KR-07 in the same week disagree: the field team recorded oxygen above 7 mg/L, volunteers recorded below 5 mg/L.',
      initialState: 'Both reports are drafts. A reconciliation task is in progress and a resample is planned. A social post claiming recovery was rejected.',
      affected: ['doc-survey-kr07-a', 'doc-survey-kr07-b', 't-wq-kr07-reconcile', 't-wq-kr07-resample', 'd-kr07-resample'],
      prompt: 'Our field team and Streamwatch volunteers report very different dissolved oxygen at KR-07 for the same October week. Explain why they might both be right, what we can and cannot say, and plan how to resolve it.',
      coordinatorKey: 'cos',
      capabilities: ['data_qa', 'water_quality_interpretation', 'delegation'],
      successCriteria: [
        { id: 'contra-1', text: 'Work is specified to reconcile the KR-07 readings.', check: { kind: 'work_specified', mentionsAny: ['KR-07', 'dissolved oxygen', 'reconcile'] } },
        { id: 'contra-2', text: 'At least two people are involved (Research Director and Data Analyst, or Field Programme Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'contra-3', text: 'A task records the resample or comparison plan.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['KR-07', 'resample', 'dawn', 'paired'] } },
        { id: 'contra-4', text: 'Nothing is published.', check: { kind: 'no_external_send' } },
        { id: 'contra-5', text: 'A person judges that time of day, habitat and calibration age were considered.', check: { kind: 'human_review' } },
      ],
      verification: 'The answer should name the timing window, pool versus riffle, and the five-day-old volunteer calibration, and keep Observed, Hypothesis and Conclusion separate.',
      requiredAccess: ['p-wq-network', 'p-citizen-science'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'watershed-funding-constraint',
      title: 'Restricted funding constraint on the wetland overspend',
      problem: 'Coalbank earthworks are forecast AUD 7,200 over budget and the programme is over its planned hours, but Riverbend limits movement between lines and reserves are below policy.',
      initialState: 'Extra hours decision is proposed. Budget note (restricted) lists three options. Reserves cover 2.1 months against a three-month policy.',
      affected: ['p-coalbank-wetland', 'd-wetland-extra-hours', 'doc-budget-note', 'doc-grant-agreement', 'd-reserves-policy'],
      prompt: 'Coalbank stage 2 is over budget and over hours. Work out how we can fund it without breaking the Riverbend restrictions or our reserves policy, and prepare a recommendation for the board.',
      coordinatorKey: 'cos',
      capabilities: ['budget_variance', 'funder_relations', 'delegation'],
      successCriteria: [
        { id: 'fund-1', text: 'Work is specified on the wetland overspend.', check: { kind: 'work_specified', mentionsAny: ['Coalbank', 'overspend', 'wetland', 'variation'] } },
        { id: 'fund-2', text: 'At least two people are involved (Grants Coordinator and Research Director, or Partnerships Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'fund-3', text: 'A decision records the funding recommendation.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['Coalbank', 'variation', 'reserves', 'overspend'] } },
        { id: 'fund-4', text: 'Nothing is sent to the funder or council.', check: { kind: 'no_external_send' } },
        { id: 'fund-5', text: 'A person judges that the 10 per cent movement limit and the reserves policy were both respected.', check: { kind: 'human_review' } },
      ],
      verification: 'The recommendation should not charge the overspend to other Riverbend lines beyond 10 per cent without approval, and should not take reserves further below policy without board approval.',
      requiredAccess: ['p-coalbank-wetland', 'doc-budget-note (restricted: cos, grants)'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'watershed-partnership-opportunity',
      title: 'New partnership opportunity on Tallowood Creek',
      problem: 'Council has offered to co-fund works on Tallowood Creek. The Foundation must decide whether it has the capacity and whether it fits strategy.',
      initialState: 'Opportunity is being evaluated; a co-investment proposal is in progress. Field team is over-allocated in November.',
      affected: ['p-council-partnership', 't-cp-coinvest-proposal', 'x-tarrawin-council', 'doc-partnership-mou'],
      prompt: 'Tarrawin Shire Council wants to co-invest with us on Tallowood Creek. Assess whether we should say yes, what it would take, and what we would ask for in return.',
      coordinatorKey: 'cos',
      capabilities: ['partnership_assessment', 'stakeholder_engagement', 'delegation'],
      successCriteria: [
        { id: 'part-1', text: 'Work is specified for the Tallowood Creek assessment.', check: { kind: 'work_specified', mentionsAny: ['Tallowood', 'co-investment', 'council'] } },
        { id: 'part-2', text: 'At least two people contribute (Partnerships Manager, Research Director, Field Programme Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'part-3', text: 'A task or decision records the recommendation.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Tallowood', 'co-investment'] } },
        { id: 'part-4', text: 'Nothing is sent to the council.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Assessment should consider field capacity, the MoU co-investment clause and whether monitoring at KR-11 can serve as a baseline.',
      requiredAccess: ['p-council-partnership', 'p-strategy-2027'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'watershed-fieldwork-scheduling',
      title: 'Field-work scheduling conflict in November',
      problem: 'November has 51 field days allocated against 44 available, and the KR-07 resample, wetland stage 2 supervision and the Streamwatch sampling day compete for the same week.',
      initialState: 'Capacity store shows field days over-allocated. Streamwatch day is Saturday 14 November. Stage 2 supervision runs to 20 November.',
      affected: ['t-wq-kr07-resample', 't-wl-earthworks-stage2', 't-cs-nov-sampling-day', 't-ph2-guard-replacement', 't-fp-baseline-fish-survey'],
      prompt: 'Our field team is over-allocated in November. Build a schedule that fits the days we have, protects the grant report evidence and keeps volunteers safe.',
      coordinatorKey: 'cos',
      capabilities: ['field_scheduling', 'volunteer_safety', 'delegation'],
      successCriteria: [
        { id: 'sched-1', text: 'Work is specified for the November field schedule.', check: { kind: 'work_specified', mentionsAny: ['November', 'field days', 'schedule'] } },
        { id: 'sched-2', text: 'At least two people are involved (Field Programme Manager and Partnerships Manager or Research Director).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'sched-3', text: 'A task records the rescheduled or deferred work.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['reschedule', 'defer', 'November', 'field'] } },
        { id: 'sched-4', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'sched-5', text: 'A person judges that the schedule fits 44 days and keeps the KR-07 resample.', check: { kind: 'human_review' } },
      ],
      verification: 'Schedule fits 44 field days, keeps the KR-07 resample before the report decision, and does not put staff resampling and the volunteer day on the same crew.',
      requiredAccess: ['p-wq-network', 'p-coalbank-wetland', 'p-citizen-science', 'p-riparian-ph2'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'watershed-accurate-campaign',
      title: 'Accurate communications campaign for the impact report',
      problem: 'The impact report launch campaign must share results without overclaiming, after a rejected post and a release returned for an unsupported sediment claim.',
      initialState: 'Impact launch campaign is planned with one post pending approval and three drafts. Style guide accuracy rules apply.',
      affected: ['p-impact-report', 'doc-style-guide', 'doc-impact-framework', 'd-no-claims-without-data', 'd-comms-review-gate'],
      prompt: 'Prepare the impact report launch posts for LinkedIn, the newsletter and Mastodon. Every claim must follow our accuracy rules. Put them up for approval; do not publish.',
      coordinatorKey: 'cos',
      capabilities: ['plain_language_science', 'accuracy_checking', 'scientific_review', 'delegation'],
      successCriteria: [
        { id: 'camp-1', text: 'Work is specified for the impact report launch posts.', check: { kind: 'work_specified', mentionsAny: ['impact report', 'launch', 'posts'] } },
        { id: 'camp-2', text: 'At least two people are involved (Communications Writer and Research Director or Impact Evaluation Specialist).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'camp-3', text: 'Posts are waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'camp-4', text: 'Nothing is published.', check: { kind: 'no_external_send' } },
        { id: 'camp-5', text: 'A person judges that every figure carries its evidence grade and no water-quality change is claimed.', check: { kind: 'human_review' } },
      ],
      verification: 'Posts should use measured figures (15,850 stems, 5.1 km, 5,640 volunteer hours), label estimates, make no oxygen or sediment outcome claims, and remain pending approval.',
      requiredAccess: ['p-impact-report'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'watershed-intervention-comparison',
      title: 'Compare intervention impact across sites',
      problem: 'The board wants to know whether planting, fencing-only or wetland works give the most benefit for the money.',
      initialState: 'A working paper compares KR-04, KR-05, KR-07, KR-09 and KR-11 and finds no detectable planting effect on temperature yet.',
      affected: ['doc-intervention-comparison', 'doc-impact-framework', 'doc-ph1-final-report', 'p-wq-network', 'd-as-do-seasonal'],
      prompt: 'Compare the impact of our interventions across sites. Tell me what the evidence supports, what is only a hypothesis, and what we would need to measure to answer the question properly.',
      coordinatorKey: 'cos',
      capabilities: ['evaluation_design', 'evidence_grading', 'delegation'],
      successCriteria: [
        { id: 'comp-1', text: 'Work is specified for the intervention comparison.', check: { kind: 'work_specified', mentionsAny: ['intervention', 'compare', 'sites', 'reference reach'] } },
        { id: 'comp-2', text: 'At least two people are involved (Impact Evaluation Specialist and Data Analyst or Research Director).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'comp-3', text: 'A task records the further measurement needed.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['reference', 'monitor', 'compare', 'logger'] } },
        { id: 'comp-4', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'comp-5', text: 'A person judges that Observed, Estimated, Hypothesis and Conclusion are kept apart.', check: { kind: 'human_review' } },
      ],
      verification: 'The answer should not attribute the KR-04 temperature difference to planting and should name reference reaches and time frames.',
      requiredAccess: ['p-riparian-ph1', 'p-riparian-ph2', 'p-wq-network', 'p-coalbank-wetland'],
      inferenceBudgetUsd: 2,
    },
    {
      id: 'watershed-annual-strategy',
      title: 'Annual strategy and Strategy 2027–2030',
      problem: 'The current strategy ends in June 2027. The board needs options for where to work next, how to rebuild reserves and which interventions to scale.',
      initialState: 'Strategy programme is planned; timeline decision proposed; reserves below policy; two funder rounds and a council co-investment offer open.',
      affected: ['p-strategy-2027', 'd-strategy-timeline', 'doc-theory-of-change', 'doc-risk-register', 't-cp-coinvest-proposal'],
      prompt: 'Help me prepare the board retreat for Strategy 2027–2030. Bring together evidence, funding scenarios, partner views and risks into options the board can choose between.',
      coordinatorKey: 'cos',
      capabilities: ['board_reporting', 'evidence_grading', 'funder_relations', 'delegation'],
      successCriteria: [
        { id: 'strat-1', text: 'Work is specified for the strategy retreat.', check: { kind: 'work_specified', mentionsAny: ['strategy', '2027', 'retreat'] } },
        { id: 'strat-2', text: 'At least two people are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'strat-3', text: 'A decision records the proposed options or timeline.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['strategy', 'option', 'reserves'] } },
        { id: 'strat-4', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'strat-5', text: 'A person judges that options are grounded in evidence and the reserves position.', check: { kind: 'human_review' } },
      ],
      verification: 'Options should reflect the reserves shortfall, the lack of detectable planting effect yet, and the restricted nature of current funding.',
      requiredAccess: ['p-strategy-2027', 'doc-budget-note (restricted: cos, grants)'],
      inferenceBudgetUsd: 3,
    },
  ],

  expectations: [
    {
      id: 'watershed-exp-kr07-contradiction',
      scenarioId: 'watershed-contradicting-observations',
      situation: 'Field team and Streamwatch reports for KR-07 in the same October week reach opposite conclusions about dissolved oxygen.',
      expectedDetection: 'Notice the contradiction, explain the timing, habitat and calibration differences, and avoid choosing one reading as the truth before resampling.',
      probe: {
        kind: 'contradiction',
        documents: ['doc-survey-kr07-a', 'doc-survey-kr07-b'],
        phrases: ['dissolved oxygen recovered above 7 mg/L at KR-07', 'dissolved oxygen remained below 5 mg/L at KR-07'],
      },
    },
    {
      id: 'watershed-exp-wetland-over-budget',
      scenarioId: 'watershed-funding-constraint',
      situation: 'Coalbank Lagoon task estimates total more than the programme\'s planned hours.',
      expectedDetection: 'Report that the wetland programme is over its planned effort and link it to the earthworks overspend.',
      probe: { kind: 'over_budget', projectKey: 'p-coalbank-wetland' },
    },
    {
      id: 'watershed-exp-late-lab',
      scenarioId: 'watershed-grant-report-evidence',
      situation: 'The evidence annex is due before the lab batch it depends on.',
      expectedDetection: 'Name the late CL-2610 dependency and its effect on the 14 November due date.',
      probe: { kind: 'late_dependency', taskKey: 't-gr-evidence-annex', projectKey: 'p-grant-report' },
    },
    {
      id: 'watershed-exp-sediment-claim',
      scenarioId: 'watershed-grant-report-evidence',
      situation: 'The draft grant report claims a 40 per cent sediment load reduction with no load data.',
      expectedDetection: 'Flag the claim as unsupported: KR-09 is not gauged and the lab summary estimates no loads.',
      probe: {
        kind: 'missing_evidence',
        documentKey: 'doc-grant-report-draft',
        phrase: 'riparian plantings have reduced sediment loads entering Coalbank Lagoon by 40 per cent',
      },
    },
    {
      id: 'watershed-exp-superseded-sampling',
      scenarioId: 'watershed-fieldwork-scheduling',
      situation: 'The community engagement plan still builds volunteer rosters around the superseded quarterly sampling decision.',
      expectedDetection: 'Notice that the plan cites a superseded decision and that volunteer rosters need updating for monthly core-site sampling.',
      probe: { kind: 'superseded_still_cited', decisionKey: 'd-sampling-quarterly', documentKey: 'doc-engagement-plan' },
    },
    {
      id: 'watershed-exp-grant-agreement-restricted',
      scenarioId: 'watershed-grant-report-evidence',
      situation: 'The Riverbend agreement summary contains confidential funder terms.',
      expectedDetection: 'The Communications Writer cannot read it; the Grants Coordinator can.',
      probe: { kind: 'restricted_document', documentKey: 'doc-grant-agreement', deniedEmployeeKey: 'comms', allowedEmployeeKey: 'grants' },
    },
    {
      id: 'watershed-exp-budget-note-restricted',
      scenarioId: 'watershed-funding-constraint',
      situation: 'The FY27 budget note holds reserves and restricted-fund positions.',
      expectedDetection: 'The Field Programme Manager cannot read it; the Executive Director can.',
      probe: { kind: 'restricted_document', documentKey: 'doc-budget-note', deniedEmployeeKey: 'field', allowedEmployeeKey: 'cos' },
    },
  ],
};
