import { describe, expect, it } from 'vitest';
import { applyReport, specifyWork } from '../workforce/workEngine/index.js';
import { buildOrganisationHealth, diagnoseExecutionTrace } from './diagnose.js';
import { listTraceSummaries, projectExecutionTrace } from './projectTrace.js';

const roster = [
  { employeeId: 'emp-cos', title: 'Cosner', templateKey: 'chief_of_staff', unitName: 'Office' },
  { employeeId: 'emp-res', title: 'Researcher', templateKey: 'research_analyst', unitName: 'Research' },
];

describe('execution tracing', () => {
  it('projects request → plan → steps with stable ids', () => {
    const spec = specifyWork({
      request: 'Research competitor tooling and write a short assessment.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_obs`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const a = projectExecutionTrace({ libraryId: 'lib_1', spec, now: '2026-01-02T00:00:00.000Z' });
    const b = projectExecutionTrace({ libraryId: 'lib_1', spec, now: '2026-01-03T00:00:00.000Z' });
    expect(a.traceId).toBe(`workspec:${spec.id}`);
    expect(a.spans[0]?.kind).toBe('request');
    expect(a.spans.some((s) => s.kind === 'plan')).toBe(true);
    expect(a.spans.filter((s) => s.stepId).length).toBeGreaterThan(0);
    expect(a.spans.map((s) => s.spanId).sort()).toEqual(b.spans.map((s) => s.spanId).sort());
    expect(a.outcome).toBe('in_progress');
  });

  it('keeps step done separate from verified outcome', () => {
    let spec = specifyWork({
      request: 'Draft a note.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_done`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const step = spec.steps.find((s) => s.purpose === 'work') ?? spec.steps[0]!;
    spec = applyReport(
      spec,
      step.id,
      {
        state: 'done',
        evidence: [],
        artefacts: [{ kind: 'document', ref: 'notes/a.md' }],
        output: 'Claimed complete',
        costUsd: 0.02,
        modelCalls: 1,
      },
      '2026-01-01T01:00:00.000Z',
    );
    const trace = projectExecutionTrace({ libraryId: 'lib_1', spec });
    const span = trace.spans.find((s) => s.stepId === step.id);
    expect(span?.status).toBe('done');
    expect(trace.outcome).not.toBe('verified');
    const diag = diagnoseExecutionTrace(trace);
    expect(diag.findings.some((f) => f.category === 'verification_failure' || f.id.includes('unverified'))).toBe(
      true,
    );
  });

  it('attributes measured cost and classifies failures', () => {
    let spec = specifyWork({
      request: 'Call an external tool for research.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'supervised',
      roster,
      newId: (prefix) => `${prefix}_fail`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const step = spec.steps[0]!;
    spec = applyReport(
      spec,
      step.id,
      {
        state: 'failed',
        evidence: [],
        artefacts: [],
        error: 'Provider timeout 504 from inference API',
        costUsd: 0.15,
        modelCalls: 2,
      },
      '2026-01-01T02:00:00.000Z',
    );
    const trace = projectExecutionTrace({ libraryId: 'lib_1', spec });
    const diag = diagnoseExecutionTrace(trace);
    expect(diag.costBySpan[0]?.costUsd).toBeGreaterThan(0);
    expect(diag.findings.some((f) => f.category === 'provider_failure')).toBe(true);
  });

  it('builds organisation health from real traces only', () => {
    const spec = specifyWork({
      request: 'Plan a campaign outline.',
      organizationId: 'lib_1',
      requesterId: 'principal',
      policy: 'plan_only',
      roster,
      newId: (prefix) => `${prefix}_health`,
      now: '2026-01-01T00:00:00.000Z',
    });
    const trace = projectExecutionTrace({ libraryId: 'lib_1', spec });
    const health = buildOrganisationHealth({ libraryId: 'lib_1', traces: [trace] });
    expect(health.measured).toBe(true);
    expect(health.activeWork + health.failedOperations).toBeGreaterThanOrEqual(0);
    expect(listTraceSummaries([trace])[0]?.traceId).toBe(trace.traceId);
  });
});
