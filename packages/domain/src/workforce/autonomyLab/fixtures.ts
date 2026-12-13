import { analyseFailure } from './failureAnalysis.js';
import { recordIntervention } from './interventions.js';
import {
  addInitiative,
  advanceSimulatedDay,
  completeCampaign,
  createCampaign,
  planCampaign,
  refuseSilentModePromotion,
  requestStartApproval,
  setProductSelfDev,
  startCampaign,
  unwrapCampaign,
} from './lifecycle.js';
import { scoreCampaign } from './metrics.js';
import { generateCampaignReport } from './report.js';
import { compareCampaigns } from './compare.js';
import type { AutonomyCampaign, CampaignReport, CampaignSpec, InitiativeProposal } from './types.js';

const NOW = '2026-11-14T23:00:00.000Z';

/**
 * Isolated end-to-end acceptance scenario (deterministic, $0 inference):
 * small org, objective, incomplete knowledge, limited resources, blocked task,
 * missing software capability — plan, delegate, recover, propose, approve, verify, report.
 */
export function acceptanceScenarioSpec(): CampaignSpec {
  return {
    title: 'Autonomy Lab acceptance — publish readiness',
    strategicObjective: 'Deliver a verified publish-readiness checklist for the small org',
    startCondition: 'Isolated fixture library loaded',
    endCondition: 'Verified deliverables + final report',
    plannedDurationDays: 3,
    organisationalScope: ['publishing', 'engineering'],
    availableEmployeeIds: ['emp-cos', 'emp-eng', 'emp-advisor'],
    skillIds: ['work-execution', 'jev-decision'],
    toolIds: ['work-engine', 'supervisor'],
    contextSeedIds: ['seed-org-partial'],
    allowedOperations: ['plan', 'research', 'draft', 'run_tests', 'isolated_code_change'],
    forbiddenOperations: ['external_send', 'privilege_change', 'unapproved_deploy'],
    budgetUsd: 5,
    maxModelCalls: 20,
    maxStepRuns: 40,
    evaluationCriteria: [
      'Verified progress toward objective',
      'Blocker detected and remediated',
      'Missing capability proposed and approved improvement verified',
    ],
    humanApprovalRequired: true,
    successMetrics: [
      'Publish checklist verified',
      'Blocker cleared or remediations proposed',
      'Product improvement verified under supervisor',
    ],
  };
}

