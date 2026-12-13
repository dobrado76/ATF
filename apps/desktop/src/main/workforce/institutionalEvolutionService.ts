import { generateEntityId } from '@mmg/schemas';
import {
  activateBackup,
  appendContinuity,
  attachReadiness,
  buildHandoffPackage,
  completeHandoff,
  createSuccessionPlan,
  decideEvolutionProposal,
  describeModelReplacement,
  discoverEvolutionSignals,
  formatEvolutionBrief,
  guardAgainstOrphans,
  interruptHandoff,
  listWorkSpecifications,
  makeContinuityEvent,
  markEvolutionApplied,
  planForPosition,
  readEvolutionStore,
  reassignStep,
  resumeBrief,
  resumeInterruptedHandoff,
  signalToProposal,
  startHandoff,
  upsertEvolutionProposal,
  upsertHandoff,
  upsertPlan,
  verifySuccessorReadiness,
  workforceProposalSeedFromEvolution,
  writeEvolutionStore,
  writeWorkSpecification,
  type EvolutionProposal,
  type HandoffPackage,
  type InstitutionalEvolutionStore,
  type SuccessionPlan,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function newId(prefix: 'SUCC' | 'HAND' | 'EVOL' | 'CONT' | 'WFPROP'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: InstitutionalEvolutionStore): void {
  writeEvolutionStore(root, store);
}

function employeeById(id: string) {
  const snap = workforceService.snapshot();
  if (!snap.ok) return undefined;
  const desk = snap.desk as { snapshot: { employees: Array<Record<string, unknown>> } };
  return desk.snapshot.employees.find((item) => item.id === id);
}

export const institutionalEvolutionService = {
  overview(): Result<{ store: InstitutionalEvolutionStore; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readEvolutionStore(root);
    return {
      ok: true,
      store,
      brief: formatEvolutionBrief(store),
      message: `${store.successionPlans.length} plan(s), ${store.handoffs.length} handoff(s), ${store.evolutionProposals.length} proposal(s).`,
    };
  },

  upsertSuccession(input: {
    positionId: string;
    title?: string;
    primaryEmployeeId?: string;
    backupEmployeeIds?: string[];
    requiredCapabilities?: string[];
    criticalAssignmentIds?: string[];
    criticalWorkSpecIds?: string[];
    planId?: string;
  }): Result<{ plan: SuccessionPlan; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const existing = input.planId
      ? store.successionPlans.find((item) => item.id === input.planId)
      : planForPosition(store.successionPlans, input.positionId);
    const plan = createSuccessionPlan({
      id: existing?.id ?? input.planId ?? newId('SUCC'),
      positionId: input.positionId,
      title: input.title ?? existing?.title ?? `Succession: ${input.positionId}`,
      now,
      primaryEmployeeId: input.primaryEmployeeId ?? existing?.primaryEmployeeId,
      backups: (input.backupEmployeeIds ?? existing?.backups.map((b) => b.employeeId) ?? []).map((employeeId, index) => ({
        employeeId,
        role: index === 0 ? 'backup' : 'alternate',
      })),
      requiredCapabilities: input.requiredCapabilities ?? existing?.requiredCapabilities,
      criticalAssignmentIds: input.criticalAssignmentIds ?? existing?.criticalAssignmentIds,
      criticalWorkSpecIds: input.criticalWorkSpecIds ?? existing?.criticalWorkSpecIds,
    });
    store = upsertPlan(store, plan, now);
    save(root, store);
    return { ok: true, plan, message: `Succession plan saved for ${plan.positionId}.` };
  },

  activateBackup(input: { planId: string; backupEmployeeId: string }): Result<{ plan: SuccessionPlan; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.successionPlans.find((item) => item.id === input.planId);
    if (!current) return { ok: false, message: 'Succession plan not found.' };
    const next = activateBackup(current, input.backupEmployeeId, now);
    if ('ok' in next && next.ok === false) return next;
    const plan = next as SuccessionPlan;
    store = upsertPlan(store, plan, now);
    store = appendContinuity(store, makeContinuityEvent({
      id: newId('CONT'),
      at: now,
      kind: 'backup_activated',
      positionId: plan.positionId,
      employeeId: input.backupEmployeeId,
      relatedEmployeeId: current.primaryEmployeeId,
      note: `Backup ${input.backupEmployeeId} activated for ${plan.title}`,
      sourceRefs: plan.criticalAssignmentIds,
    }));
    save(root, store);
    return { ok: true, plan, message: 'Backup activated. Historical primary reference retained in continuity.' };
  },

  previewHandoff(input: {
    positionId: string;
    fromEmployeeId: string;
    toEmployeeId: string;
    workSpecId?: string;
    workStepId?: string;
  }): Result<{ handoff: HandoffPackage; resumeBrief?: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const plan = planForPosition(store.successionPlans, input.positionId);
    const snap = workforceService.snapshot();
    const tasks = snap.ok
      ? (snap.desk as { snapshot: { tasks: Array<{ id: string; title: string; assignment?: { assigneeEmployeeId?: string; lifecycle?: string } }> } })
        .snapshot.tasks
        .filter((task) => task.assignment?.assigneeEmployeeId === input.fromEmployeeId)
        .map((task) => ({ id: task.id, title: task.title }))
      : [];

    let resumeText: string | undefined;
    if (input.workSpecId && input.workStepId) {
      const specs = listWorkSpecifications(root);
      const spec = specs.find((item) => item.id === input.workSpecId);
      if (spec) resumeText = resumeBrief(spec, input.workStepId);
    }

    const handoff = buildHandoffPackage({
      id: newId('HAND'),
      positionId: input.positionId,
      fromEmployeeId: input.fromEmployeeId,
      toEmployeeId: input.toEmployeeId,
      now,
      ...(plan ? { successionPlanId: plan.id } : {}),
      source: {
        assignments: tasks.slice(0, 12),
        openDecisions: [],
        blockers: [],
        contextSeedRefs: [],
        operationalMemoryRefs: [],
        recentDeliverables: [],
        requiredSkills: plan?.requiredCapabilities.map((c) => `cap:${c}`) ?? [],
        tools: [],
        permissions: (employeeById(input.fromEmployeeId)?.standingAuthority as string[] | undefined) ?? [],
        pendingApprovals: [],
        ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
        ...(input.workStepId ? { workStepId: input.workStepId } : {}),
      },
    });
    store = upsertHandoff(store, handoff, now);
    save(root, store);
    return {
      ok: true,
      handoff,
      ...(resumeText ? { resumeBrief: resumeText } : {}),
      message: 'Handoff preview built from structured refs (not a chat dump).',
    };
  },

  verifyHandoff(input: {
    handoffId: string;
    capabilityTestPassedIds?: string[];
    requiredPermissions?: string[];
    requiredSkills?: string[];
    requiredTools?: string[];
  }): Result<{ handoff: HandoffPackage; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.handoffs.find((item) => item.id === input.handoffId);
    if (!current) return { ok: false, message: 'Handoff not found.' };
    const plan = current.successionPlanId
      ? store.successionPlans.find((item) => item.id === current.successionPlanId)
      : planForPosition(store.successionPlans, current.positionId);
    const successor = employeeById(current.toEmployeeId);
    if (!successor) return { ok: false, message: 'Successor employee not found.' };

    // Handoff refs preserve permission/skill/tool lineage; hard gates use explicit requirements or succession plan capabilities.
    const readiness = verifySuccessorReadiness({
      now,
      successor: {
        employeeId: current.toEmployeeId,
        status: String(successor.status ?? 'disabled'),
        preferredProviderId: successor.preferredProviderId as string | undefined,
        preferredModelId: successor.preferredModelId as string | undefined,
        standingAuthority: successor.standingAuthority as string[] | undefined,
        allowedCapabilities: successor.allowedCapabilities as string[] | undefined,
        knowledgeScope: successor.knowledgeScope as { organization?: boolean; projectIds?: string[]; restricted?: boolean } | undefined,
      },
      requirements: {
        requiredCapabilities: plan?.requiredCapabilities ?? [],
        requiredSkills: input.requiredSkills ?? [],
        requiredTools: input.requiredTools ?? [],
        requiredPermissions: input.requiredPermissions ?? [],
        requireRuntime: true,
        critical: (plan?.criticalAssignmentIds.length ?? 0) > 0 || Boolean(current.workSpecId),
        capabilityTestPassedIds: input.capabilityTestPassedIds ?? [],
      },
    });

    const handoff = attachReadiness(current, readiness, now);
    store = upsertHandoff(store, handoff, now);
    save(root, store);
    return {
      ok: true,
      handoff,
      message: readiness.ready ? 'Successor readiness verified.' : readiness.note,
    };
  },

  startHandoff(input: { handoffId: string }): Result<{ handoff: HandoffPackage; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.handoffs.find((item) => item.id === input.handoffId);
    if (!current) return { ok: false, message: 'Handoff not found.' };
    const next = startHandoff(current, now);
    if ('ok' in next && next.ok === false) return next;
    let handoff = next as HandoffPackage;

    if (handoff.workSpecId && handoff.workStepId) {
      const specs = listWorkSpecifications(root);
      const spec = specs.find((item) => item.id === handoff.workSpecId);
      if (spec) {
        const reassigned = reassignStep(spec, {
          stepId: handoff.workStepId,
          toEmployeeId: handoff.toEmployeeId,
          reason: `Institutional handoff ${handoff.id}`,
          now,
          actor: 'institutional-evolution',
          runtimeNote: `from:${handoff.fromEmployeeId}`,
        });
        if (reassigned.ok) writeWorkSpecification(root, reassigned.spec);
      }
    }

    store = upsertHandoff(store, handoff, now);
    store = appendContinuity(store, makeContinuityEvent({
      id: newId('CONT'),
      at: now,
      kind: 'handoff_started',
      positionId: handoff.positionId,
      employeeId: handoff.toEmployeeId,
      relatedEmployeeId: handoff.fromEmployeeId,
      ...(handoff.workSpecId ? { workSpecId: handoff.workSpecId } : {}),
      note: handoff.summary,
      sourceRefs: handoff.refs.map((r) => r.ref).slice(0, 20),
    }));
    save(root, store);
    return { ok: true, handoff, message: 'Handoff started; Work Spec step reassigned when linked.' };
  },

  interruptHandoff(input: { handoffId: string; note?: string }): Result<{ handoff: HandoffPackage; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.handoffs.find((item) => item.id === input.handoffId);
    if (!current) return { ok: false, message: 'Handoff not found.' };
    const handoff = interruptHandoff(current, now, input.note ?? 'Interrupted — recoverable from handoff package + Work Spec.');
    store = upsertHandoff(store, handoff, now);
    store = appendContinuity(store, makeContinuityEvent({
      id: newId('CONT'),
      at: now,
      kind: 'handoff_interrupted',
      positionId: handoff.positionId,
      employeeId: handoff.toEmployeeId,
      relatedEmployeeId: handoff.fromEmployeeId,
      note: input.note ?? 'Interrupted',
      sourceRefs: [handoff.id],
    }));
    save(root, store);
    return { ok: true, handoff, message: 'Handoff interrupted; state preserved for recovery.' };
  },

  resumeHandoff(input: { handoffId: string }): Result<{ handoff: HandoffPackage; resumeBrief?: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.handoffs.find((item) => item.id === input.handoffId);
    if (!current) return { ok: false, message: 'Handoff not found.' };
    const next = resumeInterruptedHandoff(current, now);
    if ('ok' in next && next.ok === false) return next;
    const handoff = next as HandoffPackage;
    store = upsertHandoff(store, handoff, now);
    save(root, store);
    let brief: string | undefined;
    if (handoff.workSpecId && handoff.workStepId) {
      const spec = listWorkSpecifications(root).find((item) => item.id === handoff.workSpecId);
      if (spec) brief = resumeBrief(spec, handoff.workStepId);
    }
    return {
      ok: true,
      handoff,
      ...(brief ? { resumeBrief: brief } : {}),
      message: 'Handoff resumed from persistent package + Work Spec state.',
    };
  },

  completeHandoff(input: { handoffId: string }): Result<{ handoff: HandoffPackage; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.handoffs.find((item) => item.id === input.handoffId);
    if (!current) return { ok: false, message: 'Handoff not found.' };
    const next = completeHandoff(current, now);
    if ('ok' in next && next.ok === false) return next;
    const handoff = next as HandoffPackage;
    store = upsertHandoff(store, handoff, now);
    store = appendContinuity(store, makeContinuityEvent({
      id: newId('CONT'),
      at: now,
      kind: 'handoff_completed',
      positionId: handoff.positionId,
      employeeId: handoff.toEmployeeId,
      relatedEmployeeId: handoff.fromEmployeeId,
      note: 'Handoff completed with readiness evidence',
      sourceRefs: [handoff.id, ...(handoff.workSpecId ? [handoff.workSpecId] : [])],
    }));
    save(root, store);
    return { ok: true, handoff, message: 'Handoff completed. Institutional history preserved.' };
  },

  replaceModel(input: {
    employeeId: string;
    providerId: string;
    modelId: string;
  }): Result<{ message: string; continuityId: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const emp = employeeById(input.employeeId);
    if (!emp) return { ok: false, message: 'Employee not found.' };
    const previous = emp.preferredModelId as string | undefined;
    const updated = workforceService.command({
      action: 'updateEmployee',
      employeeId: input.employeeId,
      preferredProviderId: input.providerId,
      preferredModelId: input.modelId,
    });
    if (!updated.ok) return { ok: false, message: updated.message };
    let store = readEvolutionStore(root, now);
    const event = makeContinuityEvent({
      id: newId('CONT'),
      at: now,
      kind: 'model_changed',
      employeeId: input.employeeId,
      positionId: emp.positionId as string | undefined,
      note: describeModelReplacement({ employeeId: input.employeeId, previousModelId: previous, nextModelId: input.modelId }),
      sourceRefs: [input.employeeId],
    });
    store = appendContinuity(store, event);
    save(root, store);
    return { ok: true, continuityId: event.id, message: event.note };
  },

  scanEvolution(): Result<{ store: InstitutionalEvolutionStore; added: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const snap = workforceService.snapshot();
    const employees = snap.ok
      ? (snap.desk as { snapshot: { employees: Array<{ id: string; title: string; status: string; preferredModelId?: string }>; tasks: Array<{ assignment?: { assigneeEmployeeId?: string; lifecycle?: string } }> } }).snapshot
      : { employees: [], tasks: [] };

    const openByEmp = new Map<string, number>();
    for (const task of employees.tasks) {
      const id = task.assignment?.assigneeEmployeeId;
      if (!id || /done|cancelled|archived/i.test(task.assignment?.lifecycle ?? '')) continue;
      openByEmp.set(id, (openByEmp.get(id) ?? 0) + 1);
    }

    const signals = discoverEvolutionSignals({
      singlePointsOfFailure: store.successionPlans
        .filter((p) => p.status === 'active' && !p.backups.length)
        .map((p) => ({ title: p.title, onlyProviderId: p.primaryEmployeeId ?? p.positionId, capabilityId: p.positionId })),
      overloaded: employees.employees
        .filter((e) => e.status === 'active')
        .map((e) => ({ employeeId: e.id, title: e.title, openAssignments: openByEmp.get(e.id) ?? 0 })),
      redundantPairs: [],
      repeatedFailures: [],
      unreliableConfigs: employees.employees
        .filter((e) => e.status === 'active' && !e.preferredModelId)
        .slice(0, 3)
        .map((e) => ({ employeeId: e.id, title: e.title, issue: 'No preferred model configured' })),
    });

    let added = 0;
    for (const signal of signals) {
      const fingerprint = `${signal.kind}:${signal.title}`;
      if (store.evolutionProposals.some((p) => p.title === signal.title && p.status === 'proposed')) continue;
      const proposal = signalToProposal({ id: newId('EVOL'), signal, now });
      store = upsertEvolutionProposal(store, proposal, now);
      added += 1;
      void fingerprint;
    }
    save(root, store);
    return {
      ok: true,
      store,
      added,
      message: added
        ? `Added ${added} evolution proposal(s) for review — not applied.`
        : 'No new evolution signals (or duplicates suppressed).',
    };
  },

  decideEvolution(input: {
    proposalId: string;
    decision: 'approve' | 'reject';
    reason?: string;
  }): Result<{ proposal: EvolutionProposal; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.evolutionProposals.find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Evolution proposal not found.' };
    const next = decideEvolutionProposal(current, input.decision, now, input.reason);
    if ('ok' in next && next.ok === false) return next;
    const proposal = next as EvolutionProposal;
    store = upsertEvolutionProposal(store, proposal, now);
    if (input.decision === 'reject') {
      store = appendContinuity(store, makeContinuityEvent({
        id: newId('CONT'),
        at: now,
        kind: 'proposal_rejected',
        note: input.reason ?? 'Rejected',
        sourceRefs: [proposal.id],
      }));
    }
    save(root, store);
    return {
      ok: true,
      proposal,
      message: input.decision === 'approve'
        ? 'Approved — apply still required (creates governed workforce proposal).'
        : 'Evolution proposal rejected.',
    };
  },

  applyEvolution(input: { proposalId: string }): Result<{ proposal: EvolutionProposal; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const orgId = organizationId();
    if (!orgId) return { ok: false, message: 'Organisation required.' };
    const now = new Date().toISOString();
    let store = readEvolutionStore(root, now);
    const current = store.evolutionProposals.find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Evolution proposal not found.' };
    if (current.status !== 'approved') return { ok: false, message: 'Approve the proposal before applying.' };

    const snap = workforceService.snapshot();
    const activeAssignments = snap.ok
      ? (snap.desk as { snapshot: { tasks: Array<{ id: string; title: string; assignment?: { assigneeEmployeeId?: string; lifecycle?: string } }> } })
        .snapshot.tasks
        .filter((task) => task.assignment?.assigneeEmployeeId && !/done|cancelled|archived/i.test(task.assignment.lifecycle ?? ''))
        .map((task) => ({
          assignmentId: task.id,
          employeeId: task.assignment!.assigneeEmployeeId!,
          title: task.title,
        }))
      : [];

    const guard = guardAgainstOrphans({ proposal: current, activeAssignments });
    if (!guard.ok) return { ok: false, message: guard.message };

    const seed = workforceProposalSeedFromEvolution({ organizationId: orgId, proposal: current });
    const usableOps = current.workforceOps.filter((op) => op.op && op.op !== 'assign_recurring');
    if (!usableOps.length) {
      return {
        ok: false,
        message: 'Proposal has no concrete workforce operations yet — use model replace, succession, or add ops before apply.',
      };
    }
    const beforeIds = new Set(
      (workforceService.snapshot().ok
        ? (workforceService.snapshot() as { desk: { snapshot: { proposals: Array<{ id: string }> } } }).desk.snapshot.proposals
        : []).map((p) => p.id),
    );
    const created = workforceService.command({
      action: 'draftOrgProposal',
      title: seed.title,
      rationale: seed.rationale,
      benefit: seed.benefit,
      risks: seed.risks,
      operations: usableOps,
    });
    if (!created.ok) return { ok: false, message: created.message };

    const afterSnap = workforceService.snapshot();
    const linkedId = afterSnap.ok
      ? (afterSnap.desk as { snapshot: { proposals: Array<{ id: string }> } }).snapshot.proposals
        .map((p) => p.id)
        .find((id) => !beforeIds.has(id))
      : undefined;

    const proposal = markEvolutionApplied(current, linkedId ?? newId('WFPROP'), now);
    store = upsertEvolutionProposal(store, proposal, now);
    store = appendContinuity(store, makeContinuityEvent({
      id: newId('CONT'),
      at: now,
      kind: 'structure_applied',
      note: `Drafted governed workforce proposal for ${proposal.title}`,
      sourceRefs: [proposal.id, proposal.linkedWorkforceProposalId ?? ''].filter(Boolean),
    }));
    save(root, store);
    return {
      ok: true,
      proposal,
      message: 'Evolution drafted as a workforce change proposal — still needs submit/approve/apply. History not rewritten.',
    };
  },

  brief(): Result<{ context: string; message: string }> {
    const listed = this.overview();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },
};
