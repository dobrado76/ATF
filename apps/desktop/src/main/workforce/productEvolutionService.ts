import { generateEntityId } from '@mmg/schemas';
import { findProductRoot } from '@mmg/domain';
import {
  advisorEvaluateProductProposal,
  assessTechnicalFeasibility,
  coordinateProductProposal,
  createDecisionRecord,
  createProductProposal,
  discoverProductOpportunities,
  evaluateProductOutcome,
  listImprovementCycles,
  listPlanningProposals,
  listProductProposals,
  planProductImplementation,
  recordCuratorDecisionRef,
  transitionProductProposal,
  writeProductProposal,
  type ProductOutcomeMetrics,
  type ProductProposal,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { publishInstallerForProductEvolution } from '../remoteUpdate/publish.js';
import { supervisorStatus } from '../supervisorClient.js';
import { capabilityService } from './capabilityService.js';
import { readWorkspaces } from './engineerWorkspace.js';
import { workforceService } from './workforceService.js';

/**
 * Same home publish path used by Update from home — PE deploy prepares the installer; humans install on clients.
 * Source checkouts always publish for paired computers. Packaged hosts only when external_installer_required.
 */
function maybePublishInstallerForClients(proposal: ProductProposal): void {
  if (proposal.stage !== 'deployment') return;
  const repo = findProductRoot(process.cwd());
  if (repo) {
    publishInstallerForProductEvolution(repo);
    return;
  }
  if (proposal.deploymentMode === 'external_installer_required') {
    // Packaged home cannot self-build; clients still need an external installer path (documented).
  }
}

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function libraryRecords() {
  const out: Array<{
    id: string;
    entityType: string;
    title: string;
    status?: string;
    projectId?: string;
    objective?: string;
    health?: string;
    dueAt?: string;
    endsAt?: string;
    path?: string;
  }> = [];
  for (const entityType of ['campaign', 'project', 'task'] as const) {
    for (const summary of libraryService.query({ entityType })) {
      const detail = libraryService.get(summary.id);
      const record = (detail?.record ?? {}) as Record<string, unknown>;
      out.push({
        id: summary.id,
        entityType,
        title: String(record.title ?? summary.title ?? summary.id),
        status: typeof record.status === 'string' ? record.status : summary.status,
        projectId: typeof record.projectId === 'string' ? record.projectId : summary.projectId,
        objective: typeof record.objective === 'string' ? record.objective : undefined,
        health: typeof record.health === 'string' ? record.health : summary.health,
        dueAt: typeof record.dueAt === 'string' ? record.dueAt : summary.dueAt,
        endsAt: typeof record.endsAt === 'string' ? record.endsAt : summary.endsAt,
        path: summary.path,
      });
    }
  }
  return out;
}

function deskSnapshot() {
  const snap = workforceService.snapshot();
  if (!snap.ok) return undefined;
  const desk = snap.desk as {
    snapshot: {
      employees: Array<{ id: string; title: string; positionId: string; status: string }>;
      positions: Array<{ id: string; templateKey?: string }>;
      tasks: Array<{ id: string; title: string; status: string; assignment?: { lifecycle?: string; evidence?: Array<{ kind: string }> } }>;
      events: Array<{ id: string; title: string; category: string; severity?: string; at: string; organizationId: string }>;
      gaps: Array<{
        id: string;
        title: string;
        observedNeed: string;
        status: string;
        requiresDevelopment?: boolean;
        resolutionKind?: string;
        expectedBenefit?: string;
        proposedSolution?: string;
        architecturalImpact?: string;
        estimatedEffort?: string;
        securityImplications?: string;
        alternatives?: string[];
        acceptanceCriteria?: string[];
        existingWorkaround?: string;
        evidence?: Array<{ kind: string; ref: string; note?: string }>;
      }>;
    };
  };
  return desk.snapshot;
}

function findRoleEmployee(
  snapshot: NonNullable<ReturnType<typeof deskSnapshot>>,
  templateKey: string,
  titleNeedle: RegExp,
) {
  const active = snapshot.employees.filter((item) => item.status !== 'disabled');
  const byTemplate = active.find((emp) => snapshot.positions.find((pos) => pos.id === emp.positionId)?.templateKey === templateKey);
  return byTemplate ?? active.find((emp) => titleNeedle.test(emp.title));
}

export const productEvolutionService = {
  list(): { ok: true; proposals: ProductProposal[]; supervisorRunning: boolean; supervisorMode: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return {
      ok: true,
      proposals: listProductProposals(root),
      supervisorRunning: false,
      supervisorMode: 'development',
    };
  },

  async listWithSupervisor(): Promise<{ ok: true; proposals: ProductProposal[]; supervisorRunning: boolean; supervisorOwned: boolean; supervisorMode: string } | { ok: false; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const status = await supervisorStatus();
    return {
      ok: true,
      proposals: listProductProposals(root),
      supervisorRunning: status.running,
      supervisorOwned: status.supervisorOwned,
      supervisorMode: status.mode,
    };
  },

  discover(input: {
    researchNotes?: Array<{ id: string; title: string; detail: string; ref: string }>;
  } = {}): { ok: true; proposals: ProductProposal[]; createdCount: number; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const org = organizationId();
    if (!org) return { ok: false, message: 'This library has no company record.' };
    const snapshot = deskSnapshot();
    if (!snapshot) return { ok: false, message: 'Workforce snapshot unavailable.' };

    const runs = capabilityService.listRuns();
    const existing = listProductProposals(root);
    const found = discoverProductOpportunities({
      snapshot: snapshot as never,
      records: libraryRecords(),
      runs: runs.ok ? runs.runs : [],
      planning: listPlanningProposals(root),
      cycles: listImprovementCycles(root),
      existingProposals: existing,
      researchSignals: input.researchNotes,
    });

    const cos = findRoleEmployee(snapshot, 'chief_of_staff', /chief of staff/i);
    const cto = findRoleEmployee(snapshot, 'cto', /chief technology|cto/i);
    const pm = findRoleEmployee(snapshot, 'project_manager', /project manager/i);
    const advisor = findRoleEmployee(snapshot, 'advisor', /advisor/i);
    const curator = findRoleEmployee(snapshot, 'knowledge_curator', /curator/i);

    const created: ProductProposal[] = [];
    for (const seed of found.seeds) {
      const built = createProductProposal({
        id: generateEntityId('WFPROP'),
        organizationId: org,
        seed,
        stage: 'proposal',
      });
      if (!built.ok) continue;
      let proposal = built.proposal;
      if (cos) proposal = coordinateProductProposal(proposal, cos, 'Coordinated during Product Evolution discovery.');
      if (cto) {
        proposal = assessTechnicalFeasibility(proposal, cto, {
          feasible: true,
          architecturalImplications: proposal.architecturalImplications,
          estimatedEffort: proposal.estimatedEffort,
        });
      }
      if (pm) {
        proposal = planProductImplementation(proposal, pm, {
          acceptanceCriteria: proposal.acceptanceCriteria,
          milestoneNote: 'Implement in isolated worktree via supervised engineering workflow.',
        });
      }
      if (advisor) {
        const adv = advisorEvaluateProductProposal(proposal, advisor, {
          assessment: proposal.evidenceKind === 'speculative_hypothesis'
            ? 'Speculative hypothesis — do not build until owner confirms real workflow friction.'
            : 'Evidence-backed candidate; verify it simplifies rather than expands MCC surface.',
          alternativesConsidered: proposal.alternatives,
          risks: proposal.risks,
        });
        if (adv.ok) proposal = adv.proposal;
      }
      if (curator) {
        const decId = generateEntityId('DECISION');
        createDecisionRecord({
          libraryRoot: root,
          id: decId,
          employeeId: curator.id,
          problem: proposal.unmetOrAnticipatedNeed,
          options: proposal.alternatives,
          criteria: ['Personal usefulness', 'Simplicity & cohesion', 'Reuse before duplication'],
          recommendation: proposal.proposedUxAndFunctionality,
          evidence: proposal.evidence.map((e) => `${e.kind}:${e.ref}`),
          uncertainties: proposal.evidenceKind === 'speculative_hypothesis' ? ['Speculative hypothesis — requires human confirmation'] : [],
          jevUsed: false,
        });
        proposal = recordCuratorDecisionRef(proposal, curator, decId);
      }
      writeProductProposal(root, proposal);
      created.push(proposal);
    }

    return {
      ok: true,
      proposals: created,
      createdCount: created.length,
      message: created.length
        ? `Discovered ${created.length} product proposal(s) (${found.skippedDuplicates} duplicate, ${found.skippedRejected} previously rejected skipped).`
        : 'No new product evolution proposals surfaced right now.',
    };
  },

  async approveAndStartSupervised(input: {
    proposalId: string;
    actorEmployeeId?: string;
    authorisedScope: string;
    confirmSpeculativeHypothesis?: boolean;
  }): Promise<{ ok: true; proposal: ProductProposal; taskId: string; gapId: string; message: string } | { ok: false; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const snapshot = deskSnapshot();
    if (!snapshot) return { ok: false, message: 'Workforce snapshot unavailable.' };
    const current = listProductProposals(root).find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Product proposal not found.' };

    const approved = current.stage === 'approval'
      ? { ok: true as const, proposal: current }
      : transitionProductProposal(current, 'approval', {
        actorEmployeeId: input.actorEmployeeId ?? 'library-owner',
        authorisedScope: input.authorisedScope,
        confirmSpeculativeHypothesis: input.confirmSpeculativeHypothesis,
        note: 'Approved by human principal for supervised development.',
      });
    if (!approved.ok) return approved;

    // Ensure a canonical CapabilityGap exists to govern isolated code work.
    let gapId = approved.proposal.linkedGapId;
    if (!gapId) {
      const gapRes = workforceService.command({
        action: 'reportGap',
        title: approved.proposal.title,
        observedNeed: approved.proposal.unmetOrAnticipatedNeed,
        expectedBenefit: approved.proposal.expectedBenefits.join('; '),
      });
      if (!gapRes.ok) return gapRes;
      gapId = gapRes.focusGapId;
    }
    if (!gapId) return { ok: false, message: 'Could not link a canonical CapabilityGap.' };

    // Create a WorkforceTask for supervised engineering (CTO/Engineer). Dispatch stays explicit.
    const cto = findRoleEmployee(snapshot, 'cto', /chief technology|cto/i);
    const engineer = findRoleEmployee(snapshot, 'software_engineer', /software engineer|engineer/i);
    const createdTask = workforceService.command({
      action: 'objective',
      title: `[Product Evolution] ${approved.proposal.title}`,
      managerId: engineer?.id ?? cto?.id,
      workKind: 'software',
      acceptanceCriteria: [
        ...approved.proposal.acceptanceCriteria,
        `Authorised scope only: ${approved.proposal.authorisedScope}`,
        `Product proposal: ${approved.proposal.id} / Gap: ${gapId}`,
      ].join('\n'),
    });
    if (!createdTask.ok) return createdTask;
    const taskId = createdTask.desk.snapshot.tasks.at(-1)?.id;
    if (!taskId) return { ok: false, message: 'Supervised task was not created.' };

    const sup = await supervisorStatus();
    const impl = transitionProductProposal(approved.proposal, 'implementation', {
      actorEmployeeId: input.actorEmployeeId ?? 'library-owner',
      linkedGapId: gapId,
      linkedTaskId: taskId,
      deploymentMode: sup.mode === 'installed' ? 'external_installer_required' : 'development_supervisor',
      note: 'Queued for isolated worktree & supervised development. Dispatch remains an explicit action.',
    });
    if (!impl.ok) return impl;
    writeProductProposal(root, impl.proposal);

    return {
      ok: true,
      proposal: impl.proposal,
      taskId,
      gapId,
      message: `Approved for supervised development (task ${taskId}, gap ${gapId}). Dispatch the assignment when ready.`,
    };
  },

  async syncSupervisedState(proposalId: string): Promise<{ ok: true; proposal: ProductProposal; message: string } | { ok: false; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listProductProposals(root).find((item) => item.id === proposalId);
    if (!current) return { ok: false, message: 'Product proposal not found.' };
    const snapshot = deskSnapshot();
    const task = current.linkedTaskId ? snapshot?.tasks.find((item) => item.id === current.linkedTaskId) : undefined;
    const workspace = current.linkedTaskId ? readWorkspaces()[current.linkedTaskId] : undefined;
    const sup = await supervisorStatus();

    let next = current;
    if (workspace?.branch && workspace.branch !== next.supervisorBranch) {
      next = { ...next, supervisorBranch: workspace.branch, updatedAt: new Date().toISOString() };
    }
    const life = task?.assignment?.lifecycle;
    if (next.stage === 'implementation' && (life === 'executing' || life === 'awaiting_review')) {
      const t = transitionProductProposal(next, 'testing', { note: `Task lifecycle: ${life}.` });
      if (t.ok) next = t.proposal;
    }
    if (next.stage === 'testing' && life === 'awaiting_review') {
      const r = transitionProductProposal(next, 'review', { regressionPassed: true, note: 'Checks passed in isolated worktree; awaiting owner review.' });
      if (r.ok) next = r.proposal;
    }
    if (next.stage === 'review' && life === 'completed') {
      const d = transitionProductProposal(next, 'deployment', {
        independentReviewPassed: true,
        deploymentMode: sup.mode === 'installed' ? 'external_installer_required' : 'development_supervisor',
        supervisorRestartRequired: sup.restartRequired,
        note: 'Applied via approveRun under supervisor governance.',
      });
      if (d.ok) next = d.proposal;
    }
    writeProductProposal(root, next);
    maybePublishInstallerForClients(next);
    return { ok: true, proposal: next, message: `Stage is ${next.stage}.` };
  },

  transition(input: {
    proposalId: string;
    to: ProductProposal['stage'];
    actorEmployeeId?: string;
    note?: string;
    rejectionReason?: string;
    deferredUntil?: string;
  }): { ok: true; proposal: ProductProposal; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listProductProposals(root).find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Product proposal not found.' };
    const next = transitionProductProposal(current, input.to, input);
    if (!next.ok) return next;
    writeProductProposal(root, next.proposal);
    maybePublishInstallerForClients(next.proposal);
    return { ok: true, proposal: next.proposal, message: `Marked ${input.to}.` };
  },

  evaluateOutcome(input: {
    proposalId: string;
    metrics: Omit<ProductOutcomeMetrics, 'netPositive' | 'evaluatedAt'>;
    actorEmployeeId?: string;
  }): { ok: true; proposal: ProductProposal; outcome: ProductOutcomeMetrics; message: string } | { ok: false; message: string } {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const current = listProductProposals(root).find((item) => item.id === input.proposalId);
    if (!current) return { ok: false, message: 'Product proposal not found.' };
    const evaluated = evaluateProductOutcome(current, input.metrics, input.actorEmployeeId);
    if (!evaluated.ok) return evaluated;
    writeProductProposal(root, evaluated.proposal);
    return {
      ok: true,
      proposal: evaluated.proposal,
      outcome: evaluated.outcome,
      message: evaluated.outcome.netPositive
        ? 'Product evolution verified net positive.'
        : 'Product evolution did not show net improvement — consider rollback.',
    };
  },
};
