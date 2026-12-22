import type { LibraryProfile } from '@mmg/domain/libraryProfile';
import type { JarvisVoiceSettings } from '@mmg/domain/jarvis/voice';
import type {
  WebAccessConfig,
  WebAccessPreferredProvider,
  WebAccessSettings,
  WebSearchResponse,
} from '@mmg/domain/webAccess';
import type {
  ManualMilestoneCategory,
  ManualMilestoneRecord,
  WorkLogFilters,
  WorkLogQueryResult,
} from '@mmg/domain/workforce/workLog';

export const IPC = {
  libraryOpen: 'mmg:library:open',
  libraryStatus: 'mmg:library:status',
  libraryValidate: 'mmg:library:validate',
  libraryRebuildIndex: 'mmg:library:rebuildIndex',
  libraryListAvailable: 'mmg:library:listAvailable',
  libraryPickHome: 'mmg:library:pickHome',
  libraryCreate: 'mmg:library:create',
  libraryRename: 'mmg:library:rename',
  libraryDelete: 'mmg:library:delete',
  libraryRelocate: 'mmg:library:relocate',
  librarySelect: 'mmg:library:select',
  libraryProfileGet: 'mmg:libraryProfile:get',
  libraryProfileSave: 'mmg:libraryProfile:save',
  libraryProfileImportImage: 'mmg:libraryProfile:importImage',
  demoCatalogue: 'mmg:demo:catalogue',
  demoHome: 'mmg:demo:home',
  demoInstall: 'mmg:demo:install',
  demoReset: 'mmg:demo:reset',
  demoRemove: 'mmg:demo:remove',
  demoValidate: 'mmg:demo:validate',
  demoScenariosList: 'mmg:demo:scenariosList',
  demoScenarioStart: 'mmg:demo:scenarioStart',
  demoScenarioVerify: 'mmg:demo:scenarioVerify',
  demoSettingsSet: 'mmg:demo:settingsSet',
  libraryAccessStatus: 'mmg:libraryAccess:status',
  libraryAccessPair: 'mmg:libraryAccess:pair',
  libraryAccessUnpair: 'mmg:libraryAccess:unpair',
  libraryAccessRefresh: 'mmg:libraryAccess:refresh',
  libraryAccessConfigureServer: 'mmg:libraryAccess:configureServer',
  libraryAccessRevealToken: 'mmg:libraryAccess:revealToken',
  libraryAccessDetectTailscale: 'mmg:libraryAccess:detectTailscale',
  libraryAccessFirewallRule: 'mmg:libraryAccess:firewallRule',
  entitiesQuery: 'mmg:entities:query',
  entitiesGet: 'mmg:entities:get',
  entitiesReadMarkdown: 'mmg:entities:readMarkdown',
  entitiesWriteMarkdown: 'mmg:entities:writeMarkdown',
  entitiesSave: 'mmg:entities:save',
  entitiesCreate: 'mmg:entities:create',
  entitiesRemove: 'mmg:entities:remove',
  marketingReviewPromotion: 'mmg:marketing:reviewPromotion',
  marketingBufferStatus: 'mmg:marketing:bufferStatus',
  marketingBufferConnect: 'mmg:marketing:bufferConnect',
  marketingBufferDisconnect: 'mmg:marketing:bufferDisconnect',
  marketingBufferRefreshDestinations: 'mmg:marketing:bufferRefreshDestinations',
  marketingBufferMapDestination: 'mmg:marketing:bufferMapDestination',
  marketingBufferUnmapDestination: 'mmg:marketing:bufferUnmapDestination',
  marketingPublishingRoutesList: 'mmg:marketing:publishingRoutesList',
  marketingPublishingRoutesSave: 'mmg:marketing:publishingRoutesSave',
  marketingPublishingRoutesRemove: 'mmg:marketing:publishingRoutesRemove',
  marketingPublishingAccountsList: 'mmg:marketing:publishingAccountsList',
  marketingPublishingAccountsConnect: 'mmg:marketing:publishingAccountsConnect',
  marketingPublishingAccountsDisconnect: 'mmg:marketing:publishingAccountsDisconnect',
  marketingTransportCheck: 'mmg:marketing:transportCheck',
  marketingTransportExecute: 'mmg:marketing:transportExecute',
  marketingTransportReconcile: 'mmg:marketing:transportReconcile',
  marketingTransportReconcileCampaign: 'mmg:marketing:transportReconcileCampaign',
  marketingTransportHistory: 'mmg:marketing:transportHistory',
  marketingTransportResolveCandidate: 'mmg:marketing:transportResolveCandidate',
  marketingMetricsSyncPromotion: 'mmg:marketing:metricsSyncPromotion',
  marketingMetricsSyncCampaign: 'mmg:marketing:metricsSyncCampaign',
  marketingMetricsCampaignSummary: 'mmg:marketing:metricsCampaignSummary',
  marketingInsightsCampaignSummary: 'mmg:marketing:insightsCampaignSummary',
  marketingMetricsSchedulerStatus: 'mmg:marketing:metricsSchedulerStatus',
  marketingMetricsSchedulerConfigure: 'mmg:marketing:metricsSchedulerConfigure',
  marketingMetricsSchedulerRunNow: 'mmg:marketing:metricsSchedulerRunNow',
  marketingImportWebObservations: 'mmg:marketing:importWebObservations',
  marketingDistributionPreview: 'mmg:marketing:distributionPreview',
  marketingDistributionApply: 'mmg:marketing:distributionApply',
  marketingDistributionReview: 'mmg:marketing:distributionReview',
  marketingDistributionExceptions: 'mmg:marketing:distributionExceptions',
  marketingProviderReadiness: 'mmg:marketing:providerReadiness',
  marketingAutomationMeasures: 'mmg:marketing:automationMeasures',
  marketingAutomationBaseline: 'mmg:marketing:automationBaseline',
  marketingBufferQueue: 'mmg:marketing:bufferQueue',
  marketingMailingListRead: 'mmg:marketing:mailingListRead',
  marketingValidatePublishingAccount: 'mmg:marketing:validatePublishingAccount',
  workforceSnapshot: 'mmg:workforce:snapshot',
  workforceWorkLog: 'mmg:workforce:work-log',
  workforceAddMilestone: 'mmg:workforce:add-milestone',
  workforceCommand: 'mmg:workforce:command',
  workforceSaveCredential: 'mmg:workforce:saveCredential',
  workforceCapabilityPreview: 'mmg:workforce:capability:preview',
  workforceCapabilityRunSimulated: 'mmg:workforce:capability:runSimulated',
  workforceCapabilityListRuns: 'mmg:workforce:capability:listRuns',
  workforceCapabilityGetRun: 'mmg:workforce:capability:getRun',
  workforcePlanningList: 'mmg:workforce:planning:list',
  workforcePlanningRunReview: 'mmg:workforce:planning:runReview',
  workforcePlanningTransition: 'mmg:workforce:planning:transition',
  workforcePlanningApprove: 'mmg:workforce:planning:approve',
  workforcePlanningAdvisorChallenge: 'mmg:workforce:planning:advisorChallenge',
  workforcePlanningSetSchedule: 'mmg:workforce:planning:setSchedule',
  workforceImprovementList: 'mmg:workforce:improvement:list',
  workforceImprovementRunReview: 'mmg:workforce:improvement:runReview',
  workforceImprovementTransition: 'mmg:workforce:improvement:transition',
  workforceImprovementEvaluate: 'mmg:workforce:improvement:evaluate',
  workforceImprovementRollback: 'mmg:workforce:improvement:rollback',
  workforceImprovementAdvisorChallenge: 'mmg:workforce:improvement:advisorChallenge',
  workforceDashboardSummary: 'mmg:workforce:dashboard:summary',
  workforceDashboardRunPreset: 'mmg:workforce:dashboard:runPreset',
  workforceDashboardStop: 'mmg:workforce:dashboard:stop',
  workforceDashboardSetAutonomy: 'mmg:workforce:dashboard:setAutonomy',
  workforceEvolutionList: 'mmg:workforce:evolution:list',
  workforceEvolutionDiscover: 'mmg:workforce:evolution:discover',
  workforceEvolutionApprove: 'mmg:workforce:evolution:approve',
  workforceEvolutionTransition: 'mmg:workforce:evolution:transition',
  workforceEvolutionSync: 'mmg:workforce:evolution:sync',
  workforceEvolutionEvaluate: 'mmg:workforce:evolution:evaluate',
  workforceWorkList: 'mmg:workforce:work:list',
  workforceWorkGet: 'mmg:workforce:work:get',
  workforceWorkPreview: 'mmg:workforce:work:preview',
  workforceWorkSubmit: 'mmg:workforce:work:submit',
  workforceWorkAdvance: 'mmg:workforce:work:advance',
  workforceWorkDecide: 'mmg:workforce:work:decide',
  workforceWorkCancel: 'mmg:workforce:work:cancel',
  workforceWorkRetry: 'mmg:workforce:work:retry',
  workforceWorkReassign: 'mmg:workforce:work:reassign',
  workforceWorkRevise: 'mmg:workforce:work:revise',
  workforceWorkReviewRecordFinding: 'mmg:workforce:work:review-record-finding',
  workforceWorkReviewResolveFinding: 'mmg:workforce:work:review-resolve-finding',
  workforceAttentionList: 'mmg:workforce:attention:list',
  workforceAttentionScan: 'mmg:workforce:attention:scan',
  workforceAttentionAct: 'mmg:workforce:attention:act',
  workforceAttentionPropose: 'mmg:workforce:attention:propose',
  workforceAttentionAssign: 'mmg:workforce:attention:assign',
  workforceAttentionAnalyse: 'mmg:workforce:attention:analyse',
  workforceAttentionCancelAnalysis: 'mmg:workforce:attention:cancel-analysis',
  workforceAttentionSetPreferences: 'mmg:workforce:attention:set-preferences',
  workforceAttentionVerifyReplay: 'mmg:workforce:attention:verify-replay',
  workforceCapabilityGraphInventory: 'mmg:workforce:capability-graph:inventory',
  workforceCapabilityGraphReadiness: 'mmg:workforce:capability-graph:readiness',
  workforceCapabilityGraphResolve: 'mmg:workforce:capability-graph:resolve',
  workforceCapabilityGraphPlan: 'mmg:workforce:capability-graph:plan',
  workforceCapabilityGraphUpsert: 'mmg:workforce:capability-graph:upsert',
  workforceAssumptionsList: 'mmg:workforce:assumptions:list',
  workforceAssumptionsCreate: 'mmg:workforce:assumptions:create',
  workforceAssumptionsExtract: 'mmg:workforce:assumptions:extract',
  workforceAssumptionsEvidence: 'mmg:workforce:assumptions:evidence',
  workforceAssumptionsSetStatus: 'mmg:workforce:assumptions:set-status',
  workforceAssumptionsLink: 'mmg:workforce:assumptions:link',
  workforceAssumptionsImpact: 'mmg:workforce:assumptions:impact',
  workforceAssumptionsAdvisorBrief: 'mmg:workforce:assumptions:advisor-brief',
  workforceAssumptionsForWork: 'mmg:workforce:assumptions:for-work',
  workforceAssumptionsSupersede: 'mmg:workforce:assumptions:supersede',
  workforcePreferencesList: 'mmg:workforce:preferences:list',
  workforcePreferencesUpsert: 'mmg:workforce:preferences:upsert',
  workforcePreferencesDerive: 'mmg:workforce:preferences:derive',
  workforcePreferencesConfirm: 'mmg:workforce:preferences:confirm',
  workforcePreferencesOverride: 'mmg:workforce:preferences:override',
  workforcePreferencesSetStatus: 'mmg:workforce:preferences:set-status',
  workforcePreferencesSetScope: 'mmg:workforce:preferences:set-scope',
  workforcePreferencesResolveNeed: 'mmg:workforce:preferences:resolve-need',
  workforcePreferencesBrief: 'mmg:workforce:preferences:brief',
  workforceLearningList: 'mmg:workforce:learning:list',
  workforceLearningDashboard: 'mmg:workforce:learning:dashboard',
  workforceLearningIngest: 'mmg:workforce:learning:ingest',
  workforceLearningDerive: 'mmg:workforce:learning:derive',
  workforceLearningSetPolicy: 'mmg:workforce:learning:set-policy',
  workforceLearningSetLessonStatus: 'mmg:workforce:learning:set-lesson-status',
  workforceLearningDraftExperiment: 'mmg:workforce:learning:draft-experiment',
  workforceLearningTransitionExperiment: 'mmg:workforce:learning:transition-experiment',
  workforceLearningAttachObservations: 'mmg:workforce:learning:attach-observations',
  workforceLearningCompleteExperiment: 'mmg:workforce:learning:complete-experiment',
  workforceLearningPromoteProposal: 'mmg:workforce:learning:promote-proposal',
  workforceLearningBrief: 'mmg:workforce:learning:brief',
  workforceCapabilityPackagesList: 'mmg:workforce:capability-packages:list',
  workforceCapabilityPackagesInspect: 'mmg:workforce:capability-packages:inspect',
  workforceCapabilityPackagesReadiness: 'mmg:workforce:capability-packages:readiness',
  workforceCapabilityPackagesInstall: 'mmg:workforce:capability-packages:install',
  workforceCapabilityPackagesSetMappings: 'mmg:workforce:capability-packages:set-mappings',
  workforceCapabilityPackagesGrantPermission: 'mmg:workforce:capability-packages:grant-permission',
  workforceCapabilityPackagesUninstall: 'mmg:workforce:capability-packages:uninstall',
  workforceCapabilityPackagesUninstallImpact: 'mmg:workforce:capability-packages:uninstall-impact',
  workforceCapabilityPackagesUpgradePreview: 'mmg:workforce:capability-packages:upgrade-preview',
  workforceCapabilityPackagesRollback: 'mmg:workforce:capability-packages:rollback',
  workforceCapabilityPackagesMaterialiseWorkflow: 'mmg:workforce:capability-packages:materialise-workflow',
  workforceStrategicScenariosList: 'mmg:workforce:strategic-scenarios:list',
  workforceStrategicScenariosCaptureTwin: 'mmg:workforce:strategic-scenarios:capture-twin',
  workforceStrategicScenariosPropose: 'mmg:workforce:strategic-scenarios:propose',
  workforceStrategicScenariosSimulate: 'mmg:workforce:strategic-scenarios:simulate',
  workforceStrategicScenariosSetStatus: 'mmg:workforce:strategic-scenarios:set-status',
  workforceStrategicScenariosPromote: 'mmg:workforce:strategic-scenarios:promote',
  workforceStrategicScenariosAdvisorBrief: 'mmg:workforce:strategic-scenarios:advisor-brief',
  workforceIntelligenceOverview: 'mmg:workforce:intelligence:overview',
  workforceIntelligenceExecutive: 'mmg:workforce:intelligence:executive',
  workforceIntelligenceScan: 'mmg:workforce:intelligence:scan',
  workforceIntelligenceInvestigate: 'mmg:workforce:intelligence:investigate',
  workforceIntelligencePropose: 'mmg:workforce:intelligence:propose',
  workforceIntelligenceResolveCapabilities: 'mmg:workforce:intelligence:resolve-capabilities',
  workforceIntelligenceRecordLearning: 'mmg:workforce:intelligence:record-learning',
  workforceIntelligenceFixtureDemo: 'mmg:workforce:intelligence:fixture-demo',
  workforceConstitutionGet: 'mmg:workforce:constitution:get',
  workforceConstitutionBrief: 'mmg:workforce:constitution:brief',
  workforceConstitutionProposeAmendment: 'mmg:workforce:constitution:propose-amendment',
  workforceConstitutionDecideAmendment: 'mmg:workforce:constitution:decide-amendment',
  workforceConstitutionTestPolicy: 'mmg:workforce:constitution:test-policy',
  workforceMetacognitionLatest: 'mmg:workforce:metacognition:latest',
  workforceMetacognitionAssess: 'mmg:workforce:metacognition:assess',
  workforceMetacognitionPromoteProposal: 'mmg:workforce:metacognition:promote-proposal',
  workforceResearchList: 'mmg:workforce:research:list',
  workforceResearchGet: 'mmg:workforce:research:get',
  workforceResearchCreate: 'mmg:workforce:research:create',
  workforceResearchRetrieveKnowledge: 'mmg:workforce:research:retrieve-knowledge',
  workforceResearchAddEvidence: 'mmg:workforce:research:add-evidence',
  workforceResearchMarkConflict: 'mmg:workforce:research:mark-conflict',
  workforceResearchAddHypothesis: 'mmg:workforce:research:add-hypothesis',
  workforceResearchRecordFinding: 'mmg:workforce:research:record-finding',
  workforceResearchPlanExperiment: 'mmg:workforce:research:plan-experiment',
  workforceResearchCompleteExperiment: 'mmg:workforce:research:complete-experiment',
  workforceResearchPreviewInvestigation: 'mmg:workforce:research:preview-investigation',
  workforceResearchSubmitInvestigation: 'mmg:workforce:research:submit-investigation',
  workforceResearchPreviewPrototype: 'mmg:workforce:research:preview-prototype',
  workforceResearchSubmitPrototype: 'mmg:workforce:research:submit-prototype',
  workforceResearchPromoteProposal: 'mmg:workforce:research:promote-proposal',
  workforceResearchConclude: 'mmg:workforce:research:conclude',
  workforceResearchFixtureDemo: 'mmg:workforce:research:fixture-demo',
  workforceCreativeList: 'mmg:workforce:creative:list',
  workforceCreativeGet: 'mmg:workforce:creative:get',
  workforceCreativeTemplates: 'mmg:workforce:creative:templates',
  workforceCreativeCapabilities: 'mmg:workforce:creative:capabilities',
  workforceCreativeCreate: 'mmg:workforce:creative:create',
  workforceCreativeAdvance: 'mmg:workforce:creative:advance',
  workforceCreativeRevise: 'mmg:workforce:creative:revise',
  workforceMediaSubmitImage: 'mmg:workforce:media:submit-image',
  workforceMediaListJobs: 'mmg:workforce:media:list-jobs',
  workforceMediaGetJob: 'mmg:workforce:media:get-job',
  workforceMediaListAssets: 'mmg:workforce:media:list-assets',
  workforceMediaPrepareMeeting: 'mmg:workforce:media:prepare-meeting',
  workforceMediaImportMeeting: 'mmg:workforce:media:import-meeting',
  workforceMediaListMeetings: 'mmg:workforce:media:list-meetings',
  screenshotCapture: 'mmg:screenshot:capture',
  screenshotGetDraft: 'mmg:screenshot:get-draft',
  screenshotUpdatePrompt: 'mmg:screenshot:update-prompt',
  screenshotDismiss: 'mmg:screenshot:dismiss',
  screenshotDiscard: 'mmg:screenshot:discard',
  screenshotRemoveAttachment: 'mmg:screenshot:remove-attachment',
  screenshotReorder: 'mmg:screenshot:reorder',
  screenshotSend: 'mmg:screenshot:send',
  screenshotList: 'mmg:screenshot:list',
  screenshotGet: 'mmg:screenshot:get',
  screenshotReadDataUrl: 'mmg:screenshot:read-data-url',
  screenshotPaste: 'mmg:screenshot:paste',
  screenshotOpenComposer: 'mmg:screenshot:open-composer',
  screenshotSetShortcut: 'mmg:screenshot:set-shortcut',
  screenshotShortcutStatus: 'mmg:screenshot:shortcut-status',
  screenshotCompleteRegion: 'mmg:screenshot:complete-region',
  screenshotDraftChanged: 'mmg:screenshot:draft-changed',
  screenshotUploadFromPhone: 'mmg:screenshot:upload-from-phone',
  screenshotNotice: 'mmg:screenshot:notice',
  workforceChatAttachmentsGetDraft: 'mmg:workforce:chatAttachments:get-draft',
  workforceChatAttachmentsUpdatePrompt: 'mmg:workforce:chatAttachments:update-prompt',
  workforceChatAttachmentsStagePaths: 'mmg:workforce:chatAttachments:stage-paths',
  workforceChatAttachmentsStageClipboard: 'mmg:workforce:chatAttachments:stage-clipboard',
  workforceChatAttachmentsRemove: 'mmg:workforce:chatAttachments:remove',
  workforceChatAttachmentsReorder: 'mmg:workforce:chatAttachments:reorder',
  workforceChatAttachmentsClear: 'mmg:workforce:chatAttachments:clear',
  workforceChatAttachmentsOpenPreview: 'mmg:workforce:chatAttachments:open-preview',
  workforceChatAttachmentsReadPreview: 'mmg:workforce:chatAttachments:read-preview',
  workforceTranscribeAudio: 'mmg:workforce:transcribe-audio',
  mediaManagerList: 'mmg:media-manager:list',
  mediaManagerGet: 'mmg:media-manager:get',
  mediaManagerCollection: 'mmg:media-manager:collection',
  mediaManagerCreateCollection: 'mmg:media-manager:create-collection',
  mediaManagerUpdateAsset: 'mmg:media-manager:update-asset',
  mediaManagerReadDataUrl: 'mmg:media-manager:read-data-url',
  mediaManagerImport: 'mmg:media-manager:import',
  mediaManagerRunAction: 'mmg:media-manager:run-action',
  mediaManagerRebuild: 'mmg:media-manager:rebuild',
  notebookLmCapabilities: 'mmg:notebooklm:capabilities',
  notebookLmListPresets: 'mmg:notebooklm:list-presets',
  notebookLmCompilePrompt: 'mmg:notebooklm:compile-prompt',
  notebookLmPreparePackage: 'mmg:notebooklm:prepare-package',
  notebookLmListPackages: 'mmg:notebooklm:list-packages',
  notebookLmGetPackage: 'mmg:notebooklm:get-package',
  notebookLmPrepareHandoff: 'mmg:notebooklm:prepare-handoff',
  notebookLmImportOutput: 'mmg:notebooklm:import-output',
  notebookLmSetEnterprise: 'mmg:notebooklm:set-enterprise',
  mediaProductionCapabilities: 'mmg:media-production:capabilities',
  mediaProductionPrepareProject: 'mmg:media-production:prepare-project',
  mediaProductionPreparePublication: 'mmg:media-production:prepare-publication',
  mediaProductionAnalysePublication: 'mmg:media-production:analyse-publication',
  mediaProductionListPackages: 'mmg:media-production:list-packages',
  mediaProductionGetPackage: 'mmg:media-production:get-package',
  mediaProductionListDocuments: 'mmg:media-production:list-documents',
  mediaProductionGetDocument: 'mmg:media-production:get-document',
  videoStudioCapabilities: 'mmg:video-studio:capabilities',
  videoStudioListProjects: 'mmg:video-studio:list-projects',
  videoStudioGetProject: 'mmg:video-studio:get-project',
  videoStudioCreateProject: 'mmg:video-studio:create-project',
  videoStudioApplyCommand: 'mmg:video-studio:apply-command',
  videoStudioUndo: 'mmg:video-studio:undo',
  videoStudioRedo: 'mmg:video-studio:redo',
  videoStudioRender: 'mmg:video-studio:render',
  meetingRoomCapabilities: 'mmg:meeting-room:capabilities',
  meetingRoomList: 'mmg:meeting-room:list',
  meetingRoomGet: 'mmg:meeting-room:get',
  meetingRoomCandidates: 'mmg:meeting-room:candidates',
  meetingRoomCreate: 'mmg:meeting-room:create',
  meetingRoomUpdateAgenda: 'mmg:meeting-room:update-agenda',
  meetingRoomWriteMessage: 'mmg:meeting-room:write-message',
  meetingRoomAdvance: 'mmg:meeting-room:advance',
  meetingRoomProposeDecision: 'mmg:meeting-room:propose-decision',
  meetingRoomProposeAction: 'mmg:meeting-room:propose-action',
  meetingRoomConvertActions: 'mmg:meeting-room:convert-actions',
  meetingRoomSubmitSummary: 'mmg:meeting-room:submit-summary',
  meetingRoomSetStatus: 'mmg:meeting-room:set-status',
  applicationStudioCapabilities: 'mmg:application-studio:capabilities',
  applicationStudioList: 'mmg:application-studio:list',
  applicationStudioGet: 'mmg:application-studio:get',
  applicationStudioCreate: 'mmg:application-studio:create',
  applicationStudioUpdateSpec: 'mmg:application-studio:update-spec',
  applicationStudioStartPreview: 'mmg:application-studio:start-preview',
  applicationStudioStopPreview: 'mmg:application-studio:stop-preview',
  applicationStudioPrepareDeliverable: 'mmg:application-studio:prepare-deliverable',
  scenarioLabCapabilities: 'mmg:scenario-lab:capabilities',
  scenarioLabListModels: 'mmg:scenario-lab:list-models',
  scenarioLabList: 'mmg:scenario-lab:list',
  scenarioLabGet: 'mmg:scenario-lab:get',
  scenarioLabCreate: 'mmg:scenario-lab:create',
  scenarioLabAddVariant: 'mmg:scenario-lab:add-variant',
  scenarioLabUpdateAssumptions: 'mmg:scenario-lab:update-assumptions',
  scenarioLabRun: 'mmg:scenario-lab:run',
  scenarioLabSweep: 'mmg:scenario-lab:sweep',
  scenarioLabMonteCarlo: 'mmg:scenario-lab:monte-carlo',
  scenarioLabSensitivity: 'mmg:scenario-lab:sensitivity',
  scenarioLabCompare: 'mmg:scenario-lab:compare',
  scenarioLabDecisionReport: 'mmg:scenario-lab:decision-report',
  externalPortalCapabilities: 'mmg:external-portal:capabilities',
  externalPortalList: 'mmg:external-portal:list',
  externalPortalCreatePackage: 'mmg:external-portal:create-package',
  externalPortalCreateInvitation: 'mmg:external-portal:create-invitation',
  externalPortalRevoke: 'mmg:external-portal:revoke',
  externalPortalOpenSession: 'mmg:external-portal:open-session',
  externalPortalView: 'mmg:external-portal:view',
  externalPortalComment: 'mmg:external-portal:comment',
  externalPortalFeedback: 'mmg:external-portal:feedback',
  externalPortalAuthorize: 'mmg:external-portal:authorize',
  externalPortalHandoff: 'mmg:external-portal:handoff',
  memoryExplorerCapabilities: 'mmg:memory-explorer:capabilities',
  memoryExplorerQuery: 'mmg:memory-explorer:query',
  memoryExplorerInspect: 'mmg:memory-explorer:inspect',
  memoryExplorerExpand: 'mmg:memory-explorer:expand',
  memoryExplorerImpact: 'mmg:memory-explorer:impact',
  memoryExplorerContradictions: 'mmg:memory-explorer:contradictions',
  memoryExplorerArchaeology: 'mmg:memory-explorer:archaeology',
  memoryExplorerListViews: 'mmg:memory-explorer:list-views',
  memoryExplorerSaveView: 'mmg:memory-explorer:save-view',
  memoryExplorerDeleteView: 'mmg:memory-explorer:delete-view',
  memoryExplorerRecordDecision: 'mmg:memory-explorer:record-decision',
  executiveCommandCapabilities: 'mmg:executive-command:capabilities',
  executiveCommandHome: 'mmg:executive-command:home',
  executiveCommandPrepareBriefing: 'mmg:executive-command:prepare-briefing',
  executiveCommandListBriefings: 'mmg:executive-command:list-briefings',
  executiveCommandGetBriefing: 'mmg:executive-command:get-briefing',
  executiveCommandAck: 'mmg:executive-command:ack',
  executiveCommandSavePrefs: 'mmg:executive-command:save-prefs',
  executiveCommandSearchFocus: 'mmg:executive-command:search-focus',
  emailIntelligenceCapabilities: 'mmg:email-intelligence:capabilities',
  emailIntelligenceList: 'mmg:email-intelligence:list',
  emailIntelligenceGet: 'mmg:email-intelligence:get',
  emailIntelligenceGetThread: 'mmg:email-intelligence:get-thread',
  emailIntelligenceSaveAccount: 'mmg:email-intelligence:save-account',
  emailIntelligenceTestAccount: 'mmg:email-intelligence:test-account',
  emailIntelligencePauseAccount: 'mmg:email-intelligence:pause-account',
  emailIntelligenceRemoveAccount: 'mmg:email-intelligence:remove-account',
  emailIntelligenceSyncMailbox: 'mmg:email-intelligence:sync-mailbox',
  emailIntelligencePrepareReply: 'mmg:email-intelligence:prepare-reply',
  emailIntelligencePrepareCompose: 'mmg:email-intelligence:prepare-compose',
  emailIntelligenceSendApprovedDraft: 'mmg:email-intelligence:send-approved-draft',
  emailIntelligenceClassify: 'mmg:email-intelligence:classify',
  emailIntelligenceMailboxAction: 'mmg:email-intelligence:mailbox-action',
  emailIntelligenceProposeFollow: 'mmg:email-intelligence:propose-follow',
  emailIntelligenceProposeEngagement: 'mmg:email-intelligence:propose-engagement',
  emailIntelligenceRadar: 'mmg:email-intelligence:radar',
  emailIntelligenceSearch: 'mmg:email-intelligence:search',
  businessOperationsCapabilities: 'mmg:business-operations:capabilities',
  businessOperationsList: 'mmg:business-operations:list',
  businessOperationsGetParty: 'mmg:business-operations:get-party',
  businessOperationsListLeads: 'mmg:business-operations:list-leads',
  businessOperationsGetLead: 'mmg:business-operations:get-lead',
  businessOperationsPrepareLeadCreate: 'mmg:business-operations:prepare-lead-create',
  businessOperationsPrepareLeadStateUpdate: 'mmg:business-operations:prepare-lead-state-update',
  businessOperationsRegisterLeadStage: 'mmg:business-operations:register-lead-stage',
  businessOperationsPrepareParty: 'mmg:business-operations:prepare-party',
  businessOperationsPrepareInteraction: 'mmg:business-operations:prepare-interaction',
  businessOperationsListDeadlines: 'mmg:business-operations:list-deadlines',
  businessOperationsPrepareDeadline: 'mmg:business-operations:prepare-deadline',
  businessOperationsPrepareOpportunity: 'mmg:business-operations:prepare-opportunity',
  businessOperationsIngestEmail: 'mmg:business-operations:ingest-email',
  businessOperationsListPublications: 'mmg:business-operations:list-publications',
  businessOperationsPreparePublication: 'mmg:business-operations:prepare-publication',
  businessOperationsPreparePublicationStage: 'mmg:business-operations:prepare-publication-stage',
  businessOperationsListWebsites: 'mmg:business-operations:list-websites',
  businessOperationsPrepareWebsite: 'mmg:business-operations:prepare-website',
  businessOperationsPrepareWebsiteHealth: 'mmg:business-operations:prepare-website-health',
  businessOperationsPrepareWebsiteHandoff: 'mmg:business-operations:prepare-website-handoff',
  businessOperationsSearch: 'mmg:business-operations:search',
  advancedOperationsCapabilities: 'mmg:advanced-operations:capabilities',
  advancedOperationsList: 'mmg:advanced-operations:list',
  advancedOperationsListProjects: 'mmg:advanced-operations:list-projects',
  advancedOperationsGetManuscript: 'mmg:advanced-operations:get-manuscript',
  advancedOperationsPrepareProject: 'mmg:advanced-operations:prepare-project',
  advancedOperationsPrepareManuscript: 'mmg:advanced-operations:prepare-manuscript',
  advancedOperationsPrepareScan: 'mmg:advanced-operations:prepare-scan',
  advancedOperationsPrepareRevision: 'mmg:advanced-operations:prepare-revision',
  advancedOperationsSearch: 'mmg:advanced-operations:search',
  capabilityDiscoveryCapabilities: 'mmg:capability-discovery:capabilities',
  capabilityDiscoveryList: 'mmg:capability-discovery:list',
  capabilityDiscoveryGet: 'mmg:capability-discovery:get',
  capabilityDiscoverySearch: 'mmg:capability-discovery:search',
  capabilityDiscoveryAnalyseReadiness: 'mmg:capability-discovery:analyse-readiness',
  capabilityDiscoveryListAffordances: 'mmg:capability-discovery:list-affordances',
  capabilityDiscoveryPrepareComposition: 'mmg:capability-discovery:prepare-composition',
  capabilityDiscoveryPrepareGap: 'mmg:capability-discovery:prepare-gap',
  knowledgeFoundationsListPackages: 'mmg:knowledge-foundations:list-packages',
  knowledgeFoundationsGetManifest: 'mmg:knowledge-foundations:get-manifest',
  knowledgeFoundationsPreviewInstall: 'mmg:knowledge-foundations:preview-install',
  knowledgeFoundationsInstallPackage: 'mmg:knowledge-foundations:install-package',
  knowledgeFoundationsInstallDefaults: 'mmg:knowledge-foundations:install-defaults',
  knowledgeFoundationsSetPackageEnabled: 'mmg:knowledge-foundations:set-package-enabled',
  knowledgeFoundationsUninstallPackage: 'mmg:knowledge-foundations:uninstall-package',
  knowledgeFoundationsValidateAll: 'mmg:knowledge-foundations:validate-all',
  knowledgeFoundationsExportPackage: 'mmg:knowledge-foundations:export-package',
  knowledgeFoundationsImportPackage: 'mmg:knowledge-foundations:import-package',
  knowledgeFoundationsSearchEntries: 'mmg:knowledge-foundations:search-entries',
  knowledgeFoundationsGetEntry: 'mmg:knowledge-foundations:get-entry',
  knowledgeFoundationsRetrieveForTask: 'mmg:knowledge-foundations:retrieve-for-task',
  knowledgeFoundationsPlanCompliance: 'mmg:knowledge-foundations:plan-compliance',
  knowledgeFoundationsRecommendPatterns: 'mmg:knowledge-foundations:recommend-patterns',
  knowledgeFoundationsCheckDecisions: 'mmg:knowledge-foundations:check-decisions',
  knowledgeFoundationsAnalyzeMaintenance: 'mmg:knowledge-foundations:analyze-maintenance',
  knowledgeFoundationsProposeSeedSync: 'mmg:knowledge-foundations:propose-seed-sync',
  knowledgeFoundationsInterrogateIdea: 'mmg:knowledge-foundations:interrogate-idea',
  knowledgeFoundationsEvaluateSpec: 'mmg:knowledge-foundations:evaluate-spec',
  knowledgeFoundationsDecomposeTickets: 'mmg:knowledge-foundations:decompose-tickets',
  knowledgeFoundationsSubmitSdlc: 'mmg:knowledge-foundations:submit-sdlc',
  knowledgeFoundationsRunBenchmark: 'mmg:knowledge-foundations:run-benchmark',
  principalContextPickZip: 'mmg:principal-context:pick-zip',
  principalContextPreviewZip: 'mmg:principal-context:preview-zip',
  principalContextImportZip: 'mmg:principal-context:import-zip',
  principalContextStatus: 'mmg:principal-context:status',
  principalContextSearchNotes: 'mmg:principal-context:search-notes',
  principalContextReadNote: 'mmg:principal-context:read-note',
  principalContextSaveNote: 'mmg:principal-context:save-note',
  principalContextDeleteNote: 'mmg:principal-context:delete-note',
  principalContextPreviewContext: 'mmg:principal-context:preview-context',
  principalContextReviewQueue: 'mmg:principal-context:review-queue',
  principalContextRecordReview: 'mmg:principal-context:record-review',
  principalContextProposeUpdate: 'mmg:principal-context:propose-update',
  principalContextDecideProposal: 'mmg:principal-context:decide-proposal',
  principalContextGrantAccess: 'mmg:principal-context:grant-access',
  principalContextRevokeAccess: 'mmg:principal-context:revoke-access',
  principalContextRestrictNote: 'mmg:principal-context:restrict-note',
  principalContextClearAuditLog: 'mmg:principal-context:clear-audit-log',
  principalContextExportVault: 'mmg:principal-context:export-vault',
  principalContextRunBenchmark: 'mmg:principal-context:run-benchmark',
  pasdSupportStatus: 'mmg:pasd-support:status',
  pasdSupportSync: 'mmg:pasd-support:sync',
  pasdSupportAsk: 'mmg:pasd-support:ask',
  pasdSupportSearchOffline: 'mmg:pasd-support:search-offline',
  pasdSupportConsult: 'mmg:pasd-support:consult',
  pasdSupportUiContext: 'mmg:pasd-support:ui-context',
  pasdSupportResolveGuidance: 'mmg:pasd-support:resolve-guidance',
  pasdSupportLiveSession: 'mmg:pasd-support:live-session',
  pasdSupportLiveStart: 'mmg:pasd-support:live-start',
  pasdSupportLiveAction: 'mmg:pasd-support:live-action',
  pasdSupportRealtimeOffer: 'mmg:pasd-support:realtime-offer',
  pasdSupportCaptureWindow: 'mmg:pasd-support:capture-window',
  pasdSupportPrivileges: 'mmg:pasd-support:privileges',
  pasdSupportReportIssue: 'mmg:pasd-support:report-issue',
  pasdSupportEscalate: 'mmg:pasd-support:escalate',
  pasdSupportListEscalations: 'mmg:pasd-support:list-escalations',
  jarvisStatus: 'mmg:jarvis:status',
  jarvisListModels: 'mmg:jarvis:list-models',
  jarvisSetModel: 'mmg:jarvis:set-model',
  jarvisListThreads: 'mmg:jarvis:list-threads',
  jarvisGetThread: 'mmg:jarvis:get-thread',
  jarvisEnsureThread: 'mmg:jarvis:ensure-thread',
  jarvisCreateThread: 'mmg:jarvis:create-thread',
  jarvisRenameThread: 'mmg:jarvis:rename-thread',
  jarvisDeleteThread: 'mmg:jarvis:delete-thread',
  jarvisSend: 'mmg:jarvis:send',
  jarvisCancel: 'mmg:jarvis:cancel',
  jarvisVoiceConnect: 'mmg:jarvis:voice-connect',
  jarvisVoiceRunTool: 'mmg:jarvis:voice-run-tool',
  jarvisCaptureScreen: 'mmg:jarvis:capture-screen',
  jarvisVoiceAppend: 'mmg:jarvis:voice-append',
  jarvisVoicePreview: 'mmg:jarvis:voice-preview',
  jarvisVoiceTranscribe: 'mmg:jarvis:voice-transcribe',
  jarvisVoiceSynthesize: 'mmg:jarvis:voice-synthesize',
  /** Enable/disable Windows Caps Lock hold + toggle/lock poll (WhisperFlow coexistence). */
  jarvisCapsLockWatch: 'mmg:jarvis:caps-lock-watch',
  /** Main → renderer: `{ held, toggled, active }` while Caps Lock watch is active. */
  jarvisCapsLockHeld: 'mmg:jarvis:caps-lock-held',
  jarvisListPersonas: 'mmg:jarvis:list-personas',
  jarvisSetActivePersona: 'mmg:jarvis:set-active-persona',
  jarvisCreatePersona: 'mmg:jarvis:create-persona',
  jarvisDuplicatePersona: 'mmg:jarvis:duplicate-persona',
  jarvisUpdatePersona: 'mmg:jarvis:update-persona',
  jarvisResetPersona: 'mmg:jarvis:reset-persona',
  jarvisDeletePersona: 'mmg:jarvis:delete-persona',
  jarvisDelta: 'mmg:jarvis:delta',
  workforceResourceOverview: 'mmg:workforce:resource:overview',
  workforceResourceSyncDemands: 'mmg:workforce:resource:sync-demands',
  workforceResourcePlan: 'mmg:workforce:resource:plan',
  workforceResourceApplyPlan: 'mmg:workforce:resource:apply-plan',
  workforceResourceRelease: 'mmg:workforce:resource:release',
  workforceResourceRecordActual: 'mmg:workforce:resource:record-actual',
  workforceResourceSetStrategy: 'mmg:workforce:resource:set-strategy',
  workforceOpportunitiesList: 'mmg:workforce:opportunities:list',
  workforceOpportunitiesScan: 'mmg:workforce:opportunities:scan',
  workforceOpportunitiesAdvance: 'mmg:workforce:opportunities:advance',
  workforceOpportunitiesDecide: 'mmg:workforce:opportunities:decide',
  workforceOpportunitiesPromotePlanning: 'mmg:workforce:opportunities:promote-planning',
  workforceOpportunitiesPromoteProduct: 'mmg:workforce:opportunities:promote-product',
  workforceOpportunitiesFixtureDemo: 'mmg:workforce:opportunities:fixture-demo',
  workforceEvolutionOverview: 'mmg:workforce:evolution:overview',
  workforceEvolutionUpsertSuccession: 'mmg:workforce:evolution:upsert-succession',
  workforceEvolutionActivateBackup: 'mmg:workforce:evolution:activate-backup',
  workforceEvolutionPreviewHandoff: 'mmg:workforce:evolution:preview-handoff',
  workforceEvolutionVerifyHandoff: 'mmg:workforce:evolution:verify-handoff',
  workforceEvolutionStartHandoff: 'mmg:workforce:evolution:start-handoff',
  workforceEvolutionInterruptHandoff: 'mmg:workforce:evolution:interrupt-handoff',
  workforceEvolutionResumeHandoff: 'mmg:workforce:evolution:resume-handoff',
  workforceEvolutionCompleteHandoff: 'mmg:workforce:evolution:complete-handoff',
  workforceEvolutionReplaceModel: 'mmg:workforce:evolution:replace-model',
  workforceEvolutionScan: 'mmg:workforce:evolution:scan',
  workforceEvolutionDecide: 'mmg:workforce:evolution:decide',
  workforceEvolutionApply: 'mmg:workforce:evolution:apply',
  workforceHumanAttentionOverview: 'mmg:workforce:human-attention:overview',
  workforceHumanAttentionRebuild: 'mmg:workforce:human-attention:rebuild',
  workforceHumanAttentionSetPolicy: 'mmg:workforce:human-attention:set-policy',
  workforceHumanAttentionGroup: 'mmg:workforce:human-attention:group',
  workforceHumanAttentionDecideBundle: 'mmg:workforce:human-attention:decide-bundle',
  workforceHumanAttentionFeedback: 'mmg:workforce:human-attention:feedback',
  workforceCausalList: 'mmg:workforce:causal:list',
  workforceCausalCreate: 'mmg:workforce:causal:create',
  workforceCausalTransition: 'mmg:workforce:causal:transition',
  workforceCausalRecordOutcomes: 'mmg:workforce:causal:record-outcomes',
  workforceCausalAnalyse: 'mmg:workforce:causal:analyse',
  workforceCausalDecide: 'mmg:workforce:causal:decide',
  workforceCausalFixtureDemo: 'mmg:workforce:causal:fixture-demo',
  workforceExternalWorldOverview: 'mmg:workforce:external-world:overview',
  workforceExternalWorldSetPolicy: 'mmg:workforce:external-world:set-policy',
  workforceExternalWorldCancelMonitoring: 'mmg:workforce:external-world:cancel-monitoring',
  workforceExternalWorldSuggestInterests: 'mmg:workforce:external-world:suggest-interests',
  workforceExternalWorldAddInterest: 'mmg:workforce:external-world:add-interest',
  workforceExternalWorldConfirmCostly: 'mmg:workforce:external-world:confirm-costly',
  workforceExternalWorldToggleInterest: 'mmg:workforce:external-world:toggle-interest',
  workforceExternalWorldUpsertSource: 'mmg:workforce:external-world:upsert-source',
  workforceExternalWorldRefreshFixtures: 'mmg:workforce:external-world:refresh-fixtures',
  workforceExternalWorldPropose: 'mmg:workforce:external-world:propose',
  workforceExternalWorldDismiss: 'mmg:workforce:external-world:dismiss',
  workforceExternalWorldExplain: 'mmg:workforce:external-world:explain',
  hitlListPending: 'mmg:hitl:list-pending',
  hitlDecide: 'mmg:hitl:decide',
  hitlSubmit: 'mmg:hitl:submit',
  computerUseList: 'mmg:computer-use:list',
  computerUseGet: 'mmg:computer-use:get',
  computerUseRequest: 'mmg:computer-use:request',
  computerUseApprove: 'mmg:computer-use:approve',
  computerUseReject: 'mmg:computer-use:reject',
  computerUseAction: 'mmg:computer-use:action',
  computerUseClose: 'mmg:computer-use:close',
  computerUseEmergencyStop: 'mmg:computer-use:emergency-stop',
  newsOverview: 'mmg:news:overview',
  newsSetConfig: 'mmg:news:set-config',
  newsUpsertFeed: 'mmg:news:upsert-feed',
  newsRemoveFeed: 'mmg:news:remove-feed',
  newsUpsertFolder: 'mmg:news:upsert-folder',
  newsUpsertProfile: 'mmg:news:upsert-profile',
  newsRemoveProfile: 'mmg:news:remove-profile',
  newsImportOpml: 'mmg:news:import-opml',
  newsExportOpml: 'mmg:news:export-opml',
  newsDiscover: 'mmg:news:discover',
  newsRefresh: 'mmg:news:refresh',
  newsSetItemFlags: 'mmg:news:set-item-flags',
  newsSearch: 'mmg:news:search',
  newsCreateDigest: 'mmg:news:create-digest',
  newsProposeActions: 'mmg:news:propose-actions',
  newsFolioOverview: 'mmg:news-folio:overview',
  newsFolioSaveTopic: 'mmg:news-folio:save-topic',
  newsFolioDeleteTopic: 'mmg:news-folio:delete-topic',
  newsFolioReorderTopics: 'mmg:news-folio:reorder-topics',
  newsFolioSaveSource: 'mmg:news-folio:save-source',
  newsFolioRemoveSource: 'mmg:news-folio:remove-source',
  newsFolioTestSource: 'mmg:news-folio:test-source',
  newsFolioSetArticle: 'mmg:news-folio:set-article',
  newsFolioMarkAllRead: 'mmg:news-folio:mark-all-read',
  newsFolioGetMarkdown: 'mmg:news-folio:get-markdown',
  newsFolioSummarizeArticle: 'mmg:news-folio:summarize-article',
  newsFolioRecategorize: 'mmg:news-folio:recategorize',
  newsFolioRefresh: 'mmg:news-folio:refresh',
  newsFolioSeedDefaults: 'mmg:news-folio:seed-defaults',
  newsFolioImportVault: 'mmg:news-folio:import-vault',
  newsFolioGenerateTopic: 'mmg:news-folio:generate-topic',
  newsFolioCreateTopicFromAi: 'mmg:news-folio:create-topic-from-ai',
  newsFolioFetchFullArticle: 'mmg:news-folio:fetch-full-article',
  channelsOverview: 'mmg:channels:overview',
  channelsUpsert: 'mmg:channels:upsert',
  channelsRemove: 'mmg:channels:remove',
  channelsRescore: 'mmg:channels:rescore',
  channelsAnalyseGaps: 'mmg:channels:analyse-gaps',
  channelsUpsertOpportunity: 'mmg:channels:upsert-opportunity',
  channelsSetOpportunityStatus: 'mmg:channels:set-opportunity-status',
  channelsLinkCampaign: 'mmg:channels:link-campaign',
  channelsIngestNews: 'mmg:channels:ingest-news',
  reviewBoardState: 'mmg:workforce:review-board:state',
  reviewBoardGet: 'mmg:workforce:review-board:get',
  reviewBoardExample: 'mmg:workforce:review-board:example',
  reviewBoardSuggest: 'mmg:workforce:review-board:suggest',
  reviewBoardEstimate: 'mmg:workforce:review-board:estimate',
  reviewBoardSubmit: 'mmg:workforce:review-board:submit',
  reviewBoardCancel: 'mmg:workforce:review-board:cancel',
  reviewBoardRerun: 'mmg:workforce:review-board:rerun',
  reviewBoardCompare: 'mmg:workforce:review-board:compare',
  reviewBoardSaveHat: 'mmg:workforce:review-board:save-hat',
  reviewBoardCreateHat: 'mmg:workforce:review-board:create-hat',
  reviewBoardDuplicateHat: 'mmg:workforce:review-board:duplicate-hat',
  reviewBoardSetHatStatus: 'mmg:workforce:review-board:set-hat-status',
  reviewBoardDeleteHat: 'mmg:workforce:review-board:delete-hat',
  reviewBoardSavePersonality: 'mmg:workforce:review-board:save-personality',
  reviewBoardDeletePersonality: 'mmg:workforce:review-board:delete-personality',
  reviewBoardSavePreset: 'mmg:workforce:review-board:save-preset',
  reviewBoardDecideRecommendation: 'mmg:workforce:review-board:decide-recommendation',
  reviewBoardRecordFeedback: 'mmg:workforce:review-board:record-feedback',
  reviewBoardCalibration: 'mmg:workforce:review-board:calibration',
  reviewBoardUpdateSettings: 'mmg:workforce:review-board:update-settings',
  editorialLoopState: 'mmg:workforce:editorial-loop:state',
  editorialLoopGet: 'mmg:workforce:editorial-loop:get',
  editorialLoopStart: 'mmg:workforce:editorial-loop:start',
  illustrationsList: 'mmg:illustrations:list',
  illustrationsGet: 'mmg:illustrations:get',
  marketingEngineOverview: 'mmg:marketing-engine:overview',
  marketingEnginePropose: 'mmg:marketing-engine:propose',
  marketingEngineApprovePrep: 'mmg:marketing-engine:approve-prep',
  marketingEngineSubmitHitl: 'mmg:marketing-engine:submit-hitl',
  marketingEngineDecideItem: 'mmg:marketing-engine:decide-item',
  marketingEngineAcceptanceDemo: 'mmg:marketing-engine:acceptance-demo',
  marketingEnginePrepareTop: 'mmg:marketing-engine:prepare-top',
  marketingEngineWriteItem: 'mmg:marketing-engine:write-item',
  marketingEngineSubmitItems: 'mmg:marketing-engine:submit-items',
  marketingEngineRecordResult: 'mmg:marketing-engine:record-result',
  marketingEngineRecommendNext: 'mmg:marketing-engine:recommend-next',
  workforceResilienceOverview: 'mmg:workforce:resilience:overview',
  workforceResilienceReportIncident: 'mmg:workforce:resilience:report-incident',
  workforceResilienceRecoverIncident: 'mmg:workforce:resilience:recover-incident',
  workforceResilienceIntegrityCheck: 'mmg:workforce:resilience:integrity-check',
  workforceResilienceRecordBackup: 'mmg:workforce:resilience:record-backup',
  workforceResilienceStartDeployPlan: 'mmg:workforce:resilience:start-deploy-plan',
  workforceResilienceAdvanceGate: 'mmg:workforce:resilience:advance-gate',
  workforceResilienceProviderFailover: 'mmg:workforce:resilience:provider-failover',
  workforceResilienceEnqueueWork: 'mmg:workforce:resilience:enqueue-work',
  workforceResilienceFaultDemo: 'mmg:workforce:resilience:fault-demo',
  workforceAutonomyLabOverview: 'mmg:workforce:autonomy-lab:overview',
  workforceAutonomyLabCreate: 'mmg:workforce:autonomy-lab:create',
  workforceAutonomyLabStart: 'mmg:workforce:autonomy-lab:start',
  workforceAutonomyLabPause: 'mmg:workforce:autonomy-lab:pause',
  workforceAutonomyLabResume: 'mmg:workforce:autonomy-lab:resume',
  workforceAutonomyLabCancel: 'mmg:workforce:autonomy-lab:cancel',
  workforceAutonomyLabAcceptanceDemo: 'mmg:workforce:autonomy-lab:acceptance-demo',
  workforceAutonomyLabCompare: 'mmg:workforce:autonomy-lab:compare',
  workforceBenchmarkSuiteOverview: 'mmg:workforce:benchmark-suite:overview',
  workforceBenchmarkSuiteListScenarios: 'mmg:workforce:benchmark-suite:listScenarios',
  workforceBenchmarkSuiteRunDeterministic: 'mmg:workforce:benchmark-suite:runDeterministic',
  workforceBenchmarkSuiteCompare: 'mmg:workforce:benchmark-suite:compare',
  workforceCompetencyReadinessOverview: 'mmg:workforce:competency-readiness:overview',
  workforceCompetencyReadinessPassport: 'mmg:workforce:competency-readiness:passport',
  workforceCompetencyReadinessAssess: 'mmg:workforce:competency-readiness:assess',
  workforceCompetencyReadinessListAssessments: 'mmg:workforce:competency-readiness:listAssessments',
  workforceModelsGetState: 'mmg:workforce:models:getState',
  workforceModelsRefresh: 'mmg:workforce:models:refresh',
  workforceModelsSetPolicy: 'mmg:workforce:models:setPolicy',
  workforceModelsSetEmployeeConstraints: 'mmg:workforce:models:setEmployeeConstraints',
  workforceModelsSetPricing: 'mmg:workforce:models:setPricing',
  workforceModelsSetAvailability: 'mmg:workforce:models:setAvailability',
  workforceModelsRoutePreview: 'mmg:workforce:models:routePreview',
  workforceModelsResolveForDispatch: 'mmg:workforce:models:resolveForDispatch',
  workforceModelsRecordUsage: 'mmg:workforce:models:recordUsage',
  workforceModelsListUsage: 'mmg:workforce:models:listUsage',
  workforceModelsUpsertBudget: 'mmg:workforce:models:upsertBudget',
  workforceModelsUsageOverview: 'mmg:workforce:models:usageOverview',
  workforceModelsRunEvaluation: 'mmg:workforce:models:runEvaluation',
  workforceModelsProposeLifecycle: 'mmg:workforce:models:proposeLifecycle',
  workforceModelsVerifyCapabilities: 'mmg:workforce:models:verifyCapabilities',
  workforceModelsGetRoutingTable: 'mmg:workforce:models:getRoutingTable',
  skillsList: 'mmg:skills:list',
  skillsPaths: 'mmg:skills:paths',
  skillsOpenFolder: 'mmg:skills:openFolder',
  skillsImportInbox: 'mmg:skills:importInbox',
  skillsGet: 'mmg:skills:get',
  skillsCreate: 'mmg:skills:create',
  skillsSaveMarkdown: 'mmg:skills:saveMarkdown',
  skillsRetire: 'mmg:skills:retire',
  skillsPickFolder: 'mmg:skills:pickFolder',
  skillsPickZip: 'mmg:skills:pickZip',
  skillsDiscover: 'mmg:skills:discover',
  skillsImportFolder: 'mmg:skills:importFolder',
  skillsImportZip: 'mmg:skills:importZip',
  skillsDiscoverGithub: 'mmg:skills:discoverGithub',
  skillsImportGithub: 'mmg:skills:importGithub',
  skillsAssignments: 'mmg:skills:assignments',
  skillsAssign: 'mmg:skills:assign',
  skillsUnassign: 'mmg:skills:unassign',
  skillsExclude: 'mmg:skills:exclude',
  skillsEffective: 'mmg:skills:effective',
  skillsCompatibility: 'mmg:skills:compatibility',
  skillsCatalogSources: 'mmg:skills:catalogSources',
  skillsCatalogSearch: 'mmg:skills:catalogSearch',
  skillsCatalogTop: 'mmg:skills:catalogTop',
  skillsCatalogInstall: 'mmg:skills:catalogInstall',
  skillsCatalogSuggestForPosition: 'mmg:skills:catalogSuggestForPosition',
  jevStatus: 'mmg:jev:status',
  jevSetApiKey: 'mmg:jev:setApiKey',
  jevSetOptions: 'mmg:jev:setOptions',
  jevDecide: 'mmg:jev:decide',
  webAccessGetConfig: 'mmg:webAccess:getConfig',
  webAccessSaveConfig: 'mmg:webAccess:saveConfig',
  webAccessTestSearch: 'mmg:webAccess:testSearch',
  telegramStatus: 'mmg:telegram:status',
  telegramSetEnabled: 'mmg:telegram:setEnabled',
  telegramSetToken: 'mmg:telegram:setToken',
  telegramClearToken: 'mmg:telegram:clearToken',
  telegramTest: 'mmg:telegram:test',
  telegramBeginPairing: 'mmg:telegram:beginPairing',
  telegramConfirmPairing: 'mmg:telegram:confirmPairing',
  telegramRejectPairing: 'mmg:telegram:rejectPairing',
  telegramRevoke: 'mmg:telegram:revoke',
  telegramSetDefaults: 'mmg:telegram:setDefaults',
  telegramSetNotifications: 'mmg:telegram:setNotifications',
  telegramReleaseHeld: 'mmg:telegram:releaseHeld',
  telegramDismissHeld: 'mmg:telegram:dismissHeld',
  telegramClearHeld: 'mmg:telegram:clearHeld',
  wikiStatus: 'mmg:wiki:status',
  wikiStamp: 'mmg:wiki:stamp',
  wikiCommand: 'mmg:wiki:command',
  wikiAsk: 'mmg:wiki:ask',
  marketingPublishingExecutorStatus: 'mmg:marketing:publishingExecutorStatus',
  journalStatus: 'mmg:journal:status',
  journalConnect: 'mmg:journal:connect',
  journalDisconnect: 'mmg:journal:disconnect',
  journalTest: 'mmg:journal:test',
  journalSetWrites: 'mmg:journal:setWrites',
  journalList: 'mmg:journal:list',
  journalRefresh: 'mmg:journal:refresh',
  journalOpen: 'mmg:journal:open',
  journalOpenRemote: 'mmg:journal:openRemote',
  journalSyncRemote: 'mmg:journal:syncRemote',
  journalCreate: 'mmg:journal:create',
  journalSave: 'mmg:journal:save',
  journalDiscardLocal: 'mmg:journal:discardLocal',
  journalRebase: 'mmg:journal:rebase',
  journalPublish: 'mmg:journal:publish',
  journalUnpublish: 'mmg:journal:unpublish',
  journalRepublish: 'mmg:journal:republish',
  journalDeleteArticle: 'mmg:journal:deleteArticle',
  journalRestore: 'mmg:journal:restore',
  journalVerify: 'mmg:journal:verify',
  journalHistory: 'mmg:journal:history',
  journalMediaList: 'mmg:journal:mediaList',
  journalMediaSync: 'mmg:journal:mediaSync',
  journalMediaPush: 'mmg:journal:mediaPush',
  journalMediaOpenFolder: 'mmg:journal:mediaOpenFolder',
  journalMediaUpload: 'mmg:journal:mediaUpload',
  journalMediaImport: 'mmg:journal:mediaImport',
  journalMediaDelete: 'mmg:journal:mediaDelete',
  journalMediaDownload: 'mmg:journal:mediaDownload',
  journalRewriteRemix: 'mmg:journal:rewriteRemix',
  journalPublishMedium: 'mmg:journal:publishMedium',
  journalListBlogs: 'mmg:journal:listBlogs',
  journalCreateBlog: 'mmg:journal:createBlog',
  journalSaveBlog: 'mmg:journal:saveBlog',
  journalDeleteBlog: 'mmg:journal:deleteBlog',
  journalForEmployee: 'mmg:journal:forEmployee',
  soeList: 'mmg:soe:list',
  soeSection: 'mmg:soe:section',
  soeSaveRecord: 'mmg:soe:saveRecord',
  soeCreateRecord: 'mmg:soe:createRecord',
  soeDeleteRecord: 'mmg:soe:deleteRecord',
  soeAssets: 'mmg:soe:assets',
  soeImportAsset: 'mmg:soe:importAsset',
  soeMaterializeAsset: 'mmg:soe:materializeAsset',
  soeRefresh: 'mmg:soe:refresh',
  soePublish: 'mmg:soe:publish',
  soeCreate: 'mmg:soe:create',
  soeConfig: 'mmg:soe:config',
  soeSaveConfig: 'mmg:soe:saveConfig',
  soeTest: 'mmg:soe:test',
  aiDescribeMarketingAnalysisDisclosure: 'mmg:ai:describeMarketingAnalysisDisclosure',
  aiRunMarketingAnalysis: 'mmg:ai:runMarketingAnalysis',
  aiAcceptMarketingAnalysis: 'mmg:ai:acceptMarketingAnalysis',
  tasksList: 'mmg:tasks:list',
  tasksTransition: 'mmg:tasks:transition',
  tasksBulkPatch: 'mmg:tasks:bulkPatch',
  tasksAnalytics: 'mmg:tasks:analytics',
  sprintsList: 'mmg:sprints:list',
  sprintsGet: 'mmg:sprints:get',
  sprintsCreate: 'mmg:sprints:create',
  sprintsUpdate: 'mmg:sprints:update',
  sprintsActivate: 'mmg:sprints:activate',
  sprintsComplete: 'mmg:sprints:complete',
  sprintsSetTaskSprint: 'mmg:sprints:setTaskSprint',
  draftsGet: 'mmg:drafts:get',
  draftsSave: 'mmg:drafts:save',
  draftsDiscard: 'mmg:drafts:discard',
  coverageList: 'mmg:coverage:list',
  findingsList: 'mmg:findings:list',
  shellReveal: 'mmg:shell:reveal',
  shellOpenPath: 'mmg:shell:openPath',
  shellOpenExternalEditor: 'mmg:shell:openExternalEditor',
  shellOpenExternalUrl: 'mmg:shell:openExternalUrl',
  shellPickDirectory: 'mmg:shell:pickDirectory',
  shellPickFiles: 'mmg:shell:pickFiles',
  shellRevealAbsolute: 'mmg:shell:revealAbsolute',
  shellOpenAbsolute: 'mmg:shell:openAbsolute',
  shellPickLsmProject: 'mmg:shell:pickLsmProject',
  shellLaunchLsmProject: 'mmg:shell:launchLsmProject',
  documentsGet: 'mmg:documents:get',
  documentsSave: 'mmg:documents:save',
  documentsScanCategory: 'mmg:documents:scanCategory',
  documentsGetCategoryTree: 'mmg:documents:getCategoryTree',
  documentsSetEntryMeta: 'mmg:documents:setEntryMeta',
  documentsMkdir: 'mmg:documents:mkdir',
  documentsMove: 'mmg:documents:move',
  documentsResolveEntryLink: 'mmg:documents:resolveEntryLink',
  documentsShowContextMenu: 'mmg:documents:showContextMenu',
  documentsRenameOnDisk: 'mmg:documents:renameOnDisk',
  documentsWriteText: 'mmg:documents:writeText',
  documentsDiskAction: 'mmg:documents:diskAction',
  documentAdsGetStore: 'mmg:documentAds:getStore',
  documentAdsSaveCategoryPolicy: 'mmg:documentAds:saveCategoryPolicy',
  documentAdsSetDefaults: 'mmg:documentAds:setDefaults',
  documentAdsSync: 'mmg:documentAds:sync',
  documentAdsPreview: 'mmg:documentAds:preview',
  documentAdsExportMfePack: 'mmg:documentAds:exportMfePack',
  documentAdsPlatformSupports: 'mmg:documentAds:platformSupports',
  deliverablesList: 'mmg:deliverables:list',
  deliverablesGet: 'mmg:deliverables:get',
  deliverablesMetrics: 'mmg:deliverables:metrics',
  deliverablesSync: 'mmg:deliverables:sync',
  deliverablesRegister: 'mmg:deliverables:register',
  deliverablesAccept: 'mmg:deliverables:accept',
  deliverablesReject: 'mmg:deliverables:reject',
  deliverablesRevise: 'mmg:deliverables:revise',
  deliverablesJournal: 'mmg:deliverables:journal',
  deliverablesStories: 'mmg:deliverables:stories',
  observabilityListTraces: 'mmg:observability:listTraces',
  observabilityGetTrace: 'mmg:observability:getTrace',
  observabilityAnalyse: 'mmg:observability:analyse',
  observabilityHealth: 'mmg:observability:health',
  observabilityBottlenecks: 'mmg:observability:bottlenecks',
  shellPreviewLocalFile: 'mmg:shell:previewLocalFile',
  shellLocalisePath: 'mmg:shell:localisePath',
  settingsGet: 'mmg:settings:get',
  settingsSet: 'mmg:settings:set',
  uiStateGet: 'mmg:uiState:get',
  uiStateSet: 'mmg:uiState:set',
  uiConfirmSync: 'mmg:ui:confirm-sync',
  eventsChanged: 'mmg:events:dataChanged',
  eventsDocumentsFsChanged: 'mmg:events:documentsFsChanged',
  eventsWikiChanged: 'mmg:events:wikiChanged',
  debugLog: 'mmg:debug:log',
  testingListTargets: 'mmg:testing:targets:list',
  testingSaveTarget: 'mmg:testing:targets:save',
  testingDeleteTarget: 'mmg:testing:targets:delete',
  testingHealthCheckTarget: 'mmg:testing:targets:health',
  testingListCases: 'mmg:testing:cases:list',
  testingListScripts: 'mmg:testing:scripts:list',
  testingReadScript: 'mmg:testing:scripts:read',
  testingCreateScript: 'mmg:testing:scripts:create',
  testingSaveScript: 'mmg:testing:scripts:save',
  testingAnalyzeScript: 'mmg:testing:scripts:analyze',
  testingPreviewTestComplete: 'mmg:testing:testcomplete:preview',
  testingImportTestComplete: 'mmg:testing:testcomplete:import',
  testingListTestCompleteProjects: 'mmg:testing:testcomplete:projects',
  testingStartTestCompleteRun: 'mmg:testing:testcomplete:start',
  testingGetTestCompleteRun: 'mmg:testing:testcomplete:get',
  testingCancelTestCompleteRun: 'mmg:testing:testcomplete:cancel',
  testingSaveTestCompleteKeywordEdit: 'mmg:testing:testcomplete:keyword-edit',
  testingListSavedTestCompleteRuns: 'mmg:testing:testcomplete:saved-runs',
  testingSaveCase: 'mmg:testing:cases:save',
  testingDeleteCase: 'mmg:testing:cases:delete',
  testingListSuites: 'mmg:testing:suites:list',
  testingSaveSuite: 'mmg:testing:suites:save',
  testingDeleteSuite: 'mmg:testing:suites:delete',
  testingListRuns: 'mmg:testing:runs:list',
  testingGetRun: 'mmg:testing:runs:get',
  testingDeleteRun: 'mmg:testing:runs:delete',
  testingRunCases: 'mmg:testing:runs:start',
  testingStopRun: 'mmg:testing:runs:stop',
  testingRecordManualResult: 'mmg:testing:runs:recordManual',
  testingGetAnalytics: 'mmg:testing:analytics',
  testingExportJUnit: 'mmg:testing:runs:exportJUnit',
  testingExportMarkdown: 'mmg:testing:runs:exportMarkdown',
  eventsTestingRunProgress: 'mmg:events:testingRunProgress',
  testingListFlows: 'mmg:testing:flows:list',
  testingSaveFlow: 'mmg:testing:flows:save',
  testingDeleteFlow: 'mmg:testing:flows:delete',
  testingRunFlow: 'mmg:testing:flows:run',
  testingSeedNxExamples: 'mmg:testing:flows:seedNx',
  testingApproveGolden: 'mmg:testing:runs:approveGolden',
  testingApprovePlot: 'mmg:testing:runs:approvePlot',
  testingStopFlowRun: 'mmg:testing:flows:stop',
  testingExportFlowPlaywright: 'mmg:testing:flows:exportPlaywright',
  eventsTestingFlowProgress: 'mmg:events:testingFlowProgress',
  testingListObjects: 'mmg:testing:objects:list',
  testingSaveObject: 'mmg:testing:objects:save',
  testingDeleteObject: 'mmg:testing:objects:delete',
  testingProposeObjectHeal: 'mmg:testing:objects:proposeHeal',
  testingResolveObjectHeal: 'mmg:testing:objects:resolveHeal',
  testingSyncObjectsToUiMap: 'mmg:testing:objects:syncUiMap',
  testingListBaselines: 'mmg:testing:baselines:list',
  testingDeleteBaseline: 'mmg:testing:baselines:delete',
  testingQuarantineCase: 'mmg:testing:cases:quarantine',
  testingCompileTraceToFlow: 'mmg:testing:flows:compileTrace',
  testingSpyWindowsUia: 'mmg:testing:uia:spy',
  testingReadUiaProperties: 'mmg:testing:uia:readProperties',
  testingSampleFocusedUia: 'mmg:testing:uia:sampleFocused',
  testingStartUiaRecorder: 'mmg:testing:uia:recorderStart',
  testingStopUiaRecorder: 'mmg:testing:uia:recorderStop',
  testingListOpenWindows: 'mmg:testing:uia:listWindows',
  testingTestLaunchTarget: 'mmg:testing:targets:testLaunch',
  testingCompileUiaRecording: 'mmg:testing:flows:compileUiaRecording',
  eventsTestingUiaRecordSample: 'mmg:events:testingUiaRecordSample',
  importScanFolder: 'mmg:import:scanFolder',
  importScanGit: 'mmg:import:scanGit',
  importGetSession: 'mmg:import:getSession',
  importListSessions: 'mmg:import:listSessions',
  importSetProposalState: 'mmg:import:setProposalState',
  importCommit: 'mmg:import:commit',
  importCancel: 'mmg:import:cancel',
  searchQuery: 'mmg:search:query',
  searchContextPackage: 'mmg:search:contextPackage',
  contextSeedsList: 'mmg:contextSeeds:list',
  contextSeedsUpsert: 'mmg:contextSeeds:upsert',
  contextSeedsRemove: 'mmg:contextSeeds:remove',
  contextSeedsValidate: 'mmg:contextSeeds:validate',
  contextSeedsRebuild: 'mmg:contextSeeds:rebuild',
  contextSeedsCancel: 'mmg:contextSeeds:cancel',
  contextSeedsQuery: 'mmg:contextSeeds:query',
  contextSeedsExpand: 'mmg:contextSeeds:expand',
  contextSeedsGraph: 'mmg:contextSeeds:graph',
  contextSeedsBenchmark: 'mmg:contextSeeds:benchmark',
  contextSeedsExport: 'mmg:contextSeeds:export',
  contextSeedsResolveSource: 'mmg:contextSeeds:resolveSource',
  contextIntelGetState: 'mmg:contextIntel:getState',
  contextIntelUpsertProfile: 'mmg:contextIntel:upsertProfile',
  contextIntelUpsertOverride: 'mmg:contextIntel:upsertOverride',
  contextIntelRunIntegrity: 'mmg:contextIntel:runIntegrity',
  contextIntelRecordMemory: 'mmg:contextIntel:recordMemory',
  contextIntelPromoteMemory: 'mmg:contextIntel:promoteMemory',
  contextIntelSupersedeMemory: 'mmg:contextIntel:supersedeMemory',
  contextIntelReportGap: 'mmg:contextIntel:reportGap',
  contextIntelProposeCuratorTask: 'mmg:contextIntel:proposeCuratorTask',
  contextIntelProposeEvolution: 'mmg:contextIntel:proposeEvolution',
  contextIntelPreviewCompile: 'mmg:contextIntel:previewCompile',
  contextIntelCompileSeed: 'mmg:contextIntel:compileSeed',
  savedSearchList: 'mmg:savedSearch:list',
  savedSearchSave: 'mmg:savedSearch:save',
  savedSearchDelete: 'mmg:savedSearch:delete',
  aiDescribeDisclosure: 'mmg:ai:describeDisclosure',
  aiRunTask: 'mmg:ai:runTask',
  aiDescribeMarketingDisclosure: 'mmg:ai:describeMarketingDisclosure',
  aiRunMarketingGeneration: 'mmg:ai:runMarketingGeneration',
  aiListModels: 'mmg:ai:listModels',
  aiListProposals: 'mmg:ai:listProposals',
  aiSetProposalStatus: 'mmg:ai:setProposalStatus',
  aiApplyProposal: 'mmg:ai:applyProposal',
  aiUpdateMarketingVariant: 'mmg:ai:updateMarketingVariant',
  aiSetMarketingVariantStatus: 'mmg:ai:setMarketingVariantStatus',
  aiApplyMarketingVariant: 'mmg:ai:applyMarketingVariant',
  aiApplyMarketingStrategy: 'mmg:ai:applyMarketingStrategy',
  integrationsList: 'mmg:integrations:list',
  integrationsListProposals: 'mmg:integrations:listProposals',
  integrationsSetProposalStatus: 'mmg:integrations:setProposalStatus',
  integrationsApplyProposal: 'mmg:integrations:applyProposal',
  integrationsSave: 'mmg:integrations:save',
  integrationsDelete: 'mmg:integrations:delete',
  integrationsAudit: 'mmg:integrations:audit',
  integrationsExportContext: 'mmg:integrations:exportContext',
  integrationsImportResult: 'mmg:integrations:importResult',
  integrationsInvoke: 'mmg:integrations:invoke',
  integrationsAuthorizeTool: 'mmg:integrations:authorizeTool',
  githubListBindings: 'mmg:github:listBindings',
  githubSaveBinding: 'mmg:github:saveBinding',
  githubDeleteBinding: 'mmg:github:deleteBinding',
  githubPreviewImport: 'mmg:github:previewImport',
  githubApplyImport: 'mmg:github:applyImport',
  githubTestAccess: 'mmg:github:testAccess',
  jobsList: 'mmg:jobs:list',
  jobsScoreRequest: 'mmg:jobs:scoreRequest',
  jobsProviderPerformance: 'mmg:jobs:providerPerformance',
  intelligenceRecommendations: 'mmg:intelligence:recommendations',
  intelligenceCreateTask: 'mmg:intelligence:createTask',
  globalTrackerSnapshot: 'mmg:globalTracker:snapshot',
  globalTrackerSetTracked: 'mmg:globalTracker:setTracked',
  globalTrackerLibrarySlice: 'mmg:globalTracker:librarySlice',
  motivationDailyQuote: 'mmg:motivation:dailyQuote',
  motivationDeleteQuote: 'mmg:motivation:deleteQuote',
  dailyChecksSnapshot: 'mmg:dailyChecks:snapshot',
  dailyChecksUpsertCategory: 'mmg:dailyChecks:upsertCategory',
  dailyChecksDeleteCategory: 'mmg:dailyChecks:deleteCategory',
  dailyChecksUpsertActivity: 'mmg:dailyChecks:upsertActivity',
  dailyChecksDeleteActivity: 'mmg:dailyChecks:deleteActivity',
  dailyChecksReorderActivities: 'mmg:dailyChecks:reorderActivities',
  dailyChecksReorderCategories: 'mmg:dailyChecks:reorderCategories',
  dailyChecksToggle: 'mmg:dailyChecks:toggle',
  dailyChecksSetDay: 'mmg:dailyChecks:setDay',
  dailyChecksSetNote: 'mmg:dailyChecks:setNote',
  dailyChecksResonance: 'mmg:dailyChecks:resonance',
  dailyChecksRenameDomain: 'mmg:dailyChecks:renameDomain',
  metricsAnalytics: 'mmg:metrics:analytics',
  metricsAddObservation: 'mmg:metrics:addObservation',
  reportsGenerate: 'mmg:reports:generate',
  reportsSave: 'mmg:reports:save',
  reportsListDailyChecks: 'mmg:reports:listDailyChecks',
  reportsRead: 'mmg:reports:read',
  gitStatus: 'mmg:git:status',
  gitDiff: 'mmg:git:diff',
  systemSafeMode: 'mmg:system:safeMode',
  systemSetSafeMode: 'mmg:system:setSafeMode',
  systemBackup: 'mmg:system:backup',
  systemListBackups: 'mmg:system:listBackups',
  systemRestore: 'mmg:system:restore',
  systemMigrate: 'mmg:system:migrate',
  systemSourceAvailability: 'mmg:system:sourceAvailability',
  systemConflictCopies: 'mmg:system:conflictCopies',
  systemDiagnostics: 'mmg:system:diagnostics',
  appGetInfo: 'mmg:app:getInfo',
  appCheckUpdate: 'mmg:app:checkUpdate',
  appInstallUpdate: 'mmg:app:installUpdate',
  appCheckRemoteUpdate: 'mmg:app:checkRemoteUpdate',
  appRequestRemoteUpdate: 'mmg:app:requestRemoteUpdate',
  appInstallRemoteUpdate: 'mmg:app:installRemoteUpdate',
  appRemoteUpdateProgress: 'mmg:app:remoteUpdateProgress',
  appOpenHelp: 'mmg:app:openHelp',
  installAuthStatus: 'mmg:install-auth:status',
  installAuthExportRequest: 'mmg:install-auth:exportRequest',
  installAuthInstallLicence: 'mmg:install-auth:installLicence',
  installAuthSignRequest: 'mmg:install-auth:signRequest',
  installAuthRequestAccess: 'mmg:install-auth:requestAccess',
  installAuthPollTicket: 'mmg:install-auth:pollTicket',
  installAuthRegistry: 'mmg:install-auth:registry',
  installAuthDecide: 'mmg:install-auth:decide',
  installAuthOwnerKeyStatus: 'mmg:install-auth:ownerKeyStatus',
  installAuthImportOwnerKey: 'mmg:install-auth:importOwnerKey',
  installAuthGenerateOwnerKey: 'mmg:install-auth:generateOwnerKey',
  installAuthClearOwnerKey: 'mmg:install-auth:clearOwnerKey',
  supervisorStatus: 'mmg:supervisor:status',
  supervisorRestart: 'mmg:supervisor:restart',
  publicationsScientificPlatforms: 'mmg:publications:scientificPlatforms',
  publicationsScientificShoutouts: 'mmg:publications:scientificShoutouts',
  publicationsScientificVideos: 'mmg:publications:scientificVideos',
  publicationsVerifyLink: 'mmg:publications:verifyLink',
  publicationsVerifyPromotion: 'mmg:publications:verifyPromotion',
  publicationsVerifyAll: 'mmg:publications:verifyAll',
  publicationsVerifyAllShoutouts: 'mmg:publications:verifyAllShoutouts',
  publicationsVerifyAllVideos: 'mmg:publications:verifyAllVideos',
  publicationsScoreAppeal: 'mmg:publications:scoreAppeal',
} as const;

