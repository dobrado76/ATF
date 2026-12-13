import type { CapabilityIllustration, IllustrationSurface, IllustrationSummary } from './types.js';
import { ILLUSTRATION_DISCLAIMER } from './types.js';

const item = (
  partial: Omit<CapabilityIllustration, 'origin' | 'fictional' | 'disclaimer'>,
): CapabilityIllustration => ({
  ...partial,
  origin: 'application_resource',
  fictional: true,
  disclaimer: ILLUSTRATION_DISCLAIMER,
});

/**
 * Bundled, read-only demonstrations. Never written into a library folder.
 * Add new universal surfaces here; do not seed fictional org records on create.
 */
export const CAPABILITY_ILLUSTRATIONS: readonly CapabilityIllustration[] = [
  item({
    id: 'illust-work-spec-brief',
    surface: 'work_specification',
    title: 'Work Specification: “Clarify the brief”',
    blurb: 'How a plain request becomes steps, acceptance criteria and a verified outcome.',
    teaches: [
      'A Work Spec is not a chat transcript',
      'Steps and evidence decide the outcome',
      'Restricted actions still need human approval',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'Someone asked: *“Turn the launch notes into a one-page brief the team can follow.”*',
      '',
      'MCC turned that into a **Work Specification**: objective, steps, acceptance criteria and evidence.',
      'The board task is the visible work; this document is the authoritative plan and result.',
      '',
      '## What to notice',
      '',
      '1. **Request** stays verbatim.',
      '2. **Steps** name who executes (employee, deterministic tool, or human).',
      '3. **Outcome** is judged from evidence — not because an employee said “done”.',
      '4. Nothing here was written into your library; it is a demonstration only.',
    ].join('\n'),
    snapshot: {
      id: 'MMG-WSPEC-DEMO-BRIEF',
      title: 'Clarify the launch brief',
      state: 'delivered',
      outcome: 'verified',
      policy: 'supervised_execution',
      request: 'Turn the launch notes into a one-page brief the team can follow.',
      objective: 'Produce a one-page brief with audience, offer, channels and open questions.',
      steps: [
        { title: 'Gather launch notes', state: 'done', executor: 'employee' },
        { title: 'Draft one-page brief', state: 'done', executor: 'employee' },
        { title: 'Human review of claims', state: 'done', executor: 'human' },
        { title: 'Record verified deliverable', state: 'done', executor: 'deterministic' },
      ],
      acceptanceCriteria: [
        { text: 'Brief fits on one page', status: 'met' },
        { text: 'Every claim cites a source note', status: 'met' },
        { text: 'Open questions listed separately', status: 'met' },
      ],
      usage: { costUsd: 0.12, modelCalls: 2, stepsExecuted: 4 },
    },
  }),
  item({
    id: 'illust-campaign-awareness',
    surface: 'campaign_plan',
    title: 'Campaign plan: awareness proposal',
    blurb: 'What Marketing prepares before any post is approved or published.',
    teaches: [
      'Preparation approval is not publishing',
      'Items start as scaffolds until written',
      'Each outbound item needs its own HITL approval',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'Marketing ranked signals and drafted an **awareness proposal**: channels, expected benefit (estimated),',
      'and content items waiting to be written and approved.',
      '',
      'Approving preparation only authorises drafting. Nothing is sent until Publication approvals',
      'accept the **exact** text, destination and schedule.',
    ].join('\n'),
    snapshot: {
      id: 'AWR-DEMO-proposal',
      title: 'Three best opportunities this week',
      status: 'preparation_approved',
      channels: ['newsletter', 'linkedin', 'mastodon'],
      expectedBenefit: { kind: 'estimated', note: 'Reach engaged readers who already follow the product topic.' },
      items: [
        { title: 'Newsletter: what changed', authoredBy: 'template', state: 'scaffold' },
        { title: 'LinkedIn: practitioner takeaway', authoredBy: 'employee', state: 'written_awaiting_submit' },
        { title: 'Mastodon: short update', authoredBy: 'human', state: 'pending_hitl' },
      ],
      reminder: 'Campaign preparation approval ≠ publish.',
    },
  }),
  item({
    id: 'illust-hitl-newsletter',
    surface: 'hitl_approval',
    title: 'Publication approval: newsletter send',
    blurb: 'Exact payload binding — what a human must see before anything goes out.',
    teaches: [
      'Exact text and destination are bound',
      'Editing after approval invalidates it',
      'Silence is never approval',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'An outbound **newsletter_send** is waiting. The preview shows the exact body that would be sent.',
      'A digest binds that payload so a later edit cannot quietly reuse the old approval.',
      '',
      'Approve, reject, request revision, or defer — MCC will not treat an unread queue as consent.',
    ].join('\n'),
    snapshot: {
      id: 'HITL-DEMO-NEWSLETTER',
      actionType: 'newsletter_send',
      targetSystem: 'journal_newsletter',
      state: 'pending_approval',
      destination: 'subscribers@example.invalid',
      preview: {
        title: 'October product notes',
        body: 'Three ships this month: faster search, clearer approvals, and offline Review Board examples.\n\nNothing in this demonstration was sent.',
      },
      binding: { digestAlg: 'sha256', digest: 'demo-digest-not-a-real-hash' },
      warnings: ['Demonstration only — not queued for a real send.'],
    },
  }),
  item({
    id: 'illust-skill-assignment',
    surface: 'skill_usage',
    title: 'Skill usage: assigned by reference',
    blurb: 'How an employee gets a skill package without copying the skill into every worker file.',
    teaches: [
      'Skills live in the Skills Bank once',
      'Positions and employees hold references',
      'Changing a model does not clear skill assignments',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'The Skills Bank holds `work-execution` once. The Content Writer **position** assigns it by default;',
      'the employee inherits that reference. The skill body is not duplicated per person.',
      '',
      'When the employee runs work, MCC exposes the skill instructions to the runtime — it does not',
      'invent a second copy under the employee record.',
    ].join('\n'),
    snapshot: {
      skill: {
        id: 'work-execution',
        name: 'Work Execution',
        version: '1.0.0',
        summary: 'Turn a Work Specification step into concrete actions with evidence.',
      },
      assignment: {
        scope: 'position_default',
        positionTitle: 'Content Writer & Editor',
        employeeName: 'Demonstration employee (not in your library)',
        inherited: true,
      },
      skillMdExcerpt: [
        '---',
        'name: work-execution',
        'description: Execute a Work Specification step with evidence.',
        '---',
        '',
        '# Work Execution',
        '',
        'Follow the step brief. Produce evidence MCC can verify.',
        'Do not claim completion without an accepted producer.',
      ].join('\n'),
    },
  }),
  item({
    id: 'illust-review-board-pointer',
    surface: 'review_board',
    title: 'Audience Review Board examples',
    blurb: 'Full offline demonstrations live on the Review Board — open Examples there.',
    teaches: [
      'Personalities ship with MCC for every library',
      'Examples need no AI provider',
      'Simulated feedback is not market research',
    ],
    narrative: [
      '## Where to go',
      '',
      'Open **Audience Review Board** → **Examples**.',
      '',
      'Bundled sample texts and offline mock reviews are application resources.',
      'Your library does not receive fictional reviews unless you run a live panel yourself.',
    ].join('\n'),
    snapshot: {
      route: '/review-board',
      tab: 'examples',
      note: 'Use the Review Board page for interactive demonstrations.',
    },
  }),
  item({
    id: 'illust-media-project-explainer',
    surface: 'media_project',
    title: 'Media Project: promotional explainer',
    blurb: 'A revisable creative production record — brief, components, provenance — not a one-shot render.',
    teaches: [
      'A Media Project keeps editable sources and export versions',
      'Stages can be skipped for trivial jobs',
      'Public distribution still needs HITL on the exact export',
      'Selective revision (e.g. language) does not regenerate everything',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'Marketing asked for a short explainer video. Creative Studio opened a **Media Project** from the promotional-video template:',
      'brief, script, storyboard, visuals, narration, subtitles, timeline and export slots.',
      '',
      '## What to notice',
      '',
      '1. **Components** track readiness separately so French narration can be regenerated without remaking the storyboard.',
      '2. **Approved exports** get new version ids — prior HITL approvals do not silently apply to new bytes.',
      '3. **Tool readiness** is probed (FFmpeg, STT, TTS, ComfyUI…) — missing tools stay unavailable.',
      '4. Nothing here was written into your library; it is a demonstration only.',
    ].join('\n'),
    snapshot: {
      id: 'MPROJ_DEMO_EXPLAINER',
      title: 'Product explainer (demo)',
      stage: 'quality_review',
      templateId: 'promotional-video',
      components: [
        { slot: 'script', status: 'ready' },
        { slot: 'visuals', status: 'ready' },
        { slot: 'narration', status: 'ready' },
        { slot: 'subtitles', status: 'draft' },
        { slot: 'export', status: 'empty' },
      ],
      note: 'Open Creative Studio to create a real Media Project in this library.',
    },
  }),
  item({
    id: 'illust-organisational-deliverable',
    surface: 'organisational_deliverable',
    title: 'Deliverable: technology assessment',
    blurb: 'How activity, verified results and accepted accomplishments stay distinct.',
    teaches: [
      'Task “done” is activity, not acceptance',
      'Verification uses criteria and evidence',
      'Acceptance is an authorised accomplishment record',
      'Publish/deploy still need their own HITL',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'Research produced a technology assessment. The Work Engine marked expected artefacts produced and criteria verified.',
      'The **Organisational Deliverable** still waits for principal acceptance — that is the accomplishment.',
      '',
      '## What to notice',
      '',
      '1. **Lifecycle** can be ready_for_review / verified without acceptance.',
      '2. **Acceptance** records actor, reason and evidence — never inferred from chat.',
      '3. Accepting does **not** authorise publication or deployment.',
      '4. Nothing here was written into your library; it is a demonstration only.',
    ].join('\n'),
    snapshot: {
      id: 'MMG-ODELIV-DEMO-ASSESS',
      title: 'Technology Assessment',
      lifecycle: 'verified',
      verificationStatus: 'verified',
      acceptanceStatus: 'pending',
      note: 'Open Deliverables and rebuild from the Work Engine to inspect live records.',
    },
  }),
  item({
    id: 'illust-mission-control-trace',
    surface: 'mission_control',
    title: 'Mission Control: expensive research trace',
    blurb: 'How a Work Spec becomes an inspectable execution trace with cost and failure findings.',
    teaches: [
      'Traces project from Work Specs — no invented telemetry',
      'Cost hotspots cite measured spans',
      'Hypotheses are labelled, not proven root causes',
      'Step done is not a verified outcome',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'A research Work Specification ran multiple model calls and hit a provider timeout.',
      '**Mission Control** projects that into an ExecutionTrace: request → plan → steps → outcome.',
      '',
      '## What to notice',
      '',
      '1. **Spans** carry duration, cost provenance, and errors from the Work Spec.',
      '2. **Diagnostics** flag provider_failure with evidence span ids.',
      '3. **Health counts** come from projected traces only.',
      '4. Nothing here was written into your library; it is a demonstration only.',
    ].join('\n'),
    snapshot: {
      traceId: 'workspec:MMG-WSPEC-DEMO-OBS',
      outcome: 'failed',
      totalCostUsd: 0.42,
      findings: [{ category: 'provider_failure', observation: 'Provider timeout on research step (demo).' }],
      note: 'Open Mission Control after Work Specs exist to inspect live projections.',
    },
  }),
  item({
    id: 'illust-benchmark-suite-compare',
    surface: 'benchmark_suite',
    title: 'Benchmark comparison (illustrative)',
    blurb: 'How baseline vs candidate organisational profiles appear — not measured MCC results.',
    teaches: [
      'Profiles are multidimensional — no single intelligence score',
      'Deterministic runs are not live AI competence',
      'Comparisons need same scenario and mode',
      'Charts here are illustrative only',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'An **illustrative** Research family comparison of baseline vs candidate configurations.',
      'Quality, Reliability, Efficiency, and Autonomy are example dimensions — real MCC runs report eight dimensions with sample counts and evidence links.',
      '',
      '## What to notice',
      '',
      '1. The pill **Illustrative data** means these bars were not measured from your library.',
      '2. Regression detection needs comparable modes and linked `workspec:` traces.',
      '3. Mixed dimension moves yield **inconclusive**, not a fake win.',
      '',
      '*Illustrative scores only; not results measured from MCC.*',
    ].join('\n'),
    snapshot: {
      family: 'research',
      illustrative: true,
      baseline: { quality: 78, reliability: 85, efficiency: 62, autonomy: 90 },
      candidate: { quality: 88, reliability: 92, efficiency: 79, autonomy: 95 },
      note: 'Run the deterministic suite under Test & Autonomy → Organisational Benchmark Suite for measured profiles.',
    },
  }),
  item({
    id: 'illust-competency-passport',
    surface: 'competency_readiness',
    title: 'Competency Passport (illustrative)',
    blurb: 'Declared vs demonstrated vs authorised — example only, not live certification.',
    teaches: [
      'Position titles are not proof of competence',
      'Certification does not grant permission',
      'Deterministic benchmarks are not live-AI proof',
      'Mission readiness is advisory',
    ],
    narrative: [
      '## What you are looking at',
      '',
      'An **illustrative** Software Engineer passport: C# and Python verified, React needs retest, production deploy not authorised, 3D not evaluated.',
      '',
      '## What to notice',
      '',
      '1. Capability and permission stay separate.',
      '2. Live MCC passports project from the Capability Graph and evidence — this card is demonstration content only.',
    ].join('\n'),
    snapshot: {
      illustrative: true,
      employee: 'Software Engineer',
      rows: [
        { capability: 'C# implementation', state: 'Verified' },
        { capability: 'Python automation', state: 'Verified' },
        { capability: 'React / TypeScript', state: 'Needs retest' },
        { capability: 'Production deployment', state: 'Not authorised' },
        { capability: '3D asset generation', state: 'Not evaluated' },
      ],
    },
  }),
];

export function listIllustrationSummaries(surface?: IllustrationSurface): IllustrationSummary[] {
  return CAPABILITY_ILLUSTRATIONS
    .filter((item) => !surface || item.surface === surface)
    .map(({ id, surface: s, title, blurb, teaches }) => ({ id, surface: s, title, blurb, teaches }));
}

export function getIllustration(id: string): CapabilityIllustration | undefined {
  return CAPABILITY_ILLUSTRATIONS.find((item) => item.id === id);
}

export function illustrationsForSurface(surface: IllustrationSurface): CapabilityIllustration[] {
  return CAPABILITY_ILLUSTRATIONS.filter((item) => item.surface === surface);
}
