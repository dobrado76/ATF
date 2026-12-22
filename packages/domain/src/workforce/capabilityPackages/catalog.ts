import type { CapabilityPackageManifest } from './types.js';
import { CAPABILITY_PACKAGE_SCHEMA, CAPABILITY_PACKAGE_SCHEMA_VERSION } from './types.js';

const NOW = '2026-11-14T00:00:00.000Z';

function base(partial: Omit<CapabilityPackageManifest, 'schema' | 'schemaVersion' | 'createdAt' | 'updatedAt'> & {
  createdAt?: string;
  updatedAt?: string;
}): CapabilityPackageManifest {
  return {
    schema: CAPABILITY_PACKAGE_SCHEMA,
    schemaVersion: CAPABILITY_PACKAGE_SCHEMA_VERSION,
    createdAt: partial.createdAt ?? NOW,
    updatedAt: partial.updatedAt ?? NOW,
    ...partial,
  };
}

/** Bundled example packages — portable manifests, not hardcoded business logic elsewhere. */
export function bundledCapabilityPackages(): CapabilityPackageManifest[] {
  return [
    softwareDevelopmentPackage(),
    researchPublicationPackage(),
    knowledgeManagementPackage(),
  ];
}

export function softwareDevelopmentPackage(): CapabilityPackageManifest {
  return base({
    id: 'CPKG_software-development',
    slug: 'software-development',
    title: 'Software Development',
    version: '1.0.0',
    summary: 'Equip the organisation to specify, implement, review and verify software work.',
    purpose: 'Provide coordinated skills, capability requirements, role mappings and Work Engine templates for software outcomes across any model provider.',
    category: 'engineering',
    trust: 'bundled',
    competencies: ['implementation', 'testing', 'code_review', 'git_hygiene'],
    skills: [
      { id: 'work-execution', range: '>=1.0.0', note: 'Universal Work Engine skill — install/assign via Skills Bank if missing.' },
    ],
    tools: [
      { id: 'isolated_code_change', kind: 'work_action', note: 'Work Engine engineer worktree adapter.' },
      { id: 'run_tests', kind: 'work_action' },
      { id: 'git_operations', kind: 'runtime', note: 'Requires GitHub Copilot CLI / git for software employees.' },
    ],
    runtimeRequirements: ['git', 'test_runner'],
    contextSeeds: [
      { domain: 'engineering', optional: true, note: 'Optional repo/architecture Context Seeds improve retrieval.' },
    ],
    capabilities: [
      { capabilityId: 'code_editing', role: 'mandatory' },
      { capabilityId: 'git_operations', role: 'mandatory' },
      { capabilityId: 'testing', role: 'mandatory' },
      { capabilityId: 'review', role: 'optional' },
    ],
    workflows: [
      {
        id: 'wf-software-feature',
        title: 'Implement and verify a software feature',
        workKind: 'software',
        policy: 'supervised',
        objective: 'Deliver a verified software change with tests and review evidence.',
        inputs: ['Feature request', 'Acceptance criteria', 'Repository context'],
        expectedOutputs: ['Code change', 'Test evidence', 'Review disposition'],
        dependencies: ['work-execution', 'code_editing', 'testing'],
        roleKeys: ['implementer', 'reviewer'],
        acceptanceCriteria: [
          'Tests pass with deterministic evidence',
          'Diff reviewed when risk warrants',
          'No silent weakening of baseline criteria',
        ],
        verificationMethods: ['tests_pass', 'build_passes', 'reviewed'],
        approach: 'Plan → implement in isolated worktree → verify → review → apply on approval.',
      },
      {
        id: 'wf-software-plan-only',
        title: 'Plan a software change (no implementation)',
        workKind: 'software',
        policy: 'plan_only',
        objective: 'Produce an implementable plan without mutating the working copy.',
        inputs: ['Problem statement'],
        expectedOutputs: ['Work Specification plan', 'Risks', 'Acceptance criteria'],
        dependencies: ['work-execution'],
        roleKeys: ['implementer'],
        acceptanceCriteria: ['Plan lists steps, owners and verification methods'],
        verificationMethods: ['plan_complete'],
      },
    ],
    roles: [
      {
        key: 'implementer',
        title: 'Software Implementer',
        templateKey: 'software_engineer',
        responsibilities: ['Implement changes', 'Run tests', 'Report evidence'],
        requiredSkillIds: ['work-execution'],
        requiredCapabilityIds: ['code_editing', 'testing'],
        mapAllowsOverlap: true,
      },
      {
        key: 'reviewer',
        title: 'Reviewer',
        templateKey: 'critical_reviewer',
        responsibilities: ['Independent or adversarial review', 'Record findings'],
        requiredSkillIds: [],
        requiredCapabilityIds: ['review'],
        mapAllowsOverlap: true,
      },
      {
        key: 'coordinator',
        title: 'Engineering Coordinator',
        templateKey: 'cto',
        responsibilities: ['Prioritise work', 'Approve consequential apply'],
        requiredSkillIds: [],
        requiredCapabilityIds: [],
        mapAllowsOverlap: true,
      },
    ],
    evaluations: [
      {
        id: 'eval-software-hello',
        title: 'Plan-only software request',
        description: 'Submit a plan-only Work request for a trivial software change and confirm a specification is produced.',
        expectedOutcome: 'Work Specification with software capability requirements and verification plan.',
        costCapUsd: 0.25,
      },
    ],
    permissions: [
      {
        id: 'perm-apply-branch',
        description: 'Apply isolated branch to the working copy after approval.',
        autoGrantForbidden: true,
        risk: 'high',
      },
    ],
    optionalIntegrations: ['copilot_cli', 'external_test_runner'],
    documentation: [
      'Maps to Work Engine software kind and Capability Graph code_editing/git/testing.',
      'Does not create employees or grant apply permissions automatically.',
    ],
    configurationDefaults: {
      defaultPolicy: 'supervised',
      preferIsolatedWorktree: 'true',
    },
    estimatedValidationCostUsd: 0.25,
    changelog: ['1.0.0 — Initial bundled Software Development capability package.'],
  });
}