export type AppInfo = {
  version: string;
  packaged: boolean;
  schemaVersion: string;
};

/** Device Access Manager registry view (licence blobs omitted). */
export type InstallAuthRegistryViewDto = {
  signingReady: boolean;
  canManage: boolean;
  pending: Array<{
    id: string;
    fingerprint: string;
    computerName: string;
    appVersion?: string;
    requestedAt: string;
    expiresAt: string;
  }>;
  granted: Array<{
    fingerprint: string;
    computerName: string;
    tier: 'operator' | 'admin';
    purpose: 'production' | 'development' | 'test';
    grantedAt: string;
    grantedByLabel: string;
  }>;
  blocked: Array<{
    fingerprint: string;
    computerName: string;
    note?: string;
    blockedAt: string;
  }>;
  audit: Array<{
    at: string;
    actorFingerprint: string;
    actorLabel: string;
    action: string;
    targetFingerprint: string;
    detail?: string;
  }>;
};

export type TelegramStatusDto = {
  enabled: boolean;
  tokenConfigured: boolean;
  encryptionAvailable: boolean;
  polling: 'stopped' | 'polling' | 'backoff' | 'conflict';
  bot: { id: number; username: string } | null;
  owner: { userId: number; chatId: number; label: string } | null;
  pairing: { expiresAt: string; link: string | null; pending: { userId: number; chatId: number; label: string } | null } | null;
  libraries: Array<{ id: string; name: string }>;
  conversations: Array<{ id: string; title: string }>;
  defaultLibraryId: string | null;
  defaultConversationId: string | null;
  notifications: { completed: boolean; failed: boolean; approvals: boolean };
  message: string;
  held: Array<{ updateId: number; summary: string; at: string; text?: string; kind?: 'message' | 'button' }>;
  uncertain: Array<{ updateId: number; summary: string; at: string }>;
};

