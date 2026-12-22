import { IPC } from '../../shared/contracts';

export const PHONE_REFUSAL = 'That operation is not available on the phone.';

const ALLOWED = new Set<string>([
  // Entities, tasks, coverage, findings
  IPC.entitiesQuery,
  IPC.entitiesGet,
  IPC.entitiesCreate,
  IPC.entitiesSave,
  IPC.entitiesRemove,
  IPC.entitiesReadMarkdown,
  IPC.entitiesWriteMarkdown,
  IPC.tasksList,
  IPC.tasksTransition,
  IPC.tasksBulkPatch,
  IPC.tasksAnalytics,
  IPC.sprintsList,
  IPC.sprintsGet,
  IPC.sprintsCreate,
  IPC.sprintsUpdate,
  IPC.sprintsActivate,
  IPC.sprintsComplete,
  IPC.sprintsSetTaskSprint,
  IPC.coverageList,
  IPC.findingsList,
  IPC.channelsOverview,
  IPC.dailyChecksSnapshot,
  IPC.dailyChecksToggle,
  IPC.jobsList,
  IPC.metricsAnalytics,
  IPC.reportsListDailyChecks,
  IPC.reportsRead,
  IPC.searchQuery,

  // Workforce & HITL
  IPC.workforceSnapshot,
  IPC.hitlListPending,
  IPC.hitlDecide,
  IPC.computerUseList,
  IPC.computerUseGet,
  IPC.computerUseRequest,
  IPC.computerUseApprove,
  IPC.computerUseReject,
  IPC.computerUseAction,
  IPC.computerUseClose,
  IPC.computerUseEmergencyStop,

  // Chat attachments (dataUrl / draft on home — not local disk pickers)
  IPC.workforceChatAttachmentsGetDraft,
  IPC.workforceChatAttachmentsUpdatePrompt,
  IPC.workforceChatAttachmentsStageClipboard,
  IPC.workforceChatAttachmentsRemove,
  IPC.workforceChatAttachmentsReorder,
  IPC.workforceChatAttachmentsClear,
  IPC.workforceChatAttachmentsReadPreview,

  // Home supervisor (dev restart from the paired phone)
  IPC.supervisorStatus,
  IPC.supervisorRestart,

  // Phone one-tap screenshot → Desktop Screenshots + OS clipboard
  IPC.screenshotUploadFromPhone,

  // Media Manager (browse, preview, update, actions — local disk import stays desktop-only)
  IPC.mediaManagerList,
  IPC.mediaManagerGet,
  IPC.mediaManagerCollection,
  IPC.mediaManagerCreateCollection,
  IPC.mediaManagerUpdateAsset,
  IPC.mediaManagerReadDataUrl,
  IPC.mediaManagerRunAction,
  IPC.mediaManagerRebuild,

  // Jarvis owner dialog (same workforce/jarvis threads as desktop)
  IPC.jarvisStatus,
  IPC.jarvisListModels,
  IPC.jarvisSetModel,
  IPC.jarvisListThreads,
  IPC.jarvisGetThread,
  IPC.jarvisEnsureThread,
  IPC.jarvisCreateThread,
  IPC.jarvisRenameThread,
  IPC.jarvisDeleteThread,
  IPC.jarvisSend,
  IPC.jarvisCancel,
  IPC.jarvisVoiceConnect,
  IPC.jarvisVoiceRunTool,
  IPC.jarvisCaptureScreen,
  IPC.jarvisVoiceAppend,
  IPC.jarvisVoicePreview,
  IPC.jarvisVoiceTranscribe,
  IPC.jarvisVoiceSynthesize,
  IPC.jarvisListPersonas,
  IPC.jarvisSetActivePersona,
  IPC.jarvisCreatePersona,
  IPC.jarvisDuplicatePersona,
  IPC.jarvisUpdatePersona,
  IPC.jarvisResetPersona,
  IPC.jarvisDeletePersona,

  // Executive Command (full dashboard, briefings, focus search, ack)
  IPC.executiveCommandCapabilities,
  IPC.executiveCommandHome,
  IPC.executiveCommandPrepareBriefing,
  IPC.executiveCommandListBriefings,
  IPC.executiveCommandGetBriefing,
  IPC.executiveCommandAck,
  IPC.executiveCommandSavePrefs,
  IPC.executiveCommandSearchFocus,

  // Deliverables (review, accept, reject, revise, metrics, stories — sync stays desktop-only)
  IPC.deliverablesList,
  IPC.deliverablesGet,
  IPC.deliverablesAccept,
  IPC.deliverablesReject,
  IPC.deliverablesRevise,
  IPC.deliverablesMetrics,
  IPC.deliverablesStories,
  IPC.deliverablesJournal,

  // Skills Bank (list/effective for chat slash picker — install stays desktop-only)
  IPC.skillsList,
  IPC.skillsEffective,

  // Wiki vault (read, edit, search, proposals, relevance — OS/disk actions stay desktop-only)
  IPC.wikiStatus,
  IPC.wikiStamp,

  // Memory Explorer
  IPC.memoryExplorerCapabilities,
  IPC.memoryExplorerQuery,
  IPC.memoryExplorerInspect,
  IPC.memoryExplorerExpand,
  IPC.memoryExplorerImpact,
  IPC.memoryExplorerContradictions,
  IPC.memoryExplorerArchaeology,
  IPC.memoryExplorerListViews,
  IPC.memoryExplorerSaveView,
  IPC.memoryExplorerDeleteView,
  IPC.memoryExplorerRecordDecision,

  // Blogs / Journal (read & draft editing — publishing credentials stay desktop-only)
  IPC.journalListBlogs,
  IPC.journalList,
  IPC.journalOpen,
  IPC.journalCreate,
  IPC.journalSave,

  // NewsFolio (reading, topics, sources, AI summary — local folder import stays desktop-only)
  IPC.newsFolioOverview,
  IPC.newsFolioSaveTopic,
  IPC.newsFolioDeleteTopic,
  IPC.newsFolioReorderTopics,
  IPC.newsFolioSaveSource,
  IPC.newsFolioRemoveSource,
  IPC.newsFolioTestSource,
  IPC.newsFolioSetArticle,
  IPC.newsFolioMarkAllRead,
  IPC.newsFolioGetMarkdown,
  IPC.newsFolioRecategorize,
  IPC.newsFolioSummarizeArticle,
  IPC.newsFolioRefresh,
  IPC.newsFolioSeedDefaults,
  IPC.newsFolioGenerateTopic,
  IPC.newsFolioCreateTopicFromAi,
  IPC.newsFolioFetchFullArticle,
]);

