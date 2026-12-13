import type { LifecycleStage, SpineTrail } from './types.js';
import { appendTrailLink, createTrail, trailCovers } from './trails.js';

/** Expected stages for the Iteration 9 acceptance demonstration (fixture path). */
export const DEMO_REQUIRED_STAGES: readonly LifecycleStage[] = [
  'attention',
  'investigation',
  'proposal',
  'work_specification',
  'approval',
  'capability_resolution',
  'execution',
  'verification',
  'delivery',
  'outcome_recording',
  'organisational_learning',
] as const;

/**
 * Build a deterministic demo trail from stage transitions.
 * Used by regression tests — does not execute live AI.
 */
export function buildDemoTrail(input: {
  id: string;
  now: string;
  attentionItemId: string;
  workSpecId: string;
  proposalId: string;
  learningObservationId: string;
  assumptionId?: string;
}): SpineTrail {
  let trail = createTrail({
    id: input.id,
    title: 'Unified lifecycle demonstration',
    origin: 'attention',
    now: input.now,
    link: {
      stage: 'attention',
      kind: 'attention_item',
      id: input.attentionItemId,
      at: input.now,
      note: 'Operational issue detected.',
    },
  });

  const steps: Array<{ stage: LifecycleStage; kind: SpineTrail['links'][number]['kind']; id: string; note: string; status?: SpineTrail['status'] }> = [
    {
      stage: 'investigation',
      kind: 'work_specification',
      id: `${input.workSpecId}-investigate`,
      note: 'Plan-only investigation via Work Engine.',
    },
    {
      stage: 'proposal',
      kind: 'planning_proposal',
      id: input.proposalId,
      note: 'Chief of Staff / planning proposal.',
      status: 'awaiting_approval',
    },
    ...(input.assumptionId
      ? [{
        stage: 'investigation' as const,
        kind: 'assumption' as const,
        id: input.assumptionId,
        note: 'Assumptions and evidence recorded.',
      }]
      : []),
    {
      stage: 'approval',
      kind: 'planning_proposal',
      id: input.proposalId,
      note: 'Explicit human approval (test-controlled).',
      status: 'executing',
    },
    {
      stage: 'work_specification',
      kind: 'work_specification',
      id: input.workSpecId,
      note: 'Implementation Work Specification.',
    },
    {
      stage: 'capability_resolution',
      kind: 'work_specification',
      id: input.workSpecId,
      note: 'Capability Graph readiness assessed.',
    },
    {
      stage: 'selection',
      kind: 'work_specification',
      id: input.workSpecId,
      note: 'Employee/model selection advisory from Cap Graph + MIR.',
    },
    {
      stage: 'execution',
      kind: 'work_specification',
      id: input.workSpecId,
      note: 'Authorised execution.',
      status: 'executing',
    },
    {
      stage: 'verification',
      kind: 'work_specification',
      id: input.workSpecId,
      note: 'Independent verification.',
    },
    {
      stage: 'delivery',
      kind: 'work_specification',
      id: input.workSpecId,
      note: 'Delivered with artefacts.',
      status: 'verified',
    },
    {
      stage: 'outcome_recording',
      kind: 'learning_observation',
      id: input.learningObservationId,
      note: 'Outcome recorded for organisational learning.',
    },
    {
      stage: 'organisational_learning',
      kind: 'learning_observation',
      id: input.learningObservationId,
      note: 'Learning ingest/derive path exercised.',
      status: 'closed',
    },
  ];

  for (const step of steps) {
    trail = appendTrailLink(trail, {
      stage: step.stage,
      kind: step.kind,
      id: step.id,
      at: input.now,
      note: step.note,
    }, step.status);
  }

  return trail;
}

export function assertDemoTrailComplete(trail: SpineTrail): { ok: true } | { ok: false; missing: LifecycleStage[] } {
  const missing = DEMO_REQUIRED_STAGES.filter((stage) => !trail.links.some((link) => link.stage === stage));
  if (missing.length) return { ok: false, missing };
  if (!trailCovers(trail, DEMO_REQUIRED_STAGES)) return { ok: false, missing };
  return { ok: true };
}