export function researchPublicationPackage(): CapabilityPackageManifest {
  return base({
    id: 'CPKG_research-publication',
    slug: 'research-publication',
    title: 'Research Publication',
    version: '1.0.0',
    summary: 'Coordinate research, citation-aware writing and review for publication outcomes.',
    purpose: 'Equip research and writing roles with workflows that prefer cited evidence over invented claims.',
    category: 'research',
    trust: 'bundled',
    competencies: ['research', 'citation', 'editorial_review'],
    skills: [
      { id: 'work-execution', range: '>=1.0.0', optional: true },
    ],
    tools: [
      { id: 'research', kind: 'work_action' },
      { id: 'draft', kind: 'work_action' },
    ],
    runtimeRequirements: [],
    contextSeeds: [{ domain: 'research', optional: true }],
    capabilities: [
      { capabilityId: 'web_research', role: 'mandatory' },
      { capabilityId: 'scientific_citation', role: 'optional' },
      { capabilityId: 'document_generation', role: 'mandatory' },
    ],
    workflows: [
      {
        id: 'wf-research-brief',
        title: 'Research brief with sources',
        workKind: 'research',
        policy: 'supervised',
        objective: 'Produce a sourced research brief with unresolved questions listed.',
        inputs: ['Research question'],
        expectedOutputs: ['Brief', 'Source list', 'Uncertainties'],
        dependencies: ['web_research'],
        roleKeys: ['researcher', 'reviewer'],
        acceptanceCriteria: ['Claims cite sources or are marked unresolved'],
        verificationMethods: ['sources_cited', 'reviewed'],
      },
    ],
    roles: [
      {
        key: 'researcher',
        title: 'Researcher',
        templateKey: 'knowledge_curator',
        responsibilities: ['Gather sources', 'Draft findings'],
        requiredSkillIds: [],
        requiredCapabilityIds: ['web_research'],
        mapAllowsOverlap: true,
      },
      {
        key: 'writer',
        title: 'Writer',
        templateKey: 'writing_partner',
        responsibilities: ['Structure the publication draft'],
        requiredSkillIds: [],
        requiredCapabilityIds: ['document_generation'],
        mapAllowsOverlap: true,
      },
      {
        key: 'reviewer',
        title: 'Reviewer',
        templateKey: 'critical_reviewer',
        responsibilities: ['Challenge unsupported claims'],
        requiredSkillIds: [],
        requiredCapabilityIds: ['review'],
        mapAllowsOverlap: true,
      },
    ],
    evaluations: [
      {
        id: 'eval-research-brief',
        title: 'Plan-only research brief',
        description: 'Plan a research brief Work request and confirm citation/research requirements appear.',
        expectedOutcome: 'Work Specification listing web_research (and citation when requested).',
        costCapUsd: 0.25,
      },
    ],
    permissions: [],
    optionalIntegrations: [],
    documentation: ['Does not invent citations; missing knowledge stays unresolved.'],
    configurationDefaults: { defaultPolicy: 'supervised' },
    estimatedValidationCostUsd: 0.25,
  });
}

export function knowledgeManagementPackage(): CapabilityPackageManifest {
  return base({
    id: 'CPKG_knowledge-management',
    slug: 'knowledge-management',
    title: 'Knowledge Management',
    version: '1.0.0',
    summary: 'Curate institutional knowledge with integrity checks and Context Seed awareness.',
    purpose: 'Equip curation workflows that promote validated operational memory without silent consensus.',
    category: 'knowledge',
    trust: 'bundled',
    competencies: ['curation', 'integrity', 'retrieval'],
    skills: [{ id: 'work-execution', range: '>=1.0.0', optional: true }],
    tools: [{ id: 'analyse', kind: 'work_action' }],
    runtimeRequirements: [],
    contextSeeds: [{ domain: 'operations', optional: true }],
    capabilities: [
      { capabilityId: 'knowledge_curation', role: 'mandatory' },
      { capabilityId: 'planning', role: 'optional' },
    ],
    workflows: [
      {
        id: 'wf-knowledge-review',
        title: 'Knowledge integrity review',
        workKind: 'operations',
        policy: 'plan_only',
        objective: 'Surface contradictions and propose curator tasks without rewriting decisions.',
        inputs: ['Integrity findings'],
        expectedOutputs: ['Review notes', 'Proposed curator tasks'],
        dependencies: ['knowledge_curation'],
        roleKeys: ['curator'],
        acceptanceCriteria: ['Contradictions listed with provenance'],
        verificationMethods: ['requirements_checked'],
      },
    ],
    roles: [
      {
        key: 'curator',
        title: 'Knowledge Curator',
        templateKey: 'knowledge_curator',
        responsibilities: ['Validate memory', 'Resolve integrity findings'],
        requiredSkillIds: [],
        requiredCapabilityIds: ['knowledge_curation'],
        mapAllowsOverlap: true,
      },
    ],
    evaluations: [],
    permissions: [],
    optionalIntegrations: [],
    documentation: ['Pairs with Knowledge Integrity and Operational Memory.'],
    configurationDefaults: {},
    estimatedValidationCostUsd: 0,
  });
}

export function findBundledPackage(slugOrId: string): CapabilityPackageManifest | undefined {
  const needle = slugOrId.trim().toLowerCase();
  return bundledCapabilityPackages().find((item) =>
    item.slug.toLowerCase() === needle || item.id.toLowerCase() === needle);
}
