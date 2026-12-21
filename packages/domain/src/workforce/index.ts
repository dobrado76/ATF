export {
  TOOL_LOOP_CAPABILITIES,
  assigneeDefaultsToToolLoop,
  canHandleSoftwareWork,
  deriveWorkKindFromRequest,
  findActiveChiefOfStaff,
  findActiveComputerUseOperator,
  findActiveScriptedTester,
  findActiveSoftwareEngineer,
  findActiveTestDeskAuthor,
  resolveAssignmentRouting,
  resolveDispatchExecutionPath,
  verifyInstructionAntiLoss,
  workKindFromCapabilities,
} from './assignmentRouting.js';
export type { AntiLossViolation, DispatchExecutionPath, RoutingDecision } from './assignmentRouting.js';
export { requestsDesktopExecutable, testAuthoringSubject } from './testAuthoring.js';
export {
  canClaimOwnerReviewPresence,
  departmentalApproveAllowed,
  hasVisibleArtifactRef,
  isDepartmentalOwnerReview,
  isEngineeringOwnerReview,
  isExcludedFromOwnerReview,
  isGeneratedMediaArtifactRef,
  listOwnerReviewTaskIds,
  listOwnerReviewTasks,
  ownerReviewKind,
  ownerReviewPresenceNote,
  visibleArtifactRefs,
} from './ownerReview.js';
export type {
  OwnerReviewAssignment,
  OwnerReviewContext,
  OwnerReviewEvidence,
  OwnerReviewExclusion,
  OwnerReviewKind,
  OwnerReviewListItem,
  OwnerReviewTask,
} from './ownerReview.js';
export {
  QA_BYPASS_REF,
  QA_ENGINEER_TEMPLATE_KEY,
  QA_EVIDENCE_KIND,
  buildQaVerificationPrompt,
  detectUiSurfaces,
  findActiveQaEngineer,
  formatQaRevisionFeedback,
  getQaEvidenceStatus,
  makeQaBypassEvidence,
  makeQaPassEvidence,
  parseQaVerdict,
  stripQaEvidence,
} from './qaGate.js';
export type {
  QaCandidateEmployee,
  QaCandidatePosition,
  QaConfidence,
  QaEvidenceItem,
  QaEvidenceStatus,
  QaPromptInput,
  QaSurfaceReport,
  QaVerdict,
  QaVerifiability,
} from './qaGate.js';
export {
  APPROVE_ENGINEERING_QA,
  APPROVE_ENGINEERING_QA_LABEL,
  DEFAULT_APPROVAL_THRESHOLDS,
  DEFAULT_LARGE_DIFF_MAX_FILES,
  DEFAULT_LARGE_DIFF_MAX_LINES,
  DEFAULT_MAX_QA_ROUNDS,
  QA_LOOP_EVIDENCE_KIND,
  REQUIRE_OWNER_APPROVAL_FLAG,
  classifyEngineeringApprovalTier,
  formatOwnerEscalationNote,
  hasRequireOwnerApprovalFlag,
  decideQaGateOutcome,
  getQaLoopStatus,
  hasQaApprovalAuthority,
  inSameDepartment,
  isQaEvidenceKind,
  makeQaLoopEvidence,
  qaAutoMergedTasks,
  qaLoopLabel,
  selectQaEngineer,
  stripQaLoopEvidence,
  withQaLoopEvidence,
} from './qaAutoApproval.js';
export type {
  ApprovalTierInput,
  ApprovalTierResult,
  ApprovalTierThresholds,
  EngineeringApprovalTier,
  QaApproverEmployee,
  QaApproverSnapshot,
  QaApproverUnit,
  QaGateDecision,
  QaLoopState,
  QaLoopStatus,
  QaLoopTone,
  QaSelection,
  QaVerificationAssessment,
} from './qaAutoApproval.js';
export {
  runToolLoop,
  WIKI_LOOP_SYSTEM,
  JEV_LOOP_SYSTEM,
  JEV_DECIDE_TOOL,
  CONTEXT_SEED_TOOL_NAMES,
  CONTEXT_SEED_LOOP_SYSTEM,
  executeContextSeedTool,
} from './assignmentLoop.js';
export type { Completer, LoopEvent, ContextSeedView } from './assignmentLoop.js';
export {
  JEV_DEFAULT_BASE_URL,
  JEV_DEFAULT_MODEL,
  JEV_ENDPOINT_PATH,
  buildJevHttpBody,
  evaluateJevDecisionFit,
  hashJevState,
  parseJevHttpResponse,
  redactJevState,
  summariseJevAnswers,
  validateJevQuestions,
} from './jevDecision.js';
export type {
  JevAnswer,
  JevDecideFailure,
  JevDecideRequest,
  JevDecideSuccess,
  JevDecisionFit,
  JevQuestion,
  JevQuestionType,
  PrivacySafeJevTrace,
} from './jevDecision.js';
export {
  ADVISOR_TEMPLATE_KEY,
  JEV_SKILL_ID,
  ensureAdvisorPositionSkillAssignment,
  ensureJevSkillPresent,
  installAdvisorRoleDocument,
  installJevDecisionSkill,
} from './jevInstall.js';
export {
  createDecisionRecord,
  decisionRoot,
  listDecisionRecords,
  readDecisionRecord,
  writeDecisionRecord,
} from './decisionRecords.js';
export type { DecisionRecord } from './decisionRecords.js';
export {
  createClawHubCatalogProvider,
  createCuratedCatalogProvider,
  createGithubCatalogProvider,
  createSkillsMpCatalogProvider,
  defaultSkillCatalogProviders,
  fetchTopSkillCatalog,
  isTopCatalogCacheFresh,
  mergeCatalogHits,
  positionSkillSearchQueries,
  searchSkillCatalogs,
  TOP_CATALOG_SKILLSMP_SEEDS,
  TOP_CATALOG_TTL_MS,
} from './skillCatalog.js';
export type {
  CatalogSearchInput,
  CatalogSearchResult,
  CatalogSkillHit,
  SkillCatalogProvider,
  SkillCatalogSourceId,
} from './skillCatalog.js';
export { installCatalogSkill } from './skillCatalogInstall.js';
export { classifyCapabilityBlock, blockAssignment, consultBeforeAction, resumeAssignment } from './capabilityUse.js';
export type { CapabilityBlock } from './capabilityUse.js';
export { selectCompletionAdapter } from './providerSelection.js';
export type { AdapterSelection } from './providerSelection.js';
export { installCuratorSkills } from './curatorSkills.js';
export {
  createSkillVersion,
  exposeSkill,
  materializeSkillOperations,
  readSkillAssignments,
  readSkillExclusions,
  readSkillRecord,
  resolveSkills,
  retireSkill,
  skillExposureRecord,
  skillInboxRoot,
  skillRoot,
  writeSkillAssignmentsFile,
} from './skills.js';
export { workbenchForEmployee } from './workbench.js';
export { lastSessionActivityLine } from './sessionLine.js';
export type { ResolvedSkill, SkillAssignment, SkillExclusion, SkillOrigin, SkillRecord } from './skills.js';
export {
  discoverSkillGithubUrl,
  discoverSkillPackages,
  ensureSkillFolders,
  importSkillFolder,
  importSkillGithubUrl,
  importSkillInbox,
  importSkillZip,
  installSkillCandidate,
  listSkills,
  loadEffectiveSkills,
  parseGithubSkillUrl,
  parseSkillMarkdown,
  removeSkillAssignment,
  resolveEffectiveSkills,
  saveSkillMarkdown,
  setSkillAssignment,
  setSkillExclusion,
} from './skillsBank.js';
export type { GithubSkillSource, ParsedSkillMarkdown, SkillBankEntry, SkillPackageCandidate } from './skillsBank.js';
export {
  assessSkillCompatibility,
  capabilitiesForProvider,
  createSkillRuntimeAdapter,
  summariseBankCompatibility,
} from './skillRuntime.js';
export type {
  CompatibilityFinding,
  CompatibilityResult,
  CompatibilityStatus,
  RuntimeCapabilities,
  RuntimeCapability,
  SkillRuntimeAdapter,
} from './skillRuntime.js';
export { POSITION_TEMPLATES } from './templates.js';
export type { PositionTemplate } from './templates.js';
export {
  MANAGE_ORGANIZATION,
  ORGANIZATION_SCHEMA_ID,
  ORGANIZATION_SCHEMA_VERSION,
  ORGANIZATION_STRUCTURE_ACTIONS,
  applyOrganizationDocument,
  parseOrganizationBlocks,
  parseOrganizationDocument,
  toOrganizationDocument,
} from './organizationDocument.js';
export type {
  OrganizationDocument,
  OrganizationEmployeeDoc,
  OrganizationIdFactory,
  OrganizationPositionDoc,
  OrganizationUnitDoc,
} from './organizationDocument.js';
export {
  MCC_CAPABILITIES,
  capabilitiesFromInventory,
  applyAssessment,
  approveDeployment,
  assessGap,
  closeGap,
  correlationKey,
  ingestGap,
  installCandidate,
  isolatedWorkspace,
  recordImplementation,
  recordQa,
  recordRollback,
  reviewGap,
  stageRelease,
  startImplementation,
  verifyOutcome,
} from './improvement.js';
export {
  deliverDueFollowUps,
  dueFollowUpsAtTurnEnd,
  editIntent,
  employeeIsExecuting,
  pendingIntentsForQueue,
  reorderIntent,
  submitIntent,
  withdrawIntent,
} from './intents.js';
export type { AgentIntent, IntentKind, IntentState } from './intents.js';
export { employeeLabel, formerEmployeeLabel } from './labels.js';
export {
  APPROVED_ROLE_CODENAMES,
  TEMPLATE_ROLE_CODENAMES,
  nextSuggestedHireName,
  suggestedRoleCodename,
} from './roleCodenames.js';
export type { ApprovedRoleCodename } from './roleCodenames.js';
export {
  assertEmployeeRemovable,
  openAssignmentsForEmployee,
  removeEmployeeFromSnapshot,
} from './removeEmployee.js';
export type { EmployeeRemovalBlockers } from './removeEmployee.js';
export {
  assignmentQueueBand,
  clampOrderedTaskIdsToBands,
} from './assignmentQueueBands.js';
export type { AssignmentQueueBand } from './assignmentQueueBands.js';
export {
  executingAssignmentIds,
  reorderAssignments,
  sortEngineerQueueByOrder,
} from './reorderAssignments.js';
export type {
  EngineerQueueSortableJob,
  ReorderAssignmentsInput,
  ReorderAssignmentsResult,
} from './reorderAssignments.js';
export { classifyRepoChange, handleSupervisorRequest, restartAfterApproval, restartDecision } from './lifecycle.js';
export type { ChangeEffect, RuntimeMode, SupervisorMode, SupervisorRequestResult } from './lifecycle.js';
export { parseChiefActionBlocks } from './chiefActions.js';
export type { ChiefAction, ParsedChiefAction } from './chiefActions.js';
export { mapCursorAcpUpdate, mapCursorCliLine, mapCursorSdkMessage, partialAssistantAction } from './cursorActivity.js';
export type { ActivitySource, NormalizedActivity } from './cursorActivity.js';
export type {
  Approver,
  Capability,
  CapabilityGap,
  GapStatus,
  ResolutionKind,
} from './improvement.js';
export {
  DEFAULT_PRESENCE_STALL_THRESHOLD_MS,
  HIGH_IMPACT,
  addIndependentReview,
  applyProposal,
  assembleContext,
  authorize,
  compactTechnicalEvents,
  completionAllowed,
  criticalPath,
  dependencyCycle,
  deriveBoardStatus,
  derivePresence,
  draftStaffingProposal,
  editProposal,
  emptySnapshot,
  evaluateDispatch,
  explain,
  findBlockingJobInSnapshot,
  isApprovingHuman,
  CLOSED_ASSIGNMENT_LIFECYCLES,
  CLOSED_TASK_STATUSES,
  isOpenAssignmentForEmployee,
  maxOpenAssignmentQueueOrder,
  nextAssignmentQueueOrder,
  objectiveHash,
  positionFromTemplate,
  preferExistingEmployee,
  proposeDelegation,
  reportCycle,
  reportsUpTo,
  reserveBudget,
  routeProvider,
  templateByKey,
  transitionProposal,
  compareOrgUnits,
  reorderOrgUnit,
  siblingsOfUnit,
  sortOrgUnitSiblingsByTitle,
  unitCycle,
  workforceBackgroundTick,
} from './engine.js';
export type {
  ActorKind,
  AssignmentLifecycle,
  AssignmentTeam,
  BillingKind,
  BudgetPolicy,
  DerivePresenceOptions,
  DerivedPresence,
  WorkKindMutexBlocker,
  Employee,
  EmployeeStatus,
  EvidenceItem,
  ExecutionUsage,
  OrgUnit,
  PlanStage,
  Position,
  Presence,
  ProposalOp,
  ProposalState,
  ProviderRoute,
  TaskAssignment,
  TeamMember,
  WorkKind,
  WorkforceEvent,
  WorkforceExecution,
  WorkforcePlan,
  WorkforceProposal,
  WorkforceSnapshot,
  WorkforceTask,
} from './engine.js';
export {
  CAPABILITY_FIXTURES,
} from './capability/fixtures.js';
export {
  CAPABILITY_TASKS,
  capabilityTask,
} from './capability/catalog.js';
export {
  contractForTemplate,
  defaultCapabilityContracts,
} from './capability/contracts.js';
export {
  decideCapabilityMode,
  summariseRunCounts,
} from './capability/modeGate.js';
export {
  outcomeFromValidations,
  validateAssertion,
  validateTaskOutput,
} from './capability/validators.js';
export {
  runSimulatedCheck,
  runSimulatedEmployee,
} from './capability/simulatedRunner.js';
export type {
  CapabilityAssertion,
  CapabilityBudget,
  CapabilityCheck,
  CapabilityCheckResult,
  CapabilityContract,
  CapabilityMode,
  CapabilityOutcome,
  CapabilityRunSummary,
  CapabilityTask,
  CapabilityValidationResult,
} from './capability/types.js';
export { makeClaim, findTextConflicts, attachConflicts, resetClaimSeqForTests } from './orgContext/claims.js';
export { readOrgBrief, ORG_BRIEF_RELATIVE } from './orgContext/orgBrief.js';
export {
  isOpenWorkStatus,
  strategicObjectives,
  tasksAdvancingObjective,
  objectivesWithoutActiveWork,
  stalledProjects,
  threatenedDeadlines,
  workDisconnectedFromPriorities,
} from './orgContext/queries.js';
export { buildOrgContextSnapshot } from './orgContext/buildOrgContextSnapshot.js';
export type { BuildOrgContextInput } from './orgContext/buildOrgContextSnapshot.js';
export { gradeAwareness } from './orgContext/awarenessEval.js';
export type { AwarenessQuestionId, AwarenessGrade } from './orgContext/awarenessEval.js';
export type {
  ClaimKind,
  OrgClaim,
  OrgContextSection,
  GoalNode,
  OrgContextSnapshot,
  LibraryWorkRecord,
  OrgDecisionRef,
} from './orgContext/types.js';
export {
  planningFingerprint,
  qualityGate,
  isDuplicateFingerprint,
  matchesPriorRejection,
} from './planning/qualityGate.js';
export {
  transitionPlanningProposal,
  attachAdvisorChallenge,
} from './planning/lifecycle.js';
export { identifyPlanningCandidates } from './planning/identifyCandidates.js';
export {
  candidateToProposal,
  runOrganisationalReview,
  prioritiseProposals,
  planningJevFit,
  advisorChallengeProposal,
} from './planning/review.js';
export {
  materializeApprovedProposal,
  markPlanningFromTask,
} from './planning/materialize.js';
export {
  planningProposalsRoot,
  writePlanningProposal,
  readPlanningProposal,
  listPlanningProposals,
  writePlanningReview,
  listPlanningReviews,
  readPlanningSchedule,
  writePlanningSchedule,
} from './planning/records.js';
export type {
  PlanningProposalType,
  PlanningProposalState,
  PlanningPriority,
  PlanningUrgency,
  PlanningReviewMode,
  PlanningEvidence,
  PlanningAuditEvent,
  PlanningProposal,
  PlanningCandidate,
  PlanningReview,
  PlanningScheduleConfig,
} from './planning/types.js';
export {
  collectImprovementObservations,
  observeCapabilityRuns,
  observeAssignmentOutcomes,
  observePlanningHistory,
  observeE2eHistory,
} from './selfImprovement/observe.js';
export type { E2eHistoryLike } from './selfImprovement/observe.js';
export { diagnoseObservations, recommendationAllowed } from './selfImprovement/diagnose.js';
export {
  baselinesFromObservations,
  fingerprintBaselines,
  baselinesUntampered,
  compareMetrics,
} from './selfImprovement/baselines.js';
export {
  createImprovementCycle,
  transitionImprovementCycle,
  boundsExceeded,
  attachImprovementAdvisorNote,
  detectTestGaming,
  riskRequiresAdvisor,
} from './selfImprovement/cycle.js';
export { runImprovementReview } from './selfImprovement/review.js';
export { evaluateImprovementCycle, rollbackImprovementCycle } from './selfImprovement/outcome.js';
export {
  improvementCyclesRoot,
  writeImprovementCycle,
  readImprovementCycle,
  listImprovementCycles,
} from './selfImprovement/records.js';
export { buildE2eImprovementCandidates } from './selfImprovement/e2eCandidates.js';
export type { E2eImprovementCandidate } from './selfImprovement/e2eCandidates.js';
export { DEFAULT_CYCLE_BOUNDS } from './selfImprovement/types.js';
export type {
  DiagnosisCategory,
  ImprovementProposalKind,
  ImprovementRisk,
  ImprovementCycleState,
  ImprovementEvidence,
  BaselineMetric,
  CycleBounds,
  ImprovementObservation,
  ImprovementDiagnosis,
  ImprovementCycle,
} from './selfImprovement/types.js';
export {
  AUTONOMY_LEVEL_LABELS,
  autonomyPoliciesPath,
  readAutonomyPolicies,
  writeAutonomyPolicies,
  effectiveAutonomyLevel,
  setAutonomyPolicy,
  enforceAutonomyPolicy,
} from './dashboard/autonomy.js';
export { TEST_PRESETS } from './dashboard/presets.js';
export { buildDashboardSummary } from './dashboard/summary.js';
export type {
  AutonomyLevel,
  AutonomyAction,
  AutonomyPolicyEntry,
  AutonomyPolicyStore,
  TestPresetId,
  TestPreset,
  EmployeeReadinessRow,
  DashboardSummary,
} from './dashboard/types.js';
export {
  productFingerprint,
  validateDesignGate,
  discoverProductOpportunities,
} from './productEvolution/discover.js';
export {
  createProductProposal,
  coordinateProductProposal,
  assessTechnicalFeasibility,
  planProductImplementation,
  advisorEvaluateProductProposal,
  recordCuratorDecisionRef,
  transitionProductProposal,
  evaluateProductOutcome,
} from './productEvolution/lifecycle.js';
export {
  productEvolutionRoot,
  writeProductProposal,
  readProductProposal,
  listProductProposals,
} from './productEvolution/records.js';
export type {
  ProductEvolutionScope,
  ProductDiscoverySource,
  ProductEvidenceKind,
  ProductEvolutionStage,
  ProductEvidenceRef,
  ProductDesignGate,
  ProductRoleAssessments,
  ProductOutcomeMetrics,
  ProductAuditEntry,
  ProductProposal,
  ProductDiscoverySeed,
} from './productEvolution/types.js';
export * from './modelIntelligence/index.js';
export * from './computerUse.js';
export * from './workEngine/index.js';
export * from './attention/index.js';
export * from './capabilityGraph/index.js';
export * from './assumptions/index.js';
export * from './preferences/index.js';
export * from './organisationalLearning/index.js';
export * from './capabilityPackages/index.js';
export * from './strategicScenarios/index.js';
export * from './intelligenceSpine/index.js';
export * from './constitution/index.js';
export * from './organisationalMetacognition/index.js';
export * from './researchInnovation/index.js';
export * from '../creativeProduction/index.js';
export * from '../screenshots/index.js';
export * from '../mediaManager/index.js';
export * from './resourceEconomics/index.js';


export * from './strategicOpportunities/index.js';
export * from './institutionalEvolution/index.js';
export * from './humanAttention/index.js';
export * from './causalExperimentation/index.js';
export * from './externalWorldAwareness/index.js';
export * from './institutionalResilience/index.js';
export * from './autonomyLab/index.js';
export * from './benchmarkSuite/index.js';
export * from './competencyReadiness/index.js';
export * from './workLog.js';
export * from './workLogMilestones.js';
export * from './workLogMilestonesStore.js';
export * from './statusBubbleAggregation.js';
export * from './systemBubblePresentation.js';
export { confirmInvestigationCause, confirmRepairReady, noteRepairJobFailed, type FailureCause } from './failureLoop.js';
export { ensureWorkforceDepartments } from './testDesk.js';
export { markRepairJob, noteRepairMerged, prepareRepairDispatch, repairMergeGate } from './repairDispatch.js';
export * from './amendAssignment.js';
export * from './taskBriefEdit.js';
export * from './ctoAssignmentBlocks.js';
