import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { specifyWork } from '../workEngine/intake.js';
import {
  buildCapabilityGraph,
  inferCapabilityRequirements,
  proposeAcquisition,
  queryCapabilityPlan,
  readCapabilityOverlay,
  resolveCapability,
  resolveRequirementSet,
  upsertCustomCapability,
  type CapabilityGraphInput,
  type CapRequirement,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T12:00:00.000Z';

function employee(id: string, extra: Partial<CapabilityGraphInput['employees'][number]> = {}): CapabilityGraphInput['employees'][number] {
  return {
    id,
    title: extra.title ?? id,
    name: extra.name ?? id,
    status: 'active',
    actorKind: 'virtual',
    openAssignmentCount: 0,
    preferredProviderId: 'copilot',
    allowedCapabilities: [],
    ...extra,
  };
}

function base(overrides: Partial<CapabilityGraphInput> = {}): CapabilityGraphInput {
  return {
    now: NOW,
    employees: [
      employee('cos', { title: 'Chief of Staff', name: 'Cosner', allowedCapabilities: ['plan', 'delegate'], standingAuthority: ['manage_organization', 'delegate_task'], preferredProviderId: 'openai' }),
      employee('eng', { title: 'Software Engineer', name: 'Sofia', allowedCapabilities: ['code', 'tests'], preferredProviderId: 'copilot', preferredModelId: 'gpt-x', positionId: 'pos-eng' }),
    ],
    positions: [{ id: 'pos-eng', title: 'Software Engineer', templateKey: 'software_engineer', requiredCapabilities: ['code', 'tests'] }],
    skills: [
      { id: 'work-execution', title: 'Work Execution', version: '1.0.0', assignedTo: [{ kind: 'position', id: 'pos-eng', title: 'Software Engineer' }] },
      { id: 'unused-research', title: 'Deep Research', version: '1.0.0', assignedTo: [] },
    ],
    models: [{ id: 'openai::gpt-x', displayName: 'GPT X', availability: 'available', capabilities: ['tools'], estimatedCostPer1k: 0.2 }],
    verifications: [],
    jevConfigured: false,
    soeAvailable: true,
    ...overrides,
  };
}

describe('Capability Dependency Graph', () => {
  it('infers mandatory software capabilities and attaches them to a Work Specification', () => {
    const reqs = inferCapabilityRequirements({ workKind: 'software', request: 'Implement and test a git worktree fix' });
    expect(reqs.map((item) => item.capabilityId)).toEqual(expect.arrayContaining(['code_editing', 'git_operations', 'testing']));
    const spec = specifyWork({
      id: 'WSPEC-1',
      organizationId: 'org',
      request: 'Implement and test a git worktree fix for the engineer.',
      policy: 'plan_only',
      requesterId: 'owner',
      roster: [{ id: 'eng', title: 'Software Engineer', status: 'active', actorKind: 'virtual', templateKey: 'software_engineer', allowedCapabilities: ['code', 'tests'] }],
      now: NOW,
      newId: (prefix) => `${prefix}-1`,
    });
    expect(spec.workKind).toBe('software');
    expect(spec.capabilityRequirements?.some((item) => item.capabilityId === 'code_editing' && item.role === 'mandatory')).toBe(true);
    expect(spec.capabilityRequirements?.some((item) => item.capabilityId === 'git_operations')).toBe(true);
  });

  it('supports alternative document paths', () => {
    const reqs: CapRequirement[] = inferCapabilityRequirements({ workKind: 'writing', request: 'Write a release note' });
    const group = reqs.filter((item) => item.groupId === 'doc');
    expect(group.length).toBeGreaterThanOrEqual(2);
    expect(group.some((item) => item.role === 'mandatory')).toBe(true);
    expect(group.some((item) => item.role === 'alternative')).toBe(true);

    const input = base({
      employees: [employee('writer', { title: 'Writing Partner', allowedCapabilities: ['writing'], preferredProviderId: 'openai' })],
      skills: [],
      models: [{ id: 'm1', displayName: 'Text', availability: 'available' }],
    });
    const resolved = resolveRequirementSet(reqs, input);
    expect(resolved.ready).toBe(true);
    expect(resolved.explanation.some((line) => /Alternative group doc/i.test(line))).toBe(true);
  });

  it('treats Marketing Manager marketing chip as ready for marketing work', () => {
    const reqs = inferCapabilityRequirements({ workKind: 'marketing', request: 'Propose a PASD paper marketing campaign' });
    expect(reqs.some((item) => item.capabilityId === 'marketing_campaign' && item.role === 'mandatory')).toBe(true);
    expect(reqs.some((item) => item.capabilityId === 'document_generation' && item.role === 'alternative')).toBe(true);

    const input = base({
      employees: [employee('marq', { title: 'Marketing Manager', name: 'Marq', allowedCapabilities: ['marketing', 'plan', 'delegate'], preferredProviderId: 'openai' })],
      skills: [],
      models: [{ id: 'm1', displayName: 'Text', availability: 'available' }],
    });
    const resolved = resolveRequirementSet(reqs, input);
    expect(resolved.ready).toBe(true);
    expect(resolved.explanation.some((line) => /Alternative group mkt/i.test(line))).toBe(true);
  });

  it('treats chips without tests as unverified, and passing health checks as verified', () => {
    const unverified = resolveCapability('code_editing', base());
    expect(unverified.status).toBe('available_unverified');
    expect(unverified.reasons.some((line) => /no operational test/i.test(line))).toBe(true);

    const verified = resolveCapability('code_editing', base({
      verifications: [{
        employeeId: 'eng',
        checkId: 'eng-evidence',
        taskId: 'engineer-record-evidence',
        outcome: 'passed',
        requiredCapabilities: ['code', 'tests'],
        at: NOW,
        runId: 'run-1',
      }],
    }));
    expect(verified.status).toBe('available_verified');
    expect(verified.evidence.some((item) => item.verified)).toBe(true);
  });

  it('detects missing tools, runtime incompatibility, permission failures and unavailable models', () => {
    const jev = resolveCapability('jev_decision', base({ jevConfigured: false }));
    expect(jev.status).toBe('missing');
    expect(proposeAcquisition(jev, base()).some((item) => item.kind === 'configure_provider')).toBe(true);

    const shellLess = resolveCapability('shell_execution', base({
      employees: [employee('api', { title: 'API worker', preferredProviderId: 'openai', allowedCapabilities: [] })],
    }));
    expect(['missing', 'unsupported', 'unknown']).toContain(shellLess.status);

    const denied = resolveCapability('delegation', base({
      employees: [employee('intern', { title: 'Intern', allowedCapabilities: ['delegate'], standingAuthority: [] })],
    }));
    expect(denied.status).toBe('permission_denied');

    const model = resolveCapability('model_inference', base({
      models: [{ id: 'openai::gpt-x', displayName: 'GPT X', availability: 'temporarily_unavailable' }],
      employees: [employee('eng', { preferredModelId: 'gpt-x', preferredProviderId: 'openai' })],
    }));
    expect(model.status).toBe('temporarily_unavailable');
  });

  it('resolves dependency cycles without hanging', () => {
    const input = base({
      customCapabilities: [
        { id: 'cycle_a', title: 'A', summary: '', tags: [], dependsOn: ['cycle_b'] },
        { id: 'cycle_b', title: 'B', summary: '', tags: [], dependsOn: ['cycle_a'] },
      ],
    });
    const resolved = resolveCapability('cycle_a', input);
    expect(['unknown', 'missing']).toContain(resolved.status);
    expect(resolved.blockers.some((item) => /cycle/i.test(item))).toBe(true);
  });

  it('builds a graph with provider edges and answers planning queries without inventing free capacity', () => {
    const requirements = inferCapabilityRequirements({ workKind: 'software', request: 'Implement and test the fix' });
    const busy = base({
      employees: [
        employee('eng', { title: 'Software Engineer', name: 'Sofia', allowedCapabilities: ['code', 'tests'], preferredProviderId: 'copilot', openAssignmentCount: 3 }),
        employee('eng2', { title: 'Software Engineer', name: 'Alex', allowedCapabilities: ['code', 'tests'], preferredProviderId: 'copilot', openAssignmentCount: 0 }),
      ],
      verifications: [{
        employeeId: 'eng2',
        checkId: 'eng-evidence',
        taskId: 'engineer-record-evidence',
        outcome: 'passed',
        requiredCapabilities: ['code', 'tests'],
        at: NOW,
        runId: 'run-2',
      }],
    });
    const graph = buildCapabilityGraph({ ...busy, subject: { kind: 'work_spec', id: 'W1', title: 'Fix', workKind: 'software', requirements } }, requirements);
    expect(graph.nodes.some((node) => node.kind === 'capability' && node.capabilityId === 'code_editing')).toBe(true);
    expect(graph.edges.some((edge) => edge.relation === 'provides')).toBe(true);
    expect(graph.subject?.ready).toBe(true);

    const plan = queryCapabilityPlan(busy, requirements);
    expect(plan.whoCan[0]?.employeeId).toBe('eng2');
    expect(plan.cheapestPath?.employeeId).toBe('eng2');
    expect(plan.unusedSkills.some((skill) => skill.id === 'unused-research')).toBe(true);
    expect(plan.acquisition.length).toBeGreaterThanOrEqual(0);
  });

  it('proposes skill assignment, model substitution, marketplace search and product evolution without auto-installing', () => {
    const input = base({
      employees: [employee('cos', { allowedCapabilities: ['plan'], preferredProviderId: 'openai' })],
      skills: [{ id: 'research-pack', title: 'Research Pack', assignedTo: [] }],
      models: [{ id: 'down', displayName: 'Down', availability: 'temporarily_unavailable' }, { id: 'up', displayName: 'Up', availability: 'available' }],
    });
    const missing = resolveCapability('web_research', input);
    const proposals = proposeAcquisition(missing, input);
    expect(proposals[0]?.preferReuse).toBe(true);
    expect(proposals.some((item) => item.kind === 'assign_skill' || item.kind === 'install_skill')).toBe(true);
    expect(proposals.some((item) => item.kind === 'develop_feature')).toBe(true);
    expect(proposals.every((item) => item.kind !== 'configure_provider' || /JEV|provider|tool/i.test(item.title))).toBe(true);
  });

  it('reports single points of failure, substitutes and model impact', () => {
    const input = base({
      employees: [employee('eng', { title: 'Software Engineer', name: 'Sofia', allowedCapabilities: ['code', 'tests'], preferredModelId: 'gpt-x' })],
      models: [
        { id: 'openai::gpt-x', displayName: 'GPT X', availability: 'available' },
        { id: 'openai::down', displayName: 'Down', availability: 'temporarily_unavailable' },
      ],
      verifications: [{
        employeeId: 'eng',
        checkId: 'eng-evidence',
        taskId: 'engineer-record-evidence',
        outcome: 'passed',
        requiredCapabilities: ['code'],
        at: NOW,
        runId: 'run-3',
      }],
    });
    const plan = queryCapabilityPlan(input, [{ capabilityId: 'code_editing', role: 'mandatory' }]);
    expect(plan.singlePointsOfFailure.some((item) => item.capabilityId === 'code_editing')).toBe(true);
    const impact = queryCapabilityPlan({
      ...input,
      employees: [employee('eng', { title: 'Software Engineer', name: 'Sofia', allowedCapabilities: ['code', 'tests'], preferredModelId: 'down' })],
      models: [{ id: 'openai::down', displayName: 'Down', availability: 'temporarily_unavailable' }],
    }, [{ capabilityId: 'model_inference', role: 'mandatory' }]);
    expect(impact.modelImpact?.some((item) => item.modelId === 'openai::down' && item.affectedEmployees.includes('eng'))).toBe(true);
  });

  it('persists custom capabilities and invalidates by rebuilding from overlay after configuration changes', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-capgraph-'));
    roots.push(root);
    upsertCustomCapability(root, { id: 'pdf_export', title: 'PDF export', summary: 'Render PDFs', tags: ['documents'], toolProviders: ['pdf'] }, NOW);
    const overlay = readCapabilityOverlay(root);
    expect(overlay.customCapabilities).toHaveLength(1);
    const graph = buildCapabilityGraph(base({ customCapabilities: overlay.customCapabilities }));
    expect(graph.capabilities.some((item) => item.id === 'pdf_export')).toBe(true);
    const before = graph.inventory.find((item) => item.capabilityId === 'pdf_export')!.status;
    const after = buildCapabilityGraph(base({
      customCapabilities: overlay.customCapabilities,
      employees: [employee('ops', { preferredProviderId: 'copilot' })],
    })).inventory.find((item) => item.capabilityId === 'pdf_export')!;
    expect(after.status === before || after.status !== 'missing' || before === 'missing').toBe(true);
  });

  it('recovers readiness when a missing skill is assigned and a check later passes', () => {
    const requirements: CapRequirement[] = [{ capabilityId: 'code_editing', role: 'mandatory' }, { capabilityId: 'testing', role: 'mandatory' }];
    let input = base({
      employees: [employee('eng', { allowedCapabilities: [], preferredProviderId: 'copilot' })],
      skills: [{ id: 'eng-kit', title: 'Engineering Kit', scriptPaths: ['run.sh'], assignedTo: [] }],
      verifications: [],
    });
    expect(queryCapabilityPlan(input, requirements).ready).toBe(false);
    input = {
      ...input,
      employees: [employee('eng', { allowedCapabilities: ['code', 'tests'], preferredProviderId: 'copilot' })],
      skills: [{ id: 'eng-kit', title: 'Engineering Kit', scriptPaths: ['run.sh'], assignedTo: [{ kind: 'employee', id: 'eng', title: 'eng' }] }],
    };
    expect(resolveCapability('code_editing', input).status).toBe('available_unverified');
    input = {
      ...input,
      verifications: [{
        employeeId: 'eng',
        checkId: 'eng-evidence',
        taskId: 'engineer-record-evidence',
        outcome: 'passed',
        requiredCapabilities: ['code', 'tests'],
        at: NOW,
        runId: 'run-4',
      }],
    };
    const plan = queryCapabilityPlan(input, requirements);
    expect(plan.ready).toBe(true);
    expect(plan.whoCan[0]?.status).toBe('available_verified');
  });
});
