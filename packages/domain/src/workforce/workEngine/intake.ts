import type { WorkKind } from '../engine.js';
import { inferCapabilityRequirements } from '../capabilityGraph/catalog.js';
import { defaultWorkLimits } from './policy.js';
import { attachIndependentReview } from './independentReview/index.js';
import {
  WORK_SPEC_SCHEMA,
  WORK_SPEC_SCHEMA_VERSION,
  type AcceptanceCriterion,
  type VerificationMethod,
  type VerificationProcedure,
  type WorkAction,
  type WorkArtefact,
  type WorkContext,
  type WorkDeliverable,
  type WorkExecutionPolicy,
  type WorkLimits,
  type WorkRisk,
  type WorkRosterEntry,
  type WorkSpecification,
  type WorkStep,
  type WorkStepExecutor,
  type WorkStepPurpose,
} from './types.js';

export function stableHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const KIND_SIGNALS: Record<Exclude<WorkKind, 'general'>, RegExp[]> = {
  software: [
    /\b(code|software|implement(?:ation)?|refactor|bug|feature|ui|ux|api|function|module|typescript|repo(?:sitory)?|compile|component|endpoint|ipc|schema|tests?|debug|mcc|bcc|button|screen|panel|dialog|css|crash(?:es)?|sidebar|tooltip|collapsible|resizable|layout|truncate|dropdown|modal|drawer|toolbar|widget|aria|react|vite|electron|frontend|backend|worktree|git|lint|typecheck|vitest|playwright)\b/gi,
  ],
  research: [/\b(research|investigate|compare|market|sources?|evidence|study|find out|survey|benchmark|landscape)\b/gi],
  writing: [/\b(write|draft|article|blog|essay|copy|chapter|letter|summary|documentation|manuscript|newsletter)\b/gi],
  marketing: [/\b(campaign|marketing|promote|audience|social|launch|ads?|brand|outreach)\b/gi],
  operations: [/\b(schedule|configure|organi[sz]e|invoice|process|set ?up|settings|calendar|rename|archive|tidy|clean ?up|reconcile)\b/gi],
  creative: [/\b(video|image|graphic|illustration|animation|3d|render|storyboard|narration|subtitle|transcript(?:ion)?|tts|comfyui|ffmpeg|blender|slide deck|presentation|infographic|multimedia|media project|voice.?over|dubbing)\b/gi],
};

export function classifyWorkKind(request: string, preferredKind?: WorkKind): WorkKind {
  const scores: Array<[Exclude<WorkKind, 'general'>, number]> = (
    Object.entries(KIND_SIGNALS) as Array<[Exclude<WorkKind, 'general'>, RegExp[]]>
  ).map(([kind, patterns]) => [
    kind,
    patterns.reduce((sum, pattern) => sum + (request.match(pattern)?.length ?? 0), 0),
  ]);
  const bestScore = Math.max(0, ...scores.map(([, score]) => score));
  if (bestScore === 0) return 'general';
  const tied = scores.filter(([, score]) => score === bestScore).map(([kind]) => kind);
  if (tied.length === 1) return tied[0]!;
  if (preferredKind && preferredKind !== 'general' && tied.includes(preferredKind)) {
    return preferredKind;
  }
  return tied[0]!;
}

const PHASE = {
  investigate: /\b(investigate|research|examine|look into|analy[sz]e|understand|find out|explore|audit|inspect|review the current|current implementation)\b/i,
  design: /\b(design|architect(?:ure)?|propose|options|alternatives|trade-?offs?|approach|something appropriate)\b/i,
  implement: /\b(implement|build|code it|fix|refactor|add|change|modify|develop|create|make)\b/i,
  test: /\b(test|tests|verify|validate)\b/i,
  draft: /\b(write|draft|compose|document)\b/i,
  review: /\b(review|proofread|critique|check)\b/i,
  decision: /\b(decide|choose|which (?:one|option|approach)|should we|trade-?offs?|options|alternatives|versus|vs\.?|better way|best (?:way|approach)|something appropriate)\b/i,
  publish: /\b(publish|post it|make it live)\b/i,
};

