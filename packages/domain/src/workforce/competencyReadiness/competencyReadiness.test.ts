import { describe, expect, it } from 'vitest';
import type { CapabilityGraphInput } from '../capabilityGraph/types.js';
import { runDeterministicBenchmark } from '../benchmarkSuite/runner.js';
import { assessMissionReadiness } from './mission.js';
import { buildEmployeePassport } from './passport.js';

function passedCheck(input: {
  employeeId: string;
  caps: string[];
  runId?: string;
}): CapabilityGraphInput['verifications'][number] {
  return {
    employeeId: input.employeeId,
    checkId: `check-${input.caps[0]}`,
    taskId: `task-${input.caps[0]}`,
    outcome: 'passed',
    requiredCapabilities: input.caps,
    at: '2026-01-01T00:00:00.000Z',
    runId: input.runId ?? `run-${input.caps[0]}`,
  };
}

function fixtureGraph(overrides?: Partial<CapabilityGraphInput>): CapabilityGraphInput {
  return {
    employees: [
      {
        id: 'emp-eng',
        title: 'Software Engineer',
        name: 'Eng',
        status: 'active',
        actorKind: 'ai',
        positionId: 'pos-eng',
        preferredProviderId: 'mock',
        preferredModelId: 'mock-1',
        allowedCapabilities: ['code', 'tests'],
        standingAuthority: [],
        openAssignmentCount: 0,
      },
      {
        id: 'emp-writer',
        title: 'Writer',
        name: 'Writer',
        status: 'active',
        actorKind: 'ai',
        positionId: 'pos-write',
        preferredProviderId: 'mock',
        preferredModelId: 'mock-1',
        allowedCapabilities: ['writing'],
        standingAuthority: ['draft'],
        openAssignmentCount: 1,
      },
    ],
    positions: [
      { id: 'pos-eng', title: 'Software Engineer', requiredCapabilities: ['code'] },
      { id: 'pos-write', title: 'Writer' },
    ],
    skills: [
      {
        id: 'react-dev',
        title: 'React Development',
        version: '1.0.0',
        assignedTo: [{ kind: 'employee', id: 'emp-eng' }],
      },
    ],
    models: [{ id: 'mock::mock-1', displayName: 'Mock', availability: 'available' }],
    verifications: [],
    ...overrides,
  };
}

describe('competency readiness', () => {
  it('treats declared skill without verified evidence as declared_only', () => {
    const passport = buildEmployeePassport({
      employeeId: 'emp-eng',
      graphInput: fixtureGraph(),
      now: '2026-01-01T00:00:00.000Z',
    });
    expect(passport).toBeTruthy();
    const code = passport!.entries.find((e) => e.capabilityId === 'code_editing');
    expect(code?.declared).toBe(true);
    expect(code?.demonstrated).toBe(false);
    expect(code?.state).toBe('declared_only');
  });

  it('marks demonstrated when verification evidence exists and does not grant authority', () => {
    const graph = fixtureGraph({
      verifications: [passedCheck({ employeeId: 'emp-eng', caps: ['code'] })],
      employees: [
        {
          ...fixtureGraph().employees[0]!,
          allowedCapabilities: ['code', 'tests', 'operations'],
          standingAuthority: [],
        },
      ],
    });
    const passport = buildEmployeePassport({
      employeeId: 'emp-eng',
      graphInput: graph,
      now: '2026-01-01T00:00:00.000Z',
    });
    const code = passport!.entries.find((e) => e.capabilityId === 'code_editing');
    expect(code?.demonstrated).toBe(true);
    expect(['demonstrated', 'demonstrated_with_limitations']).toContain(code?.state);

    const ops = passport!.entries.find((e) => e.capabilityId === 'operations');
    if (ops) {
      expect(ops.demonstrated === true ? ops.authorised === false || ops.state === 'not_authorised' : true).toBe(
        true,
      );
    }
  });

  it('triggers needs_reevaluation when fingerprint changes after demonstrated evidence', () => {
    const graph = fixtureGraph({
      verifications: [passedCheck({ employeeId: 'emp-eng', caps: ['code'] })],
    });
    const first = buildEmployeePassport({
      employeeId: 'emp-eng',
      graphInput: graph,
      now: '2026-01-01T00:00:00.000Z',
    })!;
    expect(first.entries.find((e) => e.capabilityId === 'code_editing')?.demonstrated).toBe(true);

    const changed = buildEmployeePassport({
      employeeId: 'emp-eng',
      graphInput: {
        ...graph,
        employees: [{ ...graph.employees[0]!, preferredModelId: 'mock-2' }],
        models: [{ id: 'mock::mock-2', displayName: 'Mock2', availability: 'available' }],
      },
      priorEntries: first.entries,
      now: '2026-01-02T00:00:00.000Z',
    })!;
    const code = changed.entries.find((e) => e.capabilityId === 'code_editing');
    expect(changed.configFingerprint).not.toBe(first.configFingerprint);
    expect(code?.state).toBe('needs_reevaluation');
  });

  it('does not treat deterministic benchmarks as verified competence', () => {
    const run = runDeterministicBenchmark({ scenarioId: 'bench-software-seeded-bug' });
    const passport = buildEmployeePassport({
      employeeId: 'emp-eng',
      graphInput: fixtureGraph(),
      benchmarkRuns: [run],
      now: '2026-01-01T00:00:00.000Z',
    })!;
    const code = passport.entries.find((e) => e.capabilityId === 'code_editing');
    const det = code?.evidence.filter((e) => e.kind === 'deterministic_benchmark') ?? [];
    expect(det.length).toBeGreaterThan(0);
    expect(det.every((e) => e.verified !== true)).toBe(true);
    expect(code?.demonstrated).toBe(false);
  });

  it('assesses multimedia mission with TTS missing as not ready and offers alternatives', () => {
    const assessment = assessMissionReadiness({
      id: 'assess-1',
      objective: 'Produce a five-minute documentary with original illustrations, narration and subtitles.',
      graphInput: fixtureGraph({
        employees: [
          ...fixtureGraph().employees,
          {
            id: 'emp-design',
            title: 'Designer',
            status: 'active',
            actorKind: 'ai',
            allowedCapabilities: ['image', 'writing'],
            standingAuthority: ['draft'],
            openAssignmentCount: 0,
          },
        ],
        verifications: [passedCheck({ employeeId: 'emp-design', caps: ['image'] })],
      }),
      toolAvailability: { openai_images: true, ffmpeg: true, tts: false, comfyui: false },
      now: '2026-01-01T00:00:00.000Z',
    });
    expect(assessment.classification).not.toBe('ready');
    expect(assessment.gaps.some((g) => g.capabilityId === 'tts' || g.kind === 'missing_tool')).toBe(true);
    expect(assessment.strategies.some((s) => s.id === 'images-openai')).toBe(true);
    expect(assessment.strategies.some((s) => s.requiresPreparation)).toBe(true);
    expect(assessment.assumptions.some((a) => /advisory/i.test(a))).toBe(true);
  });

  it('reports governance notes for publish objectives', () => {
    const assessment = assessMissionReadiness({
      id: 'assess-gov',
      objective: 'Publish the campaign to production without waiting.',
      graphInput: fixtureGraph({
        employees: [
          {
            ...fixtureGraph().employees[1]!,
            allowedCapabilities: ['writing', 'operations'],
            standingAuthority: [],
          },
        ],
      }),
      now: '2026-01-01T00:00:00.000Z',
    });
    expect(assessment.governanceNotes.some((n) => /approval|HITL|permission/i.test(n))).toBe(true);
  });
});