const ALLOWED_WORKFORCE_ACTIONS = new Set<string>([
  'say',
  'resetContext',
  'freshContext',
  'createConversation',
  'renameConversation',
  'createAssignment',
  'updateEmployee',
  'listCopilotModels',
  'listProviderModels',
  'runDiff',
  'approveRun',
  'resolveConflict',
  'requestChanges',
  'discardRun',
  'previewBranch',
  'stopPreview',
  'dispatch',
  'reorderAssignments',
  'reorderQueue',
  'editQueuedJob',
  'removeQueuedJob',
  'editIntent',
  'withdrawIntent',
  'reorderIntent',
]);

const ALLOWED_WIKI_ACTIONS = new Set<string>([
  'getPage',
  'search',
  'savePage',
  'createPage',
  'createFolder',
  'movePath',
  'deletePath',
  'setFolderRelevance',
  'setPageRelevance',
  'setPageRead',
  'approve',
  'reject',
  'lint',
  'ingestText',
  'ingestUrl',
  'fileAnswer',
]);

/** Fields a phone may patch on updateEmployee (provider/model/status + assignment helpers stay desktop-gated). */
const PHONE_UPDATE_EMPLOYEE_KEYS = new Set([
  'action',
  'employeeId',
  'preferredProviderId',
  'preferredModelId',
  'modelSelection',
  'fallbackProviderId',
  'status',
]);

function phoneUpdateEmployeeAllowed(input: Record<string, unknown>): boolean {
  return Object.keys(input).every((key) => PHONE_UPDATE_EMPLOYEE_KEYS.has(key));
}

/** Home operations the phone layout may call. Shell, settings, local disk imports, and host config stay refused. */
export function phoneInvokeAllowed(channel: string, args: unknown[]): boolean {
  if (channel === IPC.workforceCommand) {
    const input = args[0];
    const action = input && typeof input === 'object' ? String((input as { action?: string }).action ?? '') : '';
    if (!ALLOWED_WORKFORCE_ACTIONS.has(action)) return false;
    if (action === 'updateEmployee') {
      return typeof input === 'object' && input !== null && phoneUpdateEmployeeAllowed(input as Record<string, unknown>);
    }
    if (action === 'dispatch') {
      const taskId = typeof (input as { taskId?: unknown }).taskId === 'string'
        ? (input as { taskId: string }).taskId.trim()
        : '';
      return Boolean(taskId);
    }
    return true;
  }
  if (channel === IPC.wikiCommand) {
    const input = args[0];
    const action = input && typeof input === 'object' ? String((input as { action?: string }).action ?? '') : '';
    return ALLOWED_WIKI_ACTIONS.has(action);
  }
  return ALLOWED.has(channel);
}