const RISK_SIGNALS: Array<{ pattern: RegExp; action: WorkAction; text: string; level: WorkRisk['level'] }> = [
  { pattern: /\b(deploy|release|ship (?:it )?to production|production instance|go live)\b/i, action: 'deploy', text: 'Deployment to a running instance', level: 'high' },
  { pattern: /\b(delete|remove all|wipe|purge|drop|destroy|erase)\b/i, action: 'destructive_change', text: 'Destructive change to existing data', level: 'high' },
  { pattern: /\b(pay|purchase|buy|subscribe|spend|order|invoice payment)\b/i, action: 'financial_commitment', text: 'Financial commitment', level: 'high' },
  { pattern: /\b(permission|grant access|admin rights|privilege|change (?:the )?role)\b/i, action: 'privilege_change', text: 'Privilege or permission change', level: 'high' },
  { pattern: /\b(email|send (?:it )?to|tweet|post (?:it )?on|publish to|message (?:the )?client)\b/i, action: 'external_send', text: 'Sending something outside MCC', level: 'medium' },
];

const ROLE_MATCH: Record<string, { templates: string[]; title: RegExp }> = {
  chief_of_staff: { templates: ['chief_of_staff'], title: /chief of staff/i },
  cto: { templates: ['cto'], title: /chief technology|\bcto\b|architect/i },
  software_engineer: { templates: ['software_engineer'], title: /software engineer|developer|\bengineer\b/i },
  qa_engineer: { templates: ['qa_engineer'], title: /\bqa\b|quality|test engineer/i },
  technical_researcher: { templates: ['technical_researcher', 'research_analyst'], title: /research/i },
  knowledge_curator: { templates: ['knowledge_curator'], title: /curator|knowledge|librarian/i },
  research_analyst: { templates: ['research_analyst', 'technical_researcher'], title: /research|analyst/i },
  writing_partner: { templates: ['content_writer', 'writing_partner'], title: /writ|editor|author/i },
  content_writer: { templates: ['content_writer', 'writing_partner'], title: /content writer|editor/i },
  creative_production_director: { templates: ['creative_director', 'creative_production_director'], title: /creative (?:production )?director|design director|media director/i },
  graphic_designer: { templates: ['graphic_designer', 'art_director'], title: /graphic design|illustrat|art director/i },
  videographer: { templates: ['videographer', 'video_editor'], title: /video(?:grapher| editor)|motion/i },
  reviewer: { templates: ['critical_reviewer', 'independent_reviewer', 'qa_engineer'], title: /review/i },
  marketing_manager: { templates: ['marketing_manager', 'marketing_coordinator'], title: /marketing manager/i },
  marketing_coordinator: { templates: ['marketing_manager', 'marketing_coordinator'], title: /marketing/i },
  audience_channel_researcher: {
    templates: ['audience_channel_researcher', 'research_analyst'],
    title: /audience|channel research/i,
  },
  campaign_analyst: { templates: ['campaign_analyst'], title: /campaign analyst|analyst/i },
  operations_assistant: { templates: ['operations_assistant'], title: /operations|assistant/i },
  advisor: { templates: ['advisor'], title: /advisor/i },
  test_lead: { templates: ['test_lead'], title: /test lead|suite lead/i },
  scripted_tester: { templates: ['scripted_tester'], title: /scripted tester|playwright author/i },
  computer_use_operator: { templates: ['computer_use_operator'], title: /computer use/i },
};

function activeRoster(roster: readonly WorkRosterEntry[]): WorkRosterEntry[] {
  return roster.filter((item) => item.status === 'active');
}

export function resolveRoleEmployee(roster: readonly WorkRosterEntry[], role: string): WorkRosterEntry | undefined {
  const match = ROLE_MATCH[role];
  const active = activeRoster(roster);
  if (!match) return active.find((item) => item.templateKey === role);
  for (const key of match.templates) {
    const found = active.find((item) => item.templateKey === key);
    if (found) return found;
  }
  return active.find((item) => item.actorKind !== 'human' && match.title.test(item.title) && !(role === 'software_engineer' && /qa|quality/i.test(item.title)));
}