export type RemoteAppUpdateDto = {
  ok: boolean;
  role: 'home' | 'client' | 'none';
  phase: 'idle' | 'building' | 'ready' | 'failed' | 'current' | 'available' | 'outdated';
  message: string;
  version: string | null;
  fileName: string | null;
  /** True when the client should ask home to build/publish (same PE publish path). */
  canRequestPublish?: boolean;
};

/** Progress while downloading the home installer (bytes may be 0 until first chunk). */
export type RemoteAppUpdateProgressDto = {
  phase: 'starting' | 'downloading' | 'verifying' | 'launching' | 'done' | 'error';
  receivedBytes: number;
  totalBytes: number;
  percent: number | null;
  message: string;
};

export type AppUpdateCheckDto = {
  ok: boolean;
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string | null;
  installerPath: string | null;
  installerName: string | null;
  source: string | null;
  message: string;
};

export type LibraryStatus = {
  open: boolean;
  root: string | null;
  libraryId: string | null;
  name: string | null;
  entityCount: number;
  isFixture: boolean;
  /** Where this library lives. Absent on older callers means this computer. */
  location?: 'local' | 'remote';
  /** Compact owner shown in the library selector. */
  placeLabel?: string | null;
  ownerLabel?: string | null;
  availability?: 'ready' | 'offline' | 'denied' | 'checking' | 'closed';
  availabilityMessage?: string | null;
};

export type OpenLibraryResult =
  | { ok: true; status: LibraryStatus }
  | { ok: false; error: string };

export type LibrarySummaryDto = {
  root: string;
  name: string;
  id: string;
  schemaVersion: string;
  location?: 'local' | 'remote';
  ownerLabel?: string;
  available?: boolean;
  availabilityMessage?: string | null;
  accentColor?: string;
  iconDataUrl?: string;
  /** A fictional demo organisation. */
  demo?: boolean;
};

export type ListAvailableLibrariesResult = {
  home: string | null;
  libraries: LibrarySummaryDto[];
  paired?: boolean;
  serverConnected?: boolean;
  connectionMessage?: string | null;
};

export type LibraryAccessStatusDto = {
  instanceId: string;
  instanceLabel: string;
  server: {
    enabled: boolean;
    listenHost: string;
    port: number;
    running: boolean;
    tokenConfigured: boolean;
    error: string | null;
  };
  paired: {
    baseUrl: string;
    label: string;
    connected: boolean;
    message: string | null;
  } | null;
};

export type PickLibrariesHomeResult =
  | {
      ok: true;
      home: string | null;
      libraries: LibrarySummaryDto[];
      opened?: LibraryStatus;
    }
  | { ok: false; error: string; cancelled?: boolean };

export type CreateLibraryResult =
  | { ok: true; status: LibraryStatus }
  | { ok: false; error: string; cancelled?: boolean };

export type RenameLibraryResult =
  | { ok: true; summary: LibrarySummaryDto }
  | { ok: false; error: string };

export type DeleteLibraryResult =
  | { ok: true; mode: 'unlinked' | 'deleted' }
  | { ok: false; error?: string; cancelled?: boolean };

export type RelocateLibraryResult =
  | { ok: true; libraries: LibrarySummaryDto[] }
  | { ok: false; error: string; cancelled?: boolean };

export type LibraryProfileImageKind = 'logo' | 'logoLight' | 'icon' | 'banner' | 'heroImage';

export type DemoLocalSettingsDto = {
  /** Live model calls are off until someone turns them on for this demo. */
  liveAi: boolean;
  liveAiBudgetUsd: number;
  presentationMode: boolean;
};

export type DemoStatusDto = {
  packageId: string;
  packageVersion: string;
  instance?: string;
  settings: DemoLocalSettingsDto;
  /** External actions demo isolation stopped in this library. */
  blockedActions: number;
};

export type LibraryProfileDto = {
  profile: LibraryProfile;
  /** Fields that were ignored because they were invalid. */
  issues: Array<{ field: string; message: string }>;
  exists: boolean;
  /** Image fields as data URLs, read from the library. */
  assets: Partial<Record<LibraryProfileImageKind, string>>;
  demo: DemoStatusDto | null;
};

export type LibraryProfileSaveResult =
  | { ok: true; profile: LibraryProfileDto }
  | { ok: false; message: string; cancelled?: boolean };

export type DemoPackageDto = {
  id: string;
  version: string;
  name: string;
  industry: string;
  summary: string;
  tagline?: string;
  accentColor?: string;
  iconDataUrl: string;
  bannerDataUrl: string;
  counts: { employees: number; projects: number; tasks: number; documents: number; decisions: number; externals: number; events: number; scenarios: number };
  installed: Array<{ root: string; name: string; instance?: string; open: boolean }>;
};

export type DemoCoverageRowDto = {
  moduleId: string;
  route: string;
  visible: boolean;
  ok: boolean;
  sources: Array<{ label: string; count: number; minimum: number; ok: boolean }>;
};

export type DemoValidateResult =
  | { ok: true; valid: boolean; findings: FindingRow[]; coverage: DemoCoverageRowDto[]; message: string }
  | { ok: false; message: string };

export type DemoScenarioMode = 'guided' | 'manual' | 'deterministic' | 'live_ai';

export type DemoScenarioRunDto = {
  id: string;
  scenarioId: string;
  mode: DemoScenarioMode;
  startedAt: string;
  workSpecId?: string;
};

export type DemoScenarioDto = {
  id: string;
  title: string;
  problem: string;
  initialState: string;
  prompt: string;
  coordinatorEmployeeId: string;
  coordinatorName: string;
  capabilities: string[];
  successCriteria: Array<{ id: string; text: string }>;
  verification: string;
  requiredAccess: string[];
  inferenceBudgetUsd: number;
  affectedRecords: Array<{ id: string; title: string; entityType: string }>;
  runs: DemoScenarioRunDto[];
};

export type DemoCriterionResultDto = {
  id: string;
  text: string;
  status: 'passed' | 'failed' | 'needs_review';
  evidence: string;
};

export type DemoScenarioVerificationDto = {
  passed: boolean;
  needsReview: boolean;
  criteria: DemoCriterionResultDto[];
};

export type EntitySummary = {
  id: string;
  entityType: string;
  path: string;
  title?: string;
  status?: string;
  priority?: string;
  ipId?: string;
  assetId?: string;
  assetType?: string;
  code?: string;
  displayOrder?: number;
  /** Absolute path to linked LSM Studio project (assets). */
  lsmProject?: string;
  /** Absolute path to external working folder (assets). */
  externalAssetFolder?: string;
  /** Folder, file, URL, and GitHub links (assets). */
  externalLinks?: Array<{
    id: string;
    kind: 'external_folder' | 'external_file' | 'url' | 'github_repo';
    value: string;
    label?: string;
  }>;
  /** Destination opened from the asset type label. */
  openLink?: {
    id: string;
    kind: 'document' | 'url' | 'github_repo' | 'external_file' | 'external_folder' | 'wiki_page';
    value: string;
    label?: string;
  };
  health?: string;
  phase?: string;
  nextAction?: string;
  urgency?: string;
  dueAt?: string;
  startsAt?: string;
  endsAt?: string;
  scheduledAt?: string;
  publishedAt?: string;
  projectId?: string;
  campaignId?: string;
  approvalState?: string;
  channel?: string;
  destinationKey?: string;
  transportStatus?: string;
  transportOutOfSync?: boolean;
  tags?: string[];
  channels?: string[];
  marketingProfileId?: string;
  sourceIdeaId?: string;
  metricId?: string;
  promotionId?: string;
  observedAt?: string;
};

export type EntityDetail = {
  summary: EntitySummary;
  record: Record<string, unknown>;
  absolutePath: string;
  revision: string;
};

export type CoverageRow = {
  assetId: string;
  kind: 'publication' | 'promotion' | 'media';
  expectation: string;
  state: 'satisfied' | 'planned' | 'scheduled' | 'missing' | 'unassessed' | 'not_applicable';
  evidence?: string;
  relatedIds?: string[];
};

export type FindingRow = {
  severity: string;
  code: string;
  message: string;
  path?: string;
  entityId?: string;
};

/** Named AI endpoint profiles; all talk OpenAI-compatible HTTP. */
export type AiConnectionProvider =
  | 'openai'
  | 'gemini'
  | 'openrouter'
  | 'lm_studio'
  | 'custom';

export type AiConnection = {
  id: string;
  name: string;
  provider: AiConnectionProvider;
  baseUrl: string;
  model: string;
  /** Plaintext in memory / IPC; encrypted per-connection on disk. */
  apiKey: string;
};

export const DAILY_CHECKS_MAX_RESONANCE_DOMAINS = 8;

export const DEFAULT_DAILY_CHECKS_RESONANCE_DOMAINS = [
  'Physical',
  'Creative',
  'Connected',
  'Cognitive',
] as const;

/** A Lucide icon export name, e.g. `Dumbbell`, `Brain`, or `Orbit`. */
export type DailyChecksBalanceIconKey = string;

export type MarketingMetricsSchedulerState =
  | 'disabled'
  | 'idle'
  | 'running'
  | 'paused';

export type MarketingMetricsSchedulerPersistedStateDto = {
  enabled: boolean;
  intervalMinutes: number;
  state: MarketingMetricsSchedulerState;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  lastCampaignCount: number;
};

/** Domain-name keys are stored lower-case so renaming/casing stays predictable. */
export const DEFAULT_DAILY_CHECKS_RESONANCE_DOMAIN_ICONS: Record<
  string,
  DailyChecksBalanceIconKey
> = {
  physical: 'Dumbbell',
  creative: 'Palette',
  connected: 'Users',
  cognitive: 'Brain',
};

/** Starter journal topics. Settings replaces this list. */
export const DEFAULT_JOURNAL_TOPICS = [
  'Notes',
  'Guides',
  'Updates',
];

export function normalizeJournalTopics(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_JOURNAL_TOPICS];
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const name = item.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    topics.push(name);
  }
  return topics;
}

