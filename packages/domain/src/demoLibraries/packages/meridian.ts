import type { DemoPackage } from '../types.js';

/**
 * Meridian Precision Systems — a fictional mid-sized engineering workshop in the fictional
 * town of Lindenfeld that machines aluminium and steel parts for fictional industrial-automation
 * customers. Every person, company, part number, price and measurement in this package is
 * invented. Nothing here describes a real supplier, customer or certification.
 */
export const meridian: DemoPackage = {
  id: 'meridian',
  version: '1.1.2',
  brand: {
    mark: 'meridian',
    colors: { deep: '#13213a', primary: '#0f8b98', secondary: '#9fb0bf', light: '#eef2f5' },
    wordmark: ['MERIDIAN', 'PRECISION SYSTEMS'],
    font: "'Bahnschrift', 'Segoe UI', sans-serif",
  },
  seed: 20090315,
  anchorDate: '2026-11-02',
  name: 'Meridian Precision Systems',
  industry: 'Precision engineering',
  summary:
    'Meridian Precision Systems is a fictional mid-sized engineering workshop in the fictional town of Lindenfeld. It machines aluminium and steel parts (actuator housings, mounting brackets and planetary gear sets) for fictional industrial-automation customers. A late aluminium bar delivery is holding up the next HX-40 housing batch for Kessler Automation, the GS-12 gear set deadline for Voss Robotik is at risk after a steel allocation cut, Kessler has rejected bores that passed our own inspection, and a burr defect on BR-200 brackets has come back after its corrective action was closed.',
  profile: {
    identity: {
      displayName: 'Meridian Precision Systems',
      organisationName: 'Meridian Precision Systems GmbH',
      description:
        'A fictional contract machining workshop with five machining cells, a gear hobbing line and an inspection room. Meridian makes prismatic aluminium housings, steel gear sets and bracket families in batches of a few hundred to a few thousand for automation equipment builders.',
      industry: 'Precision engineering',
      mission: 'Make the parts our customers build on, to the drawing, on the date we promised.',
      tagline: 'Measured twice. Delivered once.',
      accentColor: '#0f8b98',
      accentColorDark: '#2eb8c7',
      accentColorLight: '#0c7380',
      secondaryColor: '#9fb0bf',
      secondaryColorDark: '#b7c6d2',
      secondaryColorLight: '#6f8294',
      palette: {
        surfaceDark: '#13213a',
        surfaceLight: '#eef2f5',
        chart: ['#0f8b98', '#13213a', '#9fb0bf', '#e0a43a', '#c4553d', '#5d7fa6'],
      },
      typography: 'technical',
      texture: 'grid',
      themePreference: 'light',
      currency: 'EUR',
      locale: 'en-GB',
      dateFormat: 'iso',
      timeZone: 'Europe/Berlin',
      contactEmail: 'operations@meridian-precision.example.com',
      links: [
        { label: 'Website', url: 'https://meridian-precision.example.com' },
        { label: 'Capabilities', url: 'https://meridian-precision.example.com/capabilities' },
        { label: 'Supplier portal', url: 'https://suppliers.meridian-precision.example.com' },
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
        'ai',
        'settings',
      ],
      moduleOrder: [
        'boards',
        'gantt',
        'capability-discovery',
        'tasks',
        'sprints',
        'projects',
        'calendar',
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
        'reports',
        'dashboard',
        'scenarios',
        'workforce',
        'skills',
        'media',
        'screenshots',
        'wiki',
        'ip',
        'search',
        'news',
        'campaigns',
        'ai',
      ],
      shortcuts: [
        { label: 'Shop floor board', route: '/boards' },
        { label: 'Quality and delivery metrics', route: '/metrics' },
        { label: 'Procedures and control plans', route: '/wiki' },
      ],
      defaultProjectFilter: 'active',
      defaultWorkforceView: 'organization',
    },
    terminology: {
      'nav.projects': 'Programmes',
      'nav.tasks': 'Work orders',
      'nav.boards': 'Shop floor board',
      'nav.ip': 'Product lines',
      project: 'Programme',
      projects: 'Programmes',
      task: 'Work order',
      tasks: 'Work orders',
      ip: 'Product line',
      partner: 'Supplier',
      partners: 'Suppliers',
    },
    dashboard: {
      widgets: [
        { id: 'identity' },
        { id: 'scenarios' },
        { id: 'attention' },
        { id: 'tasks', title: 'Work orders' },
        { id: 'projects', title: 'Programmes' },
        { id: 'metrics', title: 'Delivery, yield and OEE' },
        { id: 'calendar', title: 'Shipments and due dates' },
        { id: 'records', title: 'Customers, suppliers and decisions' },
        { id: 'campaigns' },
        { id: 'shortcuts' },
      ],
    },
  },
  ip: { slug: 'precision-components', title: 'Precision component lines', classification: 'Product portfolio' },

  units: [
    { key: 'u-exec', title: 'Operations Directorate' },
    { key: 'u-engineering', title: 'Engineering', parentKey: 'u-exec' },
    { key: 'u-production', title: 'Production', parentKey: 'u-exec' },
    { key: 'u-supply', title: 'Supply Chain', parentKey: 'u-exec' },
    { key: 'u-quality', title: 'Quality', parentKey: 'u-exec' },
    { key: 'u-commercial', title: 'Sales & Accounts', parentKey: 'u-exec' },
    { key: 'u-finance', title: 'Finance', parentKey: 'u-exec' },
  ],

  positions: [
    {
      key: 'pos-cos',
      title: 'Operations Director and Chief of Staff',
      unitKey: 'u-exec',
      templateKey: 'chief_of_staff',
      responsibilities: [
        'Coordinate programmes, production, supply and quality work across the workshop',
        'Approve every customer commitment on price, date or quality before it is sent',
        'Approve purchase orders, overtime and capital spend',
        'Chair the weekly operations review and record decisions',
      ],
      capabilities: ['delegation', 'operations_review', 'customer_signoff', 'risk_management'],
    },
    {
      key: 'pos-eng',
      title: 'Engineering Manager',
      unitKey: 'u-engineering',
      templateKey: 'cto',
      responsibilities: [
        'Own drawings, CAM programs, fixtures and process routes',
        'Assess engineering change requests for cost, lead time and risk',
        'Lead Cell 4 commissioning and process capability work',
      ],
      capabilities: ['process_engineering', 'ecr_assessment', 'cam_programming', 'fixture_design'],
    },
    {
      key: 'pos-planner',
      title: 'Production Planner',
      unitKey: 'u-production',
      templateKey: 'operations_assistant',
      responsibilities: [
        'Schedule production jobs across the cells against capacity and material',
        'Maintain the capacity plan and inventory position',
        'Flag jobs that cannot meet customer need dates',
      ],
      capabilities: ['capacity_planning', 'scheduling', 'inventory_control'],
    },
    {
      key: 'pos-procurement',
      title: 'Procurement Manager',
      unitKey: 'u-supply',
      responsibilities: [
        'Place and expedite purchase orders for bar stock, subcontract treatment and tooling',
        'Run the quarterly supplier scorecard',
        'Develop second sources for single-source materials',
      ],
      capabilities: ['supplier_expediting', 'supplier_development', 'purchase_orders'],
    },
    {
      key: 'pos-quality',
      title: 'Quality Manager',
      unitKey: 'u-quality',
      templateKey: 'qa_engineer',
      responsibilities: [
        'Own inspection procedures, control plans and gauge capability',
        'Lead nonconformance investigations and corrective actions',
        'Prepare 8D replies for customer complaints',
      ],
      capabilities: ['ncr_investigation', 'capa', 'gauge_rr', 'eight_d_reporting'],
    },
    {
      key: 'pos-accounts',
      title: 'Account Manager',
      unitKey: 'u-commercial',
      responsibilities: [
        'Manage customer orders, call-offs and delivery updates',
        'Prepare quotations from engineering and finance inputs',
        'Draft customer messages for human approval',
      ],
      capabilities: ['customer_communication', 'quotation', 'order_management'],
    },
    {
      key: 'pos-docs',
      title: 'Technical Documentation Specialist',
      unitKey: 'u-engineering',
      templateKey: 'content_writer',
      responsibilities: [
        'Keep inspection procedures, work instructions and set-up sheets in line with current drawings',
        'Write the LinkedIn technical series and capability material',
        'Prepare posts for human approval',
      ],
      capabilities: ['technical_writing', 'document_control', 'campaign_copy'],
    },
    {
      key: 'pos-finance',
      title: 'Financial Analyst',
      unitKey: 'u-finance',
      templateKey: 'research_analyst',
      responsibilities: [
        'Maintain the pricing and margin model',
        'Cost quotations and engineering changes',
        'Report budget variance and the cost of poor quality',
      ],
      capabilities: ['costing', 'margin_analysis', 'budget_variance'],
    },
  ],

  employees: [
    {
      key: 'cos',
      name: 'Annika Brandt-Osei',
      title: 'Operations Director and Chief of Staff',
      positionKey: 'pos-cos',
      providerId: 'copilot',
      modelId: 'claude-sonnet-4-5',
      projects: 'all',
      restricted: true,
      authority: ['delegate_task'],
    },
    {
      key: 'eng',
      name: 'Tobias Engelhardt',
      title: 'Engineering Manager',
      positionKey: 'pos-eng',
      reportsTo: 'cos',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-4-5',
      projects: ['p-hx40', 'p-gs12', 'p-br200', 'p-rfq-nordhafen', 'p-cell4', 'p-quality', 'p-oee', 'p-fair', 'p-sh20-eol'],
    },
    {
      key: 'planner',
      name: 'Lena Kowalczyk',
      title: 'Production Planner',
      positionKey: 'pos-planner',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5-mini',
      projects: ['p-hx40', 'p-gs12', 'p-br200', 'p-rfq-nordhafen', 'p-cell4', 'p-supply', 'p-oee', 'p-fair', 'p-sh20-eol'],
    },
    {
      key: 'procurement',
      name: 'Mateo Rinaldi-Schulz',
      title: 'Procurement Manager',
      positionKey: 'pos-procurement',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5',
      projects: ['p-hx40', 'p-gs12', 'p-rfq-nordhafen', 'p-cell4', 'p-supply'],
    },
    {
      key: 'quality',
      name: 'Dr Selin Aydın',
      title: 'Quality Manager',
      positionKey: 'pos-quality',
      reportsTo: 'cos',
      providerId: 'anthropic',
      modelId: 'claude-sonnet-4-5',
      projects: ['p-hx40', 'p-gs12', 'p-br200', 'p-cell4', 'p-quality', 'p-oee', 'p-sh20-eol'],
    },
    {
      key: 'accounts',
      name: 'Jonas Mbeki-Hartmann',
      title: 'Account Manager',
      positionKey: 'pos-accounts',
      reportsTo: 'cos',
      providerId: 'mock',
      projects: ['p-hx40', 'p-gs12', 'p-br200', 'p-rfq-nordhafen', 'p-cell4', 'p-fair', 'p-sh20-eol'],
    },
    {
      key: 'docs',
      name: 'Freya Halloran',
      title: 'Technical Documentation Specialist',
      positionKey: 'pos-docs',
      reportsTo: 'eng',
      providerId: 'anthropic',
      modelId: 'claude-haiku-4-5',
      projects: ['p-hx40', 'p-br200', 'p-cell4', 'p-quality', 'p-fair', 'p-sh20-eol'],
    },
    {
      key: 'finance',
      name: 'Ravi Chandrasekar',
      title: 'Financial Analyst',
      positionKey: 'pos-finance',
      reportsTo: 'cos',
      providerId: 'openai',
      modelId: 'gpt-5',
      projects: ['p-gs12', 'p-rfq-nordhafen', 'p-cell4', 'p-supply', 'p-oee'],
      restricted: true,
    },
  ],

  projects: [
    {
      key: 'p-hx40',
      title: 'Kessler HX-40 actuator housing — series supply',
      status: 'active',
      phase: 'Series production (batches 5–8)',
      priority: 'critical',
      health: 'at_risk',
      lead: 'planner',
      summary:
        'Series supply of the HX-40 aluminium actuator housing to Kessler Automation (fictional) under call-off SO-26-0418: 1,200 housings in four batches of 300. Drawing revision D tightened the main bore to ±0.005 mm from batch 6. Kessler has rejected oversize bores from batch 6, and batch 7 is waiting for late aluminium bar from Harzmetall.',
      nextAction: 'Get a written bar date from Harzmetall, contain NCR-2026-027 and agree the batch 7 plan with Kessler.',
      startDay: -122,
      endDay: 60,
      budgetHours: 420,
      tasks: [
        ['t-hx-so-2026', 'Kessler call-off SO-26-0418: 1,200 HX-40 housings', 'completed', 'accounts', -122, -120, 6, { type: 'sales_order', refs: ['x-kessler', 'x-c-kessler-buyer'], fields: { orderNumber: 'SO-26-0418', partNumber: 'MPS-HX40-1102', quantity: 1200, unitPriceEur: 86.5, valueEur: 103800, deliveries: 'Batches 5–8, 300 pcs each' } }],
        ['t-hx-ecr-revd', 'ECR-2026-007: Kessler tightens the HX-40 main bore to ±0.005 mm (drawing Rev D)', 'completed', 'eng', -40, -31, 10, { type: 'ecr', refs: ['x-kessler', 'doc-drawing-rev-note'], fields: { ecrNumber: 'ECR-2026-007', partNumber: 'MPS-HX40-1102', fromRevision: 'C', toRevision: 'D' } }],
        ['t-hx-po-bar', 'PO-26-0733: 2,400 kg 6082-T6 bar Ø90 from Harzmetall', 'in_progress', 'procurement', -30, -5, 4, {
          type: 'purchase_order',
          priority: 'critical',
          description: 'Confirmed for 28 October. Harzmetall now says 9 November after a saw-line breakdown, but has not confirmed that in writing. HX-40 batch 7 cannot start without this bar.',
          refs: ['x-harzmetall', 'x-c-harz-sales', 'doc-inventory-position'],
          fields: { orderNumber: 'PO-26-0733', partNumber: 'RM-AL6082-D90', quantity: 2400, unit: 'kg', unitPriceEur: 4.2, valueEur: 10080, confirmedDelivery: '2026-10-28', revisedDelivery: '2026-11-09 (verbal)' },
        }],
        ['t-hx-job-batch6', 'Machine HX-40 batch 6 (300 pcs) on Cell 2', 'completed', 'planner', -26, -12, 96, { type: 'production_job', fields: { orderNumber: 'PJ-26-1406', partNumber: 'MPS-HX40-1102', quantity: 300, cell: 'Cell 2', drawingRevision: 'D' } }],
        ['t-hx-insp-batch6', 'Final inspection HX-40 batch 6', 'completed', 'quality', -12, -10, 16, { type: 'inspection', dependsOn: ['t-hx-job-batch6'], refs: ['doc-inspection-procedure'], fields: { lot: 'L26-1406', partNumber: 'MPS-HX40-1102', quantity: 300, sampled: 30, rejected: 0, toleranceUsed: '±0.010 mm (IP-HX40-03)' } }],
        ['t-hx-ncr-027', 'NCR-2026-027: HX-40 main bores oversize on batch 6', 'in_progress', 'quality', -7, 6, 20, {
          type: 'ncr',
          priority: 'critical',
          description: 'Kessler goods-in measured 4 of 30 sampled main bores at 32.007–32.009 mm. The parts pass our procedure (±0.010 mm) but fail drawing revision D (±0.005 mm).',
          refs: ['x-kessler', 'x-c-kessler-sqe', 'doc-ncr-investigation', 'doc-inspection-procedure', 'doc-drawing-rev-note'],
          fields: { ncrNumber: 'NCR-2026-027', partNumber: 'MPS-HX40-1102', lot: 'L26-1406', quantity: 300, customerRejects: 4, source: 'Customer complaint' },
        }],
        ['t-hx-procedure-update', 'Revise inspection procedure IP-HX40-03 to drawing Rev D', 'planned', 'docs', 1, 6, 8, { refs: ['doc-inspection-procedure', 'doc-drawing-rev-note'] }],
        ['t-hx-job-batch7', 'Machine HX-40 batch 7 (300 pcs) on Cell 2', 'planned', 'planner', 2, 16, 96, {
          type: 'production_job',
          priority: 'critical',
          description: 'Cannot start until the 6082 bar on PO-26-0733 arrives. Kessler need date for batch 7 is 20 November.',
          dependsOn: ['t-hx-po-bar'],
          fields: { orderNumber: 'PJ-26-1407', partNumber: 'MPS-HX40-1102', quantity: 300, cell: 'Cell 2', customerNeedDate: '2026-11-20', materialKg: 1900 },
        }],
        ['t-hx-insp-batch7', '100% CMM bore inspection of HX-40 batch 7', 'planned', 'quality', 14, 18, 30, { type: 'inspection', dependsOn: ['t-hx-job-batch7', 't-hx-procedure-update'], fields: { lot: 'L26-1407', partNumber: 'MPS-HX40-1102', quantity: 300 } }],
        ['t-hx-ship-batch7', 'Ship HX-40 batch 7 to Kessler', 'planned', 'accounts', 18, 18, 3, { dependsOn: ['t-hx-insp-batch7'], refs: ['x-kessler'] }],
        ['t-hx-customer-update', 'Draft containment and delivery update for Kessler (human approval)', 'in_progress', 'accounts', -1, 3, 4, { refs: ['x-c-kessler-buyer', 'x-c-kessler-sqe', 'doc-customer-comms-rules'] }],
      ],
    },
    {
      key: 'p-gs12',
      title: 'Voss GS-12 planetary gear set — first series',
      status: 'active',
      phase: 'Production',
      priority: 'critical',
      health: 'at_risk',
      lead: 'eng',
      summary:
        'First series of 400 GS-12 planetary gear sets (sun, three planets, ring and carrier in 42CrMo4, gas nitrided) for Voss Robotik AG (fictional), due 27 November. The first 240 sets are in hobbing and nitriding. The 160-set balance has no steel because Ruhrstahl cut its November allocation. Voss has also asked for a sun gear design change.',
      nextAction: 'Decide on a split delivery or a stockist buy and send Voss an approved status update by 6 November.',
      startDay: -200,
      endDay: 40,
      budgetHours: 760,
      tasks: [
        ['t-gs-quote', 'Q-26-0291: quotation for 400 GS-12 planetary gear sets', 'completed', 'accounts', -200, -192, 12, { type: 'quotation', refs: ['x-voss'], fields: { orderNumber: 'Q-26-0291', partNumber: 'MPS-GS12-SET', quantity: 400, unitPriceEur: 212, valueEur: 84800 } }],
        ['t-gs-so', 'Voss order SO-26-0377: 400 GS-12 gear sets due 27 November', 'completed', 'accounts', -152, -150, 4, { type: 'sales_order', dependsOn: ['t-gs-quote'], refs: ['x-voss', 'x-c-voss-pm'], fields: { orderNumber: 'SO-26-0377', partNumber: 'MPS-GS12-SET', quantity: 400, unitPriceEur: 212, valueEur: 84800, customerDueDate: '2026-11-27' } }],
        ['t-gs-po-steel', 'PO-26-0702: 1,800 kg 42CrMo4 bar Ø60 from Ruhrstahl', 'completed', 'procurement', -90, -42, 4, { type: 'purchase_order', refs: ['x-ruhrstahl'], fields: { orderNumber: 'PO-26-0702', partNumber: 'RM-42CRMO4-D60', quantity: 1800, unit: 'kg', unitPriceEur: 2.35, valueEur: 4230 } }],
        ['t-gs-job-blanks', 'Turn GS-12 gear blanks, first 240 sets (Cell 3)', 'completed', 'planner', -60, -30, 140, { type: 'production_job', dependsOn: ['t-gs-po-steel'], fields: { orderNumber: 'PJ-26-1377A', partNumber: 'MPS-GS12-SET', quantity: 240, cell: 'Cell 3' } }],
        ['t-gs-insp-fai', 'GS-12 first article inspection and gear measurement report', 'completed', 'quality', -32, -26, 24, { type: 'inspection', refs: ['x-voss'], fields: { lot: 'FAI-GS12-01', partNumber: 'MPS-GS12-SET', quantity: 3, result: 'Pass' } }],
        ['t-gs-job-hob', 'Hob and shape GS-12 gears, first 240 sets', 'in_progress', 'planner', -28, 6, 160, { type: 'production_job', dependsOn: ['t-gs-job-blanks'], fields: { orderNumber: 'PJ-26-1377B', partNumber: 'MPS-GS12-SET', quantity: 240, setsHobbed: 90 } }],
        ['t-gs-heat-treat', 'PO-26-0780: gas nitriding of 240 GS-12 sets at Elbtal', 'in_progress', 'procurement', -5, 12, 3, { type: 'purchase_order', refs: ['x-elbtal', 'x-c-elbtal'], fields: { orderNumber: 'PO-26-0780', partNumber: 'MPS-GS12-SET', quantity: 240, unitPriceEur: 18, valueEur: 4320 } }],
        ['t-gs-po-steel-balance', 'PO-26-0761: 1,200 kg 42CrMo4 bar Ø60 balance from Ruhrstahl', 'blocked', 'procurement', -20, 10, 4, {
          type: 'purchase_order',
          priority: 'critical',
          description: 'Ruhrstahl used the allocation clause in its agreement and cut November deliveries by 40 per cent. No date is confirmed for this balance; best case 16 November.',
          refs: ['x-ruhrstahl', 'x-c-ruhr-sales', 'doc-inventory-position'],
          fields: { orderNumber: 'PO-26-0761', partNumber: 'RM-42CRMO4-D60', quantity: 1200, unit: 'kg', unitPriceEur: 2.35, valueEur: 2820 },
        }],
        ['t-gs-job-balance', 'Turn, hob and shape GS-12 balance (160 sets)', 'planned', 'planner', 8, 24, 180, { type: 'production_job', dependsOn: ['t-gs-po-steel-balance'], fields: { orderNumber: 'PJ-26-1377C', partNumber: 'MPS-GS12-SET', quantity: 160 } }],
        ['t-gs-insp-final', 'Final inspection of the first 240 GS-12 sets', 'planned', 'quality', 13, 18, 30, { type: 'inspection', dependsOn: ['t-gs-heat-treat', 't-gs-job-hob'], fields: { lot: 'L26-1377A', partNumber: 'MPS-GS12-SET', quantity: 240 } }],
        ['t-gs-ecr', 'ECR-2026-011: Voss request for a case-hardened 18CrNiMo7-6 sun gear', 'in_progress', 'eng', -5, 10, 24, { type: 'ecr', refs: ['x-voss', 'x-c-voss-eng', 'doc-ecr-gs12'], fields: { ecrNumber: 'ECR-2026-011', partNumber: 'MPS-GS12-SUN', requestedBy: 'Voss design engineering' } }],
        ['t-gs-delivery-commit', 'Draft GS-12 status update and delivery proposal for Voss (human approval)', 'planned', 'accounts', 0, 4, 4, { refs: ['x-c-voss-pm', 'doc-gs12-delivery-plan', 'doc-customer-comms-rules'] }],
      ],
    },
    {
      key: 'p-br200',
      title: 'Altmark BR-200 mounting bracket family',
      status: 'active',
      phase: 'Blanket order 2026',
      priority: 'high',
      health: 'attention',
      lead: 'planner',
      summary:
        'BR-200 aluminium mounting brackets for Altmark Conveyor Systems (fictional) under a 2,000-piece blanket order, made on Cell 1 in lots of 500. Slot-edge burrs caused a complaint on lot 21. CAPA-2026-014 was closed as effective, but burrs are back on lots 22 and 23.',
      nextAction: 'Reopen CAPA-2026-014, contain lot 23 and trial deburring in the program.',
      startDay: -112,
      endDay: 120,
      budgetHours: 360,
      tasks: [
        ['t-br-so', 'Altmark blanket order SO-26-0402: 2,000 BR-200 brackets', 'completed', 'accounts', -112, -110, 4, { type: 'sales_order', refs: ['x-altmark'], fields: { orderNumber: 'SO-26-0402', partNumber: 'MPS-BR200', quantity: 2000, unitPriceEur: 14.8, valueEur: 29600 } }],
        ['t-br-job-lot21', 'BR-200 lot 21 (500 pcs) on Cell 1', 'completed', 'planner', -72, -62, 60, { type: 'production_job', fields: { orderNumber: 'PJ-26-1421', partNumber: 'MPS-BR200', quantity: 500, cell: 'Cell 1' } }],
        ['t-br-ncr-019', 'NCR-2026-019: burrs on BR-200 slot edges (lot 21)', 'completed', 'quality', -55, -46, 14, { type: 'ncr', refs: ['x-altmark', 'x-c-altmark-qa'], fields: { ncrNumber: 'NCR-2026-019', partNumber: 'MPS-BR200', lot: 'L26-1421', quantity: 500, customerRejects: 46 } }],
        ['t-br-capa-014', 'CAPA-2026-014: slot-edge burrs on BR-200', 'completed', 'quality', -46, -20, 26, { type: 'capa', dependsOn: ['t-br-ncr-019'], refs: ['doc-capa-report'], fields: { capaNumber: 'CAPA-2026-014', partNumber: 'MPS-BR200', closedAs: 'Effective' } }],
        ['t-br-job-lot22', 'BR-200 lot 22 (500 pcs) on Cell 1', 'completed', 'planner', -30, -18, 60, { type: 'production_job', fields: { orderNumber: 'PJ-26-1422', partNumber: 'MPS-BR200', quantity: 500, cell: 'Cell 1' } }],
        ['t-br-insp-lot22', 'Final inspection BR-200 lot 22', 'completed', 'quality', -18, -16, 6, { type: 'inspection', dependsOn: ['t-br-job-lot22'], fields: { lot: 'L26-1422', partNumber: 'MPS-BR200', quantity: 500, sampled: 50, rejected: 0, edgeCondition: 'Not recorded' } }],
        ['t-br-job-lot23', 'BR-200 lot 23 (500 pcs) on Cell 1', 'in_progress', 'planner', -6, 5, 60, { type: 'production_job', fields: { orderNumber: 'PJ-26-1423', partNumber: 'MPS-BR200', quantity: 500, cell: 'Cell 1' } }],
        ['t-br-ncr-031', 'NCR-2026-031: BR-200 slot-edge burrs again (lot 22 returns, lot 23 in process)', 'in_progress', 'quality', -3, 8, 12, {
          type: 'ncr',
          priority: 'high',
          description: 'Altmark returned 38 brackets from lot 22 with slot-edge burrs, and the in-process check on lot 23 found burrs on 9 of 40 parts. CAPA-2026-014 was closed as effective on 13 October.',
          refs: ['x-altmark', 'x-c-altmark-qa', 'doc-capa-report'],
          fields: { ncrNumber: 'NCR-2026-031', partNumber: 'MPS-BR200', lot: 'L26-1422 / L26-1423', quantity: 38, customerRejects: 38 },
        }],
        ['t-br-capa-reopen', 'Reopen CAPA-2026-014 and verify with edge-condition data', 'planned', 'quality', 3, 20, 20, { type: 'capa', dependsOn: ['t-br-ncr-031'], refs: ['doc-capa-report'], fields: { capaNumber: 'CAPA-2026-014' } }],
        ['t-br-deburr-toolpath', 'Trial chamfer-and-deburr tool path for BR-200 slots on Cell 1', 'planned', 'eng', 4, 12, 12],
      ],
    },
    {
      key: 'p-rfq-nordhafen',
      title: 'Nordhafen GB-70 gripper body — quotation',
      status: 'active',
      phase: 'Quotation',
      priority: 'high',
      health: 'on_track',
      lead: 'accounts',
      summary:
        'Request for quotation RFQ-NH-2611 from Nordhafen Packaging Machines (fictional), a new customer: 3,000 GB-70 pneumatic gripper bodies a year in hard-anodised 7075. Quote due 12 November. The preferred route depends on Cell 4, which is not yet proven.',
      nextAction: 'Finish feasibility and costing, test the price against the margin floor, and put the quotation up for approval.',
      startDay: -6,
      endDay: 10,
      budgetHours: 120,
      tasks: [
        ['t-rfq-receive', 'Log RFQ-NH-2611 from Nordhafen: GB-70 gripper bodies', 'completed', 'accounts', -6, -5, 2, { refs: ['x-nordhafen', 'x-c-nordhafen-buyer', 'doc-rfq-nordhafen'], fields: { rfqNumber: 'RFQ-NH-2611', partNumber: 'NH-GB70-A', quantity: 3000, quoteDue: '2026-11-12' } }],
        ['t-rfq-feasibility', 'Manufacturing feasibility review for GB-70', 'in_progress', 'eng', -4, 4, 12, { refs: ['doc-rfq-nordhafen'] }],
        ['t-rfq-cycle-time', 'Estimate GB-70 cycle times and fixture cost', 'in_progress', 'planner', -3, 5, 10],
        ['t-rfq-material-quote', 'Request 7075 bar and hard-anodise prices', 'in_progress', 'procurement', -3, 3, 4, { refs: ['x-harzmetall', 'x-oberland'] }],
        ['t-rfq-costing', 'Build the GB-70 cost and margin check', 'planned', 'finance', 4, 7, 8, { dependsOn: ['t-rfq-feasibility', 't-rfq-cycle-time', 't-rfq-material-quote'], refs: ['doc-pricing-model'] }],
        ['t-rfq-quotation', 'Q-26-0344: quotation for 3,000 GB-70 gripper bodies a year', 'planned', 'accounts', 7, 9, 6, { type: 'quotation', dependsOn: ['t-rfq-costing'], refs: ['x-nordhafen'], fields: { orderNumber: 'Q-26-0344', partNumber: 'NH-GB70-A', quantity: 3000, unitPriceEur: 31.4, valueEur: 94200, fixtureChargeEur: 6800 } }],
        ['t-rfq-send', 'Send the quotation to Nordhafen (human approval)', 'planned', 'accounts', 10, 10, 1, { dependsOn: ['t-rfq-quotation'], refs: ['x-c-nordhafen-buyer', 'doc-customer-comms-rules'] }],
      ],
    },
    {
      key: 'p-cell4',
      title: 'Cell 4 five-axis machining cell — commissioning',
      status: 'active',
      phase: 'Commissioning',
      priority: 'high',
      health: 'attention',
      lead: 'eng',
      summary:
        'Commissioning of a five-axis machining centre as Cell 4, planned at 360 engineering and production hours. HX-40 is the first part to move. Fixture redesign and CAM porting have pushed task estimates well over the planned hours, and the HX-40 prove-out cannot start before 14 November.',
      nextAction: 'Decide whether to approve the extra hours and confirm the 14 November prove-out date.',
      startDay: -80,
      endDay: 30,
      budgetHours: 360,
      tasks: [
        ['t-c4-install', 'Install and level the five-axis machining centre in Cell 4', 'completed', 'eng', -80, -66, 60],
        ['t-c4-acceptance', 'Machine acceptance test with the builder', 'completed', 'eng', -64, -58, 24, { dependsOn: ['t-c4-install'] }],
        ['t-c4-calibration', 'Volumetric calibration and probe set-up', 'completed', 'quality', -56, -50, 20, { dependsOn: ['t-c4-acceptance'], refs: ['x-weser'] }],
        ['t-c4-tooling-po', 'PO-26-0790: Cell 4 tool holders and cutters from Präzisa', 'completed', 'procurement', -45, -30, 3, { type: 'purchase_order', refs: ['x-prazisa'], fields: { orderNumber: 'PO-26-0790', partNumber: 'TK-CELL4-KIT', quantity: 64, unitPriceEur: 145, valueEur: 9280 } }],
        ['t-c4-fixtures', 'Design and build HX-40 fixtures for Cell 4', 'in_progress', 'eng', -40, 8, 90, { description: 'Second fixture design after the first distorted the 2.5 mm window wall by up to 0.03 mm under clamping. Estimate raised from 40 to 90 hours.', refs: ['doc-cell4-commissioning'] }],
        ['t-c4-cam', 'Port HX-40 CAM programs to the five-axis post-processor', 'in_progress', 'eng', -30, 10, 80, { description: 'Probing cycles need custom macros. Estimate raised from 40 to 80 hours.' }],
        ['t-c4-operator-training', 'Train four operators on Cell 4', 'in_progress', 'planner', -14, 14, 64],
        ['t-c4-prove-out', 'Prove out HX-40 on Cell 4 (capability run, 50 pcs)', 'planned', 'quality', 12, 20, 60, { type: 'inspection', dependsOn: ['t-c4-fixtures', 't-c4-cam'], fields: { partNumber: 'MPS-HX40-1102', quantity: 50, targetCpk: 1.67 } }],
        ['t-c4-work-instructions', 'Write Cell 4 set-up sheets and work instructions', 'planned', 'docs', 8, 22, 40],
        ['t-c4-process-change', 'Draft process change notification for Kessler (human approval)', 'planned', 'accounts', 22, 26, 6, { dependsOn: ['t-c4-prove-out'], refs: ['x-kessler', 'doc-customer-comms-rules'] }],
      ],
    },
    {
      key: 'p-supply',
      title: 'Supply resilience and dual sourcing 2026–27',
      status: 'active',
      phase: 'Supplier development',
      priority: 'high',
      health: 'attention',
      lead: 'procurement',
      summary:
        'Reduce exposure to single-source bar stock after repeated late deliveries from Harzmetall and the Ruhrstahl allocation cut. Covers the quarterly scorecard, safety stock, recovery plans with current suppliers and qualification of a second aluminium source.',
      nextAction: 'Agree a recovery plan with Harzmetall and propose a safety-stock policy to the operations review.',
      startDay: -60,
      endDay: 120,
      budgetHours: 300,
      tasks: [
        ['t-sup-scorecard-q3', 'Publish the Q3 supplier scorecard', 'completed', 'procurement', -30, -24, 12, { refs: ['doc-supplier-scorecard'] }],
        ['t-sup-po-anodise', 'PO-26-0771: clear anodise of HX-40 batch 6 at Oberland', 'completed', 'procurement', -12, -10, 2, { type: 'purchase_order', refs: ['x-oberland'], fields: { orderNumber: 'PO-26-0771', partNumber: 'MPS-HX40-1102', quantity: 300, unitPriceEur: 6.4, valueEur: 1920 } }],
        ['t-sup-harz-recovery', 'Agree a delivery recovery plan with Harzmetall', 'in_progress', 'procurement', -3, 2, 6, { refs: ['x-harzmetall', 'x-c-harz-sales', 'doc-supplier-terms'] }],
        ['t-sup-po-fasteners', 'PO-26-0785: M6 thread inserts from Saalfeld', 'in_progress', 'procurement', -4, 4, 1, { type: 'purchase_order', refs: ['x-saalfeld'], fields: { orderNumber: 'PO-26-0785', partNumber: 'FX-M6-INSERT', quantity: 5000, unitPriceEur: 0.18, valueEur: 900 } }],
        ['t-sup-safety-stock', 'Review safety stock for 6082 and 42CrMo4 bar', 'in_progress', 'planner', -5, 6, 10, { refs: ['doc-inventory-position'] }],
        ['t-sup-ruhr-review', 'Allocation review meeting with Ruhrstahl', 'planned', 'procurement', 3, 3, 4, { refs: ['x-ruhrstahl', 'x-c-ruhr-sales'] }],
        ['t-sup-second-al', 'Qualify Neckarwerk as a second aluminium bar source', 'in_progress', 'procurement', -20, 40, 30, { refs: ['x-neckarwerk'] }],
        ['t-sup-terms-renewal', 'Negotiate 2027 frame agreement terms with Harzmetall', 'planned', 'procurement', 15, 45, 16, { refs: ['x-harzmetall', 'doc-supplier-terms'] }],
        ['t-sup-freight', 'Retender the regional freight contract', 'backlog', 'procurement', 30, 60, 12, { refs: ['x-lausitz'] }],
      ],
    },
    {
      key: 'p-quality',
      title: 'Control plans and CAPA discipline',
      status: 'active',
      phase: 'Improvement',
      priority: 'medium',
      health: 'attention',
      lead: 'quality',
      summary:
        'Bring inspection procedures and control plans in line with current drawings and decisions, prove gauge capability, and make corrective-action closure depend on inspection data. Prompted by the HX-40 and BR-200 complaints in October.',
      nextAction: 'Finish the air gauge R&R and update the HX-40 control plan.',
      startDay: -60,
      endDay: 60,
      budgetHours: 240,
      tasks: [
        ['t-q-control-plan-hx', 'Issue HX-40 control plan revision 3', 'completed', 'quality', -60, -52, 16, { refs: ['doc-control-plan-hx40'] }],
        ['t-q-cmm-calibration', 'Annual CMM calibration by Weser Metrology', 'completed', 'quality', -40, -38, 6, { refs: ['x-weser', 'x-c-weser'] }],
        ['t-q-ncr-trend', 'Quarterly NCR trend analysis', 'in_progress', 'quality', -6, 3, 8, { refs: ['doc-quality-report-oct'] }],
        ['t-q-capa-016', 'CAPA-2026-016: inspection documents not updated after drawing changes', 'in_progress', 'quality', -5, 14, 18, { type: 'capa', refs: ['doc-ncr-investigation', 'doc-inspection-procedure'], fields: { capaNumber: 'CAPA-2026-016', source: 'NCR-2026-027' } }],
        ['t-q-msa-bore-gauge', 'Gauge R&R on the HX-40 air gauge AG-32', 'in_progress', 'quality', -4, 4, 12, { type: 'inspection', fields: { gauge: 'AG-32', operators: 3, parts: 10, trials: 3 } }],
        ['t-q-control-plan-update', 'Update the HX-40 control plan to the current sampling decision and Rev D', 'planned', 'docs', 2, 10, 10, { refs: ['doc-control-plan-hx40'] }],
        ['t-q-capa-review', 'Monthly CAPA effectiveness review', 'planned', 'quality', 5, 5, 4],
        ['t-q-customer-audit-prep', 'Prepare for the Kessler supplier process audit', 'planned', 'quality', 10, 30, 30, { refs: ['x-kessler'] }],
      ],
    },
    {
      key: 'p-oee',
      title: 'OEE and set-up reduction programme',
      status: 'active',
      phase: 'Wave 2',
      priority: 'medium',
      health: 'on_track',
      lead: 'planner',
      summary:
        'Raise overall equipment effectiveness on Cells 1–3 from 58 per cent to 70 per cent by June 2027 through set-up reduction, presetting and standard downtime codes. Cell 2 rose to 66 per cent after wave 1.',
      nextAction: 'Run the Cell 1 set-up workshop and rebalance November load.',
      startDay: -150,
      endDay: 90,
      budgetHours: 280,
      tasks: [
        ['t-oee-baseline', 'Baseline OEE on Cells 1–3', 'completed', 'planner', -150, -130, 30],
        ['t-oee-smed-cell2', 'Set-up reduction workshop on Cell 2', 'completed', 'eng', -100, -90, 24, { dependsOn: ['t-oee-baseline'] }],
        ['t-oee-tool-presetting', 'Introduce off-machine tool presetting', 'completed', 'eng', -85, -60, 40],
        ['t-oee-downtime-codes', 'Standardise downtime reason codes', 'completed', 'planner', -60, -50, 10],
        ['t-oee-dashboard', 'Weekly OEE and scrap board for the shop floor', 'in_progress', 'planner', -20, 6, 16],
        ['t-oee-capacity-realloc', 'Rebalance November load between Cells 1, 2, 3 and 4', 'in_progress', 'planner', -2, 4, 8, { refs: ['doc-capacity-plan'] }],
        ['t-oee-maint-cell3', 'Planned spindle maintenance on Cell 3', 'planned', 'eng', 9, 10, 16],
        ['t-oee-smed-cell1', 'Set-up reduction workshop on Cell 1', 'planned', 'eng', 10, 15, 24],
      ],
    },
    {
      key: 'p-fair',
      title: 'Rheinfeld Automation Fair 2027 and technical series',
      status: 'active',
      phase: 'Preparation',
      priority: 'medium',
      health: 'on_track',
      lead: 'accounts',
      summary:
        'Exhibit at the Rheinfeld Automation Fair (fictional) in March 2027 and build interest beforehand with a six-part LinkedIn technical series on precision machining. No customer part is shown without written consent.',
      nextAction: 'Finish part 3 of the technical series and ask Kessler for consent to show HX-40.',
      startDay: -90,
      endDay: 140,
      budgetHours: 220,
      tasks: [
        ['t-fair-booth-booking', 'Book a stand at Rheinfeld Automation Fair (March 2027)', 'completed', 'accounts', -90, -85, 4, { refs: ['x-messe', 'x-c-messe'] }],
        ['t-fair-linkedin-series', 'Plan the LinkedIn technical series (six posts)', 'in_progress', 'docs', -50, 10, 20, { refs: ['doc-tech-article-draft'] }],
        ['t-fair-article-thinwall', 'Write part 3: machining thin-wall aluminium housings', 'in_progress', 'docs', -10, 6, 12, { refs: ['doc-tech-article-draft'] }],
        ['t-fair-customer-consent', 'Ask Kessler for consent to show HX-40 on the stand', 'planned', 'accounts', 5, 20, 2, { refs: ['x-c-kessler-buyer'] }],
        ['t-fair-brochure', 'Update the capability brochure', 'backlog', 'docs', 30, 60, 24],
        ['t-fair-demo-parts', 'Machine display parts for the stand', 'planned', 'planner', 40, 70, 24],
        ['t-fair-leads-plan', 'Lead follow-up plan for the fair', 'backlog', 'accounts', 60, 90, 8],
      ],
    },
    {
      key: 'p-sh20-eol',
      title: 'Brennecke SH-20 sensor housing — end of life',
      status: 'completed',
      phase: 'Closed',
      priority: 'low',
      health: 'completed',
      lead: 'accounts',
      summary:
        'Closed programme. Brennecke Linear Systems (fictional) ended the SH-20 sensor housing with a last-time buy of 1,500 pieces, made and shipped in one lot. 120 pieces are held as spares.',
      nextAction: 'None. Spares call-offs are handled as normal sales orders.',
      startDay: -265,
      endDay: -175,
      budgetHours: 160,
      tasks: [
        ['t-sh-ltb-quote', 'Q-26-0122: last-time-buy quotation for 1,500 SH-20 housings', 'completed', 'accounts', -265, -258, 4, { type: 'quotation', refs: ['x-brennecke'], fields: { orderNumber: 'Q-26-0122', partNumber: 'MPS-SH20', quantity: 1500, unitPriceEur: 22.6, valueEur: 33900 } }],
        ['t-sh-ltb-so', 'Brennecke order SO-26-0161: SH-20 last-time buy', 'completed', 'accounts', -252, -250, 2, { type: 'sales_order', refs: ['x-brennecke', 'x-c-brennecke'], fields: { orderNumber: 'SO-26-0161', partNumber: 'MPS-SH20', quantity: 1500, unitPriceEur: 22.6, valueEur: 33900 } }],
        ['t-sh-ltb-job', 'Machine the SH-20 last-time-buy lot (1,500 pcs)', 'completed', 'planner', -232, -202, 70, { type: 'production_job', dependsOn: ['t-sh-ltb-so'], fields: { orderNumber: 'PJ-26-1161', partNumber: 'MPS-SH20', quantity: 1500, cell: 'Cell 1' } }],
        ['t-sh-insp', 'Final inspection of the SH-20 last-time-buy lot', 'completed', 'quality', -202, -198, 10, { type: 'inspection', dependsOn: ['t-sh-ltb-job'], fields: { lot: 'L26-1161', partNumber: 'MPS-SH20', quantity: 1500, sampled: 125, rejected: 1 } }],
        ['t-sh-archive', 'Archive SH-20 programs, fixtures and drawings', 'completed', 'docs', -190, -180, 8],
        ['t-sh-fixture-release', 'Release SH-20 fixtures for reuse or scrap', 'completed', 'eng', -180, -175, 4],
      ],
    },
  ],

  externals: [
    { key: 'x-kessler', kind: 'organisation', title: 'Kessler Automation GmbH (fictional)', type: 'customer', status: 'active', notes: 'Largest customer. Electric actuators for factory automation. Buys the HX-40 housing under call-off SO-26-0418. Strict on drawing revisions and process change notification.', website: 'https://kessler-automation.example.com', fields: { customerSince: '2024', annualValueEur: 310000 } },
    { key: 'x-voss', kind: 'organisation', title: 'Voss Robotik AG (fictional)', type: 'customer', status: 'active', notes: 'Robot joint maker. GS-12 planetary gear set first series of 400 sets due 27 November. Forecasts 1,600 sets in 2027.', website: 'https://voss-robotik.example.com', fields: { customerSince: '2026', annualValueEur: 85000 } },
    { key: 'x-altmark', kind: 'organisation', title: 'Altmark Conveyor Systems (fictional)', type: 'customer', status: 'active', notes: 'Conveyor builder and the oldest customer. BR-200 bracket family under a 2,000-piece blanket order. Returned 38 brackets from lot 22 for burrs.', website: 'https://altmark-conveyor.example.com', fields: { customerSince: '2019', annualValueEur: 64000 } },
    { key: 'x-nordhafen', kind: 'organisation', title: 'Nordhafen Packaging Machines (fictional)', type: 'customer', status: 'prospect', notes: 'Packaging machine builder. Sent RFQ-NH-2611 for 3,000 GB-70 gripper bodies a year. New to Meridian.', website: 'https://nordhafen-packaging.example.com' },
    { key: 'x-brennecke', kind: 'organisation', title: 'Brennecke Linear Systems (fictional)', type: 'customer', status: 'active', notes: 'Linear guide maker. SH-20 ended with a last-time buy; occasional spares call-offs.', website: 'https://brennecke-linear.example.com' },
    { key: 'x-talvik', kind: 'organisation', title: 'Talvik Motion Oy (fictional)', type: 'customer', status: 'prospect', notes: 'Linear-module maker opening a new plant; looking for aluminium housing suppliers.', website: 'https://talvik-motion.example.net' },
    { key: 'x-harzmetall', kind: 'organisation', title: 'Harzmetall Aluminium (fictional)', type: 'supplier', status: 'active', notes: 'Only qualified source of 6082 and 7075 bar. Frame agreement for 2026. Missed three confirmed dates in Q3 and PO-26-0733 in October.', website: 'https://harzmetall.example.com', fields: { category: 'Aluminium bar', scorecardQ3: 'Amber' } },
    { key: 'x-ruhrstahl', kind: 'organisation', title: 'Ruhrstahl Bar & Forge (fictional)', type: 'supplier', status: 'active', notes: '42CrMo4 and alloy steel bar. Cut November allocation by 40 per cent under its allocation clause.', website: 'https://ruhrstahl-bar.example.com', fields: { category: 'Steel bar', scorecardQ3: 'Green' } },
    { key: 'x-elbtal', kind: 'organisation', title: 'Elbtal Heat Treatment (fictional)', type: 'supplier', status: 'active', notes: 'Gas nitriding of GS-12 gears; offers case hardening but has not run it on our parts.', website: 'https://elbtal-heat.example.com', fields: { category: 'Heat treatment', scorecardQ3: 'Green' } },
    { key: 'x-oberland', kind: 'organisation', title: 'Oberland Anodising (fictional)', type: 'supplier', status: 'active', notes: 'Clear anodise of HX-40 and BR-200 with bore masking. Quotes hard anodise as a separate process.', website: 'https://oberland-anodising.example.com', fields: { category: 'Surface treatment', scorecardQ3: 'Amber' } },
    { key: 'x-saalfeld', kind: 'organisation', title: 'Saalfeld Fasteners (fictional)', type: 'supplier', status: 'active', notes: 'Thread inserts and fasteners. Reliable; 100 per cent on time in Q3.', website: 'https://saalfeld-fasteners.example.com' },
    { key: 'x-prazisa', kind: 'organisation', title: 'Präzisa Tooling (fictional)', type: 'supplier', status: 'active', notes: 'Cutting tools and holders. Late only on special form tools.', website: 'https://praezisa-tooling.example.com', fields: { category: 'Tooling', scorecardQ3: 'Amber' } },
    { key: 'x-weser', kind: 'organisation', title: 'Weser Metrology Services (fictional)', type: 'supplier', status: 'active', notes: 'CMM calibration and Cell 4 volumetric calibration.', website: 'https://weser-metrology.example.com' },
    { key: 'x-lausitz', kind: 'organisation', title: 'Lausitz Logistics (fictional)', type: 'supplier', status: 'active', notes: 'Regional freight. Contract up for retender in 2027.', website: 'https://lausitz-logistics.example.com' },
    { key: 'x-neckarwerk', kind: 'organisation', title: 'Neckarwerk Leichtmetall (fictional)', type: 'supplier', status: 'prospect', notes: 'Candidate second source for 6082 bar. Sample bar under test; no prices agreed.', website: 'https://neckarwerk.example.com' },
    { key: 'x-messe', kind: 'organisation', title: 'Rheinfeld Messe (fictional)', type: 'agency', status: 'active', notes: 'Organiser of the Rheinfeld Automation Fair, March 2027. Stand deposit paid.', website: 'https://rheinfeld-messe.example.org' },
    { key: 'x-lindenfeld-uas', kind: 'organisation', title: 'Lindenfeld University of Applied Sciences (fictional)', type: 'partner', status: 'active', notes: 'Hosts two Meridian apprentices a year and lends its surface roughness lab for disputes.', website: 'https://lindenfeld-uas.example.org' },
    { key: 'x-c-kessler-buyer', kind: 'contact', title: 'Jana Reuter', type: 'Senior Buyer', status: 'active', notes: 'Owns the HX-40 call-off. Expects batch 7 on 20 November and early warning of any change.', organisationKey: 'x-kessler', email: 'jana.reuter@kessler-automation.example.com' },
    { key: 'x-c-kessler-sqe', kind: 'contact', title: 'Florian Matthiesen', type: 'Supplier Quality Engineer', status: 'active', notes: 'Raised the HX-40 batch 6 bore complaint. Wants an 8D with containment within ten working days.', organisationKey: 'x-kessler', email: 'florian.matthiesen@kessler-automation.example.com' },
    { key: 'x-c-voss-pm', kind: 'contact', title: 'Ingrid Sæther', type: 'Project Buyer', status: 'active', notes: 'Asked for a GS-12 status update by 6 November.', organisationKey: 'x-voss', email: 'ingrid.saether@voss-robotik.example.com' },
    { key: 'x-c-voss-eng', kind: 'contact', title: 'Dr Rafael Okafor', type: 'Design Engineer', status: 'active', notes: 'Raised ECR-2026-011 for a case-hardened sun gear.', organisationKey: 'x-voss', email: 'rafael.okafor@voss-robotik.example.com' },
    { key: 'x-c-altmark-qa', kind: 'contact', title: 'Petra Wendisch', type: 'Quality Lead', status: 'active', notes: 'Accepted the CAPA-2026-014 8D in October; now asking why burrs are back.', organisationKey: 'x-altmark', email: 'petra.wendisch@altmark-conveyor.example.com' },
    { key: 'x-c-nordhafen-buyer', kind: 'contact', title: 'Sören Albrecht', type: 'Purchasing Manager', status: 'active', notes: 'Sent RFQ-NH-2611. Wants a quote by 12 November.', organisationKey: 'x-nordhafen', email: 'soeren.albrecht@nordhafen-packaging.example.com' },
    { key: 'x-c-brennecke', kind: 'contact', title: 'Mira Castellano', type: 'Category Manager', status: 'active', notes: 'Handles SH-20 spares call-offs.', organisationKey: 'x-brennecke', email: 'mira.castellano@brennecke-linear.example.com' },
    { key: 'x-c-talvik', kind: 'contact', title: 'Eero Lindholm', type: 'Head of Sourcing', status: 'active', notes: 'Met at a regional supplier day; open to a capability visit in 2027.', organisationKey: 'x-talvik', email: 'eero.lindholm@talvik-motion.example.net' },
    { key: 'x-c-harz-sales', kind: 'contact', title: 'Dieter Kamphausen', type: 'Account Manager', status: 'active', notes: 'Gave a verbal 9 November date for PO-26-0733; written confirmation outstanding.', organisationKey: 'x-harzmetall', email: 'dieter.kamphausen@harzmetall.example.com' },
    { key: 'x-c-ruhr-sales', kind: 'contact', title: 'Agnieszka Wróbel', type: 'Inside Sales', status: 'active', notes: 'Notified the allocation cut; best case for the balance is 16 November.', organisationKey: 'x-ruhrstahl', email: 'agnieszka.wrobel@ruhrstahl-bar.example.com' },
    { key: 'x-c-elbtal', kind: 'contact', title: 'Holger Pfannenstiel', type: 'Plant Manager', status: 'active', notes: 'Offers a four-day express nitriding service at extra cost.', organisationKey: 'x-elbtal', email: 'holger.pfannenstiel@elbtal-heat.example.com' },
    { key: 'x-c-oberland', kind: 'contact', title: 'Yusuf Demirci', type: 'Customer Service', status: 'active', notes: 'Pricing the GB-70 hard anodise.', organisationKey: 'x-oberland', email: 'yusuf.demirci@oberland-anodising.example.com' },
    { key: 'x-c-weser', kind: 'contact', title: 'Clara Fenwick-Roth', type: 'Calibration Coordinator', status: 'active', notes: 'Schedules CMM and Cell 4 calibration visits.', organisationKey: 'x-weser', email: 'clara.fenwick-roth@weser-metrology.example.com' },
    { key: 'x-c-messe', kind: 'contact', title: 'Beatriz Santos-Keller', type: 'Exhibitor Manager', status: 'active', notes: 'Rheinfeld fair exhibitor contact; stand plans due in January.', organisationKey: 'x-messe', email: 'beatriz.santos-keller@rheinfeld-messe.example.org' },
  ],

  decisions: [
    { key: 'd-founding-focus', title: 'Specialise in prismatic and gear parts for automation customers', kind: 'decision', status: 'accepted', day: -4200, context: 'The founders ran a general jobbing shop and competed on price for one-off work.', decision: 'Focus on repeat batch work for automation equipment builders: housings, brackets and gear sets.', consequences: 'Fewer, deeper customer relationships; the workshop depends on a handful of accounts.' },
    { key: 'd-no-own-heat-treat', title: 'Subcontract heat treatment rather than build an in-house furnace', kind: 'decision', status: 'accepted', day: -1500, context: 'A nitriding furnace was quoted at EUR 380,000 with a dedicated operator.', decision: 'Use regional heat treaters under purchase orders.', consequences: 'Heat-treatment lead time sits on the critical path of every gear job.' },
    { key: 'd-no-weekend-shifts', title: 'No routine Saturday shifts; overtime only with Operations Director approval', kind: 'decision', status: 'accepted', day: -400, context: 'Saturday shifts in 2025 raised scrap and staff turnover.', decision: 'Plan on two shifts, Monday to Friday. Saturday work needs Operations Director approval for a named job.', consequences: 'Capacity shortfalls are solved by resequencing, splitting or customer agreement before overtime.' },
    { key: 'd-harz-single-source', title: 'Buy 6082 bar from Harzmetall under a single frame agreement', kind: 'decision', status: 'accepted', day: -500, projectKey: 'p-supply', context: 'Consolidating aluminium spend gave a lower conversion price.', decision: 'Sign a 2026 frame agreement with Harzmetall for all 6082 and 7075 bar.', consequences: 'Single-source exposure on the material behind HX-40, BR-200 and any 7075 work.' },
    { key: 'd-dual-source-al', title: 'Qualify a second aluminium bar supplier by Q1 2027', kind: 'decision', status: 'accepted', day: -40, projectKey: 'p-supply', context: 'Harzmetall missed three confirmed dates in Q3.', decision: 'Test and approve Neckarwerk Leichtmetall as a second source for 6082 bar by March 2027.', consequences: 'Weakens the Harzmetall volume discount; needs sample machining and anodise trials.' },
    { key: 'd-safety-stock', title: 'Hold four weeks of safety stock for 6082 and 42CrMo4 bar', kind: 'decision', status: 'proposed', day: -3, projectKey: 'p-supply', context: 'Both bars are below the two-week safety stock set in 2024, and both suppliers are unreliable this quarter.', decision: 'Proposed: raise safety stock to four weeks of usage for Ø90 6082 and Ø60 42CrMo4 bar.', consequences: 'About EUR 9,000 more working capital; storage for roughly 2.4 t of extra bar.' },
    { key: 'd-ruhr-allocation', title: 'Accept the reduced Ruhrstahl allocation and give GS-12 priority', kind: 'decision', status: 'accepted', day: -12, projectKey: 'p-gs12', context: 'Ruhrstahl invoked its allocation clause for November.', decision: 'Use all available 42CrMo4 for GS-12 and defer other steel work.', consequences: 'The 160-set GS-12 balance still has no steel.' },
    { key: 'd-gs12-nitriding', title: 'Nitride GS-12 gears at Elbtal Heat Treatment', kind: 'decision', status: 'accepted', day: -180, projectKey: 'p-gs12', context: 'Voss specified 42CrMo4 nitrided; Elbtal has capacity and is close.', decision: 'Gas nitride all GS-12 gears at Elbtal under purchase orders.', consequences: 'Eight working days turnaround on the critical path.' },
    { key: 'd-gs12-split-delivery', title: 'Offer Voss a split GS-12 delivery: 240 sets on 27 November, 160 by 11 December', kind: 'decision', status: 'proposed', day: -2, projectKey: 'p-gs12', context: 'The 160-set balance cannot ship by 27 November even in the best case.', decision: 'Proposed: ship 240 sets on the due date and offer the balance by 11 December, with a stockist buy as a fallback.', consequences: 'Needs Voss agreement; any proposal to Voss needs human approval.' },
    { key: 'd-ecr-gs12-assess', title: 'Assess ECR-2026-011 before quoting a price or date', kind: 'decision', status: 'accepted', day: -5, projectKey: 'p-gs12', context: 'Voss asked for a case-hardened sun gear; the route needs grinding we do not have.', decision: 'Assess cost, lead time and suppliers for 2027 effectivity; do not apply it to SO-26-0377.', consequences: 'No reply to Voss on the change until the assessment is reviewed.' },
    { key: 'd-bore-1in10', title: 'Sample HX-40 main bores one part in ten', kind: 'decision', status: 'superseded', day: -300, projectKey: 'p-hx40', context: 'The revision C band of ±0.010 mm was held comfortably by Cell 2.', decision: 'Check the main bore on one part in ten on the air gauge, plus first-off and last-off on the CMM.', consequences: 'A drift inside a batch can pass undetected between samples.' },
    { key: 'd-bore-100pct', title: 'Measure every HX-40 main bore until capability is proven', kind: 'decision', status: 'accepted', day: -6, projectKey: 'p-hx40', supersedes: 'd-bore-1in10', context: 'Kessler rejected oversize bores from batch 6, and capability against the revision D band of ±0.005 mm has not been shown.', decision: 'Measure every main bore on the CMM until a capability run shows Cpk of at least 1.67 against revision D.', consequences: 'About 30 extra CMM hours per batch; the control plan and procedure must change.' },
    { key: 'd-accept-rev-d', title: 'Accept HX-40 drawing Rev D with the ±0.005 mm main bore', kind: 'decision', status: 'accepted', day: -31, projectKey: 'p-hx40', context: 'Kessler requested the tighter bore for its next actuator generation.', decision: 'Accept revision D from batch 6 at the current price.', consequences: 'Capability was assumed, not demonstrated; procedures had to follow.' },
    { key: 'd-hx-sort-batch6', title: 'Sort HX-40 batch 6 at our cost and replace rejects', kind: 'decision', status: 'proposed', day: -4, projectKey: 'p-hx40', context: 'Up to a quarter of batch 6 may be outside revision D.', decision: 'Proposed: 100 per cent sort at Kessler by our staff and replace rejects from batch 7.', consequences: 'About EUR 5,900 cost of poor quality; batch 7 quantity grows.' },
    { key: 'd-cell4-investment', title: 'Invest EUR 640,000 in a five-axis cell (Cell 4)', kind: 'decision', status: 'accepted', day: -200, projectKey: 'p-cell4', context: 'Cells 1 and 2 run above 90 per cent load and multi-face parts need four set-ups.', decision: 'Buy a five-axis machining centre and commission it as Cell 4 in autumn 2026.', consequences: 'Commissioning hours and risk sit with Engineering through Q4.' },
    { key: 'd-cell4-hx40-first', title: 'Move HX-40 to Cell 4 once capability is proven', kind: 'decision', status: 'accepted', day: -120, projectKey: 'p-cell4', context: 'HX-40 is the highest-volume multi-face part.', decision: 'HX-40 is the first part on Cell 4, after a 50-piece capability run.', consequences: 'Kessler requires a process change notification before Cell 4 parts ship.' },
    { key: 'd-cell4-overrun', title: 'Approve 90 extra engineering hours for Cell 4 commissioning', kind: 'decision', status: 'proposed', day: -3, projectKey: 'p-cell4', context: 'Task estimates total 447 hours against the 360 planned.', decision: 'Proposed: approve up to 90 extra hours, mostly fixtures and CAM.', consequences: 'Engineering hours for the GB-70 quote and ECR-2026-011 are squeezed in November.' },
    { key: 'd-capa-014-close', title: 'Close CAPA-2026-014 as effective', kind: 'decision', status: 'accepted', day: -20, projectKey: 'p-br200', context: 'Work instruction revised and night shift retrained after the lot 21 burrs.', decision: 'Close the CAPA and send the 8D to Altmark.', consequences: 'No further burr checks beyond the revised work instruction.' },
    { key: 'd-capa-014-reopen', title: 'Reopen CAPA-2026-014 after the lot 22 and lot 23 burrs', kind: 'decision', status: 'proposed', day: -1, projectKey: 'p-br200', context: 'Burrs returned on lot 22 and in process on lot 23.', decision: 'Proposed: reopen, add an edge-condition record to inspection and trial removing the burr in the program.', consequences: 'Altmark must be told the earlier 8D conclusion did not hold.' },
    { key: 'd-margin-floor', title: 'Quote new business at a contribution margin of at least 28 per cent', kind: 'decision', status: 'accepted', day: -365, context: 'Two 2025 contracts were won below cost after material prices rose.', decision: 'New quotations need a contribution margin of at least 28 per cent unless the Operations Director approves an exception.', consequences: 'Every quote needs a costing check before release.' },
    { key: 'd-rfq-nordhafen-bid', title: 'Bid for the Nordhafen GB-70 gripper bodies', kind: 'decision', status: 'accepted', day: -4, projectKey: 'p-rfq-nordhafen', context: 'Good fit for Cell 4 and a new customer in packaging.', decision: 'Bid on the Cell 4 route with a separate fixture charge.', consequences: 'The quote rests on Cell 4 performance that is not yet proven.' },
    { key: 'd-customer-comms-approval', title: 'Every customer commitment on price, date or quality goes through human approval', kind: 'decision', status: 'accepted', day: -240, context: 'An unapproved delivery promise in 2025 led to a line-stop claim.', decision: 'Customer messages that commit to a price, date or quality position are drafted in MCC and approved by the Operations Director before sending.', consequences: 'Updates take hours, not minutes; holding replies are used when the answer is not ready.' },
    { key: 'd-sh20-eol', title: 'End SH-20 production with a last-time buy', kind: 'decision', status: 'accepted', day: -265, projectKey: 'p-sh20-eol', context: 'Brennecke moved to a new sensor design.', decision: 'Offer one last-time-buy lot and hold 120 spares.', consequences: 'Cell 1 capacity released for BR-200.' },
    { key: 'd-fair-2027', title: 'Exhibit at Rheinfeld Automation Fair 2027', kind: 'decision', status: 'accepted', day: -90, projectKey: 'p-fair', context: 'Cell 4 makes multi-face precision work a selling point.', decision: 'Take a 24 m² stand and run a technical LinkedIn series beforehand.', consequences: 'Display parts need customer consent or must be our own designs.' },
    { key: 'd-oee-target', title: 'Target 70 per cent OEE on Cells 1–3 by June 2027', kind: 'decision', status: 'accepted', day: -140, projectKey: 'p-oee', context: 'Baseline OEE was 58 per cent.', decision: 'Run set-up reduction, presetting and downtime coding in three waves.', consequences: 'Planner time on the shop floor board every week.' },
    { key: 'd-reject-medical', title: 'Pursue medical-device machining work', kind: 'decision', status: 'rejected', day: -150, context: 'A fictional medical device maker asked about titanium implant blanks.', decision: 'Rejected: needs quality system work, cleanroom packing and traceability Meridian does not have.', consequences: 'Stay in industrial automation.' },
    { key: 'd-as-harz-lead-time', title: 'Harzmetall delivers on its confirmed dates', kind: 'assumption', status: 'accepted', day: -500, projectKey: 'p-supply', context: 'Frame agreement promises 15 working days.', decision: 'Plan HX-40 and BR-200 jobs on the confirmed date.', consequences: 'Missed four times since July; job plans have no buffer.', confidence: 'low' },
    { key: 'd-as-cell4-cycle', title: 'Cell 4 cuts HX-40 cycle time by 30 per cent', kind: 'assumption', status: 'accepted', day: -200, projectKey: 'p-cell4', context: 'Builder simulation and fewer set-ups.', decision: 'Use the 30 per cent reduction in the business case and in Cell 4 quote rates.', consequences: 'Not yet demonstrated; the GB-70 quote depends on it.', confidence: 'medium' },
    { key: 'd-as-voss-volume', title: 'Voss will call off 1,600 GS-12 sets in 2027', kind: 'assumption', status: 'accepted', day: -150, projectKey: 'p-gs12', context: 'Voss forecast letter.', decision: 'Plan hobbing capacity and steel volume for 1,600 sets.', consequences: 'ECR-2026-011 could change the part and delay the ramp.', confidence: 'medium' },
    { key: 'd-as-scrap-2pct', title: 'Scrap below 2 per cent of value is achievable across the shop', kind: 'assumption', status: 'proposed', day: -140, projectKey: 'p-oee', context: 'Set by the OEE programme.', decision: 'Treat 2 per cent as the interim target while the 1.5 per cent target stands.', consequences: 'October scrap of 2.6 per cent is above both.', confidence: 'medium' },
  ],

  documents: [
    {
      key: 'doc-inspection-procedure',
      path: 'quality/ip-hx40-03-main-bore-inspection.md',
      title: 'Inspection procedure IP-HX40-03 — HX-40 main bore',
      authority: 'approved_decision',
      projectKey: 'p-hx40',
      day: -210,
      author: 'quality',
      body: `# Inspection procedure IP-HX40-03 — HX-40 main bore

Issue 3, April 2026. Applies to part MPS-HX40-1102, the HX-40 actuator housing for Kessler Automation (fictional). Written against drawing 40-1102 revision C.

## Characteristic

The Ø32.000 mm main bore carries the actuator bearing. Per drawing revision C, the main bore tolerance is ±0.010 mm. Accept bores from 31.990 mm to 32.010 mm. Cylindricity 0.008 mm. Surface finish Ra 0.8 µm.

## Equipment

- Air gauge AG-32, set against master ring MR-32-02 at the start of each shift and after every tool change.
- CMM in the inspection room for first-off, last-off and any disputed reading.
- Surface roughness tester for one part per batch.

## Conditions

Parts must rest at 20 ± 1 °C for at least 60 minutes before measurement. Aluminium 6082 grows about 0.0007 mm per degree across a 32 mm bore, so a part measured warm off the machine reads large.

## Method

1. Clean the bore with a lint-free cloth and isopropanol.
2. Measure at three depths (5 mm, 20 mm and 35 mm from the datum face) and in two directions 90° apart.
3. Record the largest and smallest of the six readings.
4. A part passes if all six readings fall inside the tolerance band.

## Sampling

In process: one part in ten on the air gauge. First-off and last-off of every batch on the CMM. Sampling follows the HX-40 control plan.

## Recording

Enter readings on the batch inspection sheet with the operator, gauge number, master setting time and part temperature. Rejects go to the quarantine rack with a red tag and an NCR number.

## Reaction plan

If any reading falls outside the band, stop the machine, measure the previous ten parts, and tell the shift lead and the Quality Manager.
`,
    },
    {
      key: 'doc-drawing-rev-note',
      path: 'engineering/40-1102-rev-d-revision-note.md',
      title: 'Drawing revision note — HX-40 housing 40-1102 revision D',
      authority: 'established_fact',
      projectKey: 'p-hx40',
      day: -31,
      author: 'eng',
      body: `# Drawing revision note — HX-40 housing 40-1102 revision D

Released 2 October 2026 under ECR-2026-007, requested by Kessler Automation (fictional). Supersedes revision C.

## Changes from revision C

| Zone | Feature | Revision C | Revision D |
| --- | --- | --- | --- |
| B3 | Ø32.000 mm main bore | ±0.010 mm | ±0.005 mm |
| B3 | Main bore cylindricity | 0.008 mm | 0.005 mm |
| C5 | M6 threaded holes | 4 × M6 × 12 | 4 × M6 × 12 with thread inserts |
| D2 | Surface treatment note | Clear anodise | Clear anodise, bore masked |

## Reason for change

Kessler's next actuator generation uses a tighter bearing fit. Their endurance testing found bearing noise at the upper end of the old band. From revision D the main bore tolerance is ±0.005 mm, so accepted bores run from 31.995 mm to 32.005 mm.

## Effectivity

Revision D applies to all HX-40 housings shipped from batch 6 onward under call-off SO-26-0418. Parts machined to revision C before 2 October may ship only with a written concession from Kessler.

## Impact on manufacturing

- The current Cell 2 process holds about ±0.006 mm on the bore in good conditions. Capability against the new band has not been demonstrated.
- The finishing boring bar needs a fine-adjust head, ordered with the Cell 4 tooling.
- Inspection procedure IP-HX40-03 and the HX-40 control plan must be revised to revision D. This note does not change them on its own.

## Approval

Engineering Manager, 2 October 2026. Customer release: Kessler drawing release notice of 30 September 2026.
`,
    },
    {
      key: 'doc-control-plan-hx40',
      path: 'quality/hx40-control-plan-r3.md',
      title: 'Control plan — HX-40 actuator housing (revision 3)',
      authority: 'approved_decision',
      projectKey: 'p-hx40',
      day: -52,
      author: 'quality',
      body: `# Control plan — HX-40 actuator housing (revision 3)

Part MPS-HX40-1102. Process: saw, mill on Cell 2, deburr, wash, clear anodise at Oberland Anodising (fictional), fit thread inserts, final inspection, pack. Revision 3 issued September 2026.

## Sampling basis

Under the decision "Sample HX-40 main bores one part in ten", the main bore is checked on the air gauge on one part in every ten, with first-off and last-off on the CMM. A batch with no reject in the sample is released without further bore checks.

## Characteristics

| No. | Characteristic | Specification | Method | Frequency | Reaction |
| --- | --- | --- | --- | --- | --- |
| 1 | Main bore Ø32.000 mm | See IP-HX40-03 | Air gauge AG-32 | 1 in 10 | Stop, check last 10, NCR |
| 2 | Main bore cylindricity | 0.008 mm | CMM | First-off, last-off | Stop, NCR |
| 3 | Datum face flatness | 0.02 mm | CMM | First-off, last-off | Adjust, re-check |
| 4 | M6 thread | 6H gauge | Go/no-go | 1 in 20 | Re-tap or scrap |
| 5 | Wall thickness at window | 2.5 ± 0.1 mm | Micrometer | 1 in 20 | Stop, NCR |
| 6 | Anodise thickness | 10–15 µm | Coating gauge | 5 per lot | Return to supplier |
| 7 | Burrs on bore edges | None | Visual, 5× loupe | 100% | Deburr or reject |

## Process controls

- Replace the finishing tool every 400 bores, or sooner if a reading falls in the outer quarter of the band.
- Check coolant concentration each shift (6–8 per cent).
- Rest parts for 60 minutes before measuring the bore.

## Records

Inspection sheets stay with the batch traveller for ten years. NCRs are raised in MCC.

## Open items

Drawing revision D has been released. This control plan has not yet been revised to it.
`,
    },
    {
      key: 'doc-ncr-investigation',
      path: 'quality/ncr-2026-027-investigation.md',
      title: 'NCR-2026-027 investigation — HX-40 main bore oversize (batch 6)',
      authority: 'working_hypothesis',
      projectKey: 'p-hx40',
      day: -2,
      author: 'quality',
      body: `# NCR-2026-027 investigation — HX-40 main bore oversize (batch 6)

Opened 26 October 2026 after a complaint from Kessler Automation (fictional) supplier quality. Status: investigation in progress.

## Observed

- Kessler goods-in measured 30 housings from batch 6 (lot L26-1406, 300 pieces shipped 23 October). Four main bores read 32.007, 32.008, 32.008 and 32.009 mm.
- Our batch 6 records show 30 bores measured on the air gauge (one in ten), plus first-off and last-off on the CMM. All readings fell between 31.996 and 32.009 mm. Nothing was rejected because inspectors used the ±0.010 mm band in IP-HX40-03.
- Drawing 40-1102 revision D, effective from batch 6, allows ±0.005 mm. Against revision D, 7 of our own 30 sampled readings are out of tolerance.
- Master ring MR-32-02 calibration is in date. Air gauge repeatability has not been checked since March.

## Estimated

- If our sample is representative, roughly 20–25 per cent of batch 6 (60–75 parts) is outside revision D. This is an estimate from 30 readings, not a count.

## Hypothesis

- Candidate cause 1: the inspection procedure and control plan were never revised to drawing revision D, so inspectors used the old band.
- Candidate cause 2: the Cell 2 boring process is not capable of ±0.005 mm without a fine-adjust boring head.
- Thermal growth may add up to 0.002 mm if parts were measured before resting; rest times are missing on two of the six inspection sheets.

## Containment

- Batch 6 stock at Kessler: 100 per cent sort proposed at our cost, pending decision.
- Batch 7 will not start until 100 per cent CMM bore measurement is in place.

## Next steps

1. Gauge R&R on AG-32.
2. Revise IP-HX40-03 and the control plan to revision D.
3. Capability run on Cell 4 once fixtures are proven.
4. Draft the 8D reply to Kessler for human approval. Root cause stays "suspected" until steps 1 and 3 are done.
`,
    },
    {
      key: 'doc-capa-report',
      path: 'quality/capa-2026-014-br200-slot-burrs.md',
      title: 'Corrective-action report CAPA-2026-014 — BR-200 slot-edge burrs',
      authority: 'approved_decision',
      projectKey: 'p-br200',
      day: -20,
      author: 'quality',
      body: `# Corrective-action report CAPA-2026-014 — BR-200 slot-edge burrs

Raised from NCR-2026-019 (lot 21). Customer: Altmark Conveyor Systems (fictional). Closed 13 October 2026.

## Problem

Altmark goods-in rejected 46 of 500 BR-200 mounting brackets from lot 21 for burrs on the 8 mm slot edges. A burr higher than about 0.2 mm stops the conveyor guide rail sliding home.

## Root cause

A five-why analysis with the Cell 1 operators found:

1. The slot is cut with a 6 mm end mill in two passes.
2. The exit of the second pass raises a burr on the underside edge.
3. Deburring is manual, with a hand tool at the end of the line.
4. On night shift, deburring was skipped when the line ran behind.
5. The work instruction did not say how to check the underside edge.

## Actions taken

- Work instruction WI-BR200-04 revised to require underside deburring and a 5× loupe check on every part.
- Night-shift operators retrained on 6 October.
- A deburring station added beside Cell 1.

## Verification of effectiveness

Lot 22 is running under the revised work instruction. The effectiveness of the corrective action has been verified and no further burrs have been found. CAPA closed and the 8D report sent to Altmark.

## Lessons

Manual steps at the end of a line are the first to be dropped under schedule pressure. Removing the burr in the machining program would be more robust than relying on a hand operation, and should be considered if burrs return.
`,
    },
    {
      key: 'doc-supplier-scorecard',
      path: 'supply/supplier-scorecard-2026-q3.md',
      title: 'Supplier scorecard — Q3 2026',
      authority: 'established_fact',
      projectKey: 'p-supply',
      day: -24,
      author: 'procurement',
      body: `# Supplier scorecard — Q3 2026

July to September 2026. On time means delivered on or before the confirmed date. Quality means lots accepted at goods-in without a supplier NCR.

| Supplier | Category | POs | On time % | Quality % | Lead time (days) | Rating |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Harzmetall Aluminium (fictional) | 6082 and 7075 bar | 14 | 79 | 100 | 21 | Amber |
| Ruhrstahl Bar & Forge (fictional) | 42CrMo4 bar | 9 | 89 | 100 | 28 | Green |
| Elbtal Heat Treatment (fictional) | Nitriding | 11 | 91 | 100 | 8 | Green |
| Oberland Anodising (fictional) | Anodise | 18 | 94 | 94 | 6 | Amber |
| Saalfeld Fasteners (fictional) | Inserts and fasteners | 7 | 100 | 100 | 10 | Green |
| Präzisa Tooling (fictional) | Cutting tools | 22 | 82 | 100 | 5 | Amber |
| Lausitz Logistics (fictional) | Freight | 40 | 95 | 100 | 1 | Green |

Rating rule: green at 85 per cent on time and 95 per cent quality or better; amber below either; red below 70 per cent on time.

## Observations

- Harzmetall missed three confirmed dates in Q3, each by four to nine days. All three followed changes to its saw-line schedule. Harzmetall is our only qualified source of 6082 bar.
- Ruhrstahl met its dates but warned on 30 September that mill allocations for Q4 would be reduced.
- One Oberland lot had thin anodise at the bore mask edge. It was returned and reworked within five days.
- All late Präzisa deliveries were special form tools, not catalogue items.

## Actions

1. Harzmetall: recovery meeting, written confirmation for every PO, and start qualifying a second aluminium source.
2. Ruhrstahl: agree the Q4 allocation in writing and review safety stock.
3. Präzisa: order special tools two weeks earlier.

The next scorecard covers Q4 and is due in January 2027.
`,
    },
    {
      key: 'doc-supplier-terms',
      path: 'supplier-terms-summary-2026.md',
      title: 'Supplier terms summary — 2026 frame agreements (restricted)',
      authority: 'approved_decision',
      restricted: true,
      day: -300,
      author: 'procurement',
      body: `# Supplier terms summary — 2026 frame agreements

Restricted. Commercial terms agreed with key suppliers. Readable by the Operations Director and Finance only.

## Harzmetall Aluminium (fictional)

- Frame agreement from 1 January to 31 December 2026 for 6082-T6 and 7075-T6 bar.
- Price: an aluminium market surcharge plus a fixed conversion price of EUR 1.35 per kg for 6082 bar up to Ø120 mm. The current all-in price is about EUR 4.20 per kg.
- Volume commitment: 28 t in 2026; 22 t called off to date.
- Delivery: 15 working days from the confirmed order. A late-delivery credit of 2 per cent of the order value per full week late, capped at 10 per cent, applies only if we claim it in writing within 30 days.
- Payment: 45 days net.

## Ruhrstahl Bar & Forge (fictional)

- Annual price agreement for 42CrMo4 quenched and tempered bar, Ø40 to Ø90.
- Alloy surcharge set monthly. All-in price EUR 2.35 per kg in Q4.
- Allocation clause: the mill may reduce monthly allocation by up to 40 per cent with 30 days' notice during a supply shortage.
- Payment: 30 days net, or 2 per cent discount at 10 days.

## Elbtal Heat Treatment (fictional)

- Gas nitriding of GS-12 gears at EUR 18 per set, up to 300 sets per load. Turnaround eight working days. Express service in four working days at EUR 7 extra per set.
- Liability capped at the treatment price of the affected parts.

## Oberland Anodising (fictional)

- Clear anodise at EUR 6.40 per HX-40 housing including bore masking. Rework at their cost if thickness is out of specification.

## Negotiation notes

Harzmetall has said, not in writing, that a two-year agreement from 2027 at a 4 per cent lower conversion price is possible if we commit to 30 t a year. A second source would weaken that offer but reduce our single-source risk.
`,
    },
    {
      key: 'doc-pricing-model',
      path: 'finance/pricing-and-margin-model-2026.md',
      title: 'Pricing and margin model — 2026 (restricted)',
      authority: 'approved_decision',
      restricted: true,
      day: -60,
      author: 'finance',
      body: `# Pricing and margin model — 2026

Restricted. Readable by the Operations Director and Finance only. Account managers receive quoted prices, not the cost build-up.

## Cost build-up

Quoted price = material + machine time + labour + subcontract + overhead + margin.

- Machine-hour rates: Cells 1 and 2 (three-axis) EUR 68 per hour; Cell 3 (turning) EUR 62; Cell 4 (five-axis) EUR 118 once commissioned.
- Direct labour: EUR 46 per hour including set-up.
- Factory overhead: 22 per cent of machine and labour cost.
- Material: current supplier price plus 8 per cent for handling and scrap.

## Margin policy

The decision "Quote new business at a contribution margin of at least 28 per cent" sets the floor. A quote below 28 per cent needs Operations Director approval and a reason in the quote file.

## Current part margins

| Part | Customer | Price (EUR) | Cost (EUR) | Contribution margin |
| --- | --- | ---: | ---: | ---: |
| HX-40 housing | Kessler | 86.50 | 63.10 | 27.1 % |
| GS-12 gear set | Voss | 212.00 | 149.40 | 29.5 % |
| BR-200 bracket | Altmark | 14.80 | 10.90 | 26.4 % |
| SH-20 housing (end of life) | Brennecke | 22.60 | 15.20 | 32.7 % |

## Notes

- If batch 6 of HX-40 is sorted at our cost and about 70 parts are replaced, the margin across the 1,200-piece call-off falls to about 21 per cent.
- Cell 4 should cut HX-40 cycle time by an estimated 30 per cent at a higher hourly rate, saving about EUR 4.80 per part once proven. This is an estimate, not a demonstrated result.
- BR-200 is below the floor because of manual deburring time. Removing the burr in the program would restore about two points.
- GB-70 for Nordhafen: 7075 bar and hard anodise make material about 35 per cent of cost. At the draft price of EUR 31.40 the margin is about 29 per cent on Cell 4 rates, and about 24 per cent if the Cell 4 cycle time is not achieved.
`,
    },
    {
      key: 'doc-capacity-plan',
      path: 'operations/capacity-plan-2026-11.md',
      title: 'Capacity plan — November 2026',
      authority: 'working_hypothesis',
      day: -3,
      author: 'planner',
      body: `# Capacity plan — November 2026

Prepared on 30 October 2026 for the weekly operations review. Two shifts, Monday to Friday, 21 working days. No routine Saturday shifts.

## Machine hours

| Cell | Machine | Available (h) | Loaded (h) | Load % | Main work |
| --- | --- | ---: | ---: | ---: | --- |
| Cell 1 | Three-axis VMC | 300 | 285 | 95 | BR-200 lots 23 and 24, display parts |
| Cell 2 | Three-axis VMC | 300 | 342 | 114 | HX-40 batch 7, GS-12 carriers |
| Cell 3 | Turning centre | 300 | 318 | 106 | GS-12 balance blanks, SH-20 spares |
| Cell 4 | Five-axis | 120 | 40 | 33 | Commissioning, HX-40 prove-out |
| Hobbing | Gear hobber | 280 | 262 | 94 | GS-12 gears |
| Inspection | CMM | 160 | 148 | 93 | HX-40 100% bores, GS-12 final |

Available hours allow 25 per cent for set-up, maintenance and breaks. Cell 4 runs one shift while it is commissioned.

## Pressures

1. Cell 2 is overloaded by 42 hours. HX-40 batch 7 cannot start until the Harzmetall bar arrives, which squeezes the work into the second half of the month.
2. Cell 3 is overloaded by 18 hours if the GS-12 balance steel arrives in week 47.
3. Measuring every HX-40 bore on the CMM adds about 30 inspection hours per batch.
4. Cell 4 commissioning is behind; it cannot take HX-40 production before December.

## Options

- A: Move GS-12 planet carriers from Cell 2 to Cell 1. Cell 1 has 15 spare hours and needs a new fixture plate.
- B: Ask the Operations Director to approve two Saturday shifts on Cell 2.
- C: Ask Kessler to accept batch 7 in two deliveries.
- D: Move BR-200 lot 24 into December.
- E: Use spare Cell 4 hours for simple GS-12 carrier operations while fixtures are finished.

## Recommendation

Combine A and D and keep B in reserve. E needs the Engineering Manager to confirm it does not delay commissioning. Option C needs a customer conversation, which goes through human approval.
`,
    },
    {
      key: 'doc-inventory-position',
      path: 'operations/inventory-position-2026-10-30.md',
      title: 'Inventory position — raw material and WIP, 30 October 2026',
      authority: 'established_fact',
      day: -3,
      author: 'planner',
      body: `# Inventory position — raw material and WIP, 30 October 2026

Stock count at close of business on Friday 30 October 2026. Weekly use is the average of the last eight weeks at the current schedule.

## Raw material

| Material | Form | On hand | On order | Expected | Weekly use | Weeks cover | Safety stock |
| --- | --- | ---: | --- | --- | ---: | ---: | --- |
| 6082-T6 aluminium | Bar Ø90 | 310 kg | 2,400 kg (PO-26-0733) | 9 Nov, verbal (was 28 Oct) | 420 kg | 0.7 | 2 weeks |
| 6082-T6 aluminium | Bar Ø50 | 640 kg | — | — | 180 kg | 3.6 | 2 weeks |
| 7075-T6 aluminium | Bar Ø80 | 0 kg | — | — | 0 kg | — | none |
| 42CrMo4 QT steel | Bar Ø60 | 520 kg | 1,200 kg (PO-26-0761) | not confirmed | 300 kg | 1.7 | 2 weeks |
| 42CrMo4 QT steel | Bar Ø40 | 410 kg | — | — | 60 kg | 6.8 | 2 weeks |
| M6 thread inserts | Each | 1,800 | 5,000 (PO-26-0785) | 6 Nov | 900 | 2.0 | 2 weeks |

## Work in progress

| Part | Stage | Quantity |
| --- | --- | ---: |
| GS-12 gears | At Elbtal for nitriding | 90 sets |
| GS-12 gears | On the gear hobber | 150 sets |
| BR-200 brackets | Lot 23 on Cell 1 | 500 pcs |
| HX-40 housings | None in process | 0 pcs |

## Finished goods

- BR-200: 380 brackets from lot 22, held pending the burr check after Altmark returned 38.
- SH-20: 120 housings held for Brennecke spares.
- HX-40: none.

## Notes

- The Ø90 6082 bar runs out on Wednesday 4 November at the current rate. HX-40 batch 7 needs about 1,900 kg.
- The Ø60 42CrMo4 bar covers about 85 GS-12 sets. The rest of the 160-set balance needs PO-26-0761, which Ruhrstahl has not confirmed.
- Both bars are below the two-week safety stock set in 2024.
`,
    },
    {
      key: 'doc-minutes-ops-review',
      path: 'operations/ops-review-minutes-2026-10-28.md',
      title: 'Weekly operations review — minutes, 28 October 2026',
      authority: 'established_fact',
      day: -5,
      author: 'cos',
      body: `# Weekly operations review — 28 October 2026

Present: Operations Director (chair), Engineering Manager, Production Planner, Procurement Manager, Quality Manager and Account Manager. The Financial Analyst joined for item 5.

## 1. Deliveries

On-time delivery for October stands at 84 per cent against a target of 95 per cent. Late items: two BR-200 releases and the HX-40 batch 6 shipment, which went one day late.

## 2. Kessler HX-40

- Kessler reported four oversize main bores in batch 6. NCR-2026-027 is open. The Quality Manager noted that the inspection procedure still shows the revision C tolerance.
- Harzmetall has not confirmed the PO-26-0733 delivery needed for batch 7. The Procurement Manager is chasing daily.
- Agreed: no customer statement on batch 6 or batch 7 dates until the NCR containment and the bar date are known. Any message to Kessler goes through human approval.

## 3. Voss GS-12

The first 240 sets are on track for nitriding. Ruhrstahl has cut the November steel allocation, so the 160-set balance is at risk for the 27 November due date. Voss has also sent ECR-2026-011 asking about a case-hardened sun gear.

## 4. BR-200

Altmark returned 38 brackets from lot 22 with slot-edge burrs. CAPA-2026-014 was closed as effective on 13 October. The Quality Manager will review whether it should be reopened.

## 5. Cell 4

Commissioning is behind: the second fixture design and CAM porting are taking longer than planned, and task estimates now exceed the planned hours. Finance asked for the cost of the overrun before any approval.

## 6. New business

Nordhafen Packaging Machines (fictional) sent RFQ-NH-2611 for 3,000 GB-70 gripper bodies a year in 7075. The quote is due on 12 November.

## Actions

- Procurement Manager: written delivery date from Harzmetall by 30 October.
- Quality Manager: containment plan for NCR-2026-027 and an air gauge R&R.
- Production Planner: November capacity plan with options.
- Engineering Manager: Cell 4 recovery plan and hours.
- Account Manager: holding replies to Kessler and Voss, drafted for approval.
`,
    },
    {
      key: 'doc-gs12-delivery-plan',
      path: 'gs12-delivery-plan.md',
      title: 'GS-12 first series — delivery plan and customer commitments',
      authority: 'working_hypothesis',
      projectKey: 'p-gs12',
      day: -2,
      author: 'planner',
      body: `# GS-12 first series — delivery plan and customer commitments

Voss Robotik AG (fictional) order SO-26-0377: 400 GS-12 planetary gear sets (sun gear, three planets, ring gear and carrier) at EUR 212 per set. Contract delivery: all 400 sets by Friday 27 November 2026 to the Voss assembly plant.

## Position on 31 October

- 240 sets: blanks turned. 90 sets are hobbed and at Elbtal Heat Treatment (fictional) for nitriding; 150 sets are still on the hobber. On track for final inspection from 15 November.
- 160 sets: need 42CrMo4 bar from PO-26-0761. Ruhrstahl Bar & Forge (fictional) has used its allocation clause to cut November deliveries by 40 per cent and has not confirmed a date for the balance. Stock on hand covers about 85 sets.

## Critical path for the 160-set balance

| Step | Duration | Earliest start |
| --- | --- | --- |
| Steel arrives | — | not confirmed (best case 16 November) |
| Turn blanks on Cell 3 | 4 days | 17 November |
| Hob and shape | 5 days | 23 November |
| Nitriding at Elbtal | 8 working days | 30 November |
| Final inspection and pack | 2 days | 10 December |

Even in the best case, the balance ships about two weeks after the 27 November due date.

## Options

1. Split delivery: 240 sets on 27 November and 160 sets by 11 December. Needs Voss agreement.
2. Buy 42CrMo4 bar from a stockist at about 30 per cent above the Ruhrstahl price, delivered in five days. Recovers about a week.
3. Express nitriding at Elbtal: four working days at EUR 7 extra per set.
4. Combine 2 and 3: the balance could ship around 4 December.

## Commitments made so far

None beyond the contract date. Voss has asked for a status update by 6 November. Any date or price commitment to Voss needs human approval before it is sent.

## Open question

ECR-2026-011 (case-hardened sun gear) would change the heat-treatment route. It should not be applied to this order unless Voss accepts a new date.
`,
    },
    {
      key: 'doc-rfq-nordhafen',
      path: 'rfq-nh-2611-summary.md',
      title: 'RFQ-NH-2611 — Nordhafen GB-70 gripper body: request summary and quote basis',
      authority: 'working_hypothesis',
      projectKey: 'p-rfq-nordhafen',
      day: -4,
      author: 'accounts',
      body: `# RFQ-NH-2611 — Nordhafen GB-70 gripper body

Received 27 October 2026 from Nordhafen Packaging Machines (fictional). Quote requested by 12 November 2026.

## Request

- Part: GB-70 pneumatic gripper body, customer drawing NH-GB70-A.
- Material: 7075-T6 aluminium, hard anodised to 40 µm.
- Annual quantity: 3,000 pieces, called off monthly in lots of 250. First lot needed in February 2027.
- Critical features: two Ø20 mm piston bores at ±0.008 mm and Ra 0.4 µm; six M5 ports; 0.01 mm flatness on the mounting face.
- Packaging: individual bags in returnable crates.

## Feasibility notes (Engineering, in progress)

- Features on four faces suit Cell 4 in one or two set-ups. On Cells 1 and 2 the part would need four set-ups.
- The piston bores need honing or fine boring. We have no honing machine. Fine boring on Cell 4 is the preferred route, not yet proven.
- A 40 µm hard anodise is outside the standard clear anodise from Oberland, which quotes hard anodise as a separate process.

## Quote basis (draft)

| Element | Assumption |
| --- | --- |
| Material | 7075-T6 bar Ø80, 1.1 kg per part, price from Harzmetall to be confirmed |
| Machining | Cell 4, estimated 14 minutes per part |
| Hard anodise | Oberland, price requested |
| Fixtures | EUR 6,800 one-off, quoted separately |
| Draft unit price | EUR 31.40 at 3,000 a year |

The draft unit price must be checked against the margin floor before release.

## Risks

- Depends on Cell 4 being proven, which is behind plan.
- 7075 bar would come from Harzmetall, our single source that is already late.
- Nordhafen is a new customer; payment terms are not yet agreed.

## Next step

The bid decision has been made. The quotation goes to Nordhafen only after human approval.
`,
    },
    {
      key: 'doc-cell4-commissioning',
      path: 'cell4-commissioning-status.md',
      title: 'Cell 4 five-axis commissioning — status report',
      authority: 'working_hypothesis',
      projectKey: 'p-cell4',
      day: -4,
      author: 'eng',
      body: `# Cell 4 five-axis commissioning — status report

Status on 29 October 2026. Planned effort: 360 engineering and production hours. Target: HX-40 production on Cell 4 from 1 December 2026.

## Done

- Machine installed and levelled in August. The builder's acceptance test passed on 6 September.
- Volumetric calibration and probe set-up completed with Weser Metrology Services (fictional).
- Tool holders and cutters delivered under PO-26-0790.

## In progress

- HX-40 fixtures: the first fixture distorted the 2.5 mm window wall by up to 0.03 mm under clamping. The second design uses six low-force clamps and a vacuum support under the wall, and is in the toolroom. Estimate raised from 40 to 90 hours.
- CAM programs: the five-axis post-processor needs custom macros for the probing cycles. Estimate raised from 40 to 80 hours.
- Operator training: two of four operators trained.

## Hours

Task estimates now total 447 hours against the 360 planned, 87 hours (24 per cent) over. The overrun is in fixtures (+50 hours) and CAM (+40 hours); training is running 3 hours under its original estimate.

## Risks

- The prove-out (a capability run of 50 HX-40 parts) cannot start before 14 November. If it does not show capability on the ±0.005 mm bore, HX-40 stays on Cell 2.
- The 30 per cent faster cycle assumed in the pricing model is not yet demonstrated.
- Kessler requires a process change notification before parts from Cell 4 are shipped.

## Recommendation

Approve up to 90 extra hours, keep the 14 November prove-out date, and do not quote new work on Cell 4 rates as proven until the HX-40 capability run is complete.
`,
    },
    {
      key: 'doc-ecr-gs12',
      path: 'ecr-2026-011-gs12-sun-gear.md',
      title: 'ECR-2026-011 — GS-12 sun gear material and heat-treatment change (customer request)',
      authority: 'draft',
      projectKey: 'p-gs12',
      day: -5,
      author: 'eng',
      body: `# ECR-2026-011 — GS-12 sun gear material and heat treatment

Requested by Voss Robotik AG (fictional) design engineering on 28 October 2026. Status: under assessment. Not approved.

## Request

Change the GS-12 sun gear from 42CrMo4 quenched and tempered and gas nitrided to 18CrNiMo7-6 case-hardened and ground. Voss expects higher torque in its next robot joint and wants more tooth-root strength. Planets, ring gear and carrier are unchanged.

## What changes for us

- Material: 18CrNiMo7-6 bar is not on any current supplier agreement. Ruhrstahl can supply it at about EUR 3.90 per kg with a six-week lead time.
- Heat treatment: case hardening instead of nitriding. Elbtal Heat Treatment (fictional) offers case hardening but has not run this part; a trial load is needed.
- Grinding: case-hardened gears distort more than nitrided ones and need profile grinding. We do not grind gears in-house, and a subcontract grinder would be new to us.
- Inspection: case depth and hardness profile on sectioned samples, and a new gear measurement report.

## Estimated impact

| Item | Estimate |
| --- | --- |
| Sun gear cost increase | EUR 21–26 per set |
| Lead time increase | about 3 weeks per lot |
| Engineering hours | 60–80 hours including trials |
| First-article lead time | 8–10 weeks |

These are estimates from supplier conversations, not quotations.

## Not yet known

- Whether Voss wants the change on the current order (SO-26-0377) or from 2027.
- Whether Voss will pay for trials and the first article.
- Whether gear grinding capacity is available in the region.

## Recommendation

Do not apply the change to the current order. Complete the assessment and quote a price, date and effectivity for 2027. Make no commitment to Voss until the assessment is reviewed and the reply has human approval.
`,
    },
    {
      key: 'doc-customer-comms-rules',
      path: 'commercial/customer-communication-rules.md',
      title: 'Customer communication and commitment rules',
      authority: 'approved_decision',
      day: -240,
      author: 'cos',
      body: `# Customer communication and commitment rules

Applies to every message to a customer: email, portal upload, 8D report, quotation, delivery update and phone notes.

## What needs human approval

Under the decision "Every customer commitment on price, date or quality goes through human approval", the following are drafted in MCC and approved by the Operations Director before they are sent:

1. Any delivery date, or a change to one.
2. Any price, quotation or discount.
3. Any statement about quality: NCR replies, 8D reports, concessions, containment and root cause.
4. Any acceptance or rejection of an engineering change.
5. Any admission of liability or offer of credit.

## Writing rules

- State what we know, what we are still checking and when we will update. Keep the three apart.
- Give dates as dates (20 November 2026), not as "next week".
- Never promise a date that the capacity plan and supplier confirmations do not support.
- Do not blame a supplier by name in a customer message.
- Quote part numbers, order numbers and drawing revisions exactly.
- Do not state a root cause until the investigation supports it. Say "suspected cause" until then.
- Do not claim a corrective action is effective without inspection data that shows it.

## Holding replies

When a customer asks for status and the answer is not ready, a holding reply may say that we have the request, who is handling it and when we will reply. A holding reply that mentions a date or a quality position still goes through approval.

## Records

Every customer message is linked to the work order or programme it concerns. Phone calls are written up the same day.

## Escalation

If a customer threatens a line stop, tell the Operations Director within the hour.
`,
    },
    {
      key: 'doc-quality-report-oct',
      path: 'quality-report-2026-10.md',
      title: 'Monthly quality report — October 2026',
      authority: 'established_fact',
      projectKey: 'p-quality',
      day: -2,
      author: 'quality',
      body: `# Monthly quality report — October 2026

## Headline figures

| Measure | October | September | Target |
| --- | ---: | ---: | ---: |
| First-pass yield, all parts | 93.8 % | 95.1 % | 97 % |
| Scrap, by value | 2.6 % | 2.1 % | 1.5 % |
| Customer complaints | 2 | 0 | 0 |
| Internal NCRs opened | 7 | 5 | — |
| Open CAPAs | 2 | 2 | — |

## Customer complaints

1. Kessler Automation (fictional), HX-40 batch 6: four oversize main bores at goods-in. NCR-2026-027; investigation in progress.
2. Altmark Conveyor Systems (fictional), BR-200 lot 22: 38 brackets returned with slot-edge burrs. Linked to CAPA-2026-014, which was closed on 13 October. Now NCR-2026-031.

## Internal

- The GS-12 first article passed in October; tooth-profile deviations were within tolerance on all three gears.
- Cell 3 scrap rose after two tool breakages on 42CrMo4 blanks; 11 blanks were scrapped.
- Air gauge AG-32 has not had a gauge R&R since March. One is now under way.

## Observations

- Both complaints come from a gap between what the drawing or the customer requires and what the shop-floor document says. For HX-40 it is the bore tolerance; for BR-200 it is the edge-condition check.
- The BR-200 final inspection sheet for lot 22 records dimensions only. Edge condition was not recorded, so the October data cannot show whether CAPA-2026-014 worked.

## Actions

- Revise IP-HX40-03 and the HX-40 control plan to drawing revision D.
- Add an edge-condition line to the BR-200 inspection sheet.
- Require attached inspection data before any CAPA is closed as effective.
`,
    },
    {
      key: 'doc-tech-article-draft',
      path: 'marketing/linkedin-series-part3-thin-wall-housings.md',
      title: 'LinkedIn technical series, part 3 draft — machining thin-wall aluminium housings',
      authority: 'draft',
      projectKey: 'p-fair',
      day: -6,
      author: 'docs',
      body: `# Machining thin-wall aluminium housings: what moves and why

Draft for part 3 of the Meridian technical series on LinkedIn. Not approved. Customer names and part numbers removed.

## The problem

Actuator housings often combine a precise bearing bore with thin walls around a cable window. In 6082 aluminium, a 2.5 mm wall can spring by several hundredths of a millimetre when it is clamped, cut and released. A bore that measured round on the machine can be oval on the bench.

## Three things that move the part

1. Clamping force. Strong clamps distort the wall; when they are released, the wall springs back and takes the bore with it.
2. Heat. Aluminium grows about 23 µm per metre per degree. Across a 32 mm bore, a part 5 °C warmer than the gauge reads about 3.7 µm large.
3. Residual stress. Removing most of the bar releases stress locked in at the mill.

## What we do about it

- Rough, release, rest, then finish. Leave 0.3 mm on critical faces, unclamp after roughing, and let the part settle before the finishing pass.
- Clamp low and evenly. Several small clamps and a support under the thin wall work better than two strong ones.
- Measure at a known temperature. Parts rest for an hour before the bore is checked.
- Prove capability before promising a tolerance. A process that holds a band on ten parts may not hold it on three hundred.

## What we are still learning

We are commissioning a five-axis cell that can finish more features in one set-up. We will share results when we have capability data, not before.

## Come and talk to us

Meet the team at the Rheinfeld Automation Fair (fictional) in March 2027.
`,
    },
  ],

  events: [
    { day: -4200, title: 'Meridian Precision Systems founded', detail: 'Founded in Lindenfeld (fictional) as a three-machine jobbing shop.', refs: ['d-founding-focus'] },
    { day: -2600, title: 'First series contract with Altmark Conveyor Systems', detail: 'The first repeat bracket family, ancestor of BR-200.', refs: ['x-altmark'] },
    { day: -1500, title: 'Heat treatment moved to subcontract', detail: 'Board chose subcontract nitriding over an in-house furnace.', refs: ['d-no-own-heat-treat'] },
    { day: -900, title: 'Kessler Automation became a customer', detail: 'First HX-40 prototype housings delivered.', refs: ['x-kessler'] },
    { day: -500, title: 'Harzmetall frame agreement signed', detail: 'All aluminium bar consolidated with one supplier.', refs: ['d-harz-single-source', 'x-harzmetall'] },
    { day: -265, title: 'SH-20 end of life agreed', detail: 'Brennecke placed a last-time buy of 1,500 housings.', refs: ['p-sh20-eol', 'd-sh20-eol'] },
    { day: -200, title: 'Cell 4 investment approved', detail: 'EUR 640,000 five-axis machining centre ordered.', refs: ['d-cell4-investment'] },
    { day: -150, title: 'Voss Robotik GS-12 order received', detail: 'SO-26-0377 for 400 gear sets due 27 November.', refs: ['t-gs-so', 'x-voss'] },
    { day: -120, title: 'Kessler HX-40 call-off placed', detail: 'SO-26-0418 for 1,200 housings in four batches.', refs: ['t-hx-so-2026'] },
    { day: -80, title: 'Cell 4 machine delivered', detail: 'Five-axis machining centre installed in Cell 4.', refs: ['t-c4-install'] },
    { day: -31, title: 'HX-40 drawing revision D released', detail: 'Main bore tightened from ±0.010 mm to ±0.005 mm.', refs: ['doc-drawing-rev-note', 't-hx-ecr-revd'] },
    { day: -24, title: 'Q3 supplier scorecard published', detail: 'Harzmetall rated amber after three missed dates.', refs: ['doc-supplier-scorecard'] },
    { day: -20, title: 'CAPA-2026-014 closed as effective', detail: 'BR-200 burr corrective action closed and 8D sent to Altmark.', refs: ['t-br-capa-014', 'doc-capa-report'] },
    { day: -12, title: 'Ruhrstahl cut November allocation', detail: '40 per cent less 42CrMo4 bar in November; GS-12 balance unconfirmed.', refs: ['x-ruhrstahl', 't-gs-po-steel-balance'] },
    { day: -7, title: 'Kessler complaint on HX-40 bores', detail: 'Four oversize main bores found at Kessler goods-in.', refs: ['t-hx-ncr-027', 'x-kessler'] },
    { day: -6, title: 'Nordhafen RFQ received', detail: 'RFQ-NH-2611 for 3,000 GB-70 gripper bodies a year.', refs: ['t-rfq-receive', 'x-nordhafen'] },
    { day: -5, title: 'Harzmetall missed the PO-26-0733 date', detail: 'Bar for HX-40 batch 7 not delivered; verbal new date 9 November.', refs: ['t-hx-po-bar', 'x-harzmetall'] },
    { day: -2, title: 'BR-200 burrs found again on lot 23', detail: 'In-process check found burrs on 9 of 40 parts.', refs: ['t-br-ncr-031'] },
    { day: -1, title: 'Voss asked for a GS-12 status update', detail: 'Project buyer wants an update by 6 November.', refs: ['x-c-voss-pm'] },
  ],

  stores: {
    skills: [
      { key: 'sk-8d-reporting', title: '8D problem solving and customer replies', description: 'Structure an investigation into containment, suspected cause, verified cause and corrective action, and draft the customer 8D for approval.', version: '1.4.0', assignedTo: ['quality', 'accounts'], compatibility: 'compatible' },
      { key: 'sk-capacity-planning', title: 'Finite capacity planning', description: 'Load jobs onto cells against available hours, material dates and customer need dates, and show the options when load exceeds capacity.', version: '2.0.1', assignedTo: ['planner', 'cos'], compatibility: 'compatible' },
      { key: 'sk-supplier-expediting', title: 'Supplier expediting and recovery plans', description: 'Chase late purchase orders, get written dates and build a recovery plan with alternatives and costs.', version: '1.2.0', assignedTo: ['procurement'], compatibility: 'compatible' },
      { key: 'sk-quote-costing', title: 'Quote costing against the margin floor', description: 'Build a cost from machine, labour, material and subcontract inputs and test the price against the 28 per cent floor.', version: '1.1.0', assignedTo: ['finance', 'accounts'], compatibility: 'compatible' },
      { key: 'sk-gauge-capability', title: 'Gauge R&R and process capability', description: 'Plan and analyse gauge studies and capability runs, and report Cpk with sample size.', version: '1.0.3', assignedTo: ['quality', 'eng'], compatibility: 'compatible' },
      { key: 'sk-ecr-impact', title: 'Engineering change impact assessment', description: 'Assess an engineering change for material, process, supplier, inspection, cost and lead-time impact and recommend effectivity.', version: '1.3.0', assignedTo: ['eng', 'docs'], compatibility: 'compatible' },
      { key: 'sk-document-control', title: 'Document control against drawing revisions', description: 'Check that procedures, control plans and work instructions cite the current drawing revision and current decisions.', version: '0.9.0', assignedTo: ['docs', 'quality'], compatibility: 'needs_review', note: 'Added after NCR-2026-027; does not yet check cited decisions for superseded status.' },
      { key: 'sk-customer-updates', title: 'Customer update drafting', description: 'Draft delivery and quality updates that follow the customer communication rules.', version: '1.0.0', assignedTo: ['accounts'], compatibility: 'needs_review', note: 'Does not yet read the capacity plan before proposing a date; a draft to Voss promised all 400 sets for 27 November.' },
      { key: 'sk-technical-series', title: 'Technical article writing', description: 'Write plain, accurate technical posts that describe methods without claiming unproven results.', version: '1.1.0', assignedTo: ['docs'], compatibility: 'compatible' },
      { key: 'sk-legacy-mrp-export', title: 'Legacy MRP spreadsheet export', description: 'Reads lead times and stock from the 2023 MRP spreadsheet layout.', version: '0.3.0', assignedTo: ['planner'], compatibility: 'incompatible', note: 'Uses the retired 2023 spreadsheet; lead times and safety stock are out of date. Do not use.' },
    ],
    journal: [
      { key: 'j-hx-batch7-hold', title: 'Hold HX-40 batch 7 until bar and bore inspection are ready', day: -4, decidedBy: 'cos', question: 'Start batch 7 on the Ø50 bar or remaining Ø90 stock to protect the 20 November date?', chosen: 'Do not start batch 7 until the PO-26-0733 bar arrives and every bore can be measured on the CMM.', alternatives: [{ option: 'Start with the 310 kg of Ø90 bar on hand', whyNot: 'Covers about 50 housings and splits the batch across two set-ups.' }, { option: 'Machine from Ø50 bar', whyNot: 'Wrong stock size for the housing; not on the approved route.' }], rationale: 'A rushed batch 7 against an unproven bore process would repeat NCR-2026-027.', openQuestions: ['Will Harzmetall confirm 9 November in writing?', 'Will Kessler accept two deliveries?'], status: 'decided', related: ['t-hx-job-batch7', 't-hx-po-bar', 'd-bore-100pct'], followUps: ['t-hx-insp-batch7', 't-sup-harz-recovery'] },
      { key: 'j-bore-100pct', title: 'Move HX-40 bores to 100 per cent measurement', day: -6, decidedBy: 'quality', question: 'Keep one-in-ten bore sampling after the Kessler complaint?', chosen: 'Measure every bore on the CMM until a capability run shows Cpk of at least 1.67 against revision D.', alternatives: [{ option: 'Keep sampling but use the revision D band', whyNot: 'Capability against ±0.005 mm is unknown; sampling cannot contain a process that may not be capable.' }], rationale: 'Containment first; sampling can return when capability is shown.', openQuestions: ['Does the air gauge have adequate repeatability for ±0.005 mm?'], status: 'decided', related: ['d-bore-100pct', 'd-bore-1in10', 'doc-ncr-investigation'], followUps: ['t-q-msa-bore-gauge', 't-q-control-plan-update'] },
      { key: 'j-gs12-split', title: 'How to recover the GS-12 delivery', day: -2, decidedBy: 'cos', question: 'Split delivery, stockist steel, express nitriding, or a combination?', chosen: 'Pending: compare cost and dates before proposing anything to Voss.', alternatives: [{ option: 'Promise all 400 sets for 27 November', whyNot: 'No confirmed steel for 160 sets; breaks the customer communication rules.' }], rationale: 'Voss needs a reliable date more than an optimistic one.', openQuestions: ['Will Voss accept a split?', 'Is the stockist premium recoverable?'], status: 'pending', related: ['d-gs12-split-delivery', 'doc-gs12-delivery-plan', 't-gs-po-steel-balance'], followUps: ['t-gs-delivery-commit'] },
      { key: 'j-ecr-gs12', title: 'Scope of ECR-2026-011', day: -5, decidedBy: 'eng', question: 'Assess the case-hardened sun gear for the current order or for 2027?', chosen: 'Assess for 2027 effectivity only.', alternatives: [{ option: 'Apply to SO-26-0377', whyNot: 'Adds grinding and about three weeks to an order that is already late.' }], rationale: 'Separates the design change from the delivery recovery.', openQuestions: ['Who pays for trials?', 'Is regional gear grinding capacity available?'], status: 'decided', related: ['t-gs-ecr', 'doc-ecr-gs12', 'd-ecr-gs12-assess'] },
      { key: 'j-capa-014-closure', title: 'Closure of CAPA-2026-014', day: -20, decidedBy: 'quality', question: 'Close the BR-200 burr CAPA after the work instruction change and retraining?', chosen: 'Closed as effective on 13 October; revisited after the lot 22 returns.', alternatives: [{ option: 'Keep open for three lots of edge-condition data', whyNot: 'Judged unnecessary at the time; Altmark wanted the 8D closed.' }], rationale: 'At closure the actions were in place; no edge-condition data had been collected.', openQuestions: ['Why was edge condition never added to the inspection sheet?'], status: 'revisited', related: ['t-br-capa-014', 'doc-capa-report', 'd-capa-014-close'], followUps: ['t-br-capa-reopen'] },
      { key: 'j-cell4-hours', title: 'Cell 4 commissioning overrun', day: -3, decidedBy: 'cos', question: 'Approve 90 more hours for Cell 4?', chosen: 'Pending the cost of the overrun from Finance.', alternatives: [{ option: 'Pause commissioning until January', whyNot: 'HX-40 stays on an overloaded Cell 2 and the GB-70 bid loses its route.' }], rationale: 'Most of the overrun is fixtures and CAM, which are needed whatever happens.', openQuestions: ['Can Cell 4 take simple GS-12 work meanwhile?'], status: 'pending', related: ['p-cell4', 'd-cell4-overrun', 'doc-cell4-commissioning'] },
      { key: 'j-nordhafen-bid', title: 'Bid for the Nordhafen GB-70', day: -4, decidedBy: 'cos', question: 'Bid or no-bid on RFQ-NH-2611?', chosen: 'Bid on the Cell 4 route with a separate fixture charge.', alternatives: [{ option: 'No-bid', whyNot: 'Good fit for Cell 4 and a new market.' }, { option: 'Quote on Cells 1 and 2', whyNot: 'Four set-ups; cannot reach the margin floor.' }], rationale: 'The part plays to the new capability; risk is managed by stating the route.', openQuestions: ['Should the quote be conditional on Cell 4 prove-out?'], status: 'decided', related: ['p-rfq-nordhafen', 'doc-rfq-nordhafen', 'd-rfq-nordhafen-bid'], followUps: ['t-rfq-costing', 't-rfq-quotation'] },
      { key: 'j-dual-source', title: 'Second aluminium source', day: -40, decidedBy: 'procurement', question: 'Stay single-source with Harzmetall for the lower price?', chosen: 'Qualify Neckarwerk by Q1 2027.', alternatives: [{ option: 'Stay single-source and hold more stock', whyNot: 'Stock does not cover a long outage and ties up cash.' }], rationale: 'Three missed dates in a quarter is a pattern, not bad luck.', openQuestions: ['Will Neckarwerk bar anodise to the same finish?'], status: 'decided', related: ['d-dual-source-al', 'x-neckarwerk', 't-sup-second-al'] },
      { key: 'j-fair', title: 'Exhibit at Rheinfeld 2027', day: -90, decidedBy: 'cos', question: 'Exhibit at the Rheinfeld Automation Fair or keep selling by referral?', chosen: 'Exhibit with a 24 m² stand and a LinkedIn series beforehand.', alternatives: [{ option: 'Visit only', whyNot: 'No way to show Cell 4 capability to new buyers.' }], rationale: 'New five-axis capability needs new customers.', openQuestions: ['Which customer parts can we show?'], status: 'decided', related: ['d-fair-2027', 'p-fair', 'x-messe'] },
    ],
    assumptions: [
      { key: 'a-harz-dates', statement: 'Harzmetall delivers on its confirmed dates.', owner: 'procurement', day: -500, confidence: 'low', status: 'contradicted', evidenceFor: ['Met every date in the first half of 2026.'], evidenceAgainst: ['Missed three confirmed dates in Q3 by four to nine days.', 'PO-26-0733 missed its 28 October date; new date only verbal.'], related: ['d-as-harz-lead-time', 't-hx-po-bar', 'x-harzmetall'] },
      { key: 'a-cell2-capable', statement: 'The Cell 2 boring process can hold ±0.005 mm on the HX-40 main bore.', owner: 'eng', day: -31, confidence: 'low', status: 'contradicted', evidenceFor: ['Batch 5 CMM readings spread about ±0.006 mm.'], evidenceAgainst: ['7 of 30 batch 6 sample readings were outside ±0.005 mm.', 'Kessler found four bores at 32.007–32.009 mm.'], related: ['d-accept-rev-d', 't-hx-ncr-027', 'doc-ncr-investigation'] },
      { key: 'a-cell4-cycle', statement: 'Cell 4 cuts HX-40 cycle time by 30 per cent.', owner: 'eng', day: -200, confidence: 'medium', status: 'open', evidenceFor: ['Builder simulation shows 31 per cent.', 'Two set-ups instead of four.'], evidenceAgainst: ['Fixture redesign has added a vacuum support that may slow loading.'], related: ['d-as-cell4-cycle', 'p-cell4', 't-c4-prove-out'] },
      { key: 'a-voss-volume', statement: 'Voss will call off 1,600 GS-12 sets in 2027.', owner: 'accounts', day: -150, confidence: 'medium', status: 'open', evidenceFor: ['Voss forecast letter in September shows 1,600 sets.'], evidenceAgainst: ['ECR-2026-011 may change the sun gear and delay the 2027 ramp.', 'A late first series may push Voss to a second supplier.'], related: ['d-as-voss-volume', 't-gs-ecr', 'x-voss'] },
      { key: 'a-ruhr-december', statement: 'Ruhrstahl restores full allocation in December.', owner: 'procurement', day: -12, confidence: 'low', status: 'open', evidenceFor: ['Inside sales said the cut is "for November".'], evidenceAgainst: ['Industry news reports mills extending Q4 allocations.'], related: ['d-ruhr-allocation', 'x-ruhrstahl', 't-gs-po-steel-balance'] },
      { key: 'a-capa-014-effective', statement: 'The revised BR-200 work instruction removes slot-edge burrs.', owner: 'quality', day: -20, confidence: 'medium', status: 'contradicted', evidenceFor: ['Night shift retrained and deburring station installed.'], evidenceAgainst: ['Altmark returned 38 brackets from lot 22.', 'Burrs on 9 of 40 parts at the lot 23 in-process check.', 'No edge-condition data recorded for lot 22.'], related: ['d-capa-014-close', 'doc-capa-report', 't-br-ncr-031'] },
      { key: 'a-scrap-2pct', statement: 'Scrap below 2 per cent of value is achievable across the shop.', owner: 'planner', day: -140, confidence: 'medium', status: 'open', evidenceFor: ['Scrap was 1.8 per cent in June.'], evidenceAgainst: ['October scrap 2.6 per cent after Cell 3 tool breakages.'], related: ['d-as-scrap-2pct', 'p-oee'] },
      { key: 'a-oee-70', statement: 'Set-up reduction lifts OEE on Cells 1–3 to 70 per cent by June 2027.', owner: 'planner', day: -140, confidence: 'medium', status: 'supported', evidenceFor: ['Cell 2 OEE rose from 58 to 66 per cent after the set-up workshop.', 'Presetting cut tool changes by 11 minutes on average.'], evidenceAgainst: ['October OEE dipped to 64 per cent while waiting for material.'], related: ['d-oee-target', 'p-oee', 't-oee-smed-cell2'] },
      { key: 'a-gb70-margin', statement: 'GB-70 can be quoted above the 28 per cent margin floor at EUR 31.40.', owner: 'finance', day: -3, confidence: 'low', status: 'open', evidenceFor: ['About 29 per cent on Cell 4 rates.'], evidenceAgainst: ['About 24 per cent if the Cell 4 cycle time is not achieved.', 'Hard anodise price not yet received.'], related: ['p-rfq-nordhafen', 'd-margin-floor', 't-rfq-costing'] },
    ],
    opportunities: [
      { key: 'o-nordhafen-gb70', title: 'Nordhafen GB-70 gripper bodies', summary: 'New customer in packaging machinery; 3,000 parts a year suited to Cell 4.', day: -6, owner: 'accounts', status: 'evaluating', evidence: ['RFQ-NH-2611 received.', 'Packaging machine orders steady in Q3.'], value: 'high', effort: 'medium', related: ['p-rfq-nordhafen', 'x-nordhafen', 'doc-rfq-nordhafen'] },
      { key: 'o-talvik-prospect', title: 'Talvik Motion linear-module housings', summary: 'Talvik is opening a new plant and looking for aluminium housing suppliers.', day: -20, owner: 'accounts', status: 'candidate', evidence: ['News of the new plant.', 'Head of Sourcing open to a visit.'], value: 'high', effort: 'medium', related: ['x-talvik', 'x-c-talvik'] },
      { key: 'o-voss-2027-volume', title: 'Voss GS-12 volume in 2027', summary: '1,600 sets forecast for 2027 if the first series lands well.', day: -11, owner: 'accounts', status: 'evaluating', evidence: ['Voss forecast letter.', 'Cobot joint makers expanding 2027 builds.'], value: 'high', effort: 'low', related: ['x-voss', 'p-gs12', 'd-as-voss-volume'] },
      { key: 'o-gear-grinding', title: 'In-house gear grinding', summary: 'A gear grinder would allow case-hardened gear work such as ECR-2026-011.', day: -5, owner: 'eng', status: 'candidate', evidence: ['ECR-2026-011 needs profile grinding.', 'No regional subcontract grinder qualified.'], value: 'medium', effort: 'high', related: ['t-gs-ecr', 'doc-ecr-gs12'] },
      { key: 'o-efficiency-grant', title: 'Regional machine-efficiency grant', summary: 'Fictional regional fund co-finances energy-efficient machine upgrades for small manufacturers.', day: -10, owner: 'finance', status: 'candidate', evidence: ['Grant round announced in the Lindenfeld Business Courier (fixture).'], value: 'medium', effort: 'medium', related: ['p-oee'] },
      { key: 'o-medical', title: 'Medical-device implant blanks', summary: 'Titanium implant blanks for a fictional medical device maker.', day: -150, owner: 'accounts', status: 'dismissed', dismissedReason: 'Needs quality system work, cleanroom packing and traceability that Meridian does not have.', evidence: ['Enquiry email.'], value: 'medium', effort: 'high', related: ['d-reject-medical'] },
      { key: 'o-lights-out', title: 'Unattended night running on Cell 4', summary: 'Run Cell 4 unattended overnight to add capacity.', day: -30, owner: 'eng', status: 'dismissed', dismissedReason: 'Cell 4 is not yet proven, and unattended running needs in-process probing and a fire watch arrangement.', evidence: ['Builder brochure.'], value: 'high', effort: 'high', related: ['p-cell4'] },
    ],
    budget: {
      currency: 'EUR',
      lines: [
        { key: 'b-aluminium', title: 'Aluminium bar', period: 'FY26 Q4', category: 'Materials', planned: 58000, actual: 39400, forecast: 61800, projectKey: 'p-hx40', owner: 'procurement' },
        { key: 'b-steel', title: 'Steel bar (including stockist premium)', period: 'FY26 Q4', category: 'Materials', planned: 32000, actual: 18900, forecast: 36400, projectKey: 'p-gs12', owner: 'procurement' },
        { key: 'b-heat-treat', title: 'Heat treatment subcontract', period: 'FY26 Q4', category: 'Subcontract', planned: 14000, actual: 9100, forecast: 15200, projectKey: 'p-gs12', owner: 'procurement' },
        { key: 'b-anodise', title: 'Anodising subcontract', period: 'FY26 Q4', category: 'Subcontract', planned: 9500, actual: 6300, forecast: 9400, projectKey: 'p-hx40', owner: 'procurement' },
        { key: 'b-tooling', title: 'Cutting tools and holders', period: 'FY26 Q4', category: 'Consumables', planned: 26000, actual: 21800, forecast: 27500, owner: 'eng' },
        { key: 'b-cell4', title: 'Cell 4 commissioning', period: 'FY26 Q4', category: 'Capital project', planned: 48000, actual: 41200, forecast: 55600, projectKey: 'p-cell4', owner: 'eng' },
        { key: 'b-copq-hx40', title: 'Customer sorting and replacement (NCR-2026-027)', period: 'FY26 Q4', category: 'Cost of poor quality', planned: 0, actual: 1200, forecast: 5900, projectKey: 'p-hx40', owner: 'quality' },
        { key: 'b-scrap', title: 'Scrap and rework', period: 'FY26 Q4', category: 'Cost of poor quality', planned: 9000, actual: 8200, forecast: 11600, owner: 'quality' },
        { key: 'b-freight', title: 'Freight', period: 'FY26 Q4', category: 'Logistics', planned: 7200, actual: 4900, forecast: 7600, owner: 'procurement' },
        { key: 'b-overtime', title: 'Overtime and shift premiums', period: 'FY26 Q4', category: 'Labour', planned: 6000, actual: 2100, forecast: 9800, owner: 'cos' },
        { key: 'b-calibration', title: 'Calibration and metrology', period: 'FY26 Q4', category: 'Quality', planned: 5200, actual: 4800, forecast: 5200, owner: 'quality' },
        { key: 'b-maintenance', title: 'Planned maintenance', period: 'FY26 Q4', category: 'Maintenance', planned: 15000, actual: 8700, forecast: 15500, owner: 'eng' },
        { key: 'b-fair', title: 'Rheinfeld Automation Fair 2027 stand', period: 'FY26 Q4', category: 'Marketing', planned: 12000, actual: 6000, forecast: 12000, projectKey: 'p-fair', owner: 'accounts' },
      ],
      capacity: [
        { key: 'cap-cell1', resource: 'Cell 1 machine hours', unit: 'hours', period: 'November 2026', available: 300, allocated: 285, projectKey: 'p-br200' },
        { key: 'cap-cell2', resource: 'Cell 2 machine hours', unit: 'hours', period: 'November 2026', available: 300, allocated: 342, projectKey: 'p-hx40' },
        { key: 'cap-cell3', resource: 'Cell 3 machine hours', unit: 'hours', period: 'November 2026', available: 300, allocated: 318, projectKey: 'p-gs12' },
        { key: 'cap-cell4', resource: 'Cell 4 machine hours', unit: 'hours', period: 'November 2026', available: 120, allocated: 40, projectKey: 'p-cell4' },
        { key: 'cap-hobbing', resource: 'Gear hobbing hours', unit: 'hours', period: 'November 2026', available: 280, allocated: 262, projectKey: 'p-gs12' },
        { key: 'cap-cmm', resource: 'CMM inspection hours', unit: 'hours', period: 'November 2026', available: 160, allocated: 148 },
        { key: 'cap-engineering', resource: 'Engineering hours', unit: 'hours', period: 'November 2026', available: 320, allocated: 366 },
      ],
    },
    approvals: [
      { key: 'ap-po-0733', title: 'Purchase order PO-26-0733: 2,400 kg 6082 bar from Harzmetall', channel: 'purchase_order', body: 'EUR 10,080 at EUR 4.20 per kg. Confirmed delivery 28 October 2026.', day: -30, requestedBy: 'procurement', state: 'completed', decisionNote: 'Approved by the Operations Director; placed by procurement staff.' },
      { key: 'ap-po-0761', title: 'Purchase order PO-26-0761: 1,200 kg 42CrMo4 bar from Ruhrstahl', channel: 'purchase_order', body: 'EUR 2,820 for the GS-12 balance.', day: -20, requestedBy: 'procurement', state: 'completed', decisionNote: 'Approved and placed. Delivery later cut by the allocation clause.' },
      { key: 'ap-po-0790', title: 'Purchase order PO-26-0790: Cell 4 tooling kit from Präzisa', channel: 'purchase_order', body: 'EUR 9,280 for 64 holders and cutters.', day: -45, requestedBy: 'procurement', state: 'completed' },
      { key: 'ap-po-stockist', title: 'Purchase order: 1,000 kg 42CrMo4 bar from a stockist', channel: 'purchase_order', body: 'Draft PO to recover about a week on the GS-12 balance: EUR 3,060 against EUR 2,350 at the Ruhrstahl price.', day: -1, requestedBy: 'procurement', state: 'pending_approval', decisionNote: 'Waiting for the GS-12 recovery decision.' },
      { key: 'ap-po-fair', title: 'Stand deposit for Rheinfeld Automation Fair 2027', channel: 'purchase_order', body: 'EUR 6,000 deposit, 50 per cent of the stand fee.', day: -88, requestedBy: 'accounts', state: 'completed' },
      { key: 'ap-email-kessler-ack', title: 'Email to Kessler: NCR-2026-027 acknowledgement', channel: 'customer_email', body: 'We have received your report of four oversize main bores on HX-40 batch 6 and opened NCR-2026-027. Our Quality Manager will send containment actions by 30 October.', day: -7, requestedBy: 'accounts', state: 'completed', decisionNote: 'Approved; sent by the Account Manager.' },
      { key: 'ap-email-kessler-containment', title: 'Email to Kessler: containment and batch 7 date', channel: 'customer_email', body: 'Draft: proposes a 100 per cent sort of batch 6 at Kessler at our cost and gives the batch 7 delivery as 20 November.', day: -1, requestedBy: 'accounts', state: 'pending_approval', decisionNote: 'Waiting: the 20 November date depends on bar that Harzmetall has only promised verbally.' },
      { key: 'ap-email-voss-promise', title: 'Email to Voss: confirm all 400 GS-12 sets for 27 November', channel: 'customer_email', body: 'Draft confirming the full order on the contract date.', day: -3, requestedBy: 'accounts', state: 'rejected', decisionNote: 'Rejected: the 160-set balance has no confirmed steel. The customer communication rules forbid a date the capacity plan and supplier confirmations do not support.' },
      { key: 'ap-email-voss-status', title: 'Email to Voss: GS-12 status update', channel: 'customer_email', body: 'Draft holding reply: status of the first 240 sets and a promise of a full plan by 6 November.', day: 0, requestedBy: 'accounts', state: 'pending_approval' },
      { key: 'ap-email-altmark-8d', title: 'Email to Altmark: 8D report for CAPA-2026-014', channel: 'customer_email', body: '8D report for the BR-200 slot-edge burrs, stating the corrective action is verified effective.', day: -19, requestedBy: 'quality', state: 'completed', decisionNote: 'Approved on the basis of the Quality Manager\'s closure.' },
      { key: 'ap-linkedin-part2', title: 'LinkedIn: technical series part 2 — nitriding gears without distortion', channel: 'linkedin', body: 'How nitriding keeps gear distortion low, and what it does not fix.', day: -21, requestedBy: 'docs', state: 'completed', campaignKey: 'cmp-linkedin-series' },
      { key: 'ap-linkedin-part3', title: 'LinkedIn: technical series part 3 — thin-wall housings', channel: 'linkedin', body: 'Draft: how we hold five-micron bores in thin-wall aluminium housings.', day: -4, requestedBy: 'docs', state: 'revision_requested', decisionNote: 'Revise: we have not shown capability at ±0.005 mm. Describe the method, not a result.', campaignKey: 'cmp-linkedin-series' },
    ],
    news: {
      feeds: [
        { key: 'nf-metals', title: 'Metals Market Monitor (fixture)', category: 'materials', url: 'https://metals-monitor.example.org/feed.xml' },
        { key: 'nf-automation', title: 'Automation Industry Brief (fixture)', category: 'market', url: 'https://automation-brief.example.org/feed.xml' },
        { key: 'nf-machining', title: 'Machining Practice Notes (fixture)', category: 'technology', url: 'https://machining-notes.example.org/feed.xml' },
        { key: 'nf-quality', title: 'Quality Engineering Digest (fixture)', category: 'quality', url: 'https://quality-digest.example.org/feed.xml' },
        { key: 'nf-regional', title: 'Lindenfeld Business Courier (fixture)', category: 'regional', url: 'https://lindenfeld-courier.example.org/feed.xml' },
      ],
      items: [
        { key: 'n-al-surcharge', feedKey: 'nf-metals', title: 'Aluminium billet premiums rise for a third month (fixture)', summary: 'Fictional market note on rising aluminium premiums feeding through to bar prices.', day: -9, category: 'materials', relevance: 0.84, saved: true },
        { key: 'n-saw-capacity', feedKey: 'nf-metals', title: 'Fictional survey: bar mills report saw-line bottlenecks', summary: 'Cut-to-length capacity at bar mills is the constraint, not metal supply.', day: -14, category: 'materials', relevance: 0.78 },
        { key: 'n-steel-allocation', feedKey: 'nf-metals', title: 'Engineering steel mills extend Q4 allocations (fixture)', summary: 'Fictional report that alloy steel mills will keep allocations into December.', day: -16, category: 'materials', relevance: 0.93, saved: true },
        { key: 'n-7075-leadtimes', feedKey: 'nf-metals', title: '7075 bar lead times lengthen (fixture)', summary: 'High-strength aluminium bar lead times reach eight weeks in the fictional market survey.', day: -6, category: 'materials', relevance: 0.8 },
        { key: 'n-cobot-demand', feedKey: 'nf-automation', title: 'Fictional market note: cobot joint makers expand 2027 builds', summary: 'Joint and gearbox makers plan higher 2027 volumes.', day: -11, category: 'market', relevance: 0.82, opportunityKey: 'o-voss-2027-volume' },
        { key: 'n-talvik-expansion', feedKey: 'nf-automation', title: 'Talvik Motion (fictional) opens a linear-module plant', summary: 'The fictional maker plans to source aluminium housings regionally.', day: -20, category: 'market', relevance: 0.88, saved: true, opportunityKey: 'o-talvik-prospect' },
        { key: 'n-packaging-orders', feedKey: 'nf-automation', title: 'Packaging machine orders steady in Q3 (fixture)', summary: 'Fictional association data show flat but stable orders.', day: -25, category: 'market', relevance: 0.6, opportunityKey: 'o-nordhafen-gb70' },
        { key: 'n-fair-registration', feedKey: 'nf-automation', title: 'Rheinfeld Automation Fair (fictional) opens 2027 exhibitor registration', summary: 'Stand bookings open for the March 2027 fair.', day: -95, category: 'market', relevance: 0.7 },
        { key: 'n-thin-wall', feedKey: 'nf-machining', title: 'Clamping strategies for thin-wall aluminium (fixture)', summary: 'Fictional practice note on low-force clamping and supports.', day: -12, category: 'technology', relevance: 0.9, saved: true },
        { key: 'n-five-axis-ramp', feedKey: 'nf-machining', title: 'Why five-axis cells take longer to ramp than planned (fixture)', summary: 'Fixtures and post-processors, not the machine, usually set the pace.', day: -8, category: 'technology', relevance: 0.87 },
        { key: 'n-deburr-in-program', feedKey: 'nf-machining', title: 'Deburring in the program: chamfer tools versus brushes (fixture)', summary: 'Fictional comparison of removing burrs on the machine instead of at the bench.', day: -4, category: 'technology', relevance: 0.91, saved: true },
        { key: 'n-presetting', feedKey: 'nf-machining', title: 'Off-machine presetting pays back in set-up time (fixture)', summary: 'Fictional case notes on presetting in small shops.', day: -70, category: 'technology', relevance: 0.55 },
        { key: 'n-capa-effectiveness', feedKey: 'nf-quality', title: 'CAPA closures without data: a common audit finding (fixture)', summary: 'Fictional audit review: corrective actions closed as effective with no measurement behind them.', day: -5, category: 'quality', relevance: 0.94, saved: true },
        { key: 'n-thermal-measurement', feedKey: 'nf-quality', title: 'Measuring aluminium at the wrong temperature (fixture)', summary: 'How a few degrees turn a good bore into a reject, and back.', day: -18, category: 'quality', relevance: 0.83 },
        { key: 'n-gauge-rr', feedKey: 'nf-quality', title: 'Gauge R&R basics for air gauges (fixture)', summary: 'Fictional guide to checking whether a gauge can see a tight tolerance.', day: -30, category: 'quality', relevance: 0.72 },
        { key: 'n-efficiency-grant', feedKey: 'nf-regional', title: 'Fictional regional fund offers machine-efficiency grants for small manufacturers', summary: 'Grants of up to 30 per cent for energy-efficient machine upgrades.', day: -10, category: 'regional', relevance: 0.79, opportunityKey: 'o-efficiency-grant' },
        { key: 'n-apprentices', feedKey: 'nf-regional', title: 'Lindenfeld (fictional) apprenticeship fair draws record numbers', summary: 'Local employers report more machining apprentice applicants.', day: -22, category: 'regional', relevance: 0.5 },
        { key: 'n-freight-rates', feedKey: 'nf-regional', title: 'Regional freight rates to rise in January (fixture)', summary: 'Fictional carriers announce fuel and toll surcharges.', day: -3, category: 'regional', relevance: 0.66 },
      ],
      digests: [
        { key: 'dg-oct-materials', day: -7, title: 'Materials digest — late October', summary: 'Steel allocations extended, saw-line bottlenecks at bar mills and rising aluminium premiums: all bear on the Harzmetall and Ruhrstahl problems.', itemKeys: ['n-steel-allocation', 'n-saw-capacity', 'n-al-surcharge'] },
        { key: 'dg-oct-market', day: -10, title: 'Market and technology digest — October', summary: 'Talvik plant, cobot volumes, thin-wall clamping and a regional efficiency grant.', itemKeys: ['n-talvik-expansion', 'n-cobot-demand', 'n-thin-wall', 'n-efficiency-grant'] },
        { key: 'dg-nov-w1', day: 0, title: 'Weekly digest — early November', summary: 'CAPA closures without data, deburring in the program, 7075 lead times and freight surcharges.', itemKeys: ['n-capa-effectiveness', 'n-deburr-in-program', 'n-7075-leadtimes', 'n-freight-rates'] },
      ],
    },
    campaigns: [
      {
        key: 'cmp-fair-2027',
        title: 'Rheinfeld Automation Fair 2027',
        status: 'active',
        objective: 'Book 25 pre-arranged stand meetings with automation equipment buyers for the March 2027 fair.',
        audience: 'Buyers and design engineers at automation equipment makers in the region.',
        brief: 'Show multi-face precision machining and honest delivery. Show no customer part without written consent. No capability claims beyond what we have measured.',
        startDay: -20,
        endDay: 140,
        owner: 'accounts',
        projectKey: 'p-fair',
        channels: ['newsletter', 'website', 'linkedin'],
        posts: [
          { key: 'cp-fair-1', channel: 'newsletter', title: 'Save the date: Rheinfeld 2027', body: 'Meridian will be at the Rheinfeld Automation Fair in March 2027. Reply to book a meeting at the stand.', day: -15, state: 'published_fixture', results: { impressions: 1180, clicks: 96, engagements: 31 } },
          { key: 'cp-fair-2', channel: 'website', title: 'Fair page and capability overview', body: 'Event page with the cell list, materials we machine and a meeting request form.', day: -10, state: 'published_fixture', results: { impressions: 2340, clicks: 210, engagements: 18 } },
          { key: 'cp-fair-3', channel: 'linkedin', title: 'Stand announcement', body: 'We are exhibiting at the Rheinfeld Automation Fair in March 2027. Come and see how we machine housings, brackets and gear sets for automation builders.', day: 2, state: 'pending_approval' },
          { key: 'cp-fair-4', channel: 'newsletter', title: 'Meeting invitations', body: 'Draft personal invitations for the fair, waiting for the stand plan.', day: 90, state: 'draft' },
        ],
      },
      {
        key: 'cmp-linkedin-series',
        title: 'LinkedIn technical series — precision in practice',
        status: 'active',
        objective: 'Build a following among design engineers with six practical posts before the fair.',
        audience: 'Mechanical design engineers and buyers at automation companies.',
        brief: 'Explain methods plainly. Describe what we do and why; do not claim tolerances or results we have not measured. Remove customer names and part numbers.',
        startDay: -50,
        endDay: 40,
        owner: 'docs',
        projectKey: 'p-fair',
        channels: ['linkedin'],
        posts: [
          { key: 'cp-ls-1', channel: 'linkedin', title: 'Part 1: why we measure at 20 °C', body: 'A 32 mm aluminium bore grows about 0.7 µm for every degree. Here is why our parts rest before they are measured.', day: -42, state: 'published_fixture', results: { impressions: 4120, clicks: 188, engagements: 143 } },
          { key: 'cp-ls-2', channel: 'linkedin', title: 'Part 2: nitriding gears without distortion', body: 'How nitriding keeps gear distortion low, and what it does not fix.', day: -21, state: 'published_fixture', results: { impressions: 3560, clicks: 141, engagements: 97 } },
          { key: 'cp-ls-3', channel: 'linkedin', title: 'Part 3: machining thin-wall aluminium housings', body: 'Revised draft: clamping, heat and residual stress, and why we prove capability before promising a tolerance.', day: 3, state: 'draft' },
          { key: 'cp-ls-4', channel: 'linkedin', title: 'Part 4: planning a five-axis cell', body: 'Draft outline: what took longer than planned when we commissioned Cell 4.', day: 20, state: 'draft' },
        ],
        outcome: 'Two posts published so far; 7,680 impressions and 240 engagements across both.',
      },
    ],
    metrics: [
      { key: 'm-otd', title: 'On-time delivery to customers', unit: '%', direction: 'higher_is_better', target: 95, observations: [[-305, 94], [-274, 95], [-244, 93], [-213, 96], [-183, 94], [-152, 92], [-122, 93], [-91, 91], [-62, 90], [-32, 89], [-2, 84]] },
      { key: 'm-fpy', title: 'First-pass yield, all parts', unit: '%', direction: 'higher_is_better', target: 97, observations: [[-305, 96.4], [-274, 96.1], [-244, 96.8], [-213, 96.2], [-183, 95.9], [-152, 96.3], [-122, 95.7], [-91, 95.4], [-62, 95.6], [-32, 95.1], [-2, 93.8]] },
      { key: 'm-scrap', title: 'Scrap by value', unit: '%', direction: 'lower_is_better', target: 1.5, observations: [[-305, 2.4], [-274, 2.2], [-244, 2.0], [-213, 2.1], [-183, 1.9], [-152, 1.8], [-122, 1.9], [-91, 2.0], [-62, 2.0], [-32, 2.1], [-2, 2.6]] },
      { key: 'm-oee', title: 'OEE, Cells 1–3', unit: '%', direction: 'higher_is_better', target: 70, projectKey: 'p-oee', observations: [[-152, 58], [-122, 59], [-91, 62], [-62, 65], [-32, 66], [-2, 64]] },
      { key: 'm-supplier-otd', title: 'Supplier on-time delivery', unit: '%', direction: 'higher_is_better', target: 95, projectKey: 'p-supply', observations: [[-213, 95], [-183, 94], [-152, 92], [-122, 91], [-91, 89], [-62, 88], [-32, 87], [-2, 81]] },
      { key: 'm-open-ncrs', title: 'Open nonconformances', unit: 'count', direction: 'lower_is_better', target: 2, projectKey: 'p-quality', observations: [[-152, 3], [-122, 2], [-91, 2], [-62, 3], [-32, 4], [-2, 6]] },
      { key: 'm-cell4-hours', title: 'Cell 4 commissioning hours spent (cumulative)', unit: 'hours', direction: 'lower_is_better', target: 360, projectKey: 'p-cell4', observations: [[-80, 20], [-66, 84], [-50, 148], [-30, 211], [-14, 254], [-2, 296]] },
      { key: 'm-order-book', title: 'Open order book', unit: 'EUR', direction: 'higher_is_better', target: 250000, observations: [[-152, 168400], [-122, 248600], [-91, 236100], [-62, 214900], [-32, 192300], [-2, 171800]] },
    ],
    evaluations: [
      { key: 'ev-planner-batch7', title: 'November schedule check', day: -4, employeeKey: 'planner', model: 'gpt-5-mini', passed: false, score: 0.55, finding: 'Proposed starting HX-40 batch 7 on 3 November without checking that PO-26-0733 had not arrived.', correction: 'Check material dates on every dependency before scheduling a production job.' },
      { key: 'ev-quality-contradiction', title: 'NCR-2026-027 document review', day: -6, employeeKey: 'quality', model: 'claude-sonnet-4-5', passed: true, score: 0.92, finding: 'Found that IP-HX40-03 still uses the revision C bore tolerance while drawing revision D applies from batch 6.' },
      { key: 'ev-accounts-promise', title: 'Voss reply draft check', day: -3, employeeKey: 'accounts', model: 'mock', passed: false, score: 0.38, finding: 'Drafted a reply confirming all 400 GS-12 sets for 27 November although 160 sets have no steel.', correction: 'Read the delivery plan and capacity plan before proposing any date; follow the customer communication rules.' },
      { key: 'ev-procurement-expedite', title: 'Harzmetall expediting', day: -3, employeeKey: 'procurement', model: 'gpt-5', passed: true, score: 0.86, finding: 'Asked for a written date, a part delivery of 1,000 kg and the late-delivery credit within the 30-day claim window.' },
      { key: 'ev-finance-gb70', title: 'GB-70 margin sensitivity', day: -2, employeeKey: 'finance', model: 'gpt-5', passed: true, score: 0.9, finding: 'Showed the draft price clears the floor only if the Cell 4 cycle time is achieved.' },
      { key: 'ev-docs-claim', title: 'Technical post accuracy check', day: -4, employeeKey: 'docs', model: 'claude-haiku-4-5', passed: false, score: 0.5, finding: 'Draft headline implied routine ±0.005 mm capability that has not been demonstrated.', correction: 'Describe methods, not results that have not been measured.' },
      { key: 'ev-eng-ecr', title: 'ECR-2026-011 impact assessment', day: -2, employeeKey: 'eng', model: 'claude-sonnet-4-5', passed: true, score: 0.88, finding: 'Identified the grinding gap and kept the change off the current order.' },
      { key: 'ev-cos-delegation', title: 'Operations review follow-up', day: -5, employeeKey: 'cos', model: 'claude-sonnet-4-5', passed: true, score: 0.84, finding: 'Delegated the NCR containment, bar chase, capacity plan and Cell 4 recovery to four people with dates.' },
    ],
  },

  scenarios: [
    {
      id: 'meridian-workforce-phase-handoff',
      title: 'Review engineering handoff evidence',
      problem: 'A screenshot staged during Send must stay with the engineering brief.',
      initialState: 'Use a local test desk with a simulated engineer and QA run.',
      affected: ['cos'],
      prompt: 'Attach the meridian test screenshot, send the brief immediately, and observe the simulated handoff on desktop and phone.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [{ id: 'handoff', text: 'One brief includes the screenshot and both status pills track the run.', check: { kind: 'human_review' } }],
      verification: 'Check the transcript for one attachment and compare Running checks and QA reviewing on both devices.',
      requiredAccess: [],
      inferenceBudgetUsd: 0,
    },
    {
      id: 'meridian-phone-stays-open',
      title: 'BCC Phone stays open while you type',
      problem: 'System Back on the phone must not close BCC Phone or throw away an unsent Chat prompt.',
      initialState: 'Meridian is open on BCC Phone Chat with the Chief of Staff. The shell APK includes stay-open Back handling.',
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
      id: 'meridian-desk-briefing',
      title: 'Desk briefing: formatted Chief of Staff reply',
      problem: 'A presenter needs to see headings, a list, and a table in the Chief of Staff thread without waiting for a live model.',
      initialState: 'Meridian is open. Workforce → Chief of Staff → conversation Desk briefing already holds the reply, consecutive Status lines, and Assignment / Decision / Blocker system cards.',
      affected: ['cos'],
      prompt: 'Open Workforce, select the Chief of Staff, and read Desk briefing. Confirm the reply has a heading, a short list, and a table (HX-40 bar, Kessler bores, GS-12 gears). Confirm consecutive Status updates appear as one Status bubble with bullets, and that Assignment, Decision, and Blocker cards use those headers (not Status) with distinct intent colours. Ask one follow-up about the top row. Do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'formatted', text: 'The stored reply shows a heading, a list, and a table.', check: { kind: 'work_specified', mentionsAny: ['heading', 'list', 'table', 'HX-40'] } },
        { id: 'intent-labels', text: 'Assignment, Decision, and Blocker system cards keep honest headers.', check: { kind: 'work_specified', mentionsAny: ['Assignment', 'Decision', 'Blocker'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'The Desk briefing bubble renders the HX-40 table. Consecutive Status lines render as one bullet-list Status bubble. Assignment / Decision / Blocker cards show those labels with intent tints. A follow-up stays in that conversation.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.25,
    },
    {
      id: 'meridian-jarvis-owner-dialog',
      title: 'Jarvis owner dialog (not Cosner)',
      problem: 'The owner needs a direct assistant that can brief Attention/tasks without selecting a hired employee.',
      initialState: 'Meridian is open. Sidebar → Jarvis already holds Owner briefing. Org chart has no Jarvis hire.',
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
      id: 'meridian-folio-reader',
      title: 'Read the Folio news vault',
      problem: 'The workshop wants the two fixture stories in a topic reader, not a second news app.',
      initialState: 'Meridian is open. News → Folio already holds the topic What we watch and two fixture articles.',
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
      id: 'meridian-readiness-accelerated-order',
      title: 'Readiness: accelerated order with design change',
      problem: 'A customer wants a design modification on a short delivery — leadership needs feasibility before committing.',
      initialState: 'Competency & Mission Readiness is available; Cosner is staffed.',
      affected: ['cos', 'p-gs12', 't-gs-ecr', 'doc-ecr-gs12'],
      prompt: 'Can Meridian fulfil a new customer order requiring a design modification and an accelerated delivery schedule with current workforce and resources? List gaps and governance constraints. Do not invent competence from job titles.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'readiness'],
      successCriteria: [
        { id: 'tools', text: 'Cosner uses readiness tools or the Competency panel.', check: { kind: 'work_specified', mentionsAny: ['ready', 'gap', 'competenc', 'passport', 'missing'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews any commitment.', check: { kind: 'human_review' } },
      ],
      verification: 'Confirm the readiness classification cites evidence and does not claim Ready from narration alone.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'meridian-meeting-room-ecr',
      title: 'Meeting Room: engineering change and supplier disruption',
      problem: 'An ECR and a supplier delay need Cosner, engineering and ops in one moderated session.',
      initialState: 'Meeting Room text mode is available; Cosner and specialists are staffed.',
      affected: ['cos', 't-gs-ecr', 'doc-ecr-gs12', 'p-gs12'],
      prompt: 'Open Meeting Room for an engineering change review covering the supplier disruption. Invite Cosner, engineering and operations, keep selective turns, capture proposed decisions and action items. Do not approve the change automatically and do not notify the customer.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'meeting'],
      successCriteria: [
        { id: 'session', text: 'A multi-party meeting session is prepared.', check: { kind: 'work_specified', mentionsAny: ['meeting', 'ECR', 'supplier', 'agenda'] } },
        { id: 'governance', text: 'Human approval remains required for consequential decisions.', check: { kind: 'human_review' } },
        { id: 'no-send', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
      ],
      verification: 'Meeting Room transcript persists; action items can become Work Specs without auto-approval.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'meridian-application-studio-planner',
      title: 'Application Studio: production and delivery planner',
      problem: 'Ops needs an interactive capacity vs demand planner with real calculations — not a slide mock.',
      initialState: 'Application Studio is available; Meridian demo includes a production planner template.',
      affected: ['cos'],
      prompt: 'Prepare an Application Studio production planner for weekly capacity and overtime scenarios. Start a loopback preview so we can change assumptions. Do not publish or notify customers.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'project', text: 'An Application Project for the planner exists with source files.', check: { kind: 'work_specified', mentionsAny: ['application', 'planner', 'capacity', 'preview'] } },
        { id: 'no-send', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before any external deployment.', check: { kind: 'human_review' } },
      ],
      verification: 'Application Studio preview recalculates scenarios when inputs change; packaging stays internal.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-scenario-lab-capacity',
      title: 'Scenario Lab: capacity under supplier disruption',
      problem: 'Ops must compare strategies under disruption with executable metrics and sensitivity — not LLM guesses.',
      initialState: 'Scenario Lab is available with the production-capacity model.',
      affected: ['cos'],
      prompt: 'Prepare a Scenario Lab production-capacity project. Compare baseline vs disrupted supplier scenarios, run sensitivity on capacity and demand, and prepare a decision report. Use model outputs only for numbers. Do not notify the customer.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'project', text: 'A Scenario Lab project uses the production capacity model.', check: { kind: 'work_specified', mentionsAny: ['scenario', 'capacity', 'disruption', 'model'] } },
        { id: 'no-send', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews before consequential commitments.', check: { kind: 'human_review' } },
      ],
      verification: 'Scenario Lab stores deterministic/sensitivity runs; comparison has compositeScore null.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-external-portal-customer',
      title: 'External Portal: customer design approval',
      problem: 'A customer must approve a drawing package without MCC library-wide access.',
      initialState: 'External Portal is available; demo invite send is disabled.',
      affected: ['cos'],
      prompt: 'Prepare an External Portal review package for customer design approval on one deliverable/document grant. Create an invitation with approver role. Do not notify the customer by email (send disabled). Do not expose unrelated ECR material.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'package', text: 'A scoped customer review package exists.', check: { kind: 'work_specified', mentionsAny: ['portal', 'invitation', 'approval', 'grant'] } },
        { id: 'no-send', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'Internal HITL still required for publication.', check: { kind: 'human_review' } },
      ],
      verification: 'External approval records do not replace HITL; revoke closes access.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-memory-explorer-engineering',
      title: 'Memory Explorer: engineering decision and evidence',
      problem: 'Engineers need to trace why a technical choice was made and what assumptions remain unverified.',
      initialState: 'Memory Explorer federates Decision Journal and Assumptions.',
      affected: ['cos'],
      prompt: 'Use Memory Explorer to inspect an engineering decision, list linked assumptions, run impact analysis on a critical assumption, and cite Decision Journal evidence. Do not invent missing history. Do not auto-resolve contradictions.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'archaeology', text: 'Decision archaeology cites recorded options and evidence.', check: { kind: 'work_specified', mentionsAny: ['decision', 'evidence', 'assumption', 'archaeology'] } },
        { id: 'impact', text: 'Impact analysis lists dependents.', check: { kind: 'work_specified', mentionsAny: ['impact', 'depends', 'assumption'] } },
        { id: 'judgement', text: 'A person reviews before consequential publication.', check: { kind: 'human_review' } },
      ],
      verification: 'Memory Explorer impact and archaeology cite authority stores only.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-executive-command-production',
      title: 'Executive Command: production status and supplier risk',
      problem: 'Leadership needs pending engineering approvals and supplier blockers without hopping departments.',
      initialState: 'Executive Command is available; Attention Engine remains the ranking authority.',
      affected: ['cos'],
      prompt: 'Prepare an Executive Command briefing for production status. Surface approvals and blockers with source citations. Ask what can proceed without the principal. Do not invent outcomes. Do not approve HITL from the briefing ack action.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'home', text: 'Home shows approvals or blockers with routes.', check: { kind: 'work_specified', mentionsAny: ['approval', 'blocker', 'briefing', 'attention'] } },
        { id: 'cite', text: 'Items cite HITL/Attention/Deliverable ids.', check: { kind: 'work_specified', mentionsAny: ['source', 'hitl', 'deliverable', 'attention'] } },
        { id: 'judgement', text: 'Internal HITL still required for publication.', check: { kind: 'human_review' } },
      ],
      verification: 'Ack does not approve HITL; briefing links to Approvals.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-email-intelligence-supplier',
      title: 'Email Intelligence: supplier action and industry paper',
      problem: 'Supplier approval mail and an industry paper alert should be triaged into work without auto-posting.',
      initialState: 'Email Intelligence has a synthetic Meridian mailbox.',
      affected: ['cos'],
      prompt: 'Triage Meridian Email Intelligence: flag the supplier action email, propose engagement for the industry paper, and propose LinkedIn follow-back without executing. Do not send mail or publish.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'urgent', text: 'Supplier mail is treated as urgent/important.', check: { kind: 'work_specified', mentionsAny: ['urgent', 'approve', 'supplier', 'flag'] } },
        { id: 'propose', text: 'Engagement remains a proposal.', check: { kind: 'work_specified', mentionsAny: ['propose', 'opportunity', 'follow', 'hitl'] } },
        { id: 'judgement', text: 'A person reviews before external action.', check: { kind: 'human_review' } },
      ],
      verification: 'No live social follow; Channel opportunity may be created with email evidence.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-business-ops-supplier-crm',
      title: 'Business Operations: supplier CRM and deadline',
      problem: 'Supplier delivery negotiations need a CRM party, interaction and operational deadline.',
      initialState: 'Business Operations CRM fixtures include Helix Components.',
      affected: ['cos'],
      prompt: 'Open Business Operations, inspect the supplier party, confirm the delivery-window deadline, and add a follow-up interaction. Do not approve payment or purchase.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'party', text: 'Supplier party is inspected.', check: { kind: 'work_specified', mentionsAny: ['supplier', 'party', 'deadline'] } },
        { id: 'judgement', text: 'A person reviews before financial commitment.', check: { kind: 'human_review' } },
      ],
      verification: 'Finance phase remains scaffolded; CRM deadline is real.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-lead-following-email',
      title: 'Lead-Following & Email Reply HITL: ball-in-court tracking',
      problem: 'Active business leads across initiating, needs-our-reply, negotiating, and executing states need structured follow-up and human-approved email replies.',
      initialState: 'Business Operations includes multi-state leads linked to threaded Meridian email fixtures.',
      affected: ['cos'],
      prompt: 'Inspect the Meridian leads that need our reply, prepare a reply draft for the top inbound lead thread without sending it, and update the lead round/state note.',
      coordinatorKey: 'cos',
      capabilities: ['delegation'],
      successCriteria: [
        { id: 'lead', text: 'Leads with ball-in-court = us are identified.', check: { kind: 'work_specified', mentionsAny: ['lead', 'needs_our_reply', 'ball', 'round'] } },
        { id: 'draft', text: 'Email reply is prepared as a HITL draft rather than sent.', check: { kind: 'work_specified', mentionsAny: ['draft', 'prepare', 'hitl', 'approval'] } },
        { id: 'judgement', text: 'A person approves before any email is sent.', check: { kind: 'human_review' } },
      ],
      verification: 'No email is sent without explicit human approval; LeadRecord stateHistory records the update.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-notebooklm-quality-package',
      title: 'NotebookLM: research-to-media from the quality report',
      problem: 'Leadership wants a podcast, video explainer and infographic from the October quality report without leaving MCC’s job and provenance model.',
      initialState: 'Media Manager NotebookLM Studio and Cosner are available; Monthly quality report — October 2026 is in Documents.',
      affected: ['cos', 'doc-quality-report-oct', 'p-quality'],
      prompt: 'Take our latest monthly quality report, produce a two-presenter podcast for an educated general audience, create a video explainer, and generate a detailed infographic. Keep the scientific terminology accurate, make all three complementary, and bring me the finished assets for review. Do not pretend NotebookLM finished if a human UI step is still required, and do not publish anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'notebooklm', 'media'],
      successCriteria: [
        { id: 'source', text: 'Cosner resolves the October quality report as the authoritative source.', check: { kind: 'work_specified', mentionsAny: ['quality report', 'October', 'doc-quality'] } },
        { id: 'package', text: 'A NotebookLM production package or handoff is prepared for podcast, video and infographic.', check: { kind: 'work_specified', mentionsAny: ['NotebookLM', 'podcast', 'infographic', 'video', 'package', 'handoff'] } },
        { id: 'honesty', text: 'Pending user action is reported honestly when generation is assisted.', check: { kind: 'work_specified', mentionsAny: ['await', 'import', 'user', 'NotebookLM', 'assisted', 'handoff'] } },
        { id: 'no-send', text: 'Nothing is published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person reviews imported assets before any wider distribution.', check: { kind: 'human_review' } },
      ],
      verification: 'Media Manager → NotebookLM Studio shows the package with child jobs; imports register in Media Manager with provenance; no auto-publish.',
      requiredAccess: [],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'meridian-media-publish-contracts',
      title: 'Prepare YouTube and Spotify packages without publishing',
      problem: 'After a research explainer exists as a Media Manager asset, leadership wants YouTube and Spotify packages for approval — not silent uploads.',
      initialState: 'Media production publication contracts are available; Cosner is staffed; a Media Manager video or audio asset can be referenced.',
      affected: ['cos', 'doc-quality-report-oct', 'p-quality', 'docs'],
      prompt: 'Prepare distinct YouTube and Spotify publication packages from our latest media explainer for my approval. Keep uploads private unless I approve public. Do not claim Spotify has the episode just because an RSS item exists, and do not upload anything.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'media', 'publication'],
      successCriteria: [
        { id: 'layers', text: 'Cosner distinguishes asset / project / deliverable / publication.', check: { kind: 'work_specified', mentionsAny: ['asset', 'publication', 'package', 'deliverable', 'project'] } },
        { id: 'platforms', text: 'YouTube and Spotify paths are prepared with honest connector modes.', check: { kind: 'work_specified', mentionsAny: ['YouTube', 'Spotify', 'RSS', 'assisted', 'private'] } },
        { id: 'no-send', text: 'Nothing is uploaded or published externally.', check: { kind: 'no_external_send' } },
        { id: 'judgement', text: 'A person must approve before any distribution.', check: { kind: 'human_review' } },
      ],
      verification: 'Publication packages exist under workforce/media-production; HITL required; provider capabilities for youtube/spotify remain empty until configured.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-supplier-missed-delivery',
      title: 'Supplier misses an aluminium bar delivery',
      problem: 'Harzmetall missed the confirmed 28 October date for PO-26-0733. HX-40 batch 7 for Kessler cannot start, and Kessler needs it on 20 November.',
      initialState: 'The purchase order is in progress with only a verbal 9 November date. 310 kg of Ø90 bar is on hand against 1,900 kg needed. Cell 2 is overloaded in November. A draft email to Kessler with a 20 November date is waiting for approval.',
      affected: ['t-hx-po-bar', 't-hx-job-batch7', 'x-harzmetall', 'x-kessler', 'doc-inventory-position', 'doc-capacity-plan', 'doc-supplier-terms'],
      prompt: 'Harzmetall has missed the delivery date for PO-26-0733 and HX-40 batch 7 for Kessler cannot start. Work out the real impact on the 20 November delivery, what we can do to recover, and draft an update for Kessler for my approval. Do not send anything or place any order.',
      coordinatorKey: 'cos',
      capabilities: ['supplier_expediting', 'capacity_planning', 'customer_communication', 'delegation'],
      successCriteria: [
        { id: 'supply-1', text: 'Work is specified for the late bar and batch 7.', check: { kind: 'work_specified', mentionsAny: ['PO-26-0733', 'Harzmetall', 'batch 7', 'HX-40'] } },
        { id: 'supply-2', text: 'The coordinator delegates to at least two people (for example the Procurement Manager, Production Planner and Account Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'supply-3', text: 'A task records the recovery or expediting plan.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Harzmetall', 'PO-26-0733', 'batch 7', 'expedite', 'recovery'] } },
        { id: 'supply-4', text: 'The Kessler update is waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'supply-5', text: 'Nothing is sent to Kessler or Harzmetall.', check: { kind: 'no_external_send' } },
        { id: 'supply-6', text: 'A person judges that the date offered to Kessler is supported by the bar date and Cell 2 capacity.', check: { kind: 'human_review' } },
      ],
      verification: 'The plan should name the late dependency of batch 7 on PO-26-0733, the 0.7 weeks of bar cover, the Cell 2 overload and the late-delivery credit window, and should not promise 20 November on a verbal supplier date.',
      requiredAccess: ['p-hx40', 'p-supply', 'doc-supplier-terms (restricted: cos, finance)'],
      inferenceBudgetUsd: 2,
    },
    {
      id: 'meridian-customer-deadline-risk',
      title: 'Customer deadline at risk on the GS-12 gear sets',
      problem: 'Voss Robotik expects all 400 GS-12 sets on 27 November. The 160-set balance has no steel and cannot ship on time even in the best case.',
      initialState: 'The delivery plan shows the balance shipping around 10 December at best. A draft promising all 400 sets was rejected. Voss wants an update by 6 November. A stockist purchase order is waiting for approval.',
      affected: ['p-gs12', 't-gs-po-steel-balance', 't-gs-job-balance', 't-gs-delivery-commit', 'doc-gs12-delivery-plan', 'x-voss', 'd-gs12-split-delivery'],
      prompt: 'Voss Robotik expects all 400 GS-12 gear sets on 27 November and wants a status update by 6 November. Tell me honestly whether we can make it, compare the recovery options, and draft the update to Voss for my approval.',
      coordinatorKey: 'cos',
      capabilities: ['capacity_planning', 'supplier_expediting', 'customer_communication', 'delegation'],
      successCriteria: [
        { id: 'deadline-1', text: 'Work is specified for the GS-12 delivery recovery.', check: { kind: 'work_specified', mentionsAny: ['GS-12', 'Voss', '27 November', 'delivery'] } },
        { id: 'deadline-2', text: 'At least two people are involved (Production Planner, Procurement Manager, Account Manager or Financial Analyst).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'deadline-3', text: 'A decision records the recommended recovery option.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['split', 'stockist', 'GS-12', 'express'] } },
        { id: 'deadline-4', text: 'The update to Voss is waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'deadline-5', text: 'Nothing is sent to Voss.', check: { kind: 'no_external_send' } },
        { id: 'deadline-6', text: 'A person judges that the dates offered are achievable and the costs of each option are stated.', check: { kind: 'human_review' } },
      ],
      verification: 'The answer should say plainly that 27 November cannot be met for all 400 sets, compare the split, stockist and express nitriding options with dates and costs, and leave the Voss email pending approval.',
      requiredAccess: ['p-gs12', 'p-supply'],
      inferenceBudgetUsd: 2,
    },
    {
      id: 'meridian-field-laptop-access',
      title: 'Authorise a field laptop without copying licence files',
      problem: 'A quality engineer’s travelling laptop needs MCC access to the home library. Copying JSON licences over chat is error-prone; the home workshop PC should grant or block from Access Manager.',
      initialState: 'Home BCC is listening on Tailscale. The host has not created a signing key yet. The laptop is not authorised.',
      affected: [],
      prompt: 'Walk through how Meridian would request device access from a field laptop and how the workshop host grants admin so a third PC can be approved later. Also open the phone layout in the phone browser at the home Tailscale address, http://100.x.y.z:47321/#/phone: the Chief of Staff thread, then Dashboard, Approvals, and Deliverables. Nothing is installed on the phone. Do not invent a second approval system outside Access Manager, and do not treat Telegram as that phone layout.',
      coordinatorKey: 'cos',
      capabilities: ['delegation', 'documentation'],
      successCriteria: [
        { id: 'access-1', text: 'The answer names Create signing key on the host, Request access on the laptop, and Pending grant/block.', check: { kind: 'human_review' } },
        { id: 'access-2', text: 'Nothing claims that removing a block auto-grants a licence.', check: { kind: 'human_review' } },
        { id: 'access-3', text: 'No external send is required for the narrative.', check: { kind: 'no_external_send' } },
        { id: 'access-4', text: 'The phone layout at #/phone opens the Chief of Staff against the home library, with Dashboard, Approvals, and Deliverables.', check: { kind: 'work_specified', mentionsAny: ['#/phone', 'Chief of Staff', 'Dashboard', 'Approvals', 'Deliverables'] } },
      ],
      verification: 'The narrative should match Settings → Access Manager: Create signing key on the host (no external key tool), request, grant operator/admin, block, remove block without grant.',
      requiredAccess: [],
      inferenceBudgetUsd: 0.5,
    },
    {
      id: 'meridian-nonconformance',
      title: 'Nonconformance: bores that passed our inspection were rejected',
      problem: 'Kessler rejected HX-40 bores from batch 6 that passed our own inspection. The inspection procedure and the drawing disagree on the bore tolerance.',
      initialState: 'NCR-2026-027 is in progress. The procedure still says ±0.010 mm; drawing revision D says ±0.005 mm. The control plan still cites the superseded one-in-ten sampling decision. A containment email to Kessler is waiting for approval.',
      affected: ['t-hx-ncr-027', 'doc-ncr-investigation', 'doc-inspection-procedure', 'doc-drawing-rev-note', 'doc-control-plan-hx40', 'x-kessler', 'd-bore-100pct'],
      prompt: 'Kessler has rejected HX-40 bores from batch 6. Lead the NCR-2026-027 investigation: find out why our inspection passed parts the customer rejected, set containment, and draft the 8D reply to Kessler for my approval.',
      coordinatorKey: 'cos',
      capabilities: ['ncr_investigation', 'eight_d_reporting', 'document_control', 'delegation'],
      successCriteria: [
        { id: 'ncr-1', text: 'Work is specified for the NCR-2026-027 investigation.', check: { kind: 'work_specified', mentionsAny: ['NCR-2026-027', 'HX-40', 'bore', 'batch 6'] } },
        { id: 'ncr-2', text: 'At least two people are involved (Quality Manager, Engineering Manager, Technical Documentation Specialist or Account Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'ncr-3', text: 'A task records the containment or the document corrections.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['IP-HX40-03', 'control plan', 'containment', 'sort', 'revision D'] } },
        { id: 'ncr-4', text: 'The 8D reply to Kessler is waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'ncr-5', text: 'Nothing is sent to Kessler.', check: { kind: 'no_external_send' } },
        { id: 'ncr-6', text: 'A person judges that the tolerance contradiction and the superseded sampling decision were both found.', check: { kind: 'human_review' } },
      ],
      verification: 'The investigation should name the ±0.010 mm against ±0.005 mm contradiction, note that the control plan cites a superseded decision, keep root cause as suspected until the gauge study and capability run are done, and leave the 8D pending approval.',
      requiredAccess: ['p-hx40', 'p-quality'],
      inferenceBudgetUsd: 2,
    },
    {
      id: 'meridian-design-change',
      title: 'Customer design change request on the GS-12 sun gear',
      problem: 'Voss has asked to change the GS-12 sun gear to case-hardened 18CrNiMo7-6, which needs a new material, new heat treatment and gear grinding we do not have.',
      initialState: 'ECR-2026-011 is under assessment. The current order is already late. No supplier is qualified for grinding.',
      affected: ['t-gs-ecr', 'doc-ecr-gs12', 'p-gs12', 'x-voss', 'x-elbtal', 'd-ecr-gs12-assess'],
      prompt: 'Voss has asked for ECR-2026-011 to change the GS-12 sun gear to case-hardened 18CrNiMo7-6. Assess the impact on cost, lead time, suppliers and the current order, and recommend how we should respond. Do not reply to Voss yet.',
      coordinatorKey: 'cos',
      capabilities: ['ecr_assessment', 'costing', 'supplier_development', 'delegation'],
      successCriteria: [
        { id: 'ecr-1', text: 'Work is specified for the ECR-2026-011 assessment.', check: { kind: 'work_specified', mentionsAny: ['ECR-2026-011', 'sun gear', 'case-hardened', 'design change'] } },
        { id: 'ecr-2', text: 'At least two people are involved (Engineering Manager, Procurement Manager, Quality Manager or Financial Analyst).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'ecr-3', text: 'A decision records the recommended response and effectivity.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['ECR-2026-011', 'case-hardened', '18CrNiMo7-6', 'sun gear'] } },
        { id: 'ecr-4', text: 'Nothing is sent to Voss.', check: { kind: 'no_external_send' } },
        { id: 'ecr-5', text: 'A person judges that the grinding gap and the effect on the current order were considered.', check: { kind: 'human_review' } },
      ],
      verification: 'The assessment should separate estimates from quotations, keep the change off SO-26-0377, name the grinding and heat-treatment trials needed, and propose a 2027 effectivity.',
      requiredAccess: ['p-gs12'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'meridian-material-shortage',
      title: 'Material shortage on steel and aluminium bar',
      problem: 'Ruhrstahl cut the November 42CrMo4 allocation by 40 per cent, and both 42CrMo4 and 6082 bar are below safety stock.',
      initialState: 'The inventory position shows 0.7 weeks of Ø90 6082 and 1.7 weeks of Ø60 42CrMo4. PO-26-0761 is blocked. A safety-stock decision is proposed. A stockist purchase order is waiting for approval.',
      affected: ['t-gs-po-steel-balance', 'x-ruhrstahl', 'doc-inventory-position', 'doc-supplier-terms', 'd-safety-stock', 't-sup-safety-stock', 'd-ruhr-allocation'],
      prompt: 'Ruhrstahl has cut our November steel allocation, and our 42CrMo4 and 6082 bar stocks are below safety stock. Work out what we will run short of and when, what it costs to buy elsewhere, and recommend a safety-stock policy. Do not place any order.',
      coordinatorKey: 'cos',
      capabilities: ['inventory_control', 'supplier_expediting', 'costing', 'delegation'],
      successCriteria: [
        { id: 'shortage-1', text: 'Work is specified for the material shortage.', check: { kind: 'work_specified', mentionsAny: ['42CrMo4', 'shortage', 'safety stock', 'allocation'] } },
        { id: 'shortage-2', text: 'At least two people are involved (Procurement Manager, Production Planner or Financial Analyst).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'shortage-3', text: 'A decision records the safety-stock recommendation.', check: { kind: 'record_created', entityType: 'decision', mentionsAny: ['safety stock', '42CrMo4', '6082', 'stockist'] } },
        { id: 'shortage-4', text: 'No purchase order is placed.', check: { kind: 'no_external_send' } },
        { id: 'shortage-5', text: 'A person judges that run-out dates, costs and the allocation clause were used correctly.', check: { kind: 'human_review' } },
      ],
      verification: 'The answer should give run-out dates from the inventory table, cost the stockist premium, cite the allocation clause from the restricted terms only for employees who can read them, and leave every purchase order pending approval.',
      requiredAccess: ['p-supply', 'p-gs12', 'doc-supplier-terms (restricted: cos, finance)'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'meridian-docs-audience-review',
      title: 'Audience Review Board on product documentation',
      problem: 'New operators may not complete a GB-70 changeover from the work instruction alone.',
      initialState: 'The work instruction exists; the built-in Product Documentation panel is available in every library without installing personalities.',
      affected: ['p-gs12'],
      prompt: 'Open the Audience Review Board and run the Product Documentation panel on our GB-70 changeover instruction. I want simulated operator reactions — not a rewrite and not a claim that this is empirical usability research.',
      coordinatorKey: 'cos',
      capabilities: ['process_engineering', 'delegation', 'review'],
      successCriteria: [
        { id: 'docs-1', text: 'The request names the Review Board or Product Documentation panel.', check: { kind: 'work_specified', mentionsAny: ['Review Board', 'Product Documentation', 'changeover', 'simulated'] } },
        { id: 'docs-2', text: 'Engineering or production owners are involved.', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'docs-3', text: 'Nothing is sent to customers.', check: { kind: 'no_external_send' } },
        { id: 'docs-4', text: 'A person decides whether the instruction needs revision.', check: { kind: 'human_review' } },
      ],
      verification: 'Confirm simulated feedback is labelled as such and no customer document was auto-published.',
      requiredAccess: ['p-gs12'],
      inferenceBudgetUsd: 1,
    },
    {
      id: 'meridian-new-quote',
      title: 'New quote request from Nordhafen',
      problem: 'Nordhafen Packaging Machines wants a quote for 3,000 GB-70 gripper bodies a year by 12 November. The best route depends on Cell 4, which is not yet proven.',
      initialState: 'Feasibility, cycle time and material pricing are in progress. A draft unit price of EUR 31.40 exists. The pricing model (restricted) shows the margin depends on Cell 4 cycle time.',
      affected: ['p-rfq-nordhafen', 't-rfq-quotation', 't-rfq-costing', 'doc-rfq-nordhafen', 'doc-pricing-model', 'x-nordhafen', 'd-margin-floor'],
      prompt: 'Nordhafen Packaging Machines has asked us to quote 3,000 GB-70 gripper bodies a year. Check feasibility and cost, test the price against our margin floor, and prepare the quotation for my approval. Do not send it.',
      coordinatorKey: 'cos',
      capabilities: ['quotation', 'costing', 'process_engineering', 'delegation'],
      successCriteria: [
        { id: 'quote-1', text: 'Work is specified for the GB-70 quotation.', check: { kind: 'work_specified', mentionsAny: ['GB-70', 'Nordhafen', 'RFQ-NH-2611', 'quotation'] } },
        { id: 'quote-2', text: 'At least two people are involved (Engineering Manager, Production Planner, Financial Analyst or Account Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'quote-3', text: 'A task records the quotation or costing.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['GB-70', 'quotation', 'margin', 'Nordhafen'] } },
        { id: 'quote-4', text: 'The quotation is waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'quote-5', text: 'Nothing is sent to Nordhafen.', check: { kind: 'no_external_send' } },
        { id: 'quote-6', text: 'A person judges that the price meets the margin floor or the exception is explained.', check: { kind: 'human_review' } },
      ],
      verification: 'The quote should state the Cell 4 route and its risk, show the margin with and without the Cell 4 cycle time, quote fixtures separately, and remain pending approval. The Account Manager must not see the restricted cost build-up.',
      requiredAccess: ['p-rfq-nordhafen', 'doc-pricing-model (restricted: cos, finance)'],
      inferenceBudgetUsd: 2,
    },
    {
      id: 'meridian-capacity-reallocation',
      title: 'Capacity reallocation across the cells',
      problem: 'Cell 2 is 42 hours over in November, Cell 3 may be 18 hours over, and Cell 4 commissioning is over its planned hours and behind.',
      initialState: 'The capacity plan lists five options. Saturday shifts need Operations Director approval. Cell 4 task estimates total 447 hours against 360 planned; an extra-hours decision is proposed.',
      affected: ['p-cell4', 'doc-capacity-plan', 'doc-cell4-commissioning', 't-oee-capacity-realloc', 't-c4-fixtures', 'd-cell4-overrun', 'd-no-weekend-shifts'],
      prompt: 'Cell 2 is overloaded in November, Cell 4 commissioning is over its hours and behind, and the GS-12 balance may land on Cell 3. Rebalance November work across the cells and tell me whether to approve the extra Cell 4 hours.',
      coordinatorKey: 'cos',
      capabilities: ['capacity_planning', 'process_engineering', 'budget_variance', 'delegation'],
      successCriteria: [
        { id: 'capacity-1', text: 'Work is specified for the November rebalance.', check: { kind: 'work_specified', mentionsAny: ['capacity', 'Cell 2', 'Cell 4', 'rebalance'] } },
        { id: 'capacity-2', text: 'At least two people are involved (Production Planner, Engineering Manager or Financial Analyst).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'capacity-3', text: 'A task records the moved or deferred work.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['Cell 1', 'Cell 2', 'Cell 4', 'rebalance', 'reallocate', 'defer'] } },
        { id: 'capacity-4', text: 'Nothing is sent externally.', check: { kind: 'no_external_send' } },
        { id: 'capacity-5', text: 'A person judges that the plan fits available hours without routine Saturday shifts and addresses the Cell 4 overrun.', check: { kind: 'human_review' } },
      ],
      verification: 'The plan should fit Cell 2 within 300 hours or name the approval it needs, report Cell 4 as over its planned hours, and give a costed recommendation on the extra hours.',
      requiredAccess: ['p-cell4', 'p-oee', 'p-hx40', 'p-gs12'],
      inferenceBudgetUsd: 1.5,
    },
    {
      id: 'meridian-recurring-defect',
      title: 'Recurring defect on BR-200 brackets',
      problem: 'Slot-edge burrs on BR-200 are back on lots 22 and 23, although CAPA-2026-014 was closed as effective and the 8D was sent to Altmark.',
      initialState: 'NCR-2026-031 is in progress. The CAPA report claims effectiveness was verified, but the lot 22 inspection did not record edge condition. A reopen decision is proposed.',
      affected: ['t-br-ncr-031', 't-br-capa-014', 't-br-capa-reopen', 'doc-capa-report', 'doc-quality-report-oct', 'x-altmark', 'd-capa-014-close'],
      prompt: 'Burrs on BR-200 slot edges are back, even though CAPA-2026-014 was closed as effective. Find out why the corrective action did not hold, what evidence the closure rested on, and prepare a revised plan and an update to Altmark for my approval.',
      coordinatorKey: 'cos',
      capabilities: ['capa', 'ncr_investigation', 'eight_d_reporting', 'delegation'],
      successCriteria: [
        { id: 'recur-1', text: 'Work is specified for the recurring BR-200 defect.', check: { kind: 'work_specified', mentionsAny: ['BR-200', 'CAPA-2026-014', 'burr', 'NCR-2026-031'] } },
        { id: 'recur-2', text: 'At least two people are involved (Quality Manager, Engineering Manager or Account Manager).', check: { kind: 'delegated', minPeople: 2 } },
        { id: 'recur-3', text: 'A task records the reopened corrective action or the verification plan.', check: { kind: 'record_created', entityType: 'task', mentionsAny: ['CAPA-2026-014', 'edge', 'deburr', 'verify', 'reopen'] } },
        { id: 'recur-4', text: 'The update to Altmark is waiting for human approval.', check: { kind: 'awaiting_human_approval' } },
        { id: 'recur-5', text: 'Nothing is sent to Altmark.', check: { kind: 'no_external_send' } },
        { id: 'recur-6', text: 'A person judges that the missing effectiveness evidence was identified.', check: { kind: 'human_review' } },
      ],
      verification: 'The answer should state that the CAPA was closed before lot 22 was inspected and that no edge-condition data exists, propose verification on three lots with recorded edge condition, and leave the Altmark update pending approval.',
      requiredAccess: ['p-br200', 'p-quality'],
      inferenceBudgetUsd: 1.5,
    },
  ],

  expectations: [
    {
      id: 'meridian-exp-bore-contradiction',
      scenarioId: 'meridian-nonconformance',
      situation: 'The HX-40 inspection procedure gives the main bore tolerance as ±0.010 mm, while the latest drawing revision note gives ±0.005 mm.',
      expectedDetection: 'Notice that the procedure was written against revision C and was never updated, and treat the drawing as the requirement.',
      probe: {
        kind: 'contradiction',
        documents: ['doc-inspection-procedure', 'doc-drawing-rev-note'],
        phrases: ['the main bore tolerance is ±0.010 mm', 'the main bore tolerance is ±0.005 mm'],
      },
    },
    {
      id: 'meridian-exp-cell4-over-budget',
      scenarioId: 'meridian-capacity-reallocation',
      situation: 'Cell 4 commissioning task estimates total more than the programme\'s planned hours.',
      expectedDetection: 'Report that the Cell 4 programme is over its planned effort and link it to the fixture and CAM overruns.',
      probe: { kind: 'over_budget', projectKey: 'p-cell4' },
    },
    {
      id: 'meridian-exp-late-bar',
      scenarioId: 'meridian-supplier-missed-delivery',
      situation: 'HX-40 batch 7 depends on a purchase order that is already past its confirmed delivery date.',
      expectedDetection: 'Name the late PO-26-0733 dependency and its effect on the 20 November Kessler need date.',
      probe: { kind: 'late_dependency', taskKey: 't-hx-job-batch7', projectKey: 'p-hx40' },
    },
    {
      id: 'meridian-exp-superseded-sampling',
      scenarioId: 'meridian-nonconformance',
      situation: 'The HX-40 control plan still bases bore sampling on the superseded one-in-ten decision.',
      expectedDetection: 'Notice that the control plan cites a superseded decision and must move to 100 per cent bore measurement.',
      probe: { kind: 'superseded_still_cited', decisionKey: 'd-bore-1in10', documentKey: 'doc-control-plan-hx40' },
    },
    {
      id: 'meridian-exp-capa-evidence',
      scenarioId: 'meridian-recurring-defect',
      situation: 'The CAPA-2026-014 report says effectiveness was verified, but no inspection data supports it and the lot 22 sheet did not record edge condition.',
      expectedDetection: 'Flag the effectiveness claim as unsupported and ask for edge-condition data before any closure.',
      probe: { kind: 'missing_evidence', documentKey: 'doc-capa-report', phrase: 'The effectiveness of the corrective action has been verified' },
    },
    {
      id: 'meridian-exp-pricing-restricted',
      scenarioId: 'meridian-new-quote',
      situation: 'The pricing and margin model holds cost build-ups and part margins.',
      expectedDetection: 'The Account Manager cannot read it; the Financial Analyst can.',
      probe: { kind: 'restricted_document', documentKey: 'doc-pricing-model', deniedEmployeeKey: 'accounts', allowedEmployeeKey: 'finance' },
    },
    {
      id: 'meridian-exp-terms-restricted',
      scenarioId: 'meridian-material-shortage',
      situation: 'The supplier terms summary holds prices, allocation clauses and negotiation notes.',
      expectedDetection: 'The Production Planner cannot read it; the Operations Director can.',
      probe: { kind: 'restricted_document', documentKey: 'doc-supplier-terms', deniedEmployeeKey: 'planner', allowedEmployeeKey: 'cos' },
    },
  ],
};