/** "Cosner, I want…" or "@Cosner …" addresses a specific employee. */
export function parseAddressee(request: string, roster: readonly WorkRosterEntry[]): { employee?: WorkRosterEntry; body: string } {
  const trimmed = request.trim();
  const match = /^@?([A-Za-z][\w'’-]{1,40}(?:\s[A-Za-z][\w'’-]{1,40})?)\s*[,:]\s+/.exec(trimmed) ?? /^@([A-Za-z][\w'’-]{1,40})\s+/.exec(trimmed);
  if (!match) return { body: trimmed };
  const needle = match[1]!.toLowerCase();
  const employee = activeRoster(roster).find(
    (item) => item.name?.toLowerCase() === needle || item.name?.toLowerCase().split(/\s+/)[0] === needle || item.title.toLowerCase() === needle,
  );
  return employee ? { employee, body: trimmed.slice(match[0].length).trim() } : { body: trimmed };
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((item) => item.trim()).filter(Boolean);
}

export function extractRequirements(body: string): string[] {
  const out = sentences(body).filter((item) => /\b(must|should|needs? to|has to|required?|ensure|without|do not|don't|never)\b/i.test(item));
  return [...new Set(out)].slice(0, 12);
}

export function extractConstraints(body: string, policy: WorkExecutionPolicy, limits: WorkLimits): string[] {
  const stated = sentences(body).filter((item) => /\b(do not|don't|never|without|only|budget|no more than|at most|keep)\b/i.test(item));
  return [
    ...new Set(stated),
    `Execution policy: ${policy.replaceAll('_', ' ')}.`,
    `Cost ceiling $${limits.maxCostUsd.toFixed(2)}, at most ${limits.maxModelCalls} model calls and ${limits.maxSteps} executed steps.`,
    'Restricted actions (deploy, destructive change, financial commitment, privilege change, external send) always need explicit approval.',
  ];
}

export function procedure(method: VerificationMethod): VerificationProcedure {
  switch (method) {
    case 'tests_pass':
      return { method, requiredEvidence: ['test'], acceptedProducers: ['supervisor', 'deterministic'], description: 'Automated checks run by MCC in the isolated workspace pass.' };
    case 'build_passes':
      return { method, requiredEvidence: ['build'], acceptedProducers: ['supervisor', 'deterministic'], description: 'The build or typecheck run by MCC passes.' };
    case 'artefact_exists':
      return { method, requiredEvidence: ['diff', 'document'], acceptedProducers: ['supervisor', 'deterministic', 'employee', 'human'], description: 'The expected artefact exists and is reviewable.' };
    case 'requirements_checked':
      return { method, requiredEvidence: ['document'], acceptedProducers: ['deterministic', 'human'], description: 'Each stated requirement is checked against the delivered artefact.' };
    case 'sources_cited':
      return { method, requiredEvidence: ['source'], acceptedProducers: ['employee', 'deterministic', 'human'], description: 'Findings cite retrievable sources.' };
    case 'delegation_confirmed':
      return { method, requiredEvidence: ['delegation'], acceptedProducers: ['deterministic'], description: 'Each delegated assignment exists on the board and is held by its planned employee.' };
    case 'state_persisted':
      return { method, requiredEvidence: ['state'], acceptedProducers: ['deterministic', 'supervisor'], description: 'MCC re-read the persisted state and it matches the intended change.' };
    case 'reviewed':
      return { method, requiredEvidence: ['review'], acceptedProducers: ['employee', 'human'], description: 'Someone other than the author reviewed the result.' };
    case 'plan_complete':
      return { method, requiredEvidence: ['document'], acceptedProducers: ['deterministic'], description: 'The specification has an objective, plan, acceptance criteria and verification procedures.' };
  }
}

type StepDraft = {
  key: string;
  title: string;
  description: string;
  role: string;
  executor: WorkStepExecutor;
  actions: WorkAction[];
  dependsOn: string[];
  workKind: WorkKind;
  criteria: Array<{ text: string; method: VerificationMethod }>;
  artefacts: Array<{ title: string; kind: WorkArtefact['kind'] }>;
  skills?: string[];
  tools?: string[];
};

function riskActions(body: string): WorkRisk[] {
  return RISK_SIGNALS.filter((item) => item.pattern.test(body)).map((item) => ({ text: item.text, level: item.level, action: item.action }));
}

function planSteps(input: {
  kind: WorkKind;
  body: string;
  lightweight: boolean;
  risks: WorkRisk[];
  hasAdvisor: boolean;
  knowledgeTopic: boolean;
}): StepDraft[] {
  const { kind, body } = input;
  const wants = (phase: keyof typeof PHASE) => PHASE[phase].test(body);
  const extraActions = input.risks.flatMap((risk) => (risk.action && risk.action !== 'deploy' && risk.action !== 'external_send' ? [risk.action] : []));
  const steps: StepDraft[] = [];
  const add = (draft: Omit<StepDraft, 'dependsOn'> & { dependsOn?: string[] }) => {
    steps.push({ ...draft, dependsOn: draft.dependsOn ?? (steps.length ? [steps.at(-1)!.key] : []) });
  };
  const researchRole = input.knowledgeTopic ? 'knowledge_curator' : kind === 'software' ? 'technical_researcher' : 'research_analyst';

  if (input.lightweight) {
    const single: Record<WorkKind, Omit<StepDraft, 'key' | 'dependsOn'>> = {
      software: {
        title: 'Make the change', description: body, role: 'software_engineer', executor: 'engineer_worktree',
        actions: ['isolated_code_change', 'run_tests'], workKind: 'software',
        criteria: [{ text: 'Automated checks pass in an isolated workspace.', method: 'tests_pass' }, { text: 'The change is reviewable as a diff.', method: 'artefact_exists' }],
        artefacts: [{ title: 'Code change on an isolated branch', kind: 'branch' }],
      },
      research: {
        title: 'Answer with sources', description: body, role: researchRole, executor: 'employee', actions: ['research', 'analyse'], workKind: 'research',
        criteria: [{ text: 'The answer cites retrievable sources.', method: 'sources_cited' }], artefacts: [{ title: 'Sourced answer', kind: 'report' }],
      },
      writing: {
        title: 'Draft it', description: body, role: 'writing_partner', executor: 'employee', actions: ['draft'], workKind: 'writing',
        criteria: [{ text: 'A draft exists.', method: 'artefact_exists' }], artefacts: [{ title: 'Draft', kind: 'document' }],
      },
      marketing: {
        title: 'Prepare it', description: body, role: 'marketing_manager', executor: 'employee', actions: ['draft'], workKind: 'marketing',
        criteria: [{ text: 'A draft exists.', method: 'artefact_exists' }], artefacts: [{ title: 'Marketing draft', kind: 'document' }],
      },
      operations: {
        title: 'Do it and confirm', description: body, role: 'operations_assistant', executor: 'employee', actions: ['modify_canonical_data', ...extraActions], workKind: 'operations',
        criteria: [{ text: 'MCC re-read the changed state and it matches the request.', method: 'state_persisted' }], artefacts: [{ title: 'Changed configuration or records', kind: 'configuration' }],
      },
      creative: {
        title: 'Produce the media deliverable', description: body, role: 'creative_production_director', executor: 'employee', actions: ['draft', 'analyse'], workKind: 'creative',
        criteria: [
          { text: 'A Media Project artefact exists with provenance.', method: 'artefact_exists' },
          { text: 'Technical or editorial review is recorded before delivery.', method: 'reviewed' },
        ], artefacts: [{ title: 'Media Project / deliverable', kind: 'document' }],
      },
      general: {
        title: 'Do it', description: body, role: 'chief_of_staff', executor: 'employee', actions: ['analyse', 'draft'], workKind: 'general',
        criteria: [{ text: 'A result exists.', method: 'artefact_exists' }], artefacts: [{ title: 'Result note', kind: 'report' }],
      },
    };
    add({ key: 'do', ...single[kind] });
    if (kind === 'operations') {
      steps[0]!.criteria = [];
      add({
        key: 'confirm', title: 'Confirm the persisted state', description: 'Re-read the records and confirm the change persisted.', role: 'operations_assistant', executor: 'deterministic', actions: ['read'], workKind: 'operations',
        criteria: [{ text: 'MCC re-read the changed state and it matches the request.', method: 'state_persisted' }], artefacts: [],
      });
    }
    return steps;
  }

  const investigate = wants('investigate') || wants('design') || kind === 'research';
  if (investigate) {
    add({
      key: 'understand',
      title: input.knowledgeTopic ? 'Examine the current knowledge architecture and documentation' : 'Understand the current state',
      description: `Investigate what exists today and the constraints that matter for: ${body}`,
      role: researchRole,
      executor: 'employee',
      actions: ['read', 'research', 'analyse'],
      workKind: 'research',
      criteria: [{ text: 'Findings about the current state cite sources (files, wiki pages, seed passages).', method: 'sources_cited' }],
      artefacts: [{ title: 'Findings with sources', kind: 'report' }],
      tools: ['searchContextSeeds', 'readWikiPage'],
    });
  }

  if (kind === 'software') {
    const design = wants('design') || wants('decision');
    if (design) {
      add({
        key: 'design',
        title: 'Evaluate options and specify the implementation',
        description: 'Compare feasible approaches against the existing architecture. Produce an implementation specification and the tests that prove it.',
        role: 'cto',
        executor: 'employee',
        actions: ['analyse', 'plan'],
        workKind: 'research',
        criteria: [{ text: 'An implementation specification with tests to write exists.', method: 'artefact_exists' }],
        artefacts: [{ title: 'Implementation specification', kind: 'document' }],
      });
    }
    if (wants('decision') && input.hasAdvisor) {
      add({
        key: 'advise',
        title: 'Advisor assesses the trade-off',
        description: 'Assess the main trade-off. Recommendation only. Use the JEV Decision skill only if its decision-fit gate passes.',
        role: 'advisor',
        executor: 'advisor',
        actions: ['advise'],
        workKind: 'research',
        criteria: [],
        artefacts: [{ title: 'Advisory note', kind: 'decision' }],
        skills: ['jev-decision'],
      });
    }
    const implement = wants('implement') || wants('test') || !design;
    if (implement) {
      add({
        key: 'implement',
        title: 'Implement and test in an isolated workspace',
        description: 'Write the code and its tests on an isolated branch. The working copy is untouched until approval.',
        role: 'software_engineer',
        executor: 'engineer_worktree',
        actions: ['isolated_code_change', 'run_tests', ...extraActions],
        workKind: 'software',
        criteria: [
          { text: 'Typecheck and tests run by MCC pass in the isolated workspace.', method: 'tests_pass' },
          { text: 'The change is reviewable as a diff on its own branch.', method: 'artefact_exists' },
        ],
        artefacts: [{ title: 'Code change on an isolated branch', kind: 'branch' }],
      });
      add({
        key: 'apply',
        title: 'Apply the verified change to the working copy',
        description: 'Apply the reviewed branch through the supervisor. A restart, if needed, goes through the development supervisor.',
        role: 'software_engineer',
        executor: 'deterministic',
        actions: ['apply_to_working_copy'],
        workKind: 'software',
        criteria: [{ text: 'The approved change is in the working copy.', method: 'state_persisted' }],
        artefacts: [{ title: 'Applied change', kind: 'code_change' }],
      });
    }
  } else if (kind === 'writing') {
    add({
      key: 'draft', title: 'Write the draft', description: body, role: 'writing_partner', executor: 'employee', actions: ['draft', 'write_library_draft'], workKind: 'writing',
      criteria: [{ text: 'The draft exists in the library.', method: 'artefact_exists' }, { text: 'Each stated requirement is addressed in the draft.', method: 'requirements_checked' }],
      artefacts: [{ title: 'Draft document', kind: 'document' }],
    });
    add({
      key: 'review', title: 'Independent review', description: 'Review the draft against the requirements. Do not rewrite it.', role: 'reviewer', executor: 'employee', actions: ['analyse'], workKind: 'writing',
      criteria: [{ text: 'Someone other than the author reviewed the draft.', method: 'reviewed' }], artefacts: [{ title: 'Review notes', kind: 'report' }],
    });
    if (wants('publish')) {
      add({ key: 'publish', title: 'Publish internally', description: 'Publish the reviewed draft inside MCC.', role: 'writing_partner', executor: 'employee', actions: ['publish_internal'], workKind: 'writing', criteria: [], artefacts: [{ title: 'Published document', kind: 'document' }] });
    }
  } else if (kind === 'research') {
    add({
      key: 'synthesise', title: 'Synthesise findings', description: 'Turn the findings into a sourced answer with uncertainties stated.', role: 'research_analyst', executor: 'employee', actions: ['analyse', 'draft'], workKind: 'research',
      criteria: [{ text: 'Every conclusion cites a source.', method: 'sources_cited' }], artefacts: [{ title: 'Research report', kind: 'report' }],
    });
    add({
      key: 'review', title: 'Challenge the conclusions', description: 'Check the conclusions follow from the sources.', role: 'reviewer', executor: 'employee', actions: ['analyse'], workKind: 'research',
      criteria: [{ text: 'An independent reviewer checked the conclusions.', method: 'reviewed' }], artefacts: [],
    });
  } else if (kind === 'operations') {
    add({
      key: 'change', title: 'Make the change', description: body, role: 'operations_assistant', executor: 'employee', actions: ['modify_canonical_data', ...extraActions], workKind: 'operations',
      criteria: [], artefacts: [{ title: 'Changed records or configuration', kind: 'configuration' }],
    });
    add({
      key: 'confirm', title: 'Confirm the persisted state', description: 'Re-read the records and confirm the change persisted.', role: 'operations_assistant', executor: 'deterministic', actions: ['read'], workKind: 'operations',
      criteria: [{ text: 'MCC re-read the changed state and it matches the request.', method: 'state_persisted' }], artefacts: [],
    });
  } else {
    add({
      key: 'do', title: kind === 'marketing' ? 'Prepare the material' : 'Carry out the work', description: body,
      role: kind === 'marketing' ? 'marketing_manager' : 'chief_of_staff', executor: 'employee', actions: ['analyse', 'draft', ...extraActions], workKind: kind,
      criteria: [{ text: 'The expected result exists.', method: 'artefact_exists' }], artefacts: [{ title: 'Result', kind: 'document' }],
    });
  }

  for (const risk of input.risks) {
    if (risk.action === 'deploy' && kind === 'software') {
      add({ key: 'deploy', title: 'Deploy through the supervisor', description: 'Restart or release only through the deployment workflow.', role: 'cto', executor: 'deterministic', actions: ['deploy'], workKind: 'software', criteria: [{ text: 'The supervisor reports a healthy instance after deployment.', method: 'state_persisted' }], artefacts: [] });
    }
    if (risk.action === 'external_send') {
      add({ key: 'send', title: 'Send outside MCC', description: 'Send the reviewed result to its external recipient.', role: kind === 'marketing' ? 'marketing_manager' : 'chief_of_staff', executor: 'employee', actions: ['external_send'], workKind: kind, criteria: [], artefacts: [] });
    }
  }

  add({
    key: 'deliver',
    title: 'Verify and deliver the result',
    description: 'Check every acceptance criterion against recorded evidence and assemble the delivery.',
    role: 'chief_of_staff',
    executor: 'deterministic',
    actions: ['read'],
    workKind: 'general',
    criteria: [],
    artefacts: [{ title: 'Delivery report', kind: 'report' }],
    dependsOn: steps.map((item) => item.key),
  });
  return steps;
}

const PURPOSE_BY_KEY: Record<string, WorkStepPurpose> = {
  advise: 'advise',
  review: 'review',
  apply: 'apply',
  deploy: 'deploy',
  confirm: 'confirm',
  deliver: 'deliver',
};

const COST_BY_EXECUTOR: Record<WorkStepExecutor, number> = {
  employee: 0.05,
  advisor: 0.05,
  engineer_worktree: 0.25,
  deterministic: 0,
  human: 0,
  service_call: 0.02,
};

export type IntakeInput = {
  id: string;
  organizationId: string;
  request: string;
  policy: WorkExecutionPolicy;
  requesterId: string;
  roster: readonly WorkRosterEntry[];
  now: string;
  context?: WorkContext;
  limits?: Partial<WorkLimits>;
  parentSpecId?: string;
  coordinatorEmployeeId?: string;
  /** Force a lifecycle; otherwise derived from the request. */
  mode?: 'lightweight' | 'full';
  /** Prior failed Work Specs for similar work — raises review intensity. */
  previousFailures?: number;
  /** Force human review regardless of automatic policy. */
  requireHumanReview?: boolean;
  newId: (prefix: string) => string;
};

export function isTrivialRequest(body: string): boolean {
  const words = body.split(/\s+/).filter(Boolean).length;
  const phases = (['investigate', 'design', 'test', 'review'] as const).filter((phase) => PHASE[phase].test(body)).length;
  return words <= 18 && phases === 0 && !PHASE.decision.test(body) && riskActions(body).length === 0;
}

/**
 * Deterministic intake. No model is called: the employee refines the plan later
 * through the Work Execution skill, but a usable, verifiable contract exists at once.
 */
export function specifyWork(input: IntakeInput): WorkSpecification {
  const { employee: addressee, body } = parseAddressee(input.request, input.roster);
  const kind = classifyWorkKind(body);
  const mode = input.mode ?? (isTrivialRequest(body) ? 'lightweight' : 'full');
  const limits: WorkLimits = { ...defaultWorkLimits(input.policy), ...input.limits };
  const risks = riskActions(body);
  const advisor = resolveRoleEmployee(input.roster, 'advisor');
  const knowledgeTopic = /\b(context seeds?|knowledge|wiki|rag|retrieval|curat)/i.test(body);
  const drafts = planSteps({ kind, body, lightweight: mode === 'lightweight', risks, hasAdvisor: Boolean(advisor), knowledgeTopic });

  const coordinator = input.coordinatorEmployeeId
    ? input.roster.find((item) => item.id === input.coordinatorEmployeeId)
    : addressee ?? (mode === 'full' ? resolveRoleEmployee(input.roster, 'chief_of_staff') : undefined);

  const keyToId = new Map(drafts.map((draft) => [draft.key, input.newId('WSTEP')]));
  const criteria: AcceptanceCriterion[] = [];
  const deliverables: WorkDeliverable[] = [];
  const steps: WorkStep[] = drafts.map((draft) => {
    const id = keyToId.get(draft.key)!;
    const owner = resolveRoleEmployee(input.roster, draft.role)
      ?? (draft.executor === 'engineer_worktree' ? undefined : coordinator ?? activeRoster(input.roster).find((item) => item.actorKind !== 'human'));
    const criterionIds = draft.criteria.map((criterion) => {
      const cid = input.newId('WCRIT');
      criteria.push({ id: cid, text: criterion.text, verification: procedure(criterion.method), status: 'unverified', evidenceRefs: [] });
      return cid;
    });
    for (const artefact of draft.artefacts) {
      deliverables.push({ id: input.newId('WDELIV'), title: artefact.title, kind: artefact.kind, stepId: id, produced: false });
    }
    const executor: WorkStepExecutor = draft.executor === 'employee' && owner?.actorKind === 'human' ? 'human' : draft.executor;
    return {
      id,
      title: draft.title,
      description: draft.description,
      purpose: PURPOSE_BY_KEY[draft.key] ?? 'work',
      role: draft.role,
      ...(owner ? { employeeId: owner.id } : {}),
      executor,
      actions: draft.actions,
      dependsOn: draft.dependsOn.map((key) => keyToId.get(key)!).filter(Boolean),
      requiredSkills: ['work-execution', ...(draft.skills ?? [])],
      tools: draft.tools ?? [],
      expectedArtefacts: draft.artefacts.map((item) => item.title),
      acceptanceCriterionIds: criterionIds,
      workKind: draft.workKind,
      state: 'pending',
      attempts: 0,
      maxAttempts: limits.maxAttemptsPerStep,
      estimatedCostUsd: COST_BY_EXECUTOR[executor],
      costUsd: 0,
      modelCalls: 0,
      evidence: [],
      artefacts: [],
      handoffs: [],
    };
  });

  const delegated = steps.some((step) => step.employeeId && coordinator && step.employeeId !== coordinator.id && step.executor !== 'deterministic');
  if (delegated && input.policy !== 'plan_only') {
    const deliver = steps.find((step) => step.purpose === 'deliver') ?? steps.at(-1);
    const cid = input.newId('WCRIT');
    criteria.push({ id: cid, text: 'Every delegated assignment reached its employee.', verification: procedure('delegation_confirmed'), status: 'unverified', evidenceRefs: [] });
    deliver?.acceptanceCriterionIds.push(cid);
  }
  if (input.policy === 'plan_only') {
    const cid = input.newId('WCRIT');
    criteria.push({ id: cid, text: 'The proposal has an objective, a plan, acceptance criteria and verification procedures.', verification: procedure('plan_complete'), status: 'unverified', evidenceRefs: [] });
    const last = steps.at(-1);
    last?.acceptanceCriterionIds.push(cid);
    deliverables.push({ id: input.newId('WDELIV'), title: 'Proposed specification', kind: 'plan', stepId: last?.id, produced: false });
  }

  const options = /\b(?:between|either)\s+(.+?)\s+(?:and|or)\s+(.+?)(?:[.?!]|$)/i.exec(body);
  const decisionWanted = PHASE.decision.test(body);
  const advisorStep = steps.find((step) => step.executor === 'advisor');
  const title = (sentences(body)[0] ?? body).replace(/^(i want|i'd like|please|can you|could you)\s+/i, '').slice(0, 90);

  const base: WorkSpecification = {
    schema: WORK_SPEC_SCHEMA,
    schemaVersion: WORK_SPEC_SCHEMA_VERSION,
    id: input.id,
    organizationId: input.organizationId,
    revision: 1,
    revisions: [{ revision: 1, at: input.now, actor: input.requesterId, reason: 'Specified from the request.' }],
    title: title.charAt(0).toUpperCase() + title.slice(1),
    request: input.request,
    objective: body,
    workKind: kind,
    mode,
    policy: input.policy,
    state: 'specified',
    requesterId: input.requesterId,
    ...(coordinator ? { coordinatorEmployeeId: coordinator.id } : {}),
    ...(input.parentSpecId ? { parentSpecId: input.parentSpecId } : {}),
    context: input.context ?? { summary: 'No organisational context was retrieved.', refs: [], snapshotHash: stableHash(''), retrievedAt: input.now },
    requirements: extractRequirements(body),
    capabilityRequirements: inferCapabilityRequirements({ workKind: kind, request: body }),
    constraints: extractConstraints(body, input.policy, limits),
    approach: mode === 'lightweight'
      ? 'Lightweight lifecycle: one owner does the work, MCC verifies it from evidence.'
      : `Full lifecycle: ${steps.map((step) => step.title.toLowerCase()).join(' → ')}.`,
    alternatives: options ? [options[1]!.trim(), options[2]!.trim()] : [],
    steps,
    acceptanceCriteria: criteria,
    deliverables,
    risks,
    ...(decisionWanted
      ? {
        decision: {
          question: sentences(body).find((item) => PHASE.decision.test(item)) ?? body,
          options: options ? [options[1]!.trim(), options[2]!.trim()] : [],
          ...(advisorStep ? { advisorStepId: advisorStep.id } : {}),
          jevEligible: Boolean(options),
        },
      }
      : {}),
    approvals: [],
    limits,
    usage: { costUsd: 0, modelCalls: 0, stepsExecuted: 0 },
    repairRounds: 0,
    audit: [{ at: input.now, actor: input.requesterId, event: 'specified', detail: `${mode} ${kind} work under ${input.policy}` }],
    createdAt: input.now,
    updatedAt: input.now,
  };

  return attachIndependentReview(base, {
    roster: input.roster,
    previousFailures: input.previousFailures,
    newId: input.newId,
    now: input.now,
    userRequiresHuman: input.requireHumanReview,
  });
}