export type AppSettings = {
  theme: 'dark' | 'light';
  libraryRoot: string | null;
  /** Unused. Libraries are not kept under one parent folder. */
  librariesHome: string | null;
  /** Preferred parent folder for fictional demo organisations (separate from production libraries). */
  demoLibrariesHome: string | null;
  /**
   * Shipped sample package ids already materialised once under the demo home.
   * Used so upgrades do not recreate samples the user deleted.
   */
  shippedDemoPackageIds: string[];
  /**
   * Sample package ids the user removed (or declined). Never auto-ship again.
   */
  dismissedDemoPackageIds: string[];
  /** Recently opened library roots (most recent first), capped at 8. */
  recentLibraries: string[];
  /** Libraries included in Global Tracker. Each entry is that library’s own folder. */
  trackedLibraryRoots: string[];
  /**
   * Home libraries included in Global Tracker. Null means every paired home library
   * until Tracked libraries is saved.
   */
  trackedRemoteLibraryIds: string[] | null;
  /** This computer's copy of the Dropbox folder that holds Documents. */
  documentsDropboxRoot: string | null;
  /** Absolute path to an LSM Studio install. Empty until the user chooses a folder. */
  lsmStudioRoot: string | null;
  density: 'comfortable' | 'compact';
  aiEnabled: boolean;
  /** Saved AI endpoints — switch without losing URL/key/model. */
  aiConnections: AiConnection[];
  /** Which connection powers AI tasks; null if none. */
  aiActiveConnectionId: string | null;
  /**
   * Mirrored from the active connection for back-compat with older IPC callers.
   * Always `openai_compatible` at runtime.
   */
  aiProvider: 'openai_compatible';
  aiBaseUrl: string;
  aiModel: string;
  aiApiKey: string;
  /**
   * Optional AI connection id for Jarvis (owner dialog). Empty/null = active connection.
   */
  jarvisConnectionId: string | null;
  /** Optional model override for Jarvis. Empty = connection/model default. */
  jarvisModel: string;
  /** Voice duplex, voice, and speech rate for the Jarvis owner dialog. */
  jarvisVoice: JarvisVoiceSettings;
  /** Live Web Access configuration (enabled toggle, preferred search provider, key presence flags). */
  webAccess: WebAccessSettings;
  safeMode: boolean;
  pathAliases: Record<string, string>;
  /** Score percentage that maps to max green in Daily Checks (1-100, default 100). */
  dailyChecksScoreGreenAtPct: number;
  /** Font size (px) for vertical activity column titles (10–28, default 16). */
  dailyChecksActivityFontPx: number;
  /** Resonance radar domains for Daily Checks activities (1–8 entries). */
  dailyChecksResonanceDomains: string[];
  /** Lower-case Balance domain name → user-selected Lucide icon key. */
  dailyChecksResonanceDomainIcons: Record<string, DailyChecksBalanceIconKey>;
  /**
   * Balance domains monitored for substrate-strain alerts (user-selected).
   * A domain triggers the alert when none of its activities are checked
   * for 3 consecutive recorded days. Empty means no strain monitoring.
   * Must be a subset of resonance domains.
   */
  dailyChecksStrainDomains: string[];
  /** Opt-in automatic Buffer metrics refresh; disabled by default. */
  marketingMetricsScheduler: MarketingMetricsSchedulerPersistedStateDto;
  /**
   * Local folder of installer builds, or (later) an HTTP(S) feed URL.
   * Empty = try the repo-root `releases/` folder when present.
   */
  updateSource: string;
  /** Optional docs / GitHub URL opened from Settings → About → Help. */
  helpUrl: string;
  /**
   * Public journal topics. An article may use one or more.
   * Missing settings fall back to the starter topic list.
   */
  journalTopics: string[];
  /**
   * Channels that can receive a reworded remix of a journal article.
   * The website itself is the parent publication and is not a remix target.
   */
  journalRemixTargets: JournalRemixTarget[];
  /**
   * Shared destinations for journal remixes and campaign promotions.
   * Absent until the first load builds it from remix targets and provider mappings.
   */
  integrationChannels?: IntegrationChannel[];
  /**
   * Fixed offset written into journal timestamps, such as +11:00.
   * Date and time fields use it and do not show it.
   */
  journalTimeOffset: string;
  /**
   * How long an editor waits after the last change before writing the file.
   * A disk change loads immediately while nothing is unsaved.
   * A conflict can happen only during this wait.
   */
  editorSaveDelayMs: number;
  /** True when an encrypted Medium integration token is stored. The token itself is not sent to the window. */
  mediumTokenConfigured: boolean;
  /** True when a newsletter admin token is stored. The token itself is not sent to the window. */
  newsletterAdminTokenConfigured: boolean;
  /** Electron accelerator for Screenshot → Cosner (global). */
  screenshotShortcut: string;
  /** Preferred capture mode for the global shortcut. */
  screenshotCaptureMode: 'region' | 'window' | 'screen' | 'all_monitors';
  /** Open the floating composer after each capture. */
  screenshotOpenComposer: boolean;
  /** Optional employee id override; empty means Chief of Staff / Cosner. */
  screenshotDestinationEmployeeId: string;
  /** Soft cap on attachments per capture draft. */
  screenshotMaxAttachments: number;
  /** Last floating composer bounds. */
  screenshotComposerBounds: { x: number; y: number; width: number; height: number } | null;
};

export type JournalRemixTarget = {
  id: string;
  label: string;
};

export type IntegrationChannel = {
  id: string;
  label: string;
  platform: string;
  providerId: string;
  destinationKey?: string;
};

const INTEGRATION_PROVIDER_IDS = new Set(['buffer', 'manual', 'bluesky', 'mastodon', 'linkedin', 'none']);

export function normalizeIntegrationChannels(value: unknown): IntegrationChannel[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const channels: IntegrationChannel[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { id?: unknown; label?: unknown; platform?: unknown; providerId?: unknown; destinationKey?: unknown };
    const label = typeof row.label === 'string' ? row.label.trim() : '';
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const platform = typeof row.platform === 'string' ? row.platform.trim() : '';
    if (!label || !id || !platform || id === 'mmg_website' || platform === 'mmg_website' || seen.has(id)) continue;
    seen.add(id);
    const providerId = typeof row.providerId === 'string' && INTEGRATION_PROVIDER_IDS.has(row.providerId) ? row.providerId : 'none';
    const destinationKey = typeof row.destinationKey === 'string' && row.destinationKey.trim() ? row.destinationKey.trim() : undefined;
    channels.push({ id, label, platform, providerId, ...(destinationKey ? { destinationKey } : {}) });
  }
  return channels;
}

export const DEFAULT_JOURNAL_REMIX_TARGETS: JournalRemixTarget[] = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'medium', label: 'Medium' },
  { id: 'substack', label: 'Substack' },
  { id: 'newsletter', label: 'Newsletter' },
];

/** The first shipped remix list. An untouched copy is replaced by the current defaults. */
const PREVIOUS_JOURNAL_REMIX_TARGETS: JournalRemixTarget[] = [
  { id: 'medium', label: 'Medium' },
  { id: 'substack', label: 'Substack' },
  { id: 'newsletter', label: 'Newsletter' },
  { id: 'linkedin', label: 'LinkedIn' },
];

/** Fixed clock offset for journal dates. A new install starts at UTC. */
export const DEFAULT_JOURNAL_TIME_OFFSET = '+00:00';

export const DEFAULT_EDITOR_SAVE_DELAY_MS = 600;
export const MIN_EDITOR_SAVE_DELAY_MS = 200;
export const MAX_EDITOR_SAVE_DELAY_MS = 5000;

export function normalizeEditorSaveDelayMs(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_EDITOR_SAVE_DELAY_MS;
  return Math.min(MAX_EDITOR_SAVE_DELAY_MS, Math.max(MIN_EDITOR_SAVE_DELAY_MS, Math.round(parsed)));
}

export function normalizeJournalTimeOffset(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_JOURNAL_TIME_OFFSET;
  const text = value.trim().toUpperCase().replace(/^UTC|^GMT/, '').replace(/\s+/g, '');
  if (text === 'Z' || text === '0' || text === '+0' || text === '+00' || text === '+0000') return '+00:00';
  const match = text.match(/^([+-])?(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) return DEFAULT_JOURNAL_TIME_OFFSET;
  const hours = Number(match[2]);
  const minutes = Number(match[3] ?? '0');
  if (hours > 14 || minutes > 59) return DEFAULT_JOURNAL_TIME_OFFSET;
  const sign = match[1] === '-' ? '-' : '+';
  return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

const JOURNAL_WALL_CLOCK = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?/;

function wallClockInOffset(instant: number, offset: string): { date: string; time: string; seconds: string } {
  const safe = normalizeJournalTimeOffset(offset);
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(safe);
  const sign = match?.[1] === '-' ? -1 : 1;
  const minutes = sign * (Number(match?.[2] ?? '0') * 60 + Number(match?.[3] ?? '0'));
  const wall = new Date(instant + minutes * 60_000).toISOString();
  return { date: wall.slice(0, 10), time: wall.slice(11, 16), seconds: wall.slice(17, 19) };
}

/** Date and time in the journal offset. The offset itself stays out of the fields. */
export function splitJournalTimestamp(value: string | null | undefined, offset: string = DEFAULT_JOURNAL_TIME_OFFSET): { date: string; time: string; seconds: string } {
  const text = (value ?? '').trim();
  if (!text) return { date: '', time: '', seconds: '00' };
  const instant = Date.parse(text);
  if (Number.isNaN(instant)) {
    const match = text.match(JOURNAL_WALL_CLOCK);
    if (!match) return { date: '', time: '', seconds: '00' };
    return { date: match[1] ?? '', time: match[2] ?? '', seconds: match[3] ?? '00' };
  }
  return wallClockInOffset(instant, offset);
}

export function joinJournalTimestamp(date: string, time: string, offset: string, seconds = '00'): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  const clock = /^(\d{2}:\d{2})/.exec(time)?.[1] ?? '';
  if (!day || !clock) return '';
  const secs = /^\d{2}$/.test(seconds) ? seconds : '00';
  return `${day}T${clock}:${secs}${normalizeJournalTimeOffset(offset)}`;
}

/** Date and time for tables and history, without the stored offset. */
export function formatJournalTimestamp(value: string | null | undefined, offset: string = DEFAULT_JOURNAL_TIME_OFFSET): string {
  const parts = splitJournalTimestamp(value, offset);
  return parts.date ? `${parts.date} ${parts.time}` : (value ?? '');
}

export function normalizeJournalRemixTargets(value: unknown): JournalRemixTarget[] {
  if (!Array.isArray(value)) return DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => ({ ...target }));
  const seen = new Set<string>();
  const targets: JournalRemixTarget[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { id?: unknown; label?: unknown };
    const label = typeof row.label === 'string' ? row.label.trim() : '';
    const rawId = typeof row.id === 'string' ? row.id.trim().toLowerCase() : '';
    const id = rawId || label.toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
    if (!label || !id || id === 'mmg_website' || seen.has(id)) continue;
    seen.add(id);
    targets.push({ id, label });
  }
  if (
    targets.length === PREVIOUS_JOURNAL_REMIX_TARGETS.length &&
    targets.every((target, index) => {
      const previous = PREVIOUS_JOURNAL_REMIX_TARGETS[index];
      return target.id === previous?.id && target.label === previous.label;
    })
  ) {
    return DEFAULT_JOURNAL_REMIX_TARGETS.map((target) => ({ ...target }));
  }
  return targets;
}

export type UiState = {
  lastRoute: string;
  selectedEntityId: string | null;
  /** IP Explorer filter bar — persisted across sessions. */
  ipExplorerView?: IpExplorerViewState;
  /** Coverage filter bar — persisted across sessions. */
  coverageView?: CoverageViewState;
  /** Executive Dashboard recommendations — persisted across sessions. */
  dashboardView?: DashboardViewState;
  /** Tasks filter bar — persisted across sessions. */
  tasksView?: TasksViewState;
  /** Documents catalogue UI — persisted across sessions. */
  documentsView?: DocumentsViewState;
  /** Daily Checks UI — persisted across sessions. */
  dailyChecksView?: DailyChecksViewState;
  /** Marketing Studio tab and filters — persisted across sessions. */
  marketingView?: MarketingViewState;
  /** Journal editor layout — persisted across sessions. */
  journalView?: JournalViewState;
  /** Wiki editor: visual page or Markdown source. Chosen by the user, kept across restarts. */
  wikiView?: WikiViewState;
  /** Organization (Workforce) mid/detail split — shared across Organization tabs. */
  organizationView?: OrganizationViewState;
  /** Workspace chat / detail split and the detail tab. */
  workspaceView?: WorkspaceViewState;
  /** Skills bank Discover / Installed list–detail split. */
  skillsView?: SkillsViewState;
  /** Memory Explorer lens, view mode (table/cards/graph/etc.), and sort — persisted across restarts. */
  memoryExplorerView?: MemoryExplorerViewState;
};

export type MemoryExplorerLens = 'business' | 'wiki' | 'workforce' | 'gaps' | 'engineering' | 'all';
export type MemoryExplorerMode = 'table' | 'cards' | 'graph' | 'timeline' | 'impact' | 'contradictions' | 'archaeology';

export type MemoryExplorerViewState = {
  lens: MemoryExplorerLens;
  viewMode: MemoryExplorerMode;
  sortBy: 'connections' | 'title' | 'kind' | 'updated';
  sortDir: 'asc' | 'desc';
  kindFilter: string;
  graphLayout?: string;
};

export type WorkspaceSideTab = 'session' | 'assignments' | 'projects';

/** Session log activity buckets for the Workspace filter toggles. */
export type SessionActivityFilterKey = 'file' | 'diff' | 'shell' | 'check' | 'note' | 'tool';

export type WorkspaceViewState = {
  /** Chat pane width as % of the chat + detail split (42–78). */
  chatPercent: number;
  sideTab: WorkspaceSideTab;
  /** Activity types hidden in the Session feed. Empty / missing = show all. */
  sessionHiddenTypes?: SessionActivityFilterKey[];
  /** Width in pixels of the left People sidebar rail (180–440). */
  railWidthPx?: number;
  /** Department unit IDs collapsed in the People sidebar rail. */
  collapsedUnitIds?: string[];
  /** Detail density of the People sidebar rail: 'minimal' (single-line) or 'full' (subtitles + position headers). */
  sidebarDetail?: 'minimal' | 'full';
};

export type OrganizationViewState = {
  /** Mid (chart/list) pane width as % of the Organization split (35–75). */
  splitMidPercent: number;
  /** Employee inspector budget section. Closed until the user opens it. */
  employeeBudgetOpen: boolean;
};

export type SkillsViewState = {
  /** List pane width as % of the Skills split (24–55). */
  splitListPercent: number;
};

export type WikiViewState = {
  markdownViewMode: 'preview' | 'source';
  /** Folders left open. A folder with no saved state starts collapsed. */
  expandedFolderPaths?: string[];
  /** Vault-relative page that was open. */
  selectedPath?: string;
  /** Owner read/unread filter pill selection. */
  readFilter?: 'all' | 'unread' | 'read';
};

export type DailyChecksViewState = {
  /** Left (grid) pane width as % of the Daily Checks split (35–80). */
  splitListPercent: number;
};

export type JournalListSortKey =
  | 'title'
  | 'slug'
  | 'publishedAt'
  | 'updatedAt'
  | 'category'
  | 'editorial'
  | 'visibility'
  | 'sync';

export type JournalViewState = {
  editorMode: 'source' | 'split' | 'preview';
  mediaView: 'grid' | 'list';
  panel: 'edit' | 'media' | 'publishing' | 'remix';
  /** Fields column width as a percentage of the article workspace. */
  fieldsPercent: number;
  /** Source column width as a percentage of the editor area, when split with preview. */
  sourcePercent: number;
  /** Blog left open. Empty uses Meaningfulness. */
  blogId: string;
  topic: string;
  editorial: string;
  visibility: string;
  sortKey: JournalListSortKey;
  sortDir: 'asc' | 'desc';
  /** Articles shown on one page of the blog list. */
  pageSize: 10 | 25 | 50 | 100;
  /** Images shown on one page of the media library. */
  mediaPageSize: 10 | 25 | 50;
};

export type MarketingStudioTab =
  | 'overview'
  | 'strategy'
  | 'content'
  | 'calendar'
  | 'opportunities'
  | 'workforce'
  | 'approvals'
  | 'performance'
  | 'insights'
  | 'mailing';

export type MarketingViewState = {
  tab: MarketingStudioTab;
  /** Last Campaign opened in Studio, used to restore the Strategy workspace. */
  lastCampaignId: string;
  campaignStatusFilter:
    | 'current'
    | 'all'
    | 'planned'
    | 'active'
    | 'completed'
    | 'cancelled'
    | 'archived';
  promotionCampaignFilter: string;
  promotionApprovalFilter: string;
  promotionDeliveryFilter: string;
  promotionChannelFilter: string;
  promotionAssetFilter: string;
  promotionScheduleFilter: 'all' | 'upcoming' | 'past' | 'unscheduled';
  promotionGroupBy:
    | 'campaign'
    | 'approval'
    | 'delivery'
    | 'channel'
    | 'asset'
    | 'scheduled_date';
  contentView: 'ideas' | 'library' | 'promotions' | 'profiles';
  ideaCampaignFilter: string;
  ideaTagFilter: string;
  ideaStatusFilter: 'current' | 'all' | 'backlog' | 'promoted' | 'archived';
  promotionTagFilter: string;
};

export type DocumentsViewState = {
  /** Folder relative paths that are collapsed. Missing paths are expanded. */
  collapsedFolderPaths: string[];
  /**
   * Folder relative paths already known to Documents UI.
   * Newly discovered paths (not in this set) default to collapsed.
   */
  seenFolderPaths: string[];
  /**
   * After first successful discovery pass, true — avoids collapsing every
   * existing folder when upgrading into this behavior.
   */
  folderDiscoveryPrimed: boolean;
  /** Left (catalogue) pane width as % of the Documents split (25–75). */
  splitListPercent: number;
  /** Last selected category tab — restored across sessions. */
  selectedCategoryId: string | null;
  /** When true, overlay-hidden entries appear in the tree. */
  showHidden: boolean;
  /** Markdown preview pane: rendered vs source. */
  markdownViewMode: 'preview' | 'source';
  /** HTML preview pane: rendered vs source. */
  htmlViewMode: 'preview' | 'source';
  /** Relative path of the file open in the preview, restored with the tree. */
  selectedRelativePath: string | null;
  /** Code editor wraps long lines. */
  wordWrap: boolean;
};

export type IpExplorerViewState = {
  showArchived: boolean;
  ipFilter: string;
  ipStatus: string;
  assetQ: string;
  assetStatus: string;
  assetType: string;
  /** IP class ids that are collapsed. Missing ids are expanded. */
  collapsedIpIds: string[];
};

export type CoverageViewState = {
  /** When false (default), publication coverage rows are hidden. */
  showPublication: boolean;
  assetQ: string;
  ipId: string;
  kind: string;
  state: string;
  sortColumn: 'rank' | 'asset' | 'kind' | 'expectation' | 'state' | 'evidence';
  sortDir: 'asc' | 'desc';
};

export type DashboardViewState = {
  severity: 'all' | 'critical' | 'urgent' | 'attention' | 'info';
  category: string;
  assetQ: string;
  ipId: string;
  /** When false (default), hide coverage recommendations for publication platforms. */
  showPublication: boolean;
  sortColumn: 'asset' | 'assetType' | 'kind' | 'severity' | 'category' | 'item' | 'reason';
  sortDir: 'asc' | 'desc';
};

export type TasksViewState = {
  showArchived: boolean;
  titleFilter: string;
  taskTypeFilter: string;
  tagsFilter: string;
  statusFilter: string;
  view: 'grouped' | 'grid' | 'list' | 'summary';
  sortColumn: 'rank' | 'title' | 'assignee' | 'status' | 'priority' | 'start' | 'due' | 'deps' | 'taskType' | 'tags';
  sortDir: 'asc' | 'desc';
  /** Status ids whose Grouped-view bands are collapsed (persisted across sessions). */
  collapsedStatusIds: string[];
};

export type SaveEntityInput = {
  id: string;
  record: Record<string, unknown>;
  expectedRevision: string;
};

export type SaveEntityResult =
  | { ok: true; detail: EntityDetail }
  | {
      ok: false;
      code: 'validation_failed' | 'stale_revision' | 'write_failed' | 'not_found';
      message: string;
      findings?: FindingRow[];
      currentRevision?: string;
    };

export type PromotionReviewAction = 'submit' | 'approve' | 'reject' | 'reopen';

export type PromotionReviewInput = {
  promotionId: string;
  action: PromotionReviewAction;
  expectedRevision: string;
};

export type BufferOrganizationDto = { id: string; name: string };

export type BufferDiscoveredChannelDto = {
  id: string;
  organizationId: string;
  name: string;
  displayName: string;
  service: string;
  semanticChannel?: string;
  externalLink?: string;
  isQueuePaused: boolean;
  timezone?: string;
  allowedActions: string[];
};

export type BufferDestinationMappingDto = {
  destinationKey: string;
  channel: string;
  bufferChannelId: string;
  organizationId: string;
  label: string;
  availability: 'available' | 'stale';
  service?: string;
  isQueuePaused?: boolean;
  mappedAt: string;
};

export type PublishingRouteDto = {
  destinationKey: string;
  channel: string;
  providerId: string;
  label: string;
};

export type PublicPublishingAccountDto = {
  id: string;
  providerId: string;
  label: string;
  destinationKey: string;
  channel: string;
};

export type MarketingBufferStatusDto = {
  connected: boolean;
  encryptionAvailable: boolean;
  accountId?: string;
  organizations: BufferOrganizationDto[];
  lastVerifiedAt?: string;
  lastDiscoveryAt?: string;
  channels: BufferDiscoveredChannelDto[];
  mappings: BufferDestinationMappingDto[];
  rateLimit?: {
    retryAfterSeconds?: number;
    pausedUntil?: string;
    windows: Array<{
      name: string;
      remaining?: number;
      resetSeconds?: number;
      limit?: number;
      windowSeconds?: number;
    }>;
  };
  usage?: {
    sessionRequests: number;
    sessionSuppressed: number;
    lastRequestAt?: string;
    pausedUntil?: string;
    byOperation: Array<{ operation: string; count: number }>;
  };
};

export type MarketingBufferResultDto =
  | { ok: true; status: MarketingBufferStatusDto; message?: string }
  | { ok: false; code: string; message: string; status: MarketingBufferStatusDto };

export type BufferDestinationMapInput = {
  destinationKey: string;
  channel: string;
  bufferChannelId: string;
  label?: string;
};

export type MarketingTransportActionDto =
  | 'schedule'
  | 'publish_now'
  | 'update'
  | 'cancel'
  | 'confirm';

export type MarketingTransportOperationDto = {
  id: string;
  promotionId: string;
  expectedRevision: string;
  action: MarketingTransportActionDto | 'reconcile';
  state: 'prepared' | 'submitted' | 'succeeded' | 'failed' | 'indeterminate';
  createdAt: string;
  updatedAt: string;
  fingerprint: string;
  destinationKey?: string;
  remotePostId?: string;
  error?: { code: string; message: string };
  differences?: Array<{ field: string; before: unknown; after: unknown }>;
};

export type MarketingTransportCheckDto = {
  ok: boolean;
  issues: string[];
  fingerprint: string;
  differences: Array<{ field: string; before: unknown; after: unknown }>;
  connection: MarketingBufferStatusDto;
  providerId: string;
  capabilities: string[];
  schedulingMode: 'provider' | 'local' | 'manual';
};

export type MarketingTransportResultDto =
  | {
      ok: true;
      message: string;
      operation?: MarketingTransportOperationDto;
      detail?: EntityDetail;
      candidates?: Array<{ id: string; dueAt?: string; status: string }>;
    }
  | {
      ok: false;
      code: string;
      message: string;
      operation?: MarketingTransportOperationDto;
      candidates?: Array<{ id: string; dueAt?: string; status: string }>;
    };

export type MarketingMetricsSyncErrorDto = {
  code: string;
  message: string;
};

export type MarketingMetricsSyncScopeDto =
  | {
      kind: 'promotion';
      promotionId: string;
    }
  | {
      kind: 'campaign';
      campaignId: string;
      promotionIds: string[];
      totalPromotionCount: number;
      omittedPromotionCount: number;
    };

export type MarketingMetricsSyncCountsDto = {
  promotionsRequested: number;
  promotionsSucceeded: number;
  promotionsPartial: number;
  promotionsFailed: number;
  postsFetched: number;
  definitionsCreated: number;
  observationsCreated: number;
  observationsUnchanged: number;
  observationsCorrected: number;
  unknownMetrics: number;
  writeFailures: number;
};

export type MarketingMetricsSyncPromotionDto = {
  promotionId: string;
  state: 'succeeded' | 'partial' | 'failed';
  effectiveAt?: string;
  effectiveAtSource?: 'metricsUpdatedAt' | 'updatedAt' | 'sentAt';
  counts: Omit<
    MarketingMetricsSyncCountsDto,
    | 'promotionsRequested'
    | 'promotionsSucceeded'
    | 'promotionsPartial'
    | 'promotionsFailed'
  >;
  unknownKeys: string[];
  warnings: string[];
  error?: MarketingMetricsSyncErrorDto;
};

export type MarketingMetricsSyncResultDto = {
  ok: boolean;
  operationId: string;
  scope: MarketingMetricsSyncScopeDto;
  state: 'running' | 'succeeded' | 'partial' | 'failed';
  startedAt: string;
  completedAt: string | null;
  counts: MarketingMetricsSyncCountsDto;
  unknownKeys: string[];
  promotions: MarketingMetricsSyncPromotionDto[];
  warnings: string[];
  error?: MarketingMetricsSyncErrorDto;
};

export type MarketingMetricsSchedulerStatusDto =
  MarketingMetricsSchedulerPersistedStateDto & {
    queueLimit: number;
    runningCampaignId: string | null;
  };

export type WebAnalyticsObservationImportInputDto = {
  campaignId: string;
  provider: string;
  datasetId: string;
  observations: Array<{
    recordId: string;
    metricKey: string;
    metricTitle: string;
    unit: string;
    outcomeKind: 'visit' | 'conversion' | 'other';
    value: number;
    effectiveAt: string;
    utm: {
      source: string;
      medium: string;
      campaign: string;
      content?: string;
      term?: string;
    };
  }>;
};

export type WebAnalyticsObservationImportResultDto = {
  ok: boolean;
  operationId: string;
  created: number;
  unchanged: number;
  corrected: number;
  matched: number;
  unmatched: number;
  ambiguous: number;
  failures: string[];
};

export type MarketingPerformanceMetricDto = {
  metricId: string;
  definitionKey: string;
  title: string;
  unit: string | null;
  aggregation:
    | 'latest'
    | 'latest_per_promotion_sum'
    | 'latest_per_promotion_average'
    | null;
  availability: 'available' | 'unavailable';
  value: number | null;
  effectiveAt: string | null;
  ingestedAt: string | null;
  sourceProviders: string[];
  freshness: {
    state: 'fresh' | 'stale' | 'unavailable';
    asOf: string | null;
    ageMs: number | null;
    staleAfterMs: number;
  };
  stale: boolean;
  formula: string;
  counts: {
    includedPromotions: number;
    excludedPromotions: number;
    includedObservations: number;
    excludedObservations: number;
  };
  promotionValues: Array<{
    promotionId: string;
    promotionTitle: string;
    observationId: string;
    value: number;
    effectiveAt: string;
    ingestedAt: string | null;
    sourceProvider: string | null;
    trend: {
      direction: 'up' | 'down' | 'flat' | 'unavailable';
      previousValue: number | null;
      change: number | null;
      changePercent: number | null;
      previousEffectiveAt: string | null;
    };
  }>;
  exclusions: Array<{
    subject: 'promotion' | 'observation';
    id: string;
    promotionId?: string;
    reason:
      | 'unavailable'
      | 'unlike_definition'
      | 'older_cumulative_snapshot'
      | 'invalid_effective_time'
      | 'missing_promotion'
      | 'not_latest_for_scope'
      | 'unsupported_aggregation';
  }>;
};

export type MarketingCampaignPerformanceSummaryDto = {
  campaignId: string;
  generatedAt: string;
  promotionCount: number;
  metrics: MarketingPerformanceMetricDto[];
  attributionPreparation: {
    state: 'prepared' | 'not_prepared';
    analyticsSourceConfigured: boolean;
    observedVisits: boolean;
    observedConversions: boolean;
    promotions: Array<{
      promotionId: string;
      promotionTitle: string;
      parameters: {
        source?: string;
        medium?: string;
        campaign?: string;
        content?: string;
        term?: string;
      };
    }>;
    webObservations: Array<{
      observationId: string;
      provider: string;
      metricTitle: string;
      outcomeKind: 'visit' | 'conversion' | 'other';
      value: number;
      effectiveAt: string;
      matchState: 'matched' | 'unmatched' | 'ambiguous';
      promotionId?: string;
      promotionTitle?: string;
      candidatePromotionIds: string[];
    }>;
    notice: string;
  };
};

export type MarketingCampaignPerformanceSummaryResultDto =
  | { ok: true; summary: MarketingCampaignPerformanceSummaryDto }
  | ({ ok: false } & MarketingMetricsSyncErrorDto);

export type MarketingInsightsSummaryDto =
  import('@mmg/domain/marketing/marketingInsights').MarketingInsightsSummary;

export type MarketingInsightsSummaryResultDto =
  | { ok: true; summary: MarketingInsightsSummaryDto }
  | { ok: false; code: string; message: string };

export type MarketingAnalysisApplyResultDto =
  | {
      ok: true;
      message: string;
      report: EntityDetail;
      proposal: AiProposalDto;
    }
  | { ok: false; message: string; proposal?: AiProposalDto };

export type CreateEntityInput = {
  entityType:
    | 'company'
    | 'ip'
    | 'source'
    | 'asset'
    | 'publication'
    | 'promotion'
    | 'marketing_idea'
    | 'marketing_profile'
    | 'project'
    | 'sprint'
    | 'task'
    | 'relationship'
    | 'campaign'
    | 'provider'
    | 'rights'
    | 'job_request'
    | 'job_proposal'
    | 'engagement'
    | 'milestone'
    | 'submission'
    | 'review'
    | 'revision'
    | 'payment'
    | 'metric_definition'
    | 'metric_observation'
    | 'organisation'
    | 'contact'
    | 'decision'
    | 'version'
    | 'release'
    | 'distribution'
    | 'report'
    | 'import_session'
    | 'journal_article'
    | 'org_unit'
    | 'position'
    | 'employee'
    | 'assignment_team'
    | 'workforce_proposal'
    | 'workforce_plan'
    | 'workforce_execution'
    | 'workforce_event'
    | 'budget_policy'
    | 'capability_gap'
    | 'agent_intent';
  record: Record<string, unknown>;
  /** Parent IP slug folder name for asset/project/campaign; optional for library-level tasks */
  ipSlug?: string;
  /** Parent asset folder relative path (e.g. ip/lsm-studio/assets/foo) for nested records */
  assetDir?: string;
};

