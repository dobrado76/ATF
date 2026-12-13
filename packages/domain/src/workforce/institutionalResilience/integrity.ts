import type { IntegrityFinding, IntegrityFindingKind } from './types.js';

export type IntegrityProbeInput = {
  now: string;
  assignmentLinks: Array<{ taskId: string; workSpecId?: string; workStepId?: string }>;
  workSpecIds: string[];
  libraryResourcePaths: string[];
  missingResourcePaths: string[];
  contextSeedDeps: Array<{ seedId: string; dependsOn: string; present: boolean }>;
  indexHealthy: boolean;
  checkpoints: Array<{ ref: string; valid: boolean }>;
  imports: Array<{ id: string; complete: boolean }>;
  deployments: Array<{ id: string; finished: boolean }>;
};

/**
 * Prefer repair from authoritative data. Never recommend silent delete.
 */
export function runIntegrityProbe(input: IntegrityProbeInput): IntegrityFinding[] {
  const findings: IntegrityFinding[] = [];
  const push = (
    kind: IntegrityFindingKind,
    title: string,
    detail: string,
    relatedEntityIds: string[],
    suggestedRepair: string,
  ) => {
    findings.push({
      id: `find-${kind}-${relatedEntityIds[0] ?? findings.length}`,
      kind,
      title,
      detail,
      relatedEntityIds,
      suggestedRepair,
      silentDeleteForbidden: true,
      detectedAt: input.now,
    });
  };

  for (const link of input.assignmentLinks) {
    if (link.workSpecId && !input.workSpecIds.includes(link.workSpecId)) {
      push(
        'orphaned_assignment',
        `Orphaned assignment ${link.taskId}`,
        `Task references missing Work Spec ${link.workSpecId}.`,
        [link.taskId, link.workSpecId],
        'Re-link from Work Spec history or mark assignment blocked for human review — do not silently delete.',
      );
    }
  }

  for (const missing of input.missingResourcePaths) {
    push(
      'missing_library_resource',
      `Missing resource ${missing}`,
      'Canonical path absent from library tree.',
      [missing],
      'Restore from backup or re-import authoritative file; do not invent content.',
    );
  }

  for (const dep of input.contextSeedDeps) {
    if (!dep.present) {
      push(
        'broken_context_seed_dependency',
        `Broken Context Seed dependency ${dep.seedId} → ${dep.dependsOn}`,
        'Dependent seed/manifest missing.',
        [dep.seedId, dep.dependsOn],
        'Repair dependency from seed manifests; rebuild disposable indexes after.',
      );
    }
  }

  if (!input.indexHealthy) {
    push(
      'index_corruption',
      'Entity or retrieval index unhealthy',
      'Disposable cache failed validation.',
      ['.generated'],
      'Rebuild indexes from authoritative library/Context Seeds — caches are not the sole copy of knowledge.',
    );
  }

  for (const cp of input.checkpoints) {
    if (!cp.valid) {
      push(
        'invalid_execution_checkpoint',
        `Invalid checkpoint ${cp.ref}`,
        'Checkpoint revision/hash does not match durable Work Spec.',
        [cp.ref],
        'Recover from last archived revision under work-specifications/history; reconcile before retry.',
      );
    }
  }

  for (const item of input.imports) {
    if (!item.complete) {
      push(
        'incomplete_import',
        `Incomplete import ${item.id}`,
        'Import session left mid-flight.',
        [item.id],
        'Resume or abort import with explicit operator choice — do not silently drop partial records.',
      );
    }
  }

  for (const dep of input.deployments) {
    if (!dep.finished) {
      push(
        'unfinished_deployment',
        `Unfinished deployment ${dep.id}`,
        'Deployment gates incomplete.',
        [dep.id],
        'Enter recovery mode or roll back; capture state before another deploy attempt.',
      );
    }
  }

  // Referential integrity sample: assignments without workStep when workSpec present
  for (const link of input.assignmentLinks) {
    if (link.workSpecId && !link.workStepId) {
      push(
        'referential_integrity',
        `Incomplete work link on ${link.taskId}`,
        'workSpecId present without workStepId.',
        [link.taskId],
        'Repair link from Work Spec steps; keep both ids for idempotent materialization.',
      );
    }
  }

  return findings;
}

export function resolveFinding(finding: IntegrityFinding, now: string): IntegrityFinding {
  return { ...finding, resolvedAt: now };
}