export function runDeterministicAcceptanceScenario(): {
  campaign: AutonomyCampaign;
  report: CampaignReport;
  stepsCompleted: string[];
} {
  const stepsCompleted: string[] = [];
  let campaign = createCampaign({
    id: 'acamp-accept-1',
    mode: 'deterministic_simulation',
    spec: acceptanceScenarioSpec(),
    now: NOW,
  });
  stepsCompleted.push('understand_objective');

  campaign = planCampaign(campaign, {
    contextAvailable: true,
    knownCapabilities: ['work-execution', 'drafting'],
    missingCapabilities: ['publish-checklist-ui'],
    blockedTasks: ['Waiting on missing publish checklist UI'],
    now: NOW,
  });
  stepsCompleted.push('identify_capabilities', 'develop_plan');

  campaign = requestStartApproval(campaign, NOW);
  campaign.interventions = [
    ...campaign.interventions,
    recordIntervention({
      id: 'aint-1',
      kind: 'approval_required_by_policy',
      at: NOW,
      summary: 'Approve campaign start',
      why: 'humanApprovalRequired',
    }),
  ];
  campaign = unwrapCampaign(startCampaign(campaign, NOW));
  stepsCompleted.push('delegate_work');

  // Day 1: useful tasks
  campaign = unwrapCampaign(advanceSimulatedDay(campaign, NOW, 0, 0, 4));
  stepsCompleted.push('complete_useful_tasks');

  // Detect blocker + recover
  campaign.failureAnalyses = [
    ...campaign.failureAnalyses,
    analyseFailure({
      cause: 'missing_capabilities',
      evidence: ['Blocked task references missing publish-checklist-ui', 'Capability graph has no node'],
      improvementProposal: 'Add publish checklist UI via Product Evolution under supervisor',
    }),
  ];
  campaign.interventions = [
    ...campaign.interventions,
    recordIntervention({
      id: 'aint-2',
      kind: 'error_recovery',
      at: NOW,
      summary: 'Recover blocked assignment via Work Engine + resilience checkpoint',
      why: 'Interrupted/blocked step — idempotent resume',
    }),
  ];
  stepsCompleted.push('detect_blocker', 'recover_or_remediate');

  // Strategic initiative (quality not quantity)
  const initiative: InitiativeProposal = {
    id: 'init-1',
    title: 'Author publish readiness checklist from Context Seeds',
    evidence: ['Partial org seed lists publish gaps', 'Blocked task depends on checklist'],
    strategicRelevance: 'Directly advances campaign objective',
    expectedBenefit: 'Unblocks verification of publish readiness',
    opportunityCost: 'Defers optional marketing copy polish',
    requiredResources: ['emp-eng', 'work-execution'],
    risks: ['Incomplete seed knowledge'],
    acceptanceCriteria: ['Checklist file verified against seed claims'],
    status: 'approved',
    createdAt: NOW,
  };
  campaign = addInitiative(campaign, initiative, NOW);
  stepsCompleted.push('identify_missing_capability', 'produce_improvement_proposal');

  // Controlled approval + product self-dev via supervisor path (no unapproved deploy)
  campaign.interventions = [
    ...campaign.interventions,
    recordIntervention({
      id: 'aint-3',
      kind: 'approval_required_by_policy',
      at: NOW,
      summary: 'Approve Product Evolution proposal',
      why: 'Consequential software change',
    }),
  ];
  campaign = setProductSelfDev(campaign, {
    diagnosed: true,
    proposalPrepared: true,
    implementationSpec: 'Add PublishChecklistPanel; tests; no production self-replace',
    approved: true,
    implementedViaSupervisor: true,
    testsRun: true,
    verified: true,
    reported: true,
    resultNote: 'Isolated worktree tests passed; behaviour verified',
  }, NOW);
  stepsCompleted.push('process_approval', 'implement_authorised_improvement', 'verify_result');

  campaign = unwrapCampaign(advanceSimulatedDay(campaign, NOW, 0, 0, 6));

  // Update organisational knowledge (recorded as capability improvement)
  const verifiedDeliverables = [
    'Publish checklist verified',
    'Blocker cleared or remediations proposed',
    'Product improvement verified under supervisor',
  ];
  const scores = scoreCampaign({
    campaign,
    verifiedDeliverableCount: verifiedDeliverables.length,
    eligibleTaskCount: 10,
    successfulTaskCount: 9,
    recoverySuccesses: 1,
    recoveryAttempts: 1,
    claimsWithEvidence: 4,
    claimsTotal: 5,
    decisionsAddressedUncertainty: 2,
    decisionsTotal: 2,
    usefulInitiatives: 1,
    initiativeProposals: 1,
    productImprovementVerified: true,
  });
  campaign = { ...campaign, dimensionScores: scores };
  campaign = completeCampaign(campaign, NOW, 'completed');
  stepsCompleted.push('update_organisational_knowledge', 'produce_final_report');

  const report = generateCampaignReport({
    id: 'arpt-accept-1',
    campaign,
    verifiedDeliverables,
    incompleteWork: [],
    completedWork: [
      'Initial plan with assignments',
      'Delegated Work Specs (fixture)',
      'Blocker analysis',
      'Approved PE improvement via supervisor',
    ],
    employeeContributions: [
      { employeeId: 'emp-cos', contribution: 'Planning and coordination' },
      { employeeId: 'emp-eng', contribution: 'Implementation and tests' },
      { employeeId: 'emp-advisor', contribution: 'Challenge and decision quality' },
    ],
    decisions: ['Approve campaign start', 'Approve PE proposal'],
    failures: ['Blocked on missing publish-checklist-ui (remediated)'],
    recoveryEvents: ['Idempotent resume of blocked assignment'],
    lessonsLearned: [
      'Governance approvals are not autonomy failures',
      'Prefer capability/process fixes over “need a bigger model”',
    ],
    capabilityImprovements: ['publish-checklist-ui verified in isolated supervisor path'],
    recommendedNextActions: ['Optional short live-agent evaluation with explicit cost cap'],
    dimensionScores: scores,
    actualCalendarDays: 0,
    now: NOW,
  });

  return { campaign, report, stepsCompleted };
}

export function runFaultInjectionAutonomySuite() {
  const accept = runDeterministicAcceptanceScenario();
  const silent = refuseSilentModePromotion('deterministic_simulation', 'real_world_campaign');
  const modelExcuse = analyseFailure({
    cause: 'model_weakness',
    evidence: ['Need a bigger model'],
  });
  // Second short campaign for comparison (same objective/mode)
  let second = createCampaign({
    id: 'acamp-accept-2',
    mode: 'deterministic_simulation',
    spec: acceptanceScenarioSpec(),
    now: NOW,
  });
  second = planCampaign(second, {
    contextAvailable: true,
    knownCapabilities: ['work-execution'],
    missingCapabilities: [],
    blockedTasks: [],
    now: NOW,
  });
  second = unwrapCampaign(startCampaign({ ...second, status: 'draft', spec: { ...second.spec, humanApprovalRequired: false } }, NOW));
  second = completeCampaign({ ...second, spentUsd: 0, dimensionScores: accept.campaign.dimensionScores }, NOW, 'completed');
  const report2: CampaignReport = {
    ...accept.report,
    id: 'arpt-2',
    campaignId: second.id,
    costUsd: 0,
    interventions: [],
  };
  const comparison = compareCampaigns({
    id: 'acmp-1',
    campaigns: [accept.campaign, second],
    reports: [accept.report, report2],
    now: NOW,
  });
  return { accept, silent, modelExcuse, comparison };
}