export type RecoveryDraftDto = {
  id: string;
  entityId: string;
  entityType: string;
  targetPath: string;
  record: Record<string, unknown>;
  expectedRevision: string;
  updatedAt: string;
};

export type ImportDuplicateDto = {
  entityId: string;
  entityType: string;
  title?: string;
  signal: string;
  confidence: string;
  evidence: string;
};

export type ImportProposalDto = {
  id: string;
  action: string;
  entityType: string;
  reviewState: string;
  confidence: string;
  title: string;
  proposedRecord: Record<string, unknown>;
  evidence: string[];
  sourcePath?: string;
  duplicates: ImportDuplicateDto[];
  targetHint?: string;
};

export type ImportReportDto = {
  created: number;
  skippedDuplicate: number;
  rejected: number;
  deferred: number;
  failed: number;
  messages: string[];
};

export type ImportSessionDto = {
  id: string;
  importerType: string;
  importerVersion: string;
  status: string;
  sourceLocations: string[];
  targetIpId?: string;
  targetIpSlug?: string;
  startedAt: string;
  completedAt?: string;
  proposals: ImportProposalDto[];
  findings: string[];
  report?: ImportReportDto;
};

export type SearchFacetsDto = {
  entityType?: string;
  status?: string;
  priority?: string;
  ipId?: string;
  assetId?: string;
};

export type SearchQueryDto = {
  q?: string;
  facets?: SearchFacetsDto;
  includeMarkdown?: boolean;
  includeSources?: boolean;
  semantic?: boolean;
  limit?: number;
};

export type SearchHitDto = {
  kind: string;
  entityId: string;
  entityType: string;
  title?: string;
  path: string;
  score: number;
  excerpt?: string;
  provenance?: string;
  blogId?: string;
};

export type SearchResultDto = {
  query: SearchQueryDto;
  hits: SearchHitDto[];
  total: number;
  facets: {
    entityTypes: Array<{ value: string; count: number }>;
    statuses: Array<{ value: string; count: number }>;
    priorities: Array<{ value: string; count: number }>;
  };
};

export type ContextPackageDto = {
  scope: string;
  focusId?: string;
  generatedAt: string;
  bounded: true;
  summary: {
    libraryId: string | null;
    entityCount: number;
    includedIds: string[];
  };
  entities: Array<{
    id: string;
    entityType: string;
    title?: string;
    path: string;
    status?: string;
    record?: Record<string, unknown>;
  }>;
  markdownExcerpts: Array<{
    entityId: string;
    provenance: string;
    excerpt: string;
  }>;
  relationships: Array<{
    id: string;
    type: string;
    fromId: string;
    toId: string;
  }>;
  notes: string[];
};

export type SavedSearchDto = {
  id: string;
  name: string;
  query: SearchQueryDto;
  createdAt: string;
  updatedAt: string;
};

export type AiDisclosureDto = {
  sentExternally: boolean;
  provider: string;
  paths: string[];
  entityCount: number;
  warning: string;
  sourceRecordIds?: string[];
  documentRefs?: MarketingDocumentRefDto[];
  truncated?: boolean;
  contextRecords?: Array<{
    id: string;
    entityType: string;
    title?: string;
    role: string;
  }>;
  marketingProfile?: {
    id: string;
    title: string;
    voiceRuleCount: number;
    exclusionCount: number;
    documentRefs: MarketingDocumentRefDto[];
  };
};

export type MarketingDocumentRefDto = {
  categoryId: string;
  entryId: string;
};

export type MarketingGenerationRequestDto = {
  campaignId: string;
  assetId: string;
  sourceDocuments: MarketingDocumentRefDto[];
  brandGuidance: MarketingDocumentRefDto[];
  ideaIds?: string[];
  channels: string[];
};

export type MarketingVariantPatchDto = {
  title?: string;
  body?: string;
  callToAction?: string;
  targetUrl?: string;
};

export type MarketingVariantStatusDto = 'accepted' | 'rejected';

export type MarketingProposalApplyResultDto = {
  ok: boolean;
  message: string;
  created?: string[];
  proposal?: AiProposalDto;
};

export type AiProposalDto = {
  id: string;
  task: string;
  entityId: string;
  entityType: string;
  status: string;
  createdAt: string;
  provider: string;
  model: string;
  provenance: {
    contextScope: string;
    focusId?: string;
    disclosedPaths: string[];
    sentExternally: boolean;
  };
  payload: Record<string, unknown>;
  validationNotes: string[];
};

export type AiRunTaskResultDto =
  | { ok: true; proposal: AiProposalDto }
  | { ok: false; code: string; message: string };

export type AiListModelsResultDto =
  | { ok: true; models: string[] }
  | { ok: false; code: string; message: string };

