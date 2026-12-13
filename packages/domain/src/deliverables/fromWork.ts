import type { WorkSpecification } from '../workforce/workEngine/types.js';
import {
  rollupVerification,
  suggestLifecycleFromWork,
} from './lifecycle.js';
import type {
  DeliverableComponentRef,
  DeliverableCriterionSnapshot,
  DeliverableType,
  OrganisationalDeliverable,
} from './types.js';
import { DELIVERABLE_SCHEMA, DELIVERABLE_SCHEMA_VERSION } from './types.js';

export function workDeliverableSourceKey(workSpecId: string, workDeliverableId: string): string {
  return `workspec:${workSpecId}:expected:${workDeliverableId}`;
}

function mapKindToType(kind: string): DeliverableType {
  switch (kind) {
    case 'document':
      return 'report';
    case 'report':
      return 'research_finding';
    case 'plan':
      return 'operational_plan';
    case 'decision':
      return 'capability_assessment';
    case 'code_change':
    case 'branch':
      return 'implementation';
    case 'configuration':
      return 'process_improvement';
    case 'wiki_proposal':
      return 'article';
    default:
      return 'other';
  }
}

/**
 * Build or refresh an organisational Deliverable from a Work Engine expected output.
 * Never sets acceptance from produced/step-done alone.
 */
export function projectDeliverableFromWork(input: {
  libraryId: string;
  spec: WorkSpecification;
  workDeliverableId: string;
  existing?: OrganisationalDeliverable | null;
  now?: string;
  newId: () => string;
}): OrganisationalDeliverable | null {
  const expected = input.spec.deliverables.find((d) => d.id === input.workDeliverableId);
  if (!expected) return null;

  // Skip empty shell deliverables with no title substance
  if (!expected.title.trim()) return null;

  const now = input.now ?? new Date().toISOString();
  const sourceKey = workDeliverableSourceKey(input.spec.id, expected.id);
  const step = expected.stepId
    ? input.spec.steps.find((s) => s.id === expected.stepId)
    : undefined;
  const allCriteria: DeliverableCriterionSnapshot[] = input.spec.acceptanceCriteria.map((c) => ({
    id: c.id,
    text: c.text,
    status: c.status,
    evidenceRefs: [...c.evidenceRefs],
  }));
  // Prefer criteria attached to the step; if none, use all spec criteria (honest view).
  const scopedCriteria =
    step && step.acceptanceCriterionIds.length
      ? allCriteria.filter((c) => step.acceptanceCriterionIds.includes(c.id))
      : allCriteria;

  const verification = rollupVerification(scopedCriteria);
  const components: DeliverableComponentRef[] = [];
  if (expected.ref) {
    components.push({
      kind: 'work_artefact',
      ref: expected.ref,
      title: expected.title,
      role: 'primary',
    });
  }
  if (step) {
    for (const art of step.artefacts) {
      if (components.some((c) => c.ref === art.ref)) continue;
      components.push({
        kind: 'work_artefact',
        ref: art.ref,
        title: art.title ?? art.kind,
      });
    }
  }
  components.push({ kind: 'work_spec', ref: input.spec.id, title: input.spec.title, role: 'origin' });

  const contributors = [
    ...new Map(
      input.spec.steps
        .filter((s) => s.employeeId)
        .map((s) => [
          s.employeeId!,
          {
            employeeId: s.employeeId!,
            role: s.role,
            contribution: s.title,
          },
        ]),
    ).values(),
  ];

  const acceptance = input.existing?.acceptanceStatus ?? 'not_requested';
  const lifecycle = suggestLifecycleFromWork({
    hasProducedArtefact: Boolean(expected.produced && expected.ref),
    verification,
    acceptance,
    current: input.existing?.lifecycle ?? 'proposed',
  });

  const base: OrganisationalDeliverable = {
    schema: DELIVERABLE_SCHEMA,
    schemaVersion: DELIVERABLE_SCHEMA_VERSION,
    id: input.existing?.id ?? input.newId(),
    sourceKey,
    libraryId: input.libraryId,
    title: expected.title,
    description: input.spec.objective || input.spec.request,
    type: mapKindToType(expected.kind),
    lifecycle,
    verificationStatus: verification,
    acceptanceStatus: acceptance,
    objectiveRef: input.spec.objective,
    workSpecId: input.spec.id,
    relatedTaskIds: input.spec.steps.map((s) => s.taskId).filter(Boolean) as string[],
    responsibleEmployeeId:
      step?.employeeId ?? input.spec.coordinatorEmployeeId ?? contributors[0]?.employeeId,
    contributors,
    components,
    criteria: scopedCriteria,
    currentVersion: input.existing?.currentVersion ?? 1,
    versions: input.existing?.versions?.length
      ? input.existing.versions
      : [
          {
            version: 1,
            at: now,
            reason: 'Projected from Work Specification expected output',
            componentRefs: components,
            verificationStatus: verification,
            acceptanceStatus: acceptance,
          },
        ],
    acceptanceHistory: input.existing?.acceptanceHistory ?? [],
    costUsd: input.spec.usage.costUsd,
    createdAt: input.existing?.createdAt ?? now,
    updatedAt: now,
    ...(input.existing?.completedAt ? { completedAt: input.existing.completedAt } : {}),
    ...(input.existing?.outcomeSummary ? { outcomeSummary: input.existing.outcomeSummary } : {}),
    ...(input.existing?.followUp ? { followUp: input.existing.followUp } : {}),
  };

  return base;
}

export function listSubstantiveWorkDeliverableIds(spec: WorkSpecification): string[] {
  return spec.deliverables
    .filter((d) => d.title.trim() && d.kind !== 'plan')
    .map((d) => d.id);
}
