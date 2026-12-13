import { createHash } from 'node:crypto';
import type { CapabilityRunSummary } from '../capability/types.js';
import type { WorkforceSnapshot } from '../engine.js';
import type { LibraryWorkRecord } from '../orgContext/types.js';
import { stalledProjects, workDisconnectedFromPriorities } from '../orgContext/queries.js';
import type { PlanningProposal } from '../planning/types.js';
import type { ImprovementCycle } from '../selfImprovement/types.js';
import type { ProductDesignGate, ProductDiscoverySeed, ProductProposal } from './types.js';

export function productFingerprint(seed: string): string {
  return createHash('sha256').update(seed.trim().toLowerCase()).digest('hex').slice(0, 16);
}

export function validateDesignGate(gate: ProductDesignGate): { ok: true } | { ok: false; missing: string[] } {
  const missing: string[] = [];
  if (!gate.whyExistInMcc.trim()) missing.push('whyExistInMcc');
  if (!gate.existingFeatureAlternative.trim()) missing.push('existingFeatureAlternative');
  if (!gate.addedComplexity.trim()) missing.push('addedComplexity');
  return missing.length ? { ok: false, missing } : { ok: true };
}

export function discoverProductOpportunities(input: {
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'tasks' | 'events' | 'gaps'>;
  records?: readonly LibraryWorkRecord[];
  runs?: readonly CapabilityRunSummary[];
  planning?: readonly PlanningProposal[];
  cycles?: readonly ImprovementCycle[];
  existingProposals?: readonly ProductProposal[];
  researchSignals?: Array<{ id: string; title: string; detail: string; ref: string }>;
}): { seeds: ProductDiscoverySeed[]; skippedDuplicates: number; skippedRejected: number } {
  const raw: ProductDiscoverySeed[] = [];
  const records = input.records ?? [];
  const campaigns = records.filter((item) => item.entityType === 'campaign');
  const projects = records.filter((item) => item.entityType === 'project');
  const libraryTasks = records.filter((item) => item.entityType === 'task');

  // 1 & 2. Application errors & repeated workflow blockers / friction.
  const blockers = input.snapshot.events.filter((item) => item.category === 'blocker' || item.severity === 'exception');
  if (blockers.length >= 2) {
    const sample = blockers.slice(-3);
    raw.push({
      title: 'Streamline blocker recovery & workflow triage',
      scope: 'ux_workflow',
      discoverySource: 'workflow_friction',
      evidenceKind: 'evidence_backed',
      unmetOrAnticipatedNeed: `${blockers.length} blocker/exception events occurred without one-click recovery guidance.`,
      evidence: sample.map((item) => ({ kind: 'workforce_event', ref: item.id, note: item.title, at: item.at })),
      expectedBenefits: ['Reduce time spent diagnosing repeated blockers', 'Improve assignment recovery rate'],
      proposedUxAndFunctionality: 'Add an inline recovery hint and direct retry/re-scope action inside the existing assignment queue rather than a separate screen.',
      architecturalImplications: 'Reuses existing workforce event categories and assignment lifecycle commands; no new schema.',
      estimatedEffort: 'S (1 isolated branch)',
      risks: ['Adding noisy hints when blockers require external credentials'],
      alternatives: ['Document recovery in troubleshooting.md only', 'Route blockers through CoS review manually'],
      acceptanceCriteria: [
        'Repeated blocker surfaces an inline recovery action in the existing Workforce assignment view.',
        'Deterministic UI + unit tests verify blocker recovery without bypassing approval gates.',
      ],
      designGate: {
        whyExistInMcc: 'Workforce already owns assignment lifecycles; inline triage keeps recovery in the control plane.',
        existingFeatureAlternative: 'Users currently read raw event logs and manually pause/re-dispatch.',
        addedComplexity: 'Minimal: one inline action reusing existing lifecycle IPC.',
        simplifiesOrConsolidates: true,
      },
      fingerprintSeed: 'product:inline-blocker-triage',
    });
  }

  // 3. Workforce limitations & recurring workarounds from CapabilityGaps or failed capability checks.
  for (const gap of input.snapshot.gaps.filter((item) => item.requiresDevelopment && !['closed', 'rejected'].includes(item.status))) {
    raw.push({
      title: `Productise gap: ${gap.title}`,
      scope: gap.resolutionKind === 'integration' ? 'integration' : 'feature_module',
      discoverySource: 'workforce_workaround',
      evidenceKind: 'evidence_backed',
      unmetOrAnticipatedNeed: gap.observedNeed,
      evidence: [
        { kind: 'capability_gap', ref: gap.id, note: gap.title },
        ...(gap.evidence ?? []).map((item) => ({ kind: item.kind, ref: item.ref, note: item.note })),
      ],
      expectedBenefits: [gap.expectedBenefit ?? 'Eliminates recurring manual workaround'],
      proposedUxAndFunctionality: gap.proposedSolution ?? `Extend the relevant MCC module to support ${gap.title}.`,
      architecturalImplications: gap.architecturalImpact ?? 'Implement in an isolated git worktree linked to the canonical CapabilityGap.',
      estimatedEffort: gap.estimatedEffort ?? 'M',
      risks: [gap.securityImplications ?? 'Scope creep beyond the reported limitation'],
      alternatives: gap.alternatives ?? ['Keep manual workaround', 'Configuration/documentation change'],
      acceptanceCriteria: gap.acceptanceCriteria?.length
        ? gap.acceptanceCriteria
        : ['Operational evidence confirms the workaround is no longer required.'],
      designGate: {
        whyExistInMcc: `Eliminates a recorded workforce limitation (${gap.id}) directly inside existing workflows.`,
        existingFeatureAlternative: gap.existingWorkaround ?? 'No existing MCC capability matched during gap assessment.',
        addedComplexity: 'Bounded extension under existing CapabilityGap governance.',
        simplifiesOrConsolidates: false,
      },
      linkedGapId: gap.id,
      fingerprintSeed: `product:gap:${gap.id}`,
    });
  }

  // 4 & 5. Strategic objectives & cross-module relationships (e.g. campaigns + projects + workforce tasks).
  const stalled = stalledProjects(projects, libraryTasks);
  const disconnected = workDisconnectedFromPriorities({ tasks: libraryTasks, projects, campaigns });
  if (stalled.length > 0 || disconnected.length > 0) {
    raw.push({
      title: 'Link campaigns, projects, and workforce assignments in one view',
      scope: 'knowledge_visualisation',
      discoverySource: 'module_relationship',
      evidenceKind: 'evidence_backed',
      unmetOrAnticipatedNeed: `${stalled.length} stalled project(s) and ${disconnected.length} unlinked task(s) are split across Campaigns, Projects, and Workforce.`,
      evidence: [
        ...stalled.slice(0, 3).map((item) => ({ kind: 'project', ref: item.path ?? item.id, note: `stalled:${item.title}` })),
        ...disconnected.slice(0, 3).map((item) => ({ kind: 'task', ref: item.path ?? item.id, note: `unlinked:${item.title}` })),
      ],
      expectedBenefits: ['Makes strategic alignment visible without manual cross-checking', 'Reduces orphaned tasks'],
      proposedUxAndFunctionality: 'Surface project/campaign links on existing Workforce Organisational Awareness rows instead of building a separate portfolio app.',
      architecturalImplications: 'Reads existing orgContext goalGraph and EntitySummary links; zero parallel storage.',
      estimatedEffort: 'S',
      risks: ['Dashboard visual noise if too many stale items appear at once'],
      alternatives: ['Use existing Search filters across Projects and Campaigns'],
      acceptanceCriteria: ['Organisational Awareness view links directly to stalled projects and unlinked tasks.'],
      designGate: {
        whyExistInMcc: 'Connects MCC’s existing Campaigns, Projects, and Workforce modules into one personal control loop.',
        existingFeatureAlternative: 'Inspecting Campaigns, Projects, and Workforce separately.',
        addedComplexity: 'Low — reuses orgContext goalGraph inside the existing Awareness tab.',
        simplifiesOrConsolidates: true,
      },
      fingerprintSeed: 'product:cross-module-goal-links',
    });
  }

  // 7. Previously rejected/deferred planning proposals that hint at missing automation/UX.
  const failedRuns = (input.runs ?? []).filter((run) => run.failed > 0 || run.blocked > 0);
  if (failedRuns.length > 0) {
    raw.push({
      title: 'Consolidate failed capability diagnostics',
      scope: 'bug_reliability',
      discoverySource: 'app_error',
      evidenceKind: 'evidence_backed',
      unmetOrAnticipatedNeed: `${failedRuns.length} capability run(s) recorded failed or blocked checks.`,
      evidence: failedRuns.slice(0, 3).map((run) => ({ kind: 'capability_run', ref: run.id, note: `failed=${run.failed},blocked=${run.blocked}` })),
      expectedBenefits: ['Faster diagnosis of failing employee capabilities'],
      proposedUxAndFunctionality: 'Group failing capability checks with their root-cause classification in the existing Test & Autonomy results panel.',
      architecturalImplications: 'Pure view enhancement over existing capability-runs JSON and selfImprovement diagnosis.',
      estimatedEffort: 'S',
      risks: ['Misclassifying transient provider errors as bugs'],
      alternatives: ['Inspect capability-runs JSON files directly'],
      acceptanceCriteria: ['Failing capability checks show a clear diagnosis category and recommended next step.'],
      designGate: {
        whyExistInMcc: 'Keeps Health Check diagnostics actionable inside the existing Test & Autonomy panel.',
        existingFeatureAlternative: 'Manual inspection of raw capability run output.',
        addedComplexity: 'Minimal — reuses existing selfImprovement classifier.',
        simplifiesOrConsolidates: true,
      },
      fingerprintSeed: 'product:capability-diagnostics-consolidation',
    });
  }

  // 6 & 8. External research or anticipated future need from active strategic objectives (marked speculative until confirmed).
  for (const note of input.researchSignals ?? []) {
    raw.push({
      title: `Explore capability: ${note.title}`,
      scope: 'emergent_user_need',
      discoverySource: 'external_research',
      evidenceKind: 'speculative_hypothesis',
      unmetOrAnticipatedNeed: note.detail,
      evidence: [{ kind: 'external_research', ref: note.ref, note: note.title }],
      expectedBenefits: ['Potential leverage if validated against owner workflows'],
      proposedUxAndFunctionality: `Prototype ${note.title} only after the owner confirms it solves an active bottleneck.`,
      architecturalImplications: 'Must prove it does not duplicate existing MCC modules before entering implementation.',
      estimatedEffort: 'M',
      risks: ['Speculative bloat if built without confirmed user demand'],
      alternatives: ['Defer until repeated workflow friction is observed'],
      acceptanceCriteria: ['Owner explicitly confirms need before any code branch is opened.'],
      designGate: {
        whyExistInMcc: 'Candidate capability surfaced from research; requires owner confirmation to avoid bloat.',
        existingFeatureAlternative: 'Current manual or partial MCC workflow.',
        addedComplexity: 'Unverified until CTO feasibility + owner confirmation.',
        simplifiesOrConsolidates: false,
      },
      fingerprintSeed: `product:research:${note.ref}`,
    });
  }

  const activeCampaign = campaigns.find((item) => item.objective?.trim() && item.status === 'active');
  if (activeCampaign && !raw.some((seed) => seed.discoverySource === 'anticipated_goal_need')) {
    raw.push({
      title: `Goal-aligned workflow assist for “${activeCampaign.title}”`,
      scope: 'automation',
      discoverySource: 'anticipated_goal_need',
      evidenceKind: 'speculative_hypothesis',
      unmetOrAnticipatedNeed: `Active objective “${activeCampaign.objective}” may benefit from automating recurring status synthesis.`,
      evidence: [{ kind: 'campaign_objective', ref: activeCampaign.path ?? activeCampaign.id, note: activeCampaign.objective }],
      expectedBenefits: ['Reduces manual status assembly across tasks advancing the objective'],
      proposedUxAndFunctionality: 'Offer a single on-demand summary action inside the existing Campaign/Workforce view.',
      architecturalImplications: 'Reuses orgContext queries + planning review; no background polling.',
      estimatedEffort: 'S',
      risks: ['Inferred need may not match how the owner prefers to review this campaign'],
      alternatives: ['Use existing Organisational review output directly'],
      acceptanceCriteria: ['Owner confirms the automation saves real time before implementation starts.'],
      designGate: {
        whyExistInMcc: 'Supports an active strategic objective with zero extra top-level navigation.',
        existingFeatureAlternative: 'Manual review of campaign deliverables and Workforce tasks.',
        addedComplexity: 'Small additive action only if confirmed.',
        simplifiesOrConsolidates: false,
      },
      fingerprintSeed: `product:anticipated:${activeCampaign.id}`,
    });
  }

  const existing = input.existingProposals ?? [];
  const openSet = new Set(
    existing
      .filter((item) => !['rejected', 'rolled_back', 'outcome_evaluation'].includes(item.stage))
      .map((item) => item.fingerprint),
  );
  const rejectedSet = new Set(
    existing.filter((item) => item.stage === 'rejected').map((item) => item.fingerprint),
  );

  let skippedDuplicates = 0;
  let skippedRejected = 0;
  const seeds: ProductDiscoverySeed[] = [];
  for (const seed of raw) {
    const fp = productFingerprint(seed.fingerprintSeed);
    if (openSet.has(fp)) {
      skippedDuplicates += 1;
      continue;
    }
    if (rejectedSet.has(fp)) {
      skippedRejected += 1;
      continue;
    }
    if (!validateDesignGate(seed.designGate).ok) continue;
    seeds.push(seed);
  }

  return { seeds, skippedDuplicates, skippedRejected };
}