export type IntegrationDto = {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  endpointUrl?: string;
  permissions: string[];
  securityReviewAccepted?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type TaskRecordDto = {
  id: string;
  path: string;
  revision: string;
  record: Record<string, unknown>;
};

export type SprintRecordDto = {
  id: string;
  path: string;
  revision: string;
  record: Record<string, unknown>;
};

export type SprintCreateInput = {
  title: string;
  goal?: string;
  projectId?: string;
  ipId?: string;
  startAt?: string;
  endAt?: string;
  capacityHours?: number;
  status?: 'planned' | 'active';
};

export type SprintUpdatePatch = {
  title?: string;
  goal?: string | null;
  projectId?: string | null;
  ipId?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  capacityHours?: number | null;
  summary?: string | null;
  status?: 'planned' | 'active' | 'completed' | 'archived';
};

export type SprintActionResultDto = {
  ok: boolean;
  reason?: string;
  detail?: SaveEntityResult;
};

export type TaskTransitionResultDto = {
  ok: boolean;
  reason?: string;
};

export type ScheduleConflictDto = {
  a: string;
  b: string;
  aTitle?: string;
  bTitle?: string;
  overlapStart: string;
  overlapEnd: string;
};

export type GitRepoStatusDto = {
  repoPath: string;
  relativePath: string;
  branch: string;
  ahead: number;
  behind: number;
  changes: Array<{ status: string; file: string; conflicted: boolean }>;
  clean: boolean;
  error?: string;
};

export type SourceAvailabilityRowDto = {
  sourceId: string;
  title?: string;
  location: string;
  availability: 'available' | 'missing' | 'online_only' | 'empty';
};

export type SafeModeStateDto = { safeMode: boolean; reasons: string[] };

export type RecommendationDto = {
  id: string;
  severity: 'critical' | 'urgent' | 'attention' | 'info';
  category: 'coverage' | 'review' | 'schedule' | 'health' | 'quality' | 'decision';
  title: string;
  reason: string;
  entityId?: string;
  action: {
    type: 'create_task' | 'open_entity' | 'review' | 'none';
    label: string;
    entityId?: string;
    taskDraft?: { title: string; priority?: string; status?: string; assetId?: string; ipId?: string };
  };
};

export type RecommendationSummaryDto = {
  total: number;
  bySeverity: Record<'critical' | 'urgent' | 'attention' | 'info', number>;
  byCategory: Record<string, number>;
};

export type GlobalTrackerPulseDto = {
  openTasks: number;
  overdueTasks: number;
  wipTasks: number;
  blockedTasks: number;
  atRiskProjects: number;
  /** Coverage rows still open (missing / planned / scheduled / unassessed). */
  openCoverageGaps: number;
  /** Ops + coverage recommendations at attention severity or higher. */
  attentionItems: number;
  criticalFindings: number;
  urgentRecommendations: number;
};

export type GlobalTrackerFeedItemDto = {
  id: string;
  libraryRoot: string;
  libraryName: string;
  kind: 'wip' | 'urgent' | 'attention';
  severity: 'critical' | 'urgent' | 'attention' | 'info';
  title: string;
  reason: string;
  entityId?: string;
  entityType?: string;
  status?: string;
  dueAt?: string;
};

export type GlobalTrackerLibraryDto = {
  root: string;
  name: string;
  id: string;
  active: boolean;
  ok: boolean;
  error?: string;
  pulse: GlobalTrackerPulseDto;
};

/** Compact word-cloud pill for Global Tracker — no priority ranking. */
export type GlobalTrackerTaskCloudItemDto = {
  id: string;
  libraryRoot: string;
  libraryName: string;
  entityId: string;
  title: string;
  status?: string;
};

export type GlobalTrackerSnapshotDto = {
  generatedAt: string;
  activeLibraryRoot: string | null;
  trackedLibraryRoots: string[];
  libraries: GlobalTrackerLibraryDto[];
  wip: GlobalTrackerFeedItemDto[];
  attention: GlobalTrackerFeedItemDto[];
  /** All open tasks across tracked libraries, unordered (word-cloud overview). */
  taskCloud: GlobalTrackerTaskCloudItemDto[];
};

export type DailyMotivationQuoteDto = {
  /** Stable bundled-quote fingerprint; null for the built-in fallback. */
  id: string | null;
  ok: boolean;
  text: string;
  author: string;
  /** Work credit from the active quote catalog, when present. */
  work?: string | null;
  source: 'library' | 'fallback';
  dayKey: string;
  fetchedAt: string;
  attributionLabel: string;
  attributionUrl: string | null;
  message?: string;
};

export type DailyChecksActivityDto = {
  id: string;
  title: string;
  /** Optional tooltip / notes for the activity column. */
  description?: string;
  /** Resonance domain — one of settings.dailyChecksResonanceDomains. */
  domain?: string;
  /**
   * When set on a Global activity, this tick is a read-only mirror of the named category:
   * checked iff any activity in that category is checked that day.
   */
  mirrorCategoryId?: string | null;
};

export type DailyChecksCategoryDto = {
  id: string;
  title: string;
  activities: DailyChecksActivityDto[];
  /** Reserved Global category — cannot rename or delete. */
  locked?: boolean;
};

export type DailyChecksCatalogueDto = {
  schemaVersion: string;
  createdAt: string;
  categories: DailyChecksCategoryDto[];
};

export type DailyChecksDayRowDto = {
  day: number;
  isToday: boolean;
  isFuture: boolean;
  checkedActivityIds: string[];
  /** Per-tick notes for this day: activity id → free text. */
  notes: Record<string, string>;
  /** null for future days or when category has no activities */
  scorePct: number | null;
};

export type DailyChecksSnapshotDto = {
  catalogue: DailyChecksCatalogueDto;
  monthKey: string;
  categoryId: string | null;
  activities: DailyChecksActivityDto[];
  days: DailyChecksDayRowDto[];
  viewableMonths: string[];
  canGoPrev: boolean;
  canGoNext: boolean;
  /**
   * Calendar days in the previous month (denominator for priorCheckedDays).
   * 0 when there is no previous calendar month.
   */
  priorDayCount: number;
  /** Activity id → days checked in the previous month. Missing ids are 0. */
  priorCheckedDays: Record<string, number>;
};

export type DailyChecksRadarAxisDto = {
  id: string;
  title: string;
  /** 0–100 for the selected day; null when domain has no activities */
  scorePct: number | null;
};

export type DailyChecksAlertDto = {
  id: string;
  severity: 'warning';
  message: string;
  /** Activities / conditions that triggered the alert. */
  causes?: string[];
  /** Whether the selected date is the current active day. */
  isActiveDay?: boolean;
  /** Collapsed-by-default diagnosis and, when actionable, recovery protocol. */
  detail?: string;
};

export type DailyChecksHistoryPointDto = {
  dayKey: string;
  label: string;
  scorePct: number | null;
};

export type DailyChecksResonanceDto = {
  monthKey: string;
  day: number;
  dayLabel: string;
  overallScorePct: number | null;
  radar: DailyChecksRadarAxisDto[];
  alerts: DailyChecksAlertDto[];
  history: DailyChecksHistoryPointDto[];
};

export type MetricAnalyticsDto = {
  metricId: string;
  key?: string;
  title?: string;
  unit?: string;
  count: number;
  latest: number | null;
  latestAt: string | null;
  previous: number | null;
  delta: number | null;
  deltaPct: number | null;
  min: number | null;
  max: number | null;
  average: number | null;
  target: number | null;
  meetsTarget: boolean | null;
  series: Array<{ observedAt: string; value: number }>;
};

export type JobRecordDto = {
  id: string;
  path: string;
  revision: string;
  record: Record<string, unknown>;
};

export type ProposalScoreDto = {
  proposalId: string;
  providerId: string;
  title?: string;
  amount?: number;
  timelineDays?: number;
  weightedScore: number;
  breakdown: Array<{ key: string; label?: string; raw: number; weight: number; contribution: number }>;
  disqualified: boolean;
  disqualifiedReasons: string[];
  rank: number;
};

export type EvaluationCriterionDto = {
  key: string;
  label?: string;
  weight: number;
  mandatory?: boolean;
};

export type ProviderPerformanceDto = {
  providerId: string;
  engagements: number;
  activeEngagements: number;
  completedEngagements: number;
  totalContractValue: number;
  totalPaid: number;
  submissions: number;
  acceptedSubmissions: number;
  rejectedSubmissions: number;
  acceptanceRate: number | null;
  completionRate: number | null;
};

export type GithubBindingDto = {
  id: string;
  owner: string;
  repo: string;
  ipSlug: string;
  /** True when a PAT is stored for this binding (token itself is never sent to the renderer). */
  hasToken: boolean;
  lastSyncedAt?: string;
};

/** Library documents catalogue document (always external_file Asset Link). */
export type DocumentLinkDto = {
  id: string;
  kind: 'external_file';
  label?: string;
  value: string;
};

export type DocumentOverlayEntryDto = {
  id: string;
  kind: 'file' | 'folder';
  relativePath: string;
  title?: string;
  hidden?: boolean;
  missing?: boolean;
  orphanAbsolutePath?: string;
};

export type DocumentCategoryDto = {
  id: string;
  title: string;
  /** Absolute path to category root folder on disk. Required for explorer listing. */
  rootFolder?: string;
  entries: DocumentOverlayEntryDto[];
};

export type DocumentsCatalogueDto = {
  $schema: string;
  schemaVersion: '2.0.0';
  categories: DocumentCategoryDto[];
};

export type DocumentAdsProjectionStatusDto =
  | 'up_to_date'
  | 'pending'
  | 'unsupported_filesystem'
  | 'permission_denied'
  | 'conflict'
  | 'file_unavailable'
  | 'failed'
  | 'stale'
  | 'not_managed';

export type DocumentAdsCategoryPolicyDto = {
  categoryId: string;
  enabled: boolean;
  writeMfeMeta: boolean;
  includeSummary: boolean;
  includeKeywords: boolean;
  excludeGroups?: string[];
};

export type DocumentAdsProjectionRecordDto = {
  documentId: string;
  absolutePath: string;
  categoryIds: string[];
  status: DocumentAdsProjectionStatusDto;
  fingerprint?: string;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastError?: string;
  mccStreamPresent?: boolean;
  mfeKeysWritten?: string[];
};

export type DocumentAdsStoreDto = {
  schema: 'mcc.document-ads-projection';
  schemaVersion: 1;
  libraryId: string;
  defaultEnabled: boolean;
  defaultWriteMfeMeta: boolean;
  categoryPolicies: DocumentAdsCategoryPolicyDto[];
  projections: DocumentAdsProjectionRecordDto[];
  updatedAt: string;
};

export type DocumentAdsSyncSummaryDto = {
  scanned: number;
  updated: number;
  skipped: number;
  failed: number;
  unsupported: number;
};

export type DocumentsTreeNodeDto = {
  name: string;
  relativePath: string;
  kind: 'file' | 'folder';
  absolutePath: string;
  entryId?: string;
  title?: string;
  hidden?: boolean;
  missing?: boolean;
  children?: DocumentsTreeNodeDto[];
};

export type DocumentSubcategoryDto = {
  id: string;
  title: string;
  documents?: DocumentLinkDto[];
};

export type LocalFilePreviewDto =
  | {
      ok: true;
      kind: 'pdf' | 'image' | 'docx' | 'psd' | 'text' | 'json' | 'html' | 'markdown' | 'css' | 'xml' | 'csv' | 'javascript';
      mime: string;
      dataUrl: string;
      fileName: string;
      /** File size in bytes (for image meta toolbar, etc.). */
      sizeBytes: number;
      /** Present for text previews so a later save can detect a newer copy. */
      revision?: string;
    }
  | { ok: false; message: string; unsupported?: boolean; code?: string };

export type IssuePreviewRowDto = {
  number: number;
  title: string;
  htmlUrl: string;
  state: string;
  updatedAt: string;
  disposition: 'new' | 'update' | 'conflict' | 'linked-unchanged';
  taskId?: string;
  localTitle?: string;
};

export type TaskAnalyticsDto = {
  conflicts: ScheduleConflictDto[];
  flow: {
    throughput: number;
    avgCycleTimeDays: number | null;
    wipByStatus: Record<string, number>;
  };
};

export type LinkVerificationDto = {
  publicationId: string;
  platform: string;
  url: string;
  live: boolean;
  httpStatus: number | null;
  hostMatchesPlatform: boolean;
  articleMatch: 'match' | 'mismatch' | 'unknown';
  matchEvidence: string[];
  checkedAt: string;
  error?: string;
};

export type PublicationAppealScoreDto = {
  publicationId: string;
  overallScore: number;
  abstractAppeal: number;
  clarity: number;
  discoverability: number;
  summary: string;
  suggestions: string[];
  scoredAt: string;
};

export type ScientificPlatformRowDto = {
  platform: string;
  label: string;
  coverageState: string;
  publicationId?: string;
  publicationStatus?: string;
  url?: string;
  doi?: string;
  verification?: LinkVerificationDto;
  latestAppealScore?: number | null;
};

export type PromotionChannelRowDto = {
  channel: string;
  label: string;
  coverageState: string;
  promotionId?: string;
  promotionStatus?: string;
  url?: string;
  verification?: LinkVerificationDto;
};

export type IntegrationProposalDto = {
  id: string;
  integrationId: string;
  status: string;
  createdAt: string;
  title: string;
  kind: string;
  payload: Record<string, unknown>;
};

export type AuditEventDto = {
  id: string;
  at: string;
  integrationId?: string;
  action: string;
  ok: boolean;
  detail: string;
  provider?: string;
  operationId?: string;
  sourceRecordId?: string;
  sourceRevision?: string;
  destinationKey?: string;
  permission?:
    | 'read_context'
    | 'return_proposal'
    | 'export_package'
    | 'import_result'
    | 'marketing_transport';
  status?: 'succeeded' | 'failed' | 'indeterminate';
  safeErrorSummary?: string;
};

export type JournalConnectionStatusDto = {
  blogId: string;
  blogTitle: string;
  blogStatus: 'enabled' | 'disabled' | 'unavailable';
  description: string;
  configured: boolean;
  encryptionAvailable: boolean;
  endpoint: string;
  publicationBucket: string;
  mediaBucket: string;
  prefix: string;
  mediaPrefix: string;
  publicBaseUrl: string;
  siteOrigin: string;
  publicPathPattern: string;
  articleApiPattern: string;
  topics: string[];
  remixTargets: { id: string; label: string }[];
  timeOffset: string;
  guidanceDocumentId: string;
  defaultIpId: string;
  defaultAssetIds: string[];
  writesEnabled: boolean;
  lastTestAt: string | null;
  lastTestResult: 'untested' | 'ok' | 'access_denied' | 'manifest_missing' | 'failed';
  lastTestMessage: string | null;
};

export type BlogSummaryDto = {
  id: string;
  title: string;
  description: string;
  status: 'enabled' | 'disabled' | 'unavailable';
  siteOrigin: string;
  publicPathPattern: string;
  articleApiPattern: string;
  endpoint: string;
  publicationBucket: string;
  mediaBucket: string;
  prefix: string;
  mediaPrefix: string;
  publicBaseUrl: string;
  guidanceDocumentId: string;
  defaultIpId: string;
  defaultAssetIds: string[];
  topics: string[];
  remixTargets: { id: string; label: string }[];
  timeOffset: string;
  configured: boolean;
  writesEnabled: boolean;
};

export type BlogListResultDto = {
  ok: boolean;
  blogs: BlogSummaryDto[];
  message?: string;
};

export type BlogSaveInput = {
  id: string;
  title?: string;
  description?: string;
  status?: 'enabled' | 'disabled' | 'unavailable';
  siteOrigin?: string;
  publicPathPattern?: string;
  articleApiPattern?: string;
  endpoint?: string;
  publicationBucket?: string;
  mediaBucket?: string;
  prefix?: string;
  mediaPrefix?: string;
  publicBaseUrl?: string;
  guidanceDocumentId?: string;
  defaultIpId?: string;
  defaultAssetIds?: string[];
  topics?: string[];
  remixTargets?: { id: string; label: string }[];
  timeOffset?: string;
};

export type BlogMutationResultDto =
  | { ok: true; blog: BlogSummaryDto; message: string }
  | { ok: false; message: string };

export type JournalConnectionResultDto = {
  ok: boolean;
  status: JournalConnectionStatusDto;
  message: string;
};

export type JournalConnectInput = {
  blogId?: string;
  endpoint?: string;
  publicationBucket?: string;
  mediaBucket?: string;
  prefix?: string;
  mediaPrefix?: string;
  publicBaseUrl?: string;
  siteOrigin?: string;
  publicPathPattern?: string;
  articleApiPattern?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  topics?: string[];
  remixTargets?: { id: string; label: string }[];
  timeOffset?: string;
  guidanceDocumentId?: string;
  defaultIpId?: string;
  defaultAssetIds?: string[];
  title?: string;
  description?: string;
  blogStatus?: 'enabled' | 'disabled' | 'unavailable';
  status?: 'enabled' | 'disabled' | 'unavailable';
};

export type JournalArticleRowDto = {
  localId: string | null;
  postId: string;
  title: string;
  slug: string;
  publishedAt: string;
  updatedAt: string | null;
  categories: string[];
  tags: string[];
  remixCount: number;
  editorialStatus: 'draft' | 'in_review' | 'ready' | null;
  publicationState: 'local_only' | 'unpublished' | 'scheduled' | 'published';
  syncState: string;
  publicUrl: string;
  revision: string | null;
  /** Cached 64×64 featured-image icon, or null when this article has no local cover. */
  coverUrl: string | null;
};

export type JournalListResultDto = {
  ok: boolean;
  articles: JournalArticleRowDto[];
  message?: string;
  manifestEtag: string | null;
  manifestGeneration: number | null;
};

export type JournalDetailDto = {
  localId: string;
  revision: string;
  record: import('@mmg/domain').JournalRecord;
  remoteArticle: import('@mmg/domain').JournalArticle | null;
  observedManifestEtag: string | null;
  remoteChanged: boolean;
};

export type JournalMutationResultDto =
  | { ok: true; detail: JournalDetailDto; message?: string }
  | { ok: false; code?: string; message: string; detail?: JournalDetailDto };

export type JournalRemixRewriteInput = {
  targetId: string;
  targetLabel: string;
  permalink: string;
  parent: { title: string; description: string; markdown: string };
  current: { title: string; description: string; markdown: string };
  notes?: string;
  instruction?: string;
  selection?: string;
};

export type JournalRemixRewriteResultDto =
  | { ok: true; title: string; description: string; markdown: string }
  | { ok: false; code: string; message: string };

export type JournalMediumPublishInput = {
  title: string;
  markdown: string;
  canonicalUrl?: string;
  tags?: string[];
};

export type JournalMediumPublishResultDto =
  | { ok: true; postId: string; url: string; visibility: 'draft' }
  | { ok: false; code: string; message: string };

export type JournalSaveInput = {
  blogId?: string;
  localId: string;
  expectedRevision: string;
  title: string;
  editorialStatus: 'draft' | 'in_review' | 'ready';
  notes?: string;
  article: import('@mmg/domain').JournalArticle;
  links?: import('@mmg/domain').JournalRecord['links'];
  remixes?: import('@mmg/domain').JournalRemix[];
};

export type JournalHistoryItemDto = {
  generation: number;
  key: string;
  sha256: string;
  visibility: 'published' | 'unpublished';
  title: string;
  publishedAt: string;
  slug: string;
};

export type JournalMediaSyncState = 'synced' | 'modified' | 'local_only';

export type JournalMediaItemDto = {
  key: string;
  localName: string;
  fileName: string;
  publicUrl: string;
  previewUrl: string;
  contentType: string;
  size: number;
  lastModified: string | null;
  referencedBy: string[];
  syncState: JournalMediaSyncState;
};

export type JournalMediaPageDto = {
  ok: boolean;
  items: JournalMediaItemDto[];
  nextToken: string | null;
  message?: string;
};

export type SoeDatasetConfigDto = {
  file: string;
  identityField: string;
  titleField: string;
  kind: 'records' | 'categories';
  localRecords: number | null;
};

export type SoeConfigDto = {
  id: string;
  title: string;
  slug: string;
  status: 'enabled' | 'disabled';
  siteOrigin: string;
  endpoint: string;
  bucket: string;
  namespace: string;
  assetRoots: string[];
  datasets: SoeDatasetConfigDto[];
  relationships: Record<string, string>;
  sourceGeneration: number | null;
  isolatedGeneration: number | null;
};

export type SoeConfigWriteDto = {
  id: string;
  title: string;
  status: 'enabled' | 'disabled';
  siteOrigin: string;
  endpoint: string;
  bucket: string;
  namespace: string;
  assetRoots: string[];
  datasets: Array<Omit<SoeDatasetConfigDto, 'localRecords'>>;
  relationships: Record<string, string>;
};

export type SoeTestResultDto = {
  ok: boolean;
  message: string;
  aligned?: boolean;
  generation?: number | null;
  published?: Array<{ file: string; records: number }>;
  missingFromPublication?: string[];
  missingFromConfiguration?: string[];
  suggested?: Array<Omit<SoeDatasetConfigDto, 'localRecords'>>;
};

export type SoeSummaryDto = {
  id: string;
  title: string;
  slug: string;
  description: string;
  siteOrigin: string;
  endpoint: string;
  bucket: string;
  namespace: string;
  datasetFiles: string[];
  sourceGeneration: number | null;
  isolatedGeneration: number | null;
};

export type SoeSectionDto = {
  ok: true;
  file: string;
  identityField: string;
  titleField: string;
  kind: 'records' | 'categories';
  sha256: string;
  records: Array<Record<string, unknown>>;
} | { ok: false; message: string };

export type SoeRecordWriteDto = {
  id: string;
  file: string;
  identity?: string;
  /** Which copy to update or remove when the same id appears more than once. Defaults to the first. */
  occurrence?: number;
  record?: Record<string, unknown>;
  expectedSha: string;
};

export type SoeAssetDto = {
  publicPath: string;
  absolutePath: string | null;
  cached: boolean;
  bytes: number | null;
};

export type SoeSyncResultDto = {
  ok: boolean;
  message: string;
  unchanged?: boolean;
  examinedDatasets?: number;
  changedDatasets?: string[];
  uploadedObjects?: number;
  uploadedBytes?: number;
  reusedObjects?: number;
  conflicts?: string[];
  existingRelationshipIssues?: string[];
  introducedRelationshipIssues?: string[];
  generation?: number | null;
  siteOrigin?: string;
};

export type ShellApi = {
  revealInFolder(absolutePath: string): Promise<{ ok: boolean; message?: string }>;
  openPath(absolutePath: string): Promise<{ ok: boolean; message?: string }>;
  openInExternalEditor(absolutePath: string): Promise<{ ok: boolean; message?: string }>;
  /** Open http(s) URL in the system browser. */
  openExternalUrl(url: string): Promise<{ ok: boolean; message?: string }>;
  /** Native folder picker; returns absolute path or null if cancelled. */
  pickDirectory(opts?: { title?: string; defaultPath?: string }): Promise<string | null>;
  /** Native multi-file picker; returns absolute paths (empty if cancelled). */
  pickFiles(opts?: {
    title?: string;
    defaultPath?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<string[]>;
  /** Reveal any absolute existing folder/file in the OS file manager. */
  revealAbsolute(absolutePath: string): Promise<{ ok: boolean; message?: string }>;
  /** Open any absolute existing file/folder with the OS default app (outside library allowed). */
  openAbsolute(absolutePath: string): Promise<{ ok: boolean; message?: string }>;
  /** Pick an LSM project folder matching the asset type (book/article/graphics). */
  pickLsmProject(opts: {
    assetType: string;
    title?: string;
  }): Promise<{ ok: true; path: string; appTitle: string } | { ok: false; error: string; cancelled?: boolean }>;
  /** Launch BookCrafter / ArticleWriter / Illuminator for the linked project. */
  launchLsmProject(opts: {
    assetType: string;
    projectPath: string;
  }): Promise<{ ok: boolean; message: string; appTitle?: string }>;
  previewLocalFile(absolutePath: string): Promise<LocalFilePreviewDto>;
  /** Map a home or alias path onto this computer's Documents Dropbox folder. */
  localisePath(absolutePath: string): Promise<string>;
  /** Resolve a native disk path from a dropped File using Electron webUtils.getPathForFile (returns '' if unavailable). */
  getPathForFile?: (file: File) => string;
};

export type CapsLockStatePayload = {
  held: boolean;
  toggled?: boolean;
  active?: boolean;
  dictationAppActive?: boolean;
};

export type MmgDesktopApi = {
  library: {
    open(root?: string): Promise<OpenLibraryResult>;
    getStatus(): Promise<LibraryStatus>;
    validate(): Promise<{ ok: boolean; findings: FindingRow[] }>;
    rebuildIndex(): Promise<{ entityCount: number }>;
    listAvailable(): Promise<ListAvailableLibrariesResult>;
    pickHome(): Promise<PickLibrariesHomeResult>;
    create(input: { name: string; where?: 'local' | 'server' }): Promise<CreateLibraryResult>;
    rename(input: { root?: string; id?: string; name: string }): Promise<RenameLibraryResult>;
    /**
     * Remove a library from the list (`unlink`) or permanently delete its folder (`delete`).
     * When `mode` is omitted, Library Manager asks which action to take.
     */
    delete(input: { root?: string; id?: string; mode?: 'unlink' | 'delete' }): Promise<DeleteLibraryResult>;
    relocate(input: { from: string }): Promise<RelocateLibraryResult>;
    select(id: string): Promise<OpenLibraryResult>;
  };
  /** Presentation settings of the open library. They change how MCC looks, never what anyone may do. */
  libraryProfile: {
    get(): Promise<LibraryProfileDto | null>;
    save(profile: unknown): Promise<LibraryProfileSaveResult>;
    /** Pick an image file and store it in the library's `brand` folder. */
    importImage(kind: LibraryProfileImageKind): Promise<LibraryProfileSaveResult>;
  };
  demo: {
    catalogue(): Promise<DemoPackageDto[]>;
    home(): Promise<{ home: string }>;
    install(input: { packageId: string; instance?: string; useDemoHome?: boolean }): Promise<CreateLibraryResult>;
    reset(): Promise<{ ok: true; status: LibraryStatus } | { ok: false; message: string; cancelled?: boolean }>;
    remove(input: { root: string }): Promise<{ ok: true } | { ok: false; message: string; cancelled?: boolean }>;
    validate(): Promise<DemoValidateResult>;
    scenarios(): Promise<{ ok: true; scenarios: DemoScenarioDto[] } | { ok: false; message: string }>;
    startScenario(input: { scenarioId: string; mode: DemoScenarioMode }): Promise<{ ok: true; run: DemoScenarioRunDto; message: string } | { ok: false; message: string }>;
    verifyScenario(input: { runId: string }): Promise<{ ok: true; verification: DemoScenarioVerificationDto } | { ok: false; message: string }>;
    setSettings(input: Partial<DemoLocalSettingsDto>): Promise<{ ok: true; demo: DemoStatusDto } | { ok: false; message: string }>;
  };
  libraryAccess: {
    status(): Promise<LibraryAccessStatusDto>;
    pair(input: { baseUrl: string; token: string }): Promise<{ ok: true; status: LibraryAccessStatusDto } | { ok: false; message: string }>;
    unpair(): Promise<LibraryAccessStatusDto>;
    refresh(): Promise<ListAvailableLibrariesResult>;
    configureServer(input: { enabled: boolean; listenHost: string; port: number }): Promise<{ ok: true; status: LibraryAccessStatusDto } | { ok: false; message: string }>;
    revealServerToken(): Promise<{ token: string | null }>;
    detectTailscale(): Promise<{ ipv4: string | null }>;
    addFirewallRule(): Promise<{ ok: boolean; message: string }>;
  };
  entities: {
    query(input: { entityType?: string; ipId?: string }): Promise<EntitySummary[]>;
    get(id: string): Promise<EntityDetail | null>;
    readMarkdown(relativeOrAbsolute: string): Promise<string | null>;
    writeMarkdown(relativeOrAbsolute: string, contents: string): Promise<{ ok: boolean; message?: string }>;
    /** Optional idempotencyKey is used by the phone bridge outbox; desktop IPC ignores it. */
    save(input: SaveEntityInput, options?: { idempotencyKey?: string }): Promise<SaveEntityResult>;
    create(input: CreateEntityInput, options?: { idempotencyKey?: string }): Promise<SaveEntityResult>;
    remove(id: string, mode: 'archive' | 'delete'): Promise<{ ok: boolean; movedTo?: string; message?: string }>;
  };
  tasks: {
    list(): Promise<TaskRecordDto[]>;
    /** Optional idempotencyKey is used by the phone bridge outbox; desktop IPC ignores it. */
    transition(id: string, to: string, options?: { idempotencyKey?: string }): Promise<TaskTransitionResultDto>;
    bulkPatch(
      ids: string[],
      patch: Record<string, unknown>,
    ): Promise<Array<{ id: string; ok: boolean; message?: string }>>;
    analytics(): Promise<TaskAnalyticsDto>;
  };
  sprints: {
    list(): Promise<SprintRecordDto[]>;
    get(id: string): Promise<SprintRecordDto | null>;
    create(input: SprintCreateInput): Promise<SaveEntityResult>;
    update(id: string, patch: SprintUpdatePatch): Promise<SaveEntityResult>;
    activate(id: string): Promise<SprintActionResultDto>;
    complete(id: string): Promise<SprintActionResultDto>;
    setTaskSprint(taskId: string, sprintId: string | null): Promise<SprintActionResultDto>;
  };
  marketing: {
    reviewPromotion(input: PromotionReviewInput): Promise<SaveEntityResult>;
    bufferStatus(): Promise<MarketingBufferStatusDto>;
    connectBuffer(apiKey: string): Promise<MarketingBufferResultDto>;
    disconnectBuffer(): Promise<MarketingBufferResultDto>;
    refreshBufferDestinations(): Promise<MarketingBufferResultDto>;
    mapBufferDestination(input: BufferDestinationMapInput): Promise<MarketingBufferResultDto>;
    unmapBufferDestination(destinationKey: string): Promise<MarketingBufferResultDto>;
    listPublishingRoutes(): Promise<PublishingRouteDto[]>;
    savePublishingRoute(input: PublishingRouteDto): Promise<{ ok: true; routes: PublishingRouteDto[] } | { ok: false; message: string }>;
    removePublishingRoute(destinationKey: string): Promise<PublishingRouteDto[]>;
    listPublishingAccounts(): Promise<PublicPublishingAccountDto[]>;
    connectPublishingAccount(input: {
      providerId: string;
      label: string;
      destinationKey: string;
      channel: string;
      secret: {
        identifier?: string;
        appPassword?: string;
        instanceUrl?: string;
        accessToken?: string;
        authorUrn?: string;
      };
    }): Promise<
      | {
          ok: true;
          account: PublicPublishingAccountDto;
          validation?: {
            ok: boolean;
            message: string;
            identity?: string;
            permissions: string[];
            destinations: string[];
          };
        }
      | { ok: false; message: string }
    >;
    disconnectPublishingAccount(destinationKey: string): Promise<{ ok: true }>;
    validatePublishingAccount(input: {
      providerId: string;
      destinationKey: string;
    }): Promise<{
      providerId: string;
      destinationKey: string;
      checkedAt: string;
      ok: boolean;
      identity?: string;
      permissions: string[];
      destinations: string[];
      message: string;
      destructivePublish: false;
    }>;
    publishingExecutorStatus(): Promise<{
      running: boolean;
      mode?: string;
      pid?: number;
      startedAt?: string;
      lastDrainAt?: string;
      message: string;
    }>;
    checkTransport(
      promotionId: string,
      action: MarketingTransportActionDto,
    ): Promise<MarketingTransportCheckDto>;
    executeTransport(input: {
      promotionId: string;
      expectedRevision: string;
      action: MarketingTransportActionDto;
      confirmedFingerprint?: string;
      publishedUrl?: string;
    }): Promise<MarketingTransportResultDto>;
    reconcileTransport(promotionId: string): Promise<MarketingTransportResultDto>;
    reconcileCampaign(campaignId: string): Promise<{
      ok: boolean;
      checked: number;
      updated: number;
      failures: string[];
    }>;
    transportHistory(promotionId: string): Promise<MarketingTransportOperationDto[]>;
    resolveTransportCandidate(
      operationId: string,
      remotePostId: string,
    ): Promise<MarketingTransportResultDto>;
    syncPromotionMetrics(
      promotionId: string,
    ): Promise<MarketingMetricsSyncResultDto>;
    syncCampaignMetrics(
      campaignId: string,
    ): Promise<MarketingMetricsSyncResultDto>;
    getCampaignPerformanceSummary(
      campaignId: string,
    ): Promise<MarketingCampaignPerformanceSummaryResultDto>;
    getCampaignInsightsSummary(
      campaignId: string,
    ): Promise<MarketingInsightsSummaryResultDto>;
    metricsSchedulerStatus(): Promise<MarketingMetricsSchedulerStatusDto>;
    configureMetricsScheduler(input: {
      enabled: boolean;
      intervalMinutes: number;
    }): Promise<MarketingMetricsSchedulerStatusDto>;
    runMetricsSchedulerNow(): Promise<MarketingMetricsSchedulerStatusDto>;
    importWebObservations(
      input: WebAnalyticsObservationImportInputDto,
    ): Promise<WebAnalyticsObservationImportResultDto>;
    previewDistributionCampaign(input: {
      sourceId: string;
      campaignId?: string;
      start?: string;
    }): Promise<{ ok: true; pack: unknown } | { ok: false; message: string }>;
    applyDistributionCampaign(input: {
      sourceId: string;
      campaignId: string;
      acceptedVariantIds: string[];
      start?: string;
    }): Promise<{ ok: true; created: string[]; pack: unknown } | { ok: false; message: string }>;
    reviewCampaignPromotions(campaignId: string): Promise<{ ok: boolean; reviewed: number; failures: string[] }>;
    listDistributionExceptions(): Promise<unknown[]>;
    listProviderReadiness(): Promise<unknown[]>;
    automationMeasures(): Promise<{ measures: unknown; scheduler: string }>;
    setAutomationBaseline(minutes: number): Promise<unknown>;
    bufferQueue(): Promise<unknown>;
    readMailingList(input?: { query?: string; status?: string }): Promise<{
      configured: boolean;
      ok: boolean;
      message: string;
      summary?: {
        monthTimeZone: string;
        signupSourceAvailable: boolean;
        createdThisMonth: number;
        subscribers: Array<{ status: string; count: number }>;
        deliveries: Array<{ status: string; count: number }>;
        activeByFrequency: Array<{ frequency: string; count: number }>;
      };
      subscribers?: Array<{
        id: string;
        email: string;
        status: string;
        frequency: string;
        consentTextVersion?: string;
        consentedAt?: string;
        confirmedAt?: string | null;
        unsubscribedAt?: string | null;
        createdAt?: string;
      }>;
      deliveries?: Array<{
        id: string;
        email: string;
        frequency: string;
        period: string;
        status: string;
        attempts: number;
        sentAt?: string | null;
        deliveredAt?: string | null;
        errorCode?: string | null;
        postIds?: string[];
      }>;
    }>;
  };
  journal: {
    status(blogId?: string): Promise<JournalConnectionStatusDto>;
    connect(input: JournalConnectInput): Promise<JournalConnectionResultDto>;
    disconnect(blogId?: string): Promise<JournalConnectionResultDto>;
    test(blogId?: string): Promise<JournalConnectionResultDto>;
    setWritesEnabled(enabled: boolean, blogId?: string): Promise<JournalConnectionResultDto>;
    listBlogs(): Promise<BlogListResultDto>;
    createBlog(input: { title: string; description?: string }): Promise<BlogMutationResultDto>;
    saveBlog(input: BlogSaveInput): Promise<BlogMutationResultDto>;
    deleteBlog(id: string): Promise<BlogMutationResultDto>;
    list(blogId?: string): Promise<JournalListResultDto>;
    refresh(blogId?: string): Promise<JournalListResultDto>;
    open(localId: string, blogId?: string): Promise<JournalDetailDto | null>;
    openRemote(postId: string, blogId?: string): Promise<JournalMutationResultDto>;
    syncRemote(blogId?: string): Promise<JournalListResultDto>;
    create(input: { title: string; slug?: string; blogId?: string }): Promise<JournalMutationResultDto>;
    save(input: JournalSaveInput): Promise<JournalMutationResultDto>;
    discardLocal(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto>;
    rebase(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto>;
    publish(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto>;
    unpublish(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto>;
    republish(localId: string, expectedRevision: string, blogId?: string): Promise<JournalMutationResultDto>;
    deleteArticle(localId: string, expectedRevision: string, blogId?: string): Promise<{ ok: true; message: string } | { ok: false; message: string }>;
    restore(input: {
      blogId?: string;
      localId: string;
      expectedRevision: string;
      revisionKey: string;
      sha256: string;
    }): Promise<JournalMutationResultDto>;
    verify(localId: string, blogId?: string): Promise<JournalMutationResultDto>;
    history(localId: string, blogId?: string): Promise<{ ok: boolean; items: JournalHistoryItemDto[]; message?: string }>;
    listMedia(input?: { blogId?: string; continuationToken?: string }): Promise<JournalMediaPageDto>;
    syncMedia(blogId?: string): Promise<JournalMediaPageDto>;
    pushMedia(input: { blogId?: string; localName?: string }): Promise<JournalMediaPageDto>;
    openMediaFolder(blogId?: string): Promise<{ ok: boolean; message?: string }>;
    uploadMedia(input: {
      blogId?: string;
      fileName: string;
      bytesBase64: string;
    }): Promise<
      | { ok: true; item: JournalMediaItemDto; sha256: string; message?: string }
      | { ok: false; message: string; item?: JournalMediaItemDto; sha256?: string }
    >;
    /** Copy a local image path into the blog media folder, or download an image URL into it. */
    importMedia(input: {
      blogId?: string;
      source: string;
    }): Promise<
      | { ok: true; item: JournalMediaItemDto; sha256: string; message?: string }
      | { ok: false; message: string; item?: JournalMediaItemDto; sha256?: string }
    >;
    deleteMedia(key: string, blogId?: string, localName?: string): Promise<{ ok: boolean; message: string; referencedBy?: string[] }>;
    downloadMedia(key: string, blogId?: string, localName?: string): Promise<
      | { ok: true; fileName: string; contentType: string; bytesBase64: string }
      | { ok: false; message: string }
    >;
    rewriteRemix(input: JournalRemixRewriteInput): Promise<JournalRemixRewriteResultDto>;
    publishMedium(input: JournalMediumPublishInput): Promise<JournalMediumPublishResultDto>;
  };
  drafts: {
    get(entityId: string): Promise<RecoveryDraftDto | null>;
    save(draft: Omit<RecoveryDraftDto, 'updatedAt'>): Promise<RecoveryDraftDto>;
    discard(entityId: string): Promise<void>;
  };
  coverage: {
    list(assetId?: string): Promise<CoverageRow[]>;
  };
  publications: {
    scientificPlatforms(assetId: string): Promise<ScientificPlatformRowDto[]>;
    scientificShoutouts(assetId: string): Promise<PromotionChannelRowDto[]>;
    scientificVideos(assetId: string): Promise<PromotionChannelRowDto[]>;
    verifyLink(publicationId: string): Promise<LinkVerificationDto>;
    verifyPromotion(promotionId: string): Promise<LinkVerificationDto>;
    verifyAll(assetId: string): Promise<LinkVerificationDto[]>;
    verifyAllShoutouts(assetId: string): Promise<LinkVerificationDto[]>;
    verifyAllVideos(assetId: string): Promise<LinkVerificationDto[]>;
    scoreAppeal(input: {
      publicationId: string;
      disclosureAccepted?: boolean;
    }): Promise<
      | { ok: true; proposal: AiProposalDto; appeal: PublicationAppealScoreDto }
      | { ok: false; code: string; message: string }
    >;
  };
  findings: {
    list(): Promise<FindingRow[]>;
  };
  import: {
    scanFolder(folderPath?: string): Promise<ImportSessionDto>;
    scanGit(repoPath?: string, opts?: { assetId?: string; ipId?: string; ipSlug?: string }): Promise<ImportSessionDto>;
    getSession(sessionId: string): Promise<ImportSessionDto | null>;
    listSessions(): Promise<ImportSessionDto[]>;
    setProposalState(
      sessionId: string,
      proposalId: string,
      reviewState: string,
    ): Promise<ImportSessionDto>;
    commit(sessionId: string, proposalIds?: string[]): Promise<ImportSessionDto>;
    cancel(sessionId: string): Promise<ImportSessionDto>;
  };
  search: {
    query(input: SearchQueryDto): Promise<SearchResultDto>;
    contextPackage(input: {
      scope: 'global' | 'ip' | 'asset' | 'excerpts';
      focusId?: string;
      includeRecords?: boolean;
    }): Promise<ContextPackageDto>;
  };
  savedSearches: {
    list(): Promise<SavedSearchDto[]>;
    save(input: { id?: string; name: string; query: SearchQueryDto }): Promise<SavedSearchDto>;
    delete(id: string): Promise<void>;
  };
  ai: {
    describeDisclosure(input: {
      scope: 'global' | 'ip' | 'asset' | 'excerpts';
      focusId?: string;
      sourcePaths?: string[];
    }): Promise<AiDisclosureDto>;
    runTask(input: {
      task: string;
      entityId: string;
      scope?: 'global' | 'ip' | 'asset' | 'excerpts';
      disclosureAccepted?: boolean;
      /** Absolute paths for add_new_asset inspection. */
      sourcePaths?: string[];
    }): Promise<AiRunTaskResultDto>;
    describeMarketingDisclosure(
      input: MarketingGenerationRequestDto,
    ): Promise<AiDisclosureDto>;
    runMarketingGeneration(input: {
      request: MarketingGenerationRequestDto;
      disclosureAccepted?: boolean;
    }): Promise<AiRunTaskResultDto>;
    describeMarketingAnalysisDisclosure(
      campaignId: string,
    ): Promise<AiDisclosureDto>;
    runMarketingAnalysis(input: {
      campaignId: string;
      disclosureAccepted?: boolean;
    }): Promise<AiRunTaskResultDto>;
    acceptMarketingAnalysis(
      proposalId: string,
    ): Promise<MarketingAnalysisApplyResultDto>;
    /** Discover models from the AI provider (GET /models for OpenAI-compatible). */
    listModels(input?: {
      baseUrl?: string;
      apiKey?: string;
    }): Promise<AiListModelsResultDto>;
    listProposals(): Promise<AiProposalDto[]>;
    setProposalStatus(id: string, status: 'approved' | 'rejected'): Promise<AiProposalDto>;
    applyProposal(id: string): Promise<{ ok: boolean; message: string; created?: string[] }>;
    updateMarketingVariant(
      proposalId: string,
      variantId: string,
      patch: MarketingVariantPatchDto,
    ): Promise<AiProposalDto>;
    setMarketingVariantStatus(
      proposalId: string,
      variantId: string,
      status: MarketingVariantStatusDto,
    ): Promise<AiProposalDto>;
    applyMarketingVariant(
      proposalId: string,
      variantId: string,
    ): Promise<MarketingProposalApplyResultDto>;
    applyMarketingStrategy(proposalId: string): Promise<MarketingProposalApplyResultDto>;
  };
  integrations: {
    list(): Promise<IntegrationDto[]>;
    listProposals(): Promise<IntegrationProposalDto[]>;
    setProposalStatus(id: string, status: 'approved' | 'rejected'): Promise<void>;
    applyProposal(id: string): Promise<{ ok: boolean; message: string; created?: string[] }>;
    save(input: Partial<IntegrationDto> & { name: string; kind: string }): Promise<IntegrationDto>;
    delete(id: string): Promise<void>;
    audit(): Promise<AuditEventDto[]>;
    exportContext(input: {
      integrationId: string;
      scope: 'global' | 'ip' | 'asset' | 'excerpts';
      focusId?: string;
    }): Promise<{ ok: true; package: ContextPackageDto } | { ok: false; message: string }>;
    importResult(input: {
      integrationId: string;
      raw: unknown;
    }): Promise<{ ok: true; proposalId: string } | { ok: false; message: string }>;
    invoke(input: {
      integrationId: string;
      payload: Record<string, unknown>;
    }): Promise<{ ok: true; body: unknown } | { ok: false; message: string }>;
    authorizeTool(input: {
      integrationId: string;
      tool: string;
    }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  };
  git: {
    status(): Promise<GitRepoStatusDto[]>;
    diff(repoPath: string, file?: string): Promise<{ ok: boolean; diff?: string; message?: string }>;
  };
  system: {
    safeMode(): Promise<SafeModeStateDto>;
    setSafeMode(enabled: boolean): Promise<SafeModeStateDto>;
    backup(label?: string): Promise<{ ok: boolean; message: string; backupRoot?: string }>;
    listBackups(): Promise<Array<{ name: string; path: string; createdAt: string }>>;
    restore(backupRoot: string, force?: boolean): Promise<{ ok: boolean; message: string }>;
    migrate(): Promise<{ ok: boolean; message: string }>;
    sourceAvailability(): Promise<SourceAvailabilityRowDto[]>;
    conflictCopies(): Promise<string[]>;
    diagnostics(): Promise<{
      entityCount: number;
      byType: Array<{ entityType: string; count: number }>;
      relationshipCount: number;
      findingCount: number;
      rebuildMs: number;
    }>;
  };
  intelligence: {
    recommendations(): Promise<{ items: RecommendationDto[]; summary: RecommendationSummaryDto }>;
    createTask(draft: {
      title: string;
      priority?: string;
      status?: string;
      assetId?: string;
      ipId?: string;
    }): Promise<SaveEntityResult>;
  };
  globalTracker: {
    snapshot(opts?: { refresh?: boolean }): Promise<GlobalTrackerSnapshotDto>;
    setTrackedRoots(roots: string[]): Promise<GlobalTrackerSnapshotDto>;
  };
  motivation: {
    dailyQuote(opts?: { refresh?: boolean }): Promise<DailyMotivationQuoteDto>;
    deleteQuote(id: string): Promise<DailyMotivationQuoteDto>;
  };
  dailyChecks: {
    snapshot(opts?: { month?: string; categoryId?: string }): Promise<DailyChecksSnapshotDto>;
    upsertCategory(input: { id?: string; title: string }): Promise<DailyChecksSnapshotDto>;
    deleteCategory(categoryId: string): Promise<DailyChecksSnapshotDto>;
    upsertActivity(input: {
      categoryId: string;
      id?: string;
      title: string;
      description?: string;
      domain?: string;
    }): Promise<DailyChecksSnapshotDto>;
    deleteActivity(input: {
      categoryId: string;
      activityId: string;
    }): Promise<DailyChecksSnapshotDto>;
    reorderActivities(input: {
      categoryId: string;
      orderedIds: string[];
    }): Promise<DailyChecksSnapshotDto>;
    reorderCategories(input: { orderedIds: string[] }): Promise<DailyChecksSnapshotDto>;
    toggle(input: {
      month: string;
      day: number;
      activityId: string;
      categoryId?: string;
    }): Promise<DailyChecksSnapshotDto>;
    setDay(input: {
      month: string;
      day: number;
      categoryId?: string;
      checked: boolean;
    }): Promise<DailyChecksSnapshotDto>;
    /** Set or clear (empty note) the free-text note on a day+activity tick. */
    setNote(input: {
      month: string;
      day: number;
      activityId: string;
      note: string;
      categoryId?: string;
    }): Promise<DailyChecksSnapshotDto>;
    resonance(input: { month: string; day: number }): Promise<DailyChecksResonanceDto>;
    /**
     * Rename a balance category across the active library's activities.
     * Returns the number of activities updated.
     */
    renameDomain(input: { from: string; to: string }): Promise<number>;
  };
  metrics: {
    analytics(): Promise<MetricAnalyticsDto[]>;
    addObservation(input: {
      metricId: string;
      value: number;
      observedAt?: string;
      note?: string;
    }): Promise<SaveEntityResult>;
  };
  reports: {
    generate(
      input:
        | 'portfolio'
        | 'coverage'
        | 'gaps'
        | 'metrics'
        | 'daily-checks-monthly'
        | {
            kind: 'portfolio' | 'coverage' | 'gaps' | 'metrics' | 'daily-checks-monthly';
            month?: string;
          },
    ): Promise<{ title: string; markdown: string }>;
    save(
      input:
        | 'portfolio'
        | 'coverage'
        | 'gaps'
        | 'metrics'
        | 'daily-checks-monthly'
        | {
            kind: 'portfolio' | 'coverage' | 'gaps' | 'metrics' | 'daily-checks-monthly';
            month?: string;
          },
    ): Promise<{ ok: boolean; message?: string; path?: string }>;
    /** Saved Daily Checks monthly reports under reports/daily-checks/. */
    listDailyChecks(): Promise<
      Array<{ path: string; month: string; title: string; modifiedAt: string }>
    >;
    read(path: string): Promise<{ title: string; markdown: string; path: string }>;
  };
  jobs: {
    list(entityType: string): Promise<JobRecordDto[]>;
    scoreRequest(jobRequestId: string): Promise<{
      ok: boolean;
      message?: string;
      scores?: ProposalScoreDto[];
      criteria?: EvaluationCriterionDto[];
    }>;
    providerPerformance(providerId: string): Promise<ProviderPerformanceDto>;
  };
  github: {
    listBindings(): Promise<GithubBindingDto[]>;
    saveBinding(input: {
      id?: string;
      owner: string;
      repo: string;
      ipSlug: string;
      token?: string;
    }): Promise<GithubBindingDto>;
    deleteBinding(id: string): Promise<void>;
    previewImport(bindingId: string): Promise<{ ok: boolean; message?: string; rows?: IssuePreviewRowDto[] }>;
    applyImport(
      bindingId: string,
      selections: Array<{ number: number; action: 'import' | 'take-remote' | 'keep-local' }>,
    ): Promise<{ ok: boolean; message: string; created: number; updated: number }>;
    testAccess(bindingId: string): Promise<{
      ok: boolean;
      message: string;
      login?: string;
      repoFullName?: string;
      hasIssues?: boolean;
    }>;
  };
  documents: {
    get(): Promise<DocumentsCatalogueDto>;
    save(
      catalogue: DocumentsCatalogueDto,
    ): Promise<{ ok: true; catalogue: DocumentsCatalogueDto } | { ok: false; message: string }>;
    scanCategory(
      categoryId: string,
      showHidden?: boolean,
    ): Promise<
      | { ok: true; catalogue: DocumentsCatalogueDto; tree: DocumentsTreeNodeDto[]; fromCache?: false }
      | { ok: false; message: string }
    >;
    /** Instant tree from memory/disk cache. Misses with ok:false so the UI can scan in the background. */
    getCategoryTree(
      categoryId: string,
      showHidden?: boolean,
    ): Promise<
      | {
          ok: true;
          catalogue: DocumentsCatalogueDto;
          tree: DocumentsTreeNodeDto[];
          fromCache: true;
          scannedAt: string;
        }
      | { ok: false; message: string }
    >;
    setEntryMeta(
      categoryId: string,
      entryId: string,
      patch: { title?: string | null; hidden?: boolean },
    ): Promise<{ ok: true; catalogue: DocumentsCatalogueDto } | { ok: false; message: string }>;
    mkdir(
      categoryId: string,
      parentRelativePath: string,
      folderName: string,
    ): Promise<{ ok: true; catalogue: DocumentsCatalogueDto } | { ok: false; message: string }>;
    move(
      categoryId: string,
      sourceRelativePath: string,
      destDirRelativePath: string,
    ): Promise<{ ok: true; catalogue: DocumentsCatalogueDto } | { ok: false; message: string }>;
    /**
     * Resolve a Document asset-link value (`mmg://documents/{categoryId}/{entryId}`)
     * to the current absolute path (survives moves via overlay entry id).
     */
    resolveEntryLink(value: string): Promise<
      | {
          ok: true;
          absolutePath: string;
          kind: 'file' | 'folder';
          categoryId: string;
          entryId: string;
          title?: string;
          relativePath: string;
        }
      | { ok: false; message: string }
    >;
    showContextMenu(request: {
      categoryId: string;
      target?: {
        relativePath: string;
        absolutePath: string;
        kind: 'file' | 'folder';
        name: string;
        entryId?: string;
        title?: string;
      } | null;
      pasteDirectoryRelativePath: string;
      /** True when this catalogue entry already has a Document asset link. */
      documentLinked?: boolean;
    }    ): Promise<
      | { action: 'none' }
      | { action: 'notice'; message: string }
      | { action: 'refresh' }
      | {
          action: 'rename-disk';
          relativePath: string;
          currentName: string;
          itemKind: 'file' | 'folder';
        }
      | { action: 'rename-cosmetic'; entryId: string; currentTitle: string }
      | { action: 'link-asset' }
      | {
          action: 'properties';
          properties: {
            absolutePath: string;
            relativePath: string;
            kind: 'file' | 'folder';
            name: string;
            sizeBytes: number | null;
            createdAt: string | null;
            modifiedAt: string | null;
            accessedAt: string | null;
          };
        }
      | { action: 'error'; message: string }
    >;
    renameOnDisk(
      categoryId: string,
      sourceRelativePath: string,
      newBaseName: string,
    ): Promise<
      | { ok: true; newRelativePath: string }
      | { ok: false; message: string }
    >;
    /** Replace the text of a file that already sits under a Documents category folder. */
    writeTextFile(
      absolutePath: string,
      contents: string,
      expectedRevision?: string,
    ): Promise<{ ok: true; revision?: string } | { ok: false; message: string; code?: string }>;
  };
  documentAds: {
    getStore(): Promise<DocumentAdsStoreDto>;
    saveCategoryPolicy(
      categoryId: string,
      patch: Partial<Omit<DocumentAdsCategoryPolicyDto, 'categoryId'>>,
    ): Promise<DocumentAdsStoreDto>;
    setDefaults(patch: {
      defaultEnabled?: boolean;
      defaultWriteMfeMeta?: boolean;
    }): Promise<DocumentAdsStoreDto>;
    sync(opts?: {
      force?: boolean;
      categoryId?: string;
      documentId?: string;
      cleanupUnmanaged?: boolean;
    }): Promise<{ ok: true; summary: DocumentAdsSyncSummaryDto; store: DocumentAdsStoreDto }>;
    preview(documentId: string): Promise<
      | {
          ok: true;
          eligible: boolean;
          absolutePath?: string;
          status?: DocumentAdsProjectionRecordDto;
          proposed?: unknown;
          currentMcc?: string | null;
          currentMfe?: string | null;
        }
      | { ok: false; message: string }
    >;
    exportMfePack(): Promise<{ ok: true; pack: unknown }>;
    platformSupports(): Promise<boolean>;
  };
  deliverables: {
    list(): Promise<unknown[]>;
    get(id: string): Promise<unknown | null>;
    metrics(): Promise<{
      accepted: number;
      awaitingReview: number;
      awaitingAcceptance: number;
      inProduction: number;
      rejected: number;
      verifiedWithoutAcceptance: number;
      completedWithoutVerifiedOutput: number;
      measured: true;
    }>;
    sync(): Promise<{ ok: true; deliverables: number; journalEntries: number }>;
    register(input: {
      title: string;
      description?: string;
      type?: string;
      workSpecId?: string;
    }): Promise<unknown>;
    accept(input: {
      id: string;
      actorId: string;
      reason: string;
      allowPartial?: boolean;
    }): Promise<{ ok: true; deliverable: unknown } | { ok: false; message: string }>;
    reject(input: {
      id: string;
      actorId: string;
      reason: string;
    }): Promise<{ ok: true; deliverable: unknown } | { ok: false; message: string }>;
    revise(input: {
      id: string;
      actorId: string;
      reason: string;
    }): Promise<{ ok: true; deliverable: unknown } | { ok: false; message: string }>;
    journal(): Promise<unknown>;
    stories(): Promise<unknown[]>;
  };
  observability: {
    listTraces(): Promise<unknown[]>;
    getTrace(traceIdOrSpecId: string): Promise<unknown | null>;
    analyse(traceIdOrSpecId: string): Promise<unknown | null>;
    health(): Promise<unknown>;
    bottlenecks(limit?: number): Promise<unknown[]>;
  };
  soe: {
    list(): Promise<{ ok: true; soes: SoeSummaryDto[] } | { ok: false; message: string; soes: SoeSummaryDto[] }>;
    section(id: string, file: string): Promise<SoeSectionDto>;
    saveRecord(input: SoeRecordWriteDto & { identity: string; record: Record<string, unknown> }): Promise<{ ok: true; sha256: string; records: Array<Record<string, unknown>> } | { ok: false; message: string }>;
    createRecord(input: SoeRecordWriteDto & { record: Record<string, unknown> }): Promise<{ ok: true; sha256: string; records: Array<Record<string, unknown>> } | { ok: false; message: string }>;
    deleteRecord(input: SoeRecordWriteDto & { identity: string }): Promise<{ ok: true; sha256: string; records: Array<Record<string, unknown>> } | { ok: false; message: string }>;
    assets(id: string): Promise<{ ok: true; assets: SoeAssetDto[] } | { ok: false; message: string }>;
    importAsset(input: { id: string; publicPath: string; bytesBase64: string }): Promise<{ ok: true; publicPath: string; absolutePath: string } | { ok: false; message: string }>;
    materializeAsset(id: string, publicPath: string): Promise<{ ok: true; absolutePath: string; publicPath: string } | { ok: false; message: string }>;
    refresh(id: string): Promise<SoeSyncResultDto>;
    publish(id: string): Promise<SoeSyncResultDto>;
    create(input: { title: string; bucket: string; namespace: string; siteOrigin: string; endpoint: string; files: string[] }): Promise<{ ok: true; soe: SoeSummaryDto } | { ok: false; message: string }>;
    config(id: string): Promise<{ ok: true; config: SoeConfigDto } | { ok: false; message: string }>;
    saveConfig(input: SoeConfigWriteDto): Promise<{ ok: true; config: SoeConfigDto } | { ok: false; message: string }>;
    test(id: string): Promise<SoeTestResultDto>;
  };
  shell: ShellApi;
  settings: {
    get(): Promise<AppSettings>;
    set(patch: Partial<AppSettings> & { mediumIntegrationToken?: string; newsletterAdminToken?: string }): Promise<AppSettings>;
  };
  uiState: {
    get(): Promise<UiState>;
    set(patch: Partial<UiState>): Promise<UiState>;
    confirmSync?: (message: string) => boolean;
  };
  app: {
    getInfo(): Promise<AppInfo>;
    installAuthStatus(): Promise<{
      ok: true;
      authorised: boolean;
      packagedProduction: boolean;
      diagnostic: string;
      message: string;
      fingerprint: string;
      code?: string;
      computerName?: string;
      binding?: string;
    }>;
    /** Copyable device request for the organisation owner to sign (no secrets). */
    installAuthExportRequest(): Promise<{ ok: true; request: unknown; text: string }>;
    /** Install a signed licence JSON/text into this device's user data. */
    installAuthInstallLicence(text: string): Promise<{ ok: true; message: string } | { ok: false; error: string }>;
    /**
     * Owner machine: sign another device's request with a private key chosen for this action only.
     * The key is not persisted in settings.
     */
    installAuthSignRequest(input: {
      requestJson: string;
      privateKeyPkcs8B64: string;
      purpose?: 'production' | 'development';
    }): Promise<{ ok: true; licenceText: string } | { ok: false; error: string }>;
    /** Ask the home Access Manager for a licence (no file transfer). */
    installAuthRequestAccess(input: {
      homeBaseUrl: string;
    }): Promise<{ ok: true; status: 'pending' | 'ready'; installed?: boolean } | { ok: false; error: string; code?: string }>;
    installAuthPollTicket(input: {
      homeBaseUrl: string;
    }): Promise<
      | { ok: true; status: 'pending' | 'ready' | 'blocked' | 'revoked' | 'unknown'; installed?: boolean; note?: string }
      | { ok: false; error: string }
    >;
    installAuthRegistry(): Promise<
      | { ok: true; registry: InstallAuthRegistryViewDto; source: 'local' | 'remote' }
      | { ok: false; error: string }
    >;
    installAuthDecide(input: {
      fingerprint: string;
      decision: 'grant' | 'block' | 'unblock' | 'revoke' | 'change_tier';
      tier?: 'operator' | 'admin';
      note?: string;
      purpose?: 'production' | 'development';
      breakGlassLastAdmin?: boolean;
    }): Promise<{ ok: true; registry: InstallAuthRegistryViewDto } | { ok: false; error: string; code?: string }>;
    installAuthOwnerKeyStatus(): Promise<{ ready: boolean; importedAt?: string; encryptionAvailable: boolean }>;
    installAuthImportOwnerKey(privateKeyPkcs8B64: string): Promise<{ ok: true } | { ok: false; error: string }>;
    /** Create this organisation's signing key on this computer. The private key stays here. */
    installAuthGenerateOwnerKey(): Promise<{ ok: true } | { ok: false; error: string }>;
    installAuthClearOwnerKey(): Promise<{ ok: true }>;
    checkUpdate(): Promise<AppUpdateCheckDto>;
    installUpdate(installerPath: string): Promise<{ ok: boolean; message?: string }>;
    checkRemoteUpdate(): Promise<RemoteAppUpdateDto>;
    /** Ask home to build/publish (same path Product Evolution deploy uses). */
    requestRemoteUpdate(): Promise<RemoteAppUpdateDto>;
    installRemoteUpdate(): Promise<{ ok: boolean; message?: string }>;
    onRemoteUpdateProgress(callback: (progress: RemoteAppUpdateProgressDto) => void): () => void;
    openHelp(): Promise<{ ok: boolean; message?: string }>;
  };
  telegram: {
    status(): Promise<TelegramStatusDto>;
    setEnabled(enabled: boolean): Promise<TelegramStatusDto>;
    setToken(token: string): Promise<{ ok: boolean; message: string; status: TelegramStatusDto }>;
    clearToken(): Promise<TelegramStatusDto>;
    test(token?: string): Promise<{ ok: boolean; message: string; status: TelegramStatusDto }>;
    beginPairing(): Promise<{ ok: boolean; message: string; link?: string; status: TelegramStatusDto }>;
    confirmPairing(): Promise<{ ok: boolean; message: string; status: TelegramStatusDto }>;
    rejectPairing(): Promise<TelegramStatusDto>;
    revoke(): Promise<TelegramStatusDto>;
    setDefaults(input: { libraryId?: string | null; conversationId?: string | null }): Promise<TelegramStatusDto>;
    setNotifications(input: { completed?: boolean; failed?: boolean; approvals?: boolean }): Promise<TelegramStatusDto>;
    releaseHeld(updateId: number): Promise<{ ok: boolean; message: string; status: TelegramStatusDto }>;
    dismissHeld(updateId: number): Promise<{ ok: boolean; message: string; status: TelegramStatusDto }>;
    clearHeld(): Promise<{ ok: boolean; cleared: number; message: string; status: TelegramStatusDto }>;
  };
  workforce: {
    snapshot(): Promise<{ ok: true; desk: Record<string, unknown> } | { ok: false; message: string }>;
    workLog(filters?: WorkLogFilters): Promise<
      { ok: true; result: WorkLogQueryResult; organizationName?: string } | { ok: false; message: string }
    >;
    addMilestone(input: {
      action?: 'add' | 'update' | 'archive';
      id?: string;
      title?: string;
      at?: string;
      category?: ManualMilestoneCategory;
      summary?: string;
      entityRef?: string;
    }): Promise<{ ok: true; milestone: ManualMilestoneRecord } | { ok: false; message: string }>;
    command(input: Record<string, unknown>): Promise<
      { ok: true; desk: Record<string, unknown>; message?: string; reply?: string; focusEmployeeId?: string; focusGapId?: string; diff?: string; conversation?: { id: string; title: string } }
      | { ok: false; message: string; code?: string; offerStopAndAmend?: boolean; taskId?: string }
    >;
    saveCredential(providerId: string, secret: string): Promise<{ ok: true } | { ok: false; message: string }>;
    capabilityPreview(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityRunSimulated(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityListRuns(): Promise<Record<string, unknown>>;
    capabilityGetRun(runId: string): Promise<Record<string, unknown>>;
    planningList(): Promise<Record<string, unknown>>;
    planningRunReview(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    planningTransition(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    planningApprove(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    planningAdvisorChallenge(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    planningSetSchedule(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    improvementList(): Promise<Record<string, unknown>>;
    improvementRunReview(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    improvementTransition(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    improvementEvaluate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    improvementRollback(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    improvementAdvisorChallenge(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    dashboardSummary(): Promise<Record<string, unknown>>;
    dashboardRunPreset(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    dashboardStop(): Promise<Record<string, unknown>>;
    dashboardSetAutonomy(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionList(): Promise<Record<string, unknown>>;
    evolutionDiscover(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionApprove(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionTransition(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionSync(proposalId: string): Promise<Record<string, unknown>>;
    evolutionEvaluate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workList(): Promise<Record<string, unknown>>;
    workGet(specId: string): Promise<Record<string, unknown>>;
    workPreview(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workSubmit(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workAdvance(specId: string): Promise<Record<string, unknown>>;
    workDecide(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workCancel(specId: string): Promise<Record<string, unknown>>;
    workRetry(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workReassign(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workRevise(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workReviewRecordFinding(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    workReviewResolveFinding(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    attentionList(input?: { employeeId?: string; includeClosed?: boolean }): Promise<Record<string, unknown>>;
    attentionScan(): Promise<Record<string, unknown>>;
    attentionAct(input: { itemId: string; action: string; until?: string; note?: string }): Promise<Record<string, unknown>>;
    attentionPropose(input: { itemId: string }): Promise<Record<string, unknown>>;
    attentionAssign(input: { itemId: string; employeeId: string }): Promise<Record<string, unknown>>;
    attentionAnalyse(input: { itemId: string }): Promise<Record<string, unknown>>;
    attentionCancelAnalysis(input: { itemId: string }): Promise<Record<string, unknown>>;
    attentionSetPreferences(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    attentionVerifyReplay(): Promise<Record<string, unknown>>;
    capabilityGraphInventory(): Promise<Record<string, unknown>>;
    capabilityGraphReadiness(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityGraphResolve(capabilityId: string): Promise<Record<string, unknown>>;
    capabilityGraphPlan(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityGraphUpsert(definition: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsList(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsCreate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsExtract(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsEvidence(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsSetStatus(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsLink(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsImpact(assumptionId: string): Promise<Record<string, unknown>>;
    assumptionsAdvisorBrief(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    assumptionsForWork(workSpecId: string): Promise<Record<string, unknown>>;
    assumptionsSupersede(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesList(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesUpsert(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesDerive(): Promise<Record<string, unknown>>;
    preferencesConfirm(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesOverride(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesSetStatus(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesSetScope(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesResolveNeed(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preferencesBrief(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningList(): Promise<Record<string, unknown>>;
    learningDashboard(): Promise<Record<string, unknown>>;
    learningIngest(): Promise<Record<string, unknown>>;
    learningDerive(): Promise<Record<string, unknown>>;
    learningSetPolicy(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningSetLessonStatus(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningDraftExperiment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningTransitionExperiment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningAttachObservations(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningCompleteExperiment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningPromoteProposal(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    learningBrief(): Promise<Record<string, unknown>>;
    capabilityPackagesList(): Promise<Record<string, unknown>>;
    capabilityPackagesInspect(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesReadiness(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesInstall(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesSetMappings(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesGrantPermission(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesUninstall(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesUninstallImpact(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesUpgradePreview(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesRollback(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    capabilityPackagesMaterialiseWorkflow(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    strategicScenariosList(): Promise<Record<string, unknown>>;
    strategicScenariosCaptureTwin(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    strategicScenariosPropose(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    strategicScenariosSimulate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    strategicScenariosSetStatus(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    strategicScenariosPromote(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    strategicScenariosAdvisorBrief(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    intelligenceOverview(): Promise<Record<string, unknown>>;
    intelligenceExecutive(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    intelligenceScan(): Promise<Record<string, unknown>>;
    intelligenceInvestigate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    intelligencePropose(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    intelligenceResolveCapabilities(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    intelligenceRecordLearning(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    intelligenceFixtureDemo(): Promise<Record<string, unknown>>;
    constitutionGet(): Promise<Record<string, unknown>>;
    constitutionBrief(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    constitutionProposeAmendment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    constitutionDecideAmendment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    constitutionTestPolicy(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    metacognitionLatest(): Promise<Record<string, unknown>>;
    metacognitionAssess(): Promise<Record<string, unknown>>;
    metacognitionPromoteProposal(input: { assessmentId: string; proposalId: string }): Promise<Record<string, unknown>>;
    researchList(): Promise<Record<string, unknown>>;
    researchGet(campaignId: string): Promise<Record<string, unknown>>;
    researchCreate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchRetrieveKnowledge(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchAddEvidence(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchMarkConflict(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchAddHypothesis(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchRecordFinding(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchPlanExperiment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchCompleteExperiment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchPreviewInvestigation(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchSubmitInvestigation(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchPreviewPrototype(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchSubmitPrototype(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchPromoteProposal(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchConclude(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    researchFixtureDemo(): Promise<Record<string, unknown>>;
    creativeList(): Promise<Record<string, unknown>>;
    creativeGet(projectId: string): Promise<Record<string, unknown>>;
    creativeTemplates(): Promise<Record<string, unknown>>;
    creativeCapabilities(): Promise<Record<string, unknown>>;
    creativeCreate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    creativeAdvance(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    creativeRevise(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    mediaSubmitImage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    mediaListJobs(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    mediaGetJob(jobId: string): Promise<Record<string, unknown>>;
    mediaListAssets(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    mediaPrepareMeeting(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    mediaImportMeeting(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    mediaListMeetings(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    resourceOverview(): Promise<Record<string, unknown>>;
    resourceSyncDemands(): Promise<Record<string, unknown>>;
    resourcePlan(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    resourceApplyPlan(): Promise<Record<string, unknown>>;
    resourceRelease(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resourceRecordActual(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resourceSetStrategy(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    opportunitiesList(): Promise<Record<string, unknown>>;
    opportunitiesScan(): Promise<Record<string, unknown>>;
    opportunitiesAdvance(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    opportunitiesDecide(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    opportunitiesPromotePlanning(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    opportunitiesPromoteProduct(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    opportunitiesFixtureDemo(): Promise<Record<string, unknown>>;
    evolutionOverview(): Promise<Record<string, unknown>>;
    evolutionUpsertSuccession(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionActivateBackup(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionPreviewHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionVerifyHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionStartHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionInterruptHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionResumeHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionCompleteHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionReplaceModel(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionScan(): Promise<Record<string, unknown>>;
    evolutionDecide(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    evolutionApply(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    humanAttentionOverview(): Promise<Record<string, unknown>>;
    humanAttentionRebuild(): Promise<Record<string, unknown>>;
    humanAttentionSetPolicy(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    humanAttentionGroup(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    humanAttentionDecideBundle(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    humanAttentionFeedback(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    causalList(): Promise<Record<string, unknown>>;
    causalCreate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    causalTransition(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    causalRecordOutcomes(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    causalAnalyse(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    causalDecide(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    causalFixtureDemo(): Promise<Record<string, unknown>>;
    externalWorldOverview(): Promise<Record<string, unknown>>;
    externalWorldSetPolicy(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldCancelMonitoring(): Promise<Record<string, unknown>>;
    externalWorldSuggestInterests(): Promise<Record<string, unknown>>;
    externalWorldAddInterest(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldConfirmCostly(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldToggleInterest(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldUpsertSource(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldRefreshFixtures(): Promise<Record<string, unknown>>;
    externalWorldPropose(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldDismiss(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    externalWorldExplain(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    hitlListPending(): Promise<Record<string, unknown>>;
    hitlDecide(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    hitlSubmit(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    computerUseList(): Promise<{ ok: boolean; sessions: Array<Record<string, unknown>> }>;
    computerUseGet(sessionId: string): Promise<{ ok: boolean; session?: Record<string, unknown> }>;
    computerUseRequest(input: Record<string, unknown>): Promise<{ ok: boolean; session?: Record<string, unknown>; message?: string }>;
    computerUseApprove(sessionId: string): Promise<{ ok: boolean; session?: Record<string, unknown>; message?: string }>;
    computerUseReject(input: { sessionId: string; reason?: string }): Promise<{ ok: boolean; session?: Record<string, unknown>; message?: string }>;
    computerUseAction(input: { sessionId: string; action: Record<string, unknown> }): Promise<Record<string, unknown>>;
    computerUseClose(input: { sessionId: string; reason?: string }): Promise<{ ok: boolean }>;
    computerUseEmergencyStop(sessionId?: string): Promise<{ ok: boolean; stoppedCount: number }>;
    newsOverview(): Promise<Record<string, unknown>>;
    newsSetConfig(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsUpsertFeed(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsRemoveFeed(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsUpsertFolder(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsUpsertProfile(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsRemoveProfile(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsImportOpml(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsExportOpml(): Promise<Record<string, unknown>>;
    newsDiscover(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsRefresh(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsSetItemFlags(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsSearch(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsCreateDigest(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsProposeActions(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioOverview(): Promise<Record<string, unknown>>;
    newsFolioSaveTopic(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioDeleteTopic(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioReorderTopics(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioSaveSource(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioRemoveSource(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioTestSource(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioSetArticle(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioMarkAllRead(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioGetMarkdown(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioSummarizeArticle(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioRecategorize(): Promise<Record<string, unknown>>;
    newsFolioRefresh(): Promise<Record<string, unknown>>;
    newsFolioSeedDefaults(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioImportVault(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioGenerateTopic(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioCreateTopicFromAi(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    newsFolioFetchFullArticle(input: { id: string; force?: boolean }): Promise<Record<string, unknown>>;
    channelsOverview(): Promise<Record<string, unknown>>;
    channelsUpsert(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsRemove(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsRescore(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsAnalyseGaps(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsUpsertOpportunity(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsSetOpportunityStatus(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsLinkCampaign(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    channelsIngestNews(): Promise<Record<string, unknown>>;
    reviewBoardState(): Promise<Record<string, unknown>>;
    reviewBoardGet(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardExample(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardSuggest(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardEstimate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardSubmit(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardCancel(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardRerun(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardCompare(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardSaveHat(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardCreateHat(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardDuplicateHat(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardSetHatStatus(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardDeleteHat(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardSavePersonality(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardDeletePersonality(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardSavePreset(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardDecideRecommendation(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardRecordFeedback(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    reviewBoardCalibration(): Promise<Record<string, unknown>>;
    reviewBoardUpdateSettings(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    editorialLoopState(): Promise<Record<string, unknown>>;
    editorialLoopGet(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    editorialLoopStart(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineOverview(): Promise<Record<string, unknown>>;
    marketingEnginePropose(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineApprovePrep(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineSubmitHitl(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineDecideItem(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineAcceptanceDemo(): Promise<Record<string, unknown>>;
    marketingEnginePrepareTop(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineWriteItem(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineSubmitItems(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineRecordResult(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    marketingEngineRecommendNext(): Promise<Record<string, unknown>>;
    resilienceOverview(): Promise<Record<string, unknown>>;
    resilienceReportIncident(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resilienceRecoverIncident(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resilienceIntegrityCheck(): Promise<Record<string, unknown>>;
    resilienceRecordBackup(): Promise<Record<string, unknown>>;
    resilienceStartDeployPlan(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    resilienceAdvanceGate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resilienceProviderFailover(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resilienceEnqueueWork(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resilienceFaultDemo(): Promise<Record<string, unknown>>;
    autonomyLabOverview(): Promise<Record<string, unknown>>;
    autonomyLabCreate(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    autonomyLabStart(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    autonomyLabPause(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    autonomyLabResume(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    autonomyLabCancel(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    autonomyLabAcceptanceDemo(): Promise<Record<string, unknown>>;
    autonomyLabCompare(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    benchmarkSuiteOverview(): Promise<Record<string, unknown>>;
    benchmarkSuiteListScenarios(): Promise<Record<string, unknown>>;
    benchmarkSuiteRunDeterministic(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    benchmarkSuiteCompare(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    competencyReadinessOverview(): Promise<Record<string, unknown>>;
    competencyReadinessPassport(employeeId: string): Promise<Record<string, unknown>>;
    competencyReadinessAssess(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    competencyReadinessListAssessments(): Promise<Record<string, unknown>>;
    chatAttachmentsGetDraft(input: { employeeId: string; conversationId: string }): Promise<Record<string, unknown>>;
    transcribeAudio?: (input: { audioBase64: string; mimeType?: string; language?: string }) => Promise<{ ok: boolean; text?: string; message?: string }>;
    chatAttachmentsUpdatePrompt(input: {
      employeeId: string;
      conversationId: string;
      prompt: string;
      mode?: 'agent' | 'plan' | 'ask';
    }): Promise<Record<string, unknown>>;
    chatAttachmentsStagePaths(input: {
      employeeId: string;
      conversationId: string;
      paths: string[];
    }): Promise<Record<string, unknown>>;
    chatAttachmentsStageClipboard(input: {
      employeeId: string;
      conversationId: string;
      dataUrl: string;
      name?: string;
    }): Promise<Record<string, unknown>>;
    chatAttachmentsRemove(input: {
      employeeId: string;
      conversationId: string;
      attachmentId: string;
    }): Promise<Record<string, unknown>>;
    chatAttachmentsReorder(input: {
      employeeId: string;
      conversationId: string;
      attachmentIds: string[];
    }): Promise<Record<string, unknown>>;
    chatAttachmentsClear(input: { employeeId: string; conversationId: string }): Promise<Record<string, unknown>>;
    chatAttachmentsOpenPreview(input: {
      attachmentId: string;
      employeeId?: string;
      conversationId?: string;
    }): Promise<Record<string, unknown>>;
    chatAttachmentsReadPreview?(input: {
      attachmentId?: string;
      stagedPath?: string;
    }): Promise<{
      ok: boolean;
      attachmentId?: string;
      name?: string;
      mimeType?: string;
      isImage?: boolean;
      byteSize?: number;
      dataUrl?: string;
      message?: string;
    }>;
    modelsGetState(): Promise<Record<string, unknown>>;
    modelsRefresh(): Promise<Record<string, unknown>>;
    modelsSetPolicy(policy: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsSetEmployeeConstraints(input: { employeeId: string; constraints: Record<string, unknown> }): Promise<Record<string, unknown>>;
    modelsSetPricing(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsSetAvailability(input: { modelId: string; availability: string }): Promise<Record<string, unknown>>;
    modelsRoutePreview(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsResolveForDispatch(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsRecordUsage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsListUsage(input?: { limit?: number }): Promise<Record<string, unknown>>;
    modelsUpsertBudget(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsUsageOverview(): Promise<Record<string, unknown>>;
    modelsRunEvaluation(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsProposeLifecycle(): Promise<Record<string, unknown>>;
    modelsVerifyCapabilities(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    modelsGetRoutingTable(): Promise<Record<string, unknown>>;
  };
  skills: {
    list(): Promise<{ ok: true; skills: unknown[] } | { ok: false; message: string }>;
    paths(): Promise<{ ok: true; libraryRoot: string; bank: string; inbox: string; relativeBank: string; relativeInbox: string } | { ok: false; message: string }>;
    openFolder(which?: 'bank' | 'inbox'): Promise<{ ok: true; path: string } | { ok: false; message: string }>;
    importInbox(input?: { replace?: boolean }): Promise<{ ok: true; installed: unknown[]; candidates: unknown[] } | { ok: false; message: string }>;
    get(skillId: string): Promise<{ ok: true; record: unknown; markdown: string; resources: string[]; assignments: unknown[] } | { ok: false; message: string }>;
    create(input: { id: string; markdown: string }): Promise<{ ok: true; record: unknown } | { ok: false; message: string }>;
    saveMarkdown(input: { skillId: string; markdown: string; bumpVersion?: boolean }): Promise<{ ok: true; record: unknown } | { ok: false; message: string }>;
    retire(skillId: string): Promise<{ ok: true; record: unknown } | { ok: false; message: string }>;
    pickFolder(): Promise<{ ok: true; path: string } | { ok: false; message: string }>;
    pickZip(): Promise<{ ok: true; path: string } | { ok: false; message: string }>;
    discover(folder: string): Promise<{ ok: true; candidates: unknown[] } | { ok: false; message: string }>;
    importFolder(input: { folder: string; selectedRelativeDirs?: string[]; replace?: boolean }): Promise<{ ok: true; installed: unknown[]; candidates: unknown[] } | { ok: false; message: string }>;
    importZip(input: { zipPath: string; selectedRelativeDirs?: string[]; replace?: boolean }): Promise<{ ok: true; installed: unknown[]; candidates: unknown[] } | { ok: false; message: string }>;
    discoverGithub(url: string): Promise<{ ok: true; candidates: unknown[]; source: unknown } | { ok: false; message: string }>;
    importGithub(input: { url: string; selectedRelativeDirs?: string[]; replace?: boolean }): Promise<{ ok: true; installed: unknown[]; candidates: unknown[]; source: unknown } | { ok: false; message: string }>;
    compatibility(input: { skillId: string; providerId: string }): Promise<{ ok: true; result: { status: string; summary: string; findings: unknown[] } } | { ok: false; message: string }>;
    catalogSources(): Promise<{ ok: true; sources: Array<{ id: string; label: string; available: boolean; unavailableReason?: string }> }>;
    catalogSearch(input: { query: string; limit?: number; sources?: string[]; occupation?: string; category?: string }): Promise<{ ok: true; hits: unknown[]; errors: unknown[] } | { ok: false; message: string }>;
    catalogTop(input?: { force?: boolean; limit?: number }): Promise<{ ok: true; hits: unknown[]; errors: unknown[]; fetchedAt: string; fromCache: boolean } | { ok: false; message: string }>;
    catalogInstall(input: { hit: unknown; replace?: boolean }): Promise<{ ok: true; installed: unknown[] } | { ok: false; message: string }>;
    catalogSuggestForPosition(input: { title: string; responsibilities?: string[]; requiredCapabilities?: string[] }): Promise<{ ok: true; queries: string[]; hits: unknown[]; errors: unknown[] } | { ok: false; message: string }>;
    assignments(): Promise<{ ok: true; assignments: unknown[]; exclusions: unknown[] } | { ok: false; message: string }>;
    assign(assignment: { skillId: string; version: string; target: 'employee' | 'position' | 'org_unit'; targetId: string }): Promise<{ ok: true } | { ok: false; message: string }>;
    unassign(input: { skillId: string; target: 'employee' | 'position' | 'org_unit'; targetId: string }): Promise<{ ok: true } | { ok: false; message: string }>;
    exclude(input: { exclusion: { skillId: string; target: 'employee'; targetId: string }; exclude: boolean }): Promise<{ ok: true } | { ok: false; message: string }>;
    effective(input: { employeeId: string; positionId?: string; unitId?: string }): Promise<{ ok: true; skills: unknown[] } | { ok: false; message: string }>;
  };
  jev: {
    status(): Promise<{ ok: true; configured: boolean; baseUrl: string; model: string; endpoint: string }>;
    setApiKey(secret: string): Promise<{ ok: true } | { ok: false; message: string }>;
    setOptions(input: { baseUrl?: string; model?: string }): Promise<{ ok: true; status: { configured: boolean; baseUrl: string; model: string; endpoint: string } } | { ok: false; message: string }>;
    decide(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
  webAccess: {
    getConfig(): Promise<{ ok: true; config: WebAccessConfig }>;
    saveConfig(input: {
      enabled?: boolean;
      preferredProvider?: WebAccessPreferredProvider;
      braveApiKey?: string;
      tavilyApiKey?: string;
    }): Promise<{ ok: true; config: WebAccessConfig } | { ok: false; message: string }>;
    testSearch(input?: { query?: string; maxResults?: number }): Promise<WebSearchResponse>;
  };
  wiki: {
    /**
     * Vault catalogue. Pass `{ mode: 'list' }` (Phone / remote default) for metadata-only pages
     * without bodies; `{ mode: 'full' }` keeps Desktop bodies. Omit to let the host choose
     * (remote → list, local → full).
     */
    status(input?: { mode?: 'full' | 'list' }): Promise<{
      ok: true;
      vaultPath: string;
      ready: boolean;
      pages: Array<{
        id: string;
        path: string;
        title: string;
        description: string;
        body?: string;
        markdown?: string;
        hash?: string;
        aliases?: string[];
        agentRelevance?: string;
        explicitAgentRelevance?: string;
        inheritedAgentRelevanceFrom?: string;
      }>;
      folders?: string[];
      folderRelevance?: Record<string, string>;
      proposals: unknown[];
      findings: unknown[];
      coverage: unknown;
      discoveryComplete: false;
      mode?: 'full' | 'list';
    } | { ok: false; message: string }>;
    /** Cheap vault generation. The same revision means the last status is still current. */
    stamp(): Promise<{ ok: true; vaultPath: string; revision: number } | { ok: false; message: string }>;
    command(input: Record<string, unknown>): Promise<{
      ok: true;
      message: string;
      status?: unknown;
      hits?: unknown[];
      hash?: string;
      page?: {
        id: string;
        path: string;
        title: string;
        description: string;
        body?: string;
        markdown?: string;
        hash?: string;
        aliases?: string[];
        agentRelevance?: string;
        explicitAgentRelevance?: string;
        inheritedAgentRelevanceFrom?: string;
      };
    } | { ok: false; message: string }>;
    ask(input: { prompt: string; kind: 'query' | 'document' }): Promise<{ ok: true; message: string } | { ok: false; message: string }>;
  };
  supervisor: {
    status(): Promise<{
      ok: boolean;
      mode: 'development' | 'installed';
      supervisorOwned: boolean;
      running: boolean;
      restartRequired: boolean;
      restartPaths: string[];
      canRestart: boolean;
      message: string;
    }>;
    restart(): Promise<{ ok: boolean; message: string }>;
  };
  contextSeeds: {
    list(): Promise<Record<string, unknown>>;
    upsert(seed: Record<string, unknown>): Promise<Record<string, unknown>>;
    remove(seedId: string): Promise<Record<string, unknown>>;
    validate(seedId: string): Promise<Record<string, unknown>>;
    rebuild(input: { seedId: string; full?: boolean }): Promise<Record<string, unknown>>;
    cancel(seedId: string): Promise<Record<string, unknown>>;
    query(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    expand(input: { passageId: string }): Promise<Record<string, unknown>>;
    graph(input: { query: string; entityId?: string }): Promise<Record<string, unknown>>;
    benchmark(input: { seedId: string; k?: number }): Promise<Record<string, unknown>>;
    exportSeed(input: { targetDir: string; packageName?: string }): Promise<Record<string, unknown>>;
    resolveSource(input: { seedId: string; relativePath: string }): Promise<Record<string, unknown>>;
  };
  contextIntel: {
    getState(): Promise<Record<string, unknown>>;
    upsertProfile(profile: Record<string, unknown>): Promise<Record<string, unknown>>;
    upsertOverride(override: Record<string, unknown>): Promise<Record<string, unknown>>;
    runIntegrity(): Promise<Record<string, unknown>>;
    recordMemory(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    promoteMemory(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    supersedeMemory(input: { memoryId: string; supersededById: string }): Promise<Record<string, unknown>>;
    reportGap(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    proposeCuratorTask(gapId: string): Promise<Record<string, unknown>>;
    proposeEvolution(): Promise<Record<string, unknown>>;
    previewCompile(request: Record<string, unknown>): Promise<Record<string, unknown>>;
    compileSeed(request: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
  /** Read-only bundled capability demonstrations — never library records. */
  illustrations: {
    list(input?: { surface?: string }): Promise<Record<string, unknown>>;
    get(input: { id: string }): Promise<Record<string, unknown>>;
  };
  screenshots: {
    capture(mode?: 'region' | 'window' | 'screen' | 'all_monitors'): Promise<Record<string, unknown>>;
    getDraft(): Promise<Record<string, unknown>>;
    updatePrompt(prompt: string): Promise<Record<string, unknown>>;
    dismiss(): Promise<Record<string, unknown>>;
    discard(): Promise<Record<string, unknown>>;
    removeAttachment(assetId: string): Promise<Record<string, unknown>>;
    reorder(assetIds: string[]): Promise<Record<string, unknown>>;
    send(): Promise<Record<string, unknown>>;
    list(input?: { q?: string; includeArchived?: boolean; source?: 'all' | 'capture' | 'chat_attachment' }): Promise<Record<string, unknown>>;
    get(assetId: string): Promise<Record<string, unknown>>;
    readDataUrl(assetId: string, thumb?: boolean): Promise<Record<string, unknown>>;
    paste(dataUrl: string): Promise<Record<string, unknown>>;
    openComposer(): Promise<Record<string, unknown>>;
    setShortcut(accelerator: string): Promise<Record<string, unknown>>;
    shortcutStatus(): Promise<Record<string, unknown>>;
    completeRegion(payload: { cancelled?: boolean; x?: number; y?: number; width?: number; height?: number }): Promise<Record<string, unknown>>;
    uploadFromPhone(input: {
      dataUrl: string;
      route?: string;
      title?: string;
      copyToClipboard?: boolean;
    }): Promise<Record<string, unknown>>;
    onDraftChanged(callback: () => void): () => void;
    onNotice?(callback: (payload: { message: string; tone?: 'info' | 'success' | 'warning' | 'error'; assetId?: string }) => void): () => void;
  };
  mediaManager: {
    list(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    get(assetId: string): Promise<Record<string, unknown>>;
    collection(collectionId: string): Promise<Record<string, unknown>>;
    createCollection(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    updateAsset(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    readDataUrl(assetId: string, thumb?: boolean): Promise<Record<string, unknown>>;
    importFiles(absolutePaths: string[]): Promise<Record<string, unknown>>;
    runAction(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    rebuild(): Promise<Record<string, unknown>>;
  };
  notebookLm: {
    capabilities(): Promise<Record<string, unknown>>;
    listPresets(): Promise<Record<string, unknown>>;
    compilePrompt(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preparePackage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    listPackages(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    getPackage(packageId: string): Promise<Record<string, unknown>>;
    prepareHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    importOutput(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    setEnterprise(enabled: boolean): Promise<Record<string, unknown>>;
  };
  mediaProduction: {
    capabilities(): Promise<Record<string, unknown>>;
    prepareProject(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preparePublication(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    analysePublication(packageId: string): Promise<Record<string, unknown>>;
    listPackages(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    getPackage(packageId: string): Promise<Record<string, unknown>>;
    listDocuments(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    getDocument(documentId: string): Promise<Record<string, unknown>>;
  };
  videoStudio: {
    capabilities(): Promise<Record<string, unknown>>;
    listProjects(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    getProject(documentId: string): Promise<Record<string, unknown>>;
    createProject(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    applyCommand(documentId: string, command: Record<string, unknown>): Promise<Record<string, unknown>>;
    undo(documentId: string): Promise<Record<string, unknown>>;
    redo(documentId: string): Promise<Record<string, unknown>>;
    render(documentId: string): Promise<Record<string, unknown>>;
  };
  meetingRoom: {
    capabilities(): Promise<Record<string, unknown>>;
    list(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    get(meetingId: string): Promise<Record<string, unknown>>;
    candidates(): Promise<Record<string, unknown>>;
    create(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    updateAgenda(meetingId: string, agenda: unknown): Promise<Record<string, unknown>>;
    writeMessage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    advance(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    proposeDecision(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    proposeAction(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    convertActions(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    submitSummary(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    setStatus(meetingId: string, status: string): Promise<Record<string, unknown>>;
  };
  applicationStudio: {
    capabilities(): Promise<Record<string, unknown>>;
    list(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    get(projectId: string): Promise<Record<string, unknown>>;
    create(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    updateSpec(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    startPreview(projectId: string): Promise<Record<string, unknown>>;
    stopPreview(projectId: string): Promise<Record<string, unknown>>;
    prepareDeliverable(projectId: string): Promise<Record<string, unknown>>;
  };
  scenarioLab: {
    capabilities(): Promise<Record<string, unknown>>;
    listModels(): Promise<Record<string, unknown>>;
    list(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    get(projectId: string): Promise<Record<string, unknown>>;
    create(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    addVariant(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    updateAssumptions(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    run(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    sweep(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    monteCarlo(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    sensitivity(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    compare(projectId: string): Promise<Record<string, unknown>>;
    decisionReport(projectId: string): Promise<Record<string, unknown>>;
  };
  externalPortal: {
    capabilities(): Promise<Record<string, unknown>>;
    list(): Promise<Record<string, unknown>>;
    createPackage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    createInvitation(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    revoke(invitationId: string): Promise<Record<string, unknown>>;
    openSession(token: string): Promise<Record<string, unknown>>;
    portalView(invitationId: string): Promise<Record<string, unknown>>;
    comment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    feedback(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    authorize(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    handoff(packageId: string): Promise<Record<string, unknown>>;
  };
  memoryExplorer: {
    capabilities(): Promise<Record<string, unknown>>;
    query(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    inspect(nodeId: string): Promise<Record<string, unknown>>;
    expand(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    impact(focusNodeId: string): Promise<Record<string, unknown>>;
    contradictions(): Promise<Record<string, unknown>>;
    archaeology(decisionId: string): Promise<Record<string, unknown>>;
    listViews(): Promise<Record<string, unknown>>;
    saveView(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    deleteView(viewId: string): Promise<Record<string, unknown>>;
    recordDecision(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
  executiveCommand: {
    capabilities(): Promise<Record<string, unknown>>;
    home(): Promise<Record<string, unknown>>;
    prepareBriefing(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    listBriefings(): Promise<Record<string, unknown>>;
    getBriefing(briefingId: string): Promise<Record<string, unknown>>;
    ack(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    savePrefs(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    searchFocus(query: string): Promise<Record<string, unknown>>;
  };
  emailIntelligence: {
    capabilities(): Promise<Record<string, unknown>>;
    list(): Promise<Record<string, unknown>>;
    get(messageId: string): Promise<Record<string, unknown>>;
    getThread(threadId: string): Promise<Record<string, unknown>>;
    saveAccount(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    testAccount(accountId: string): Promise<Record<string, unknown>>;
    pauseAccount(input: { accountId: string; paused: boolean }): Promise<Record<string, unknown>>;
    removeAccount(accountId: string): Promise<Record<string, unknown>>;
    syncMailbox(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareReply(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareCompose(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    sendApprovedDraft(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    classify(messageId: string): Promise<Record<string, unknown>>;
    mailboxAction(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    proposeFollow(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    proposeEngagement(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    radar(): Promise<Record<string, unknown>>;
    search(query: string): Promise<Record<string, unknown>>;
  };
  businessOperations: {
    capabilities(): Promise<Record<string, unknown>>;
    list(): Promise<Record<string, unknown>>;
    getParty(partyId: string): Promise<Record<string, unknown>>;
    listLeads(filter?: Record<string, unknown>): Promise<Record<string, unknown>>;
    getLead(leadId: string): Promise<Record<string, unknown>>;
    prepareLeadCreate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareLeadStateUpdate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    registerLeadStage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareParty(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareInteraction(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    listDeadlines(): Promise<Record<string, unknown>>;
    prepareDeadline(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareOpportunity(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    ingestEmail(): Promise<Record<string, unknown>>;
    listPublications(): Promise<Record<string, unknown>>;
    preparePublication(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    preparePublicationStage(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    listWebsites(): Promise<Record<string, unknown>>;
    prepareWebsite(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareWebsiteHealth(propertyId?: string): Promise<Record<string, unknown>>;
    prepareWebsiteHandoff(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    search(query: string): Promise<Record<string, unknown>>;
  };
  advancedOperations: {
    capabilities(): Promise<Record<string, unknown>>;
    list(): Promise<Record<string, unknown>>;
    listProjects(): Promise<Record<string, unknown>>;
    getManuscript(manuscriptId: string): Promise<Record<string, unknown>>;
    prepareProject(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareManuscript(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    prepareScan(manuscriptId: string): Promise<Record<string, unknown>>;
    prepareRevision(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    search(query: string): Promise<Record<string, unknown>>;
  };
  capabilityDiscovery: {
    capabilities(): Promise<Record<string, unknown>>;
    list(): Promise<Record<string, unknown>>;
    get(capabilityId: string): Promise<Record<string, unknown>>;
    search(objective: string): Promise<Record<string, unknown>>;
    analyseReadiness(capabilityId: string): Promise<Record<string, unknown>>;
    listAffordances(eventText: string): Promise<Record<string, unknown>>;
    prepareComposition(objective: string): Promise<Record<string, unknown>>;
    prepareGap(objective: string): Promise<Record<string, unknown>>;
  };
  knowledgeFoundations: {
    listPackages(): Promise<Record<string, unknown>>;
    getManifest(slugOrId: string): Promise<Record<string, unknown>>;
    previewInstall(input: { slugOrId: string }): Promise<Record<string, unknown>>;
    installPackage(input: { slugOrId: string; force?: boolean }): Promise<Record<string, unknown>>;
    installDefaults(): Promise<Record<string, unknown>>;
    setPackageEnabled(input: { packageId: string; enabled: boolean }): Promise<Record<string, unknown>>;
    uninstallPackage(input: { slug: string }): Promise<Record<string, unknown>>;
    validateAll(): Promise<Record<string, unknown>>;
    exportPackage(input: { slug: string; destinationDir?: string }): Promise<Record<string, unknown>>;
    importPackage(input?: { sourceDir?: string; force?: boolean; dryRun?: boolean }): Promise<Record<string, unknown>>;
    searchEntries(filter?: Record<string, unknown>): Promise<Record<string, unknown>>;
    getEntry(id: string): Promise<Record<string, unknown>>;
    retrieveForTask(input: { taskQuery: string; language?: string; maxPerCategory?: number }): Promise<Record<string, unknown>>;
    planCompliance(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    recommendPatterns(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    checkDecisions(input: { proposalText: string; limit?: number }): Promise<Record<string, unknown>>;
    analyzeMaintenance(input?: { entryId?: string; repoRoot?: string }): Promise<Record<string, unknown>>;
    proposeSeedSync(input?: { seedGlossaryPath?: string }): Promise<Record<string, unknown>>;
    interrogateIdea(input: { idea: string; kind?: 'idea' | 'bug' | 'change_request'; languages?: string[] }): Promise<Record<string, unknown>>;
    evaluateSpecification(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    decomposeTickets(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    submitSdlcToWorkEngine(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    runBenchmark(): Promise<Record<string, unknown>>;
  };
  principalContext: {
    pickZipFile(): Promise<Record<string, unknown>>;
    previewZipImport(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    importZip(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    getStatus(): Promise<Record<string, unknown>>;
    searchNotes(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    readNote(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    saveNoteEdit(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    deleteNote(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    previewContext(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    getReviewQueue(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
    recordReviewDecision(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    proposeUpdate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    decideProposal(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    grantAccess(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    revokeAccess(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    restrictNote(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    clearAuditLog(): Promise<Record<string, unknown>>;
    exportVault(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    runBenchmark(input?: Record<string, unknown>): Promise<Record<string, unknown>>;
  };
  pasdSupport: {
    status(): Promise<Record<string, unknown>>;
    sync(input?: { force?: boolean }): Promise<Record<string, unknown>>;
    ask(input: {
      question: string;
      context?: {
        appVersion?: string;
        route?: string;
        moduleId?: string;
        tab?: string;
        clientServerMode?: string;
        visibleErrorText?: string;
        controlIds?: string[];
        screenDescription?: string;
        helpMode?: 'text' | 'visual' | 'live';
      };
      includeSearchResults?: boolean;
      model?: string;
      imageUrl?: string;
    }): Promise<Record<string, unknown>>;
    searchOffline(query: string): Promise<Record<string, unknown>>;
    consult(input: {
      question: string;
      context?: Record<string, unknown>;
      includeSearchResults?: boolean;
      model?: string;
    }): Promise<Record<string, unknown>>;
    uiContext(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    resolveGuidance(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    liveSession(): Promise<Record<string, unknown>>;
    startLive(input?: { providerId?: string; appVersion?: string }): Promise<Record<string, unknown>>;
    liveAction(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    /** BYOK ephemeral OpenAI Realtime session for the renderer WebSocket. */
    createRealtimeOffer(): Promise<Record<string, unknown>>;
    /** Capture the MCC window as a PNG data URL (Visual / Live frames). */
    captureWindow(): Promise<Record<string, unknown>>;
    privileges(): Promise<Record<string, unknown>>;
    reportIssue(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    escalate(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    listEscalations(): Promise<Record<string, unknown>>;
  };
  jarvis: {
    status(): Promise<Record<string, unknown>>;
    /** List all configured AI connections, chat models, and Live realtime models (with availability & pricing). Works across Desktop, Mobile, and Remote Laptop. */
    listModels(): Promise<Record<string, unknown>>;
    /** Persist Jarvis chat connection/model and/or Live realtime model/voice on the host BCC settings. */
    setModel(input: {
      connectionId?: string | null;
      model?: string;
      realtimeModel?: string;
      voice?: string;
    }): Promise<Record<string, unknown>>;
    listThreads(input?: { principalId?: string }): Promise<Record<string, unknown>>;
    getThread(threadId: string): Promise<Record<string, unknown>>;
    ensureThread(input?: {
      threadId?: string;
      principalId?: string;
      title?: string;
    }): Promise<Record<string, unknown>>;
    createThread(input?: { title?: string; principalId?: string }): Promise<Record<string, unknown>>;
    renameThread(input: { threadId: string; title: string }): Promise<Record<string, unknown>>;
    deleteThread(threadId: string): Promise<Record<string, unknown>>;
    send(input: {
      threadId?: string;
      text: string;
      principalId?: string;
      /** Stable client-generated idempotency key so durable retries never duplicate a turn. */
      clientRequestId?: string;
      /** Ask (default) = read-only BCC lookup tools. Agent = read + prepare tools. */
      mode?: 'ask' | 'agent';
      /** Lightweight active-screen context so Jarvis knows which BCC view is open. */
      screenContext?: {
        pathname: string;
        search?: string;
        label?: string;
      };
      /** Optional BCC window screenshot (data:image/jpeg;base64,...) attached to this turn. */
      imageDataUrl?: string;
      /** Optional user-attached images and text files for this turn. */
      attachments?: Array<{
        name: string;
        mimeType: string;
        kind: 'image' | 'text';
        sizeBytes?: number;
        dataUrl?: string;
        textContent?: string;
      }>;
      /** When true (default), allow automatic UI view-switching for this turn. */
      autoNavigate?: boolean;
    }): Promise<Record<string, unknown>>;
    cancel(): Promise<Record<string, unknown>>;
    listPersonas(): Promise<Record<string, unknown>>;
    setActivePersona(personaId: string): Promise<Record<string, unknown>>;
    createPersona(input: {
      name: string;
      description?: string;
      systemPrompt: string;
      voice?: string;
      temperature?: number | null;
    }): Promise<Record<string, unknown>>;
    duplicatePersona(personaId: string): Promise<Record<string, unknown>>;
    updatePersona(input: {
      id: string;
      name?: string;
      description?: string;
      systemPrompt?: string;
      voice?: string | null;
      temperature?: number | null;
    }): Promise<Record<string, unknown>>;
    resetPersona(personaId: string): Promise<Record<string, unknown>>;
    deletePersona(personaId: string): Promise<Record<string, unknown>>;
    /** Exchange a WebRTC offer for an OpenAI Realtime answer OR return a Gemini Live WebSocket setup bundle. */
    voiceConnect(input: {
      offerSdp?: string;
      threadId?: string;
      mode?: 'ask' | 'agent';
      realtimeModel?: string;
      voice?: string;
    }): Promise<Record<string, unknown>>;
    /** Execute an allowed BCC Jarvis tool requested by an OpenAI Realtime or Gemini Live session. */
    voiceRunTool(input: {
      name: string;
      arguments?: string;
      mode?: 'ask' | 'agent';
      autoNavigate?: boolean;
    }): Promise<Record<string, unknown>>;
    /** Capture ONLY the active Business Control Centre window as a compact JPEG data URL for Jarvis vision, optionally copying full-res to clipboard and saving to Screenshots. */
    captureScreen(input?: {
      saveToScreenshots?: boolean;
      copyToClipboard?: boolean;
      screenLabel?: string;
    }): Promise<Record<string, unknown>>;
    /** Persist a committed live-voice transcript line on the open thread. */
    voiceAppend(input: { threadId: string; role: 'user' | 'assistant'; text: string }): Promise<Record<string, unknown>>;
    /** Short OpenAI speech sample of the selected Jarvis voice. */
    voicePreview(input?: { voice?: string; speed?: number }): Promise<Record<string, unknown>>;
    /** Transcribe recorded audio via OpenAI Whisper (or compatible endpoint). Key stays in main. */
    voiceTranscribe(input: { audioBase64: string; mimeType?: string; language?: string }): Promise<Record<string, unknown>>;
    /** Synthesize text to MP3 via OpenAI TTS (gpt-4o-mini-tts). Key stays in main. */
    voiceSynthesize(input: { text: string; voice?: string; speed?: number }): Promise<Record<string, unknown>>;
    /**
     * Desktop: enable Windows background Caps Lock hold + toggle/lock watch while Jarvis voice is active.
     * Soft-fails / reports supported:false off win32. Does not flip Caps Lock state.
     */
    capsLockWatch(input: {
      enabled: boolean;
      gateMode?: 'hold_or_toggle' | 'hold_only' | 'toggle_only';
    }): Promise<{ ok?: boolean; supported?: boolean; message?: string }>;
    /** Subscribe to Caps Lock hold/toggle and external dictation app mic-capture state changes from the background watch (and focused key events still apply in-renderer). */
    onCapsLockHeld(callback: (payload: CapsLockStatePayload) => void): () => void;
    onDelta(
      callback: (payload: {
        turnId: string;
        threadId: string;
        kind: string;
        content?: string;
        provider?: string;
        model?: string;
        navigateTo?: string;
        browserUrl?: string;
      }) => void,
    ): () => void;
  };
  testing: {
    listTargets(): Promise<import('@mmg/domain/testing').TestTarget[]>;
    saveTarget(
      input: Omit<import('@mmg/domain/testing').TestTarget, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    ): Promise<{ ok: true; target: import('@mmg/domain/testing').TestTarget } | { ok: false; errors: string[] }>;
    deleteTarget(id: string): Promise<boolean>;
    healthCheckTarget(id: string): Promise<{ ok: boolean; status?: number; latencyMs: number; message: string }>;
    listCases(): Promise<import('@mmg/domain/testing').TestCase[]>;
    listScripts(root: string): Promise<string[]>;
    readScript(root: string, name: string): Promise<string>;
    createScript(root: string, name: string, text: string): Promise<void>;
    saveScript(root: string, name: string, text: string, expected: string): Promise<void>;
    analyzeScript(input: import('./scriptContracts').ScriptAnalysisRequest): Promise<import('./scriptContracts').ScriptAnalysis>;
    previewTestComplete(root: string): Promise<import('./testCompleteContracts').TestCompletePreview | null>;
    importTestComplete(root: string, token: string): Promise<{ scripts: string[]; manifest: string }>;
    listTestCompleteProjects(root: string): Promise<import('./testCompleteContracts').TestCompleteProjectRecord[]>;
    startTestCompleteRun(root: string, projectId: string, selection: import('./testCompleteContracts').TestCompleteSelection): Promise<import('./testCompleteContracts').TestCompleteRun>;
    getTestCompleteRun(root: string, id: string): Promise<import('./testCompleteContracts').TestCompleteRun>;
    cancelTestCompleteRun(root: string, id: string): Promise<void>;
    saveTestCompleteKeywordEdit(root: string, input: import('./testCompleteContracts').TestCompleteKeywordEdit): Promise<void>;
    listSavedTestCompleteRuns(root: string): Promise<import('./testCompleteContracts').TestCompleteSavedRun[]>;
    saveCase(
      input: Omit<
        import('@mmg/domain/testing').TestCase,
        'id' | 'createdAt' | 'updatedAt' | 'tier' | 'priority' | 'status' | 'folder'
      > & {
        id?: string;
        folder?: string;
        tier?: import('@mmg/domain/testing').TestCase['tier'];
        priority?: import('@mmg/domain/testing').TestCase['priority'];
        status?: import('@mmg/domain/testing').TestCase['status'];
      },
    ): Promise<{ ok: true; testCase: import('@mmg/domain/testing').TestCase } | { ok: false; errors: string[] }>;
    deleteCase(id: string): Promise<boolean>;
    listSuites(): Promise<import('@mmg/domain/testing').TestSuite[]>;
    saveSuite(
      input: Omit<import('@mmg/domain/testing').TestSuite, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    ): Promise<{ ok: true; suite: import('@mmg/domain/testing').TestSuite } | { ok: false; errors: string[] }>;
    deleteSuite(id: string): Promise<boolean>;
    listRuns(limit?: number): Promise<import('@mmg/domain/testing').TestRun[]>;
    getRun(runId: string): Promise<import('@mmg/domain/testing').TestRun | undefined>;
    deleteRun(runId: string): Promise<boolean>;
    runCases(input: {
      suiteId?: string;
      suiteName?: string;
      targetId?: string;
      caseIds: string[];
      stopOnFailure?: boolean;
      reviewedCommand?: {
        libraryRoot: string;
        testCase: import('@mmg/domain/testing').TestCase;
        target?: import('@mmg/domain/testing').TestTarget;
      };
      reviewedScripts?: {
        libraryRoot: string;
        suite?: import('@mmg/domain/testing').TestSuite;
        entries: Array<{ testCase: import('@mmg/domain/testing').TestCase; source: string }>;
      };
    }): Promise<import('@mmg/domain/testing').TestRun>;
    stopRun(runId: string): Promise<boolean>;
    recordManualResult(input: {
      runId: string;
      caseId: string;
      status: 'passed' | 'failed';
      notes?: string;
    }): Promise<import('@mmg/domain/testing').TestRun>;
    getAnalytics(): Promise<import('@mmg/domain/testing').TestAnalyticsSummary>;
    exportRunJUnit(runId: string): Promise<string>;
    exportRunMarkdown(runId: string): Promise<string>;
    onRunProgress(callback: (run: import('@mmg/domain/testing').TestRun) => void): () => void;
    listFlows(): Promise<import('@mmg/domain/testing').TestFlow[]>;
    saveFlow(
      input: Omit<import('@mmg/domain/testing').TestFlow, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    ): Promise<{ ok: true; flow: import('@mmg/domain/testing').TestFlow } | { ok: false; errors: string[] }>;
    deleteFlow(id: string): Promise<boolean>;
    runFlow(
      flowId: string,
      rowIndex?: number,
      startNodeId?: string,
    ): Promise<import('@mmg/domain/testing').TestFlowRun>;
    seedNxExamples(): Promise<{ written: string[] }>;
    approveGolden(input: {
      runId: string;
      artifactRelativePath: string;
      goldenRelativePath: string;
      approvedBy: string;
    }): Promise<import('@mmg/domain/testing').TestRun>;
    approvePlot(input: {
      baselineId: string;
      sourceRelativePath: string;
      approvedBy: string;
      runId?: string;
    }): Promise<{ ok: true }>;
    stopFlowRun(runId: string): Promise<boolean>;
    exportFlowPlaywright(flowId: string): Promise<string>;
    onFlowProgress(callback: (run: import('@mmg/domain/testing').TestFlowRun) => void): () => void;
    listObjects(): Promise<import('@mmg/domain/testing').UiObject[]>;
    saveObject(
      input: Omit<import('@mmg/domain/testing').UiObject, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    ): Promise<{ ok: true; object: import('@mmg/domain/testing').UiObject } | { ok: false; errors: string[] }>;
    deleteObject(id: string): Promise<boolean>;
    proposeObjectHeal(input: {
      objectId: string;
      proposedStrategy: import('@mmg/domain/testing').LocatorStrategy;
      proposedValue: string;
      reason: string;
    }): Promise<Record<string, unknown>>;
    resolveObjectHeal(input: {
      objectId: string;
      proposalId: string;
      decision: 'accepted' | 'rejected';
    }): Promise<Record<string, unknown>>;
    syncObjectsToUiMap(): Promise<{ ok: boolean; count: number; message: string }>;
    listBaselines(): Promise<import('@mmg/domain/testing').VisualBaseline[]>;
    deleteBaseline(id: string): Promise<{ ok: boolean }>;
    quarantineCase(caseId: string, quarantined: boolean): Promise<import('@mmg/domain/testing').TestCase | null>;
    compileTraceToFlow(input: {
      name: string;
      targetId?: string;
      steps: import('@mmg/domain/testing').ComputerUseTraceStep[];
    }): Promise<{
      ok: boolean;
      flow?: import('@mmg/domain/testing').TestFlow;
      warnings: string[];
      playwrightCode: string;
      errors?: string[];
    }>;
    readUiaProperties(input: { windowTitlePattern?: string; locator: string }): Promise<{
      ok: boolean;
      message?: string;
      exists: boolean;
      name: string;
      automationId: string;
      isEnabled: boolean;
      isSelected?: boolean;
      value?: string;
      matchedControl?: string;
    }>;
    startUiaRecorder(): Promise<{ ok: boolean; message: string }>;
    stopUiaRecorder(): Promise<{
      ok: boolean;
      events: import('@mmg/domain/testing').UiaRecordedEvent[];
      message: string;
    }>;
    onUiaRecordSample(callback: (event: import('@mmg/domain/testing').UiaRecordedEvent) => void): () => void;
    listOpenWindows(): Promise<
      | { ok: true; windows: Array<{ title: string; processName: string; processId: number }> }
      | { ok: false; message: string }
    >;
    testLaunchTarget(input: {
      executablePath: string;
      launchArgs?: string[];
      workingDirectory?: string;
      windowTitlePattern?: string;
      timeoutMs?: number;
    }): Promise<{ ok: boolean; message: string; windowTitle?: string }>;
    sampleFocusedUia(): Promise<
      | {
          ok: true;
          windowTitle: string;
          name: string;
          automationId: string;
          controlType: string;
          className: string;
          isEnabled: boolean;
          uiaSelector: string;
          value: string;
        }
      | { ok: false; message: string }
    >;
    compileUiaRecording(input: {
      name: string;
      events: import('@mmg/domain/testing').UiaRecordedEvent[];
    }): Promise<{
      ok: boolean;
      flow?: import('@mmg/domain/testing').TestFlow;
      warnings: string[];
      errors?: string[];
    }>;
    spyWindowsUia(input?: { windowTitlePattern?: string; maxElements?: number }): Promise<
      | {
          ok: true;
          windowTitle: string;
          controls: Array<{
            name: string;
            automationId: string;
            controlType: string;
            className: string;
            isEnabled: boolean;
            bounds: { x: number; y: number; width: number; height: number };
            uiaSelector: string;
          }>;
        }
      | { ok: false; message: string }
    >;
  };
  onDataChanged(callback: (payload: { reason: string }) => void): () => void;
  /** Documents category rootFolder watch (debounced rescan while app is running). */
  onDocumentsFsChanged(
    callback: (payload: { reason: string; categoryIds: string[] }) => void,
  ): () => void;
  onWikiChanged(callback: (payload: { reason: string }) => void): () => void;
  onDebugLog(
    callback: (payload: { level: 'log' | 'info' | 'warn' | 'error' | 'debug'; message: string }) => void,
  ): () => void;
  /** Non-empty branch name when running inside an isolated UI-only branch preview. */
  previewBranch?: string | null;
};
