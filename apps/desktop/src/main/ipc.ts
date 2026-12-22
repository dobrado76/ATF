import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_VERSION } from '@mmg/schemas';
import {
  applyVerificationToCoverage,
  findProductRoot,
  initLibrary,
  libraryInsideProductError,
  readLibrarySummary,
  relocatedLibraryRoot,
} from '@mmg/domain';
import { prepareTaskBriefSave, type TaskBriefAuditPayload } from '@mmg/domain/workforce';
import {
  IPC,
  type BufferDestinationMapInput,
  type CreateEntityInput,
  type MarketingGenerationRequestDto,
  type MarketingVariantPatchDto,
  type PromotionReviewAction,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { testRunnerService } from './testing/testRunnerService.js';
import * as scriptService from './testing/scriptService.js';
import * as testCompleteImport from './testing/testCompleteImport.js';
import * as testCompleteRunner from './testing/testCompleteRunner.js';
import { flowRunnerService } from './testing/flowRunnerService.js';
import { startUiaRecorder, stopUiaRecorder } from './testing/uiaRecorderDriver.js';
import {
  buildInstallAuthRequest,
  getInstallAuthState,
  installLicenceText,
  signInstallAuthRequest,
} from './installAuth/service.js';
import {
  clearAccessSigningKey,
  decideDeviceAccess,
  getAccessRegistryView,
  generateAccessSigningKey,
  getOwnerKeyStatus,
  importAccessSigningKey,
} from './installAuth/accessManager.js';
import {
  remoteDecideAccess,
  remoteFetchAccessRegistry,
  remotePollAccessTicket,
  remoteSubmitAccessRequest,
} from './installAuth/remoteClient.js';
import { loadSettings, loadUiState, saveSettings, saveUiState } from './settingsStore.js';
import { libraryWatcher } from './watcher.js';
import { documentsRootsWatcher } from './documentsWatcher.js';
import {
  discardRecoveryDraft,
  readRecoveryDraft,
  saveRecoveryDraft,
} from './recoveryDrafts.js';
import * as onboardingService from './onboardingService.js';
import * as searchService from './searchService.js';
import * as aiService from './aiService.js';
import { marketingTransportService } from './marketingTransportService.js';
import { publishingAccounts } from './publishingAccounts.js';
import { marketingPublishingService } from './marketingPublishingService.js';
import { marketingMetricsService } from './marketingMetricsService.js';
import { marketingInsightsService } from './marketingInsightsService.js';
import { marketingMetricsScheduler } from './marketingMetricsScheduler.js';
import { webAttributionService } from './webAttributionService.js';
import { supervisorRestart, supervisorStatus } from './supervisorClient.js';
import { telegramController } from './telegram/runtime.js';
import { capabilityService } from './workforce/capabilityService.js';
import { planningService } from './workforce/planningService.js';
import { improvementReviewService } from './workforce/improvementReviewService.js';
import { dashboardService } from './workforce/dashboardService.js';
import { productEvolutionService } from './workforce/productEvolutionService.js';
import { workEngineService } from './workforce/workEngineService.js';
import { attentionService } from './workforce/attentionService.js';
import { capabilityGraphService } from './workforce/capabilityGraphService.js';
import { assumptionService } from './workforce/assumptionService.js';
import { preferenceService } from './workforce/preferenceService.js';
import { learningService } from './workforce/learningService.js';
import { capabilityPackageService } from './workforce/capabilityPackageService.js';
import { strategicScenarioService } from './workforce/strategicScenarioService.js';
import { intelligenceSpineService } from './workforce/intelligenceSpineService.js';
import { constitutionService } from './workforce/constitutionService.js';
import { metacognitionService } from './workforce/metacognitionService.js';
import { researchInnovationService } from './workforce/researchInnovationService.js';
import { creativeProductionService } from './workforce/creativeProductionService.js';
import { mediaServicesService } from './workforce/mediaServicesService.js';
import { screenshotService } from './screenshot/screenshotService.js';
import { chatAttachmentService } from './workforce/chatAttachmentService.js';
import { mediaManagerService } from './media/mediaManagerService.js';
import { notebookLmService } from './media/notebookLmService.js';
import { mediaProductionService } from './media/mediaProductionService.js';
import { videoStudioService } from './media/videoStudioService.js';
import { meetingRoomService } from './workforce/meetingRoomService.js';
import { applicationStudioService } from './workforce/applicationStudioService.js';
import { scenarioLaboratoryService } from './workforce/scenarioLaboratoryService.js';
import { externalCollaborationService } from './workforce/externalCollaborationService.js';
import { memoryExplorerService } from './workforce/memoryExplorerService.js';
import { executiveCommandService } from './workforce/executiveCommandService.js';
import { emailIntelligenceService } from './workforce/emailIntelligenceService.js';
import { businessOperationsService } from './workforce/businessOperationsService.js';
import { advancedOperationsService } from './workforce/advancedOperationsService.js';
import { capabilityDiscoveryService } from './workforce/capabilityDiscoveryService.js';
import { knowledgeFoundationsService } from './knowledgeFoundationsService.js';
import { principalContextService } from './principalContextService.js';
import { pasdSupportService } from './workforce/pasdSupportService.js';
import { jarvisService } from './jarvis/jarvisService.js';
import { setCapsLockHoldWatch } from './jarvis/capsLockHoldMonitor.js';
import { resourceEconomicsService } from './workforce/resourceEconomicsService.js';
import { strategicOpportunityService } from './workforce/strategicOpportunityService.js';
import { institutionalEvolutionService } from './workforce/institutionalEvolutionService.js';
import { humanAttentionService } from './workforce/humanAttentionService.js';
import { causalExperimentService } from './workforce/causalExperimentService.js';
import { externalWorldAwarenessService } from './workforce/externalWorldAwarenessService.js';
import { hitlService } from './hitlService.js';
import { computerUseService } from './workforce/computerUseService.js';
import { newsIntelligenceService } from './newsIntelligenceService.js';
import { newsFolioService } from './newsFolioService.js';
import { channelIntelligenceService } from './channelIntelligenceService.js';
import { reviewBoardService, type ReviewSubmitInput } from './workforce/reviewBoardService.js';
import { editorialLoopService, type StartEditorialCycleInput } from './workforce/editorialLoopService.js';
import { illustrationsService } from './illustrationsService.js';
import { marketingCampaignEngineService } from './marketingCampaignEngineService.js';
import { institutionalResilienceService } from './workforce/institutionalResilienceService.js';
import { autonomyLabService } from './workforce/autonomyLabService.js';
import { benchmarkSuiteService } from './workforce/benchmarkSuiteService.js';
import { competencyReadinessService } from './workforce/competencyReadinessService.js';
import { modelIntelligenceService } from './workforce/modelIntelligenceService.js';
import { workforceService } from './workforce/workforceService.js';
import { contextSeedService } from './contextSeedService.js';
import { contextIntelligenceService } from './contextIntelligenceService.js';
import { skillsBankService } from './workforce/skillsBankService.js';
import { jevService } from './workforce/jevService.js';
import { webAccessService } from './webAccessService.js';
import { wikiService } from './wikiService.js';
import {
  applyDistributionCampaign,
  automationStatus,
  listDistributionExceptions,
  listProviderReadiness,
  previewDistributionCampaign,
  reviewCampaignPromotions,
} from './distributionCampaignService.js';
import { recordAutomationMeasures } from './automationMeasuresStore.js';
import { validatePublishingAccount } from './providerValidationService.js';
import { publishingExecutor } from './publishingExecutorInstance.js';
import { readMailingList } from './mailingListClient.js';
import * as integrationsService from './integrationsService.js';
import * as githubService from './githubService.js';
import { taskService } from './taskService.js';
import { sprintService } from './sprintService.js';
import { jobService } from './jobService.js';
import { intelligenceService } from './intelligenceService.js';
import { globalTrackerService } from './globalTrackerService.js';
import {
  deleteDailyMotivationQuote,
  getDailyMotivationQuote,
} from './dailyMotivationService.js';
import { dailyChecksService } from './dailyChecksService.js';
import { deleteLibrary, renameLibrary } from './libraryAdminService.js';
import { metricService } from './metricService.js';
import { reportService, isReportKind } from './reportService.js';
import { gitService } from './gitService.js';
import { systemService } from './systemService.js';
import * as publicationService from './publicationService.js';
import * as lsmLaunchService from './lsmLaunchService.js';
import { documentsService, previewLocalFile, writeTextFile } from './documentsService.js';
import { documentAdsService } from './documentAdsService.js';
import { deliverablesService } from './workforce/deliverablesService.js';
import { observabilityService } from './workforce/observabilityService.js';
import { revealInMyFileExplorer } from './myFileExplorer.js';
import {
  checkForAppUpdate,
  installAppUpdate,
  openAppHelp,
} from './appUpdateService.js';
import type { BoundedAiTask, ContextScope, ProposalReviewState, TaskStatus } from '@mmg/domain';
import type { SearchQueryDto } from '../shared/contracts.js';
import { isProductionBuild } from './runtimeEnv.js';
import { registerJournalHandlers } from './journalIpc.js';
import { registerDemoHandlers } from './demoIpc.js';
import { forgetDemoCache } from './demoIsolation.js';
import { registerSoeHandlers } from './soeIpc.js';
import { libraryRootOverride } from './libraryAccess/context.js';
import {
  clearDocumentsMirror,
  flushDocumentsMirror,
  mapDocumentsPath,
  preferLocalDocumentsFile,
  reloadDocumentsMirror,
  shouldServeDocumentsLocally,
} from './libraryAccess/documentsMirror.js';
import { isLibraryPathToken } from './libraryAccess/paths.js';
import { installLibraryIpcRouter } from './libraryAccess/router.js';
import {
  accessStatus,
  checkRemoteAppUpdate,
  installRemoteAppUpdate,
  requestRemoteAppUpdate,
  addLibraryFirewallRule,
  configureLibraryServer,
  createRemoteLibrary,
  currentLibraryStatus,
  deleteRemoteLibrary,
  detectTailscaleAddress,
  forgetDeletedLocalLibrary,
  isHomeServerEnabled,
  isHomeServerRunning,
  listKnownLibraries,
  materializeLibraryFile,
  pairedHomeCredentials,
  pairWithServer,
  recordLocalOpen,
  refreshDiscovery,
  remoteLibrarySelected,
  renameRemoteLibrary,
  revealServerToken,
  selectLibraryById,
  unlinkLocalLibrary,
  unlinkRemoteLibrary,
  unpairFromServer,
} from './libraryAccess/service.js';

const OPEN_DIRECTORY = ['openDirectory'] as const;
const OPEN_FILES = ['openFile', 'multiSelections'] as const;
const RECENT_LIBRARIES_CAP = 8;

function requireString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid ${name}`);
  }
  return value;
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid record');
  }
  return value as Record<string, unknown>;
}

function parseMarketingGenerationRequest(value: unknown): MarketingGenerationRequestDto {
  const body = requireRecord(value);
  const parseRefs = (candidate: unknown) =>
    Array.isArray(candidate)
      ? candidate.map((item) => {
          const ref = requireRecord(item);
          return {
            categoryId: requireString(ref.categoryId, 'categoryId'),
            entryId: requireString(ref.entryId, 'entryId'),
          };
        })
      : [];
  const channels = Array.isArray(body.channels)
    ? body.channels.map((channel) => requireString(channel, 'channel'))
    : [];
  return {
    campaignId: requireString(body.campaignId, 'campaignId'),
    assetId: requireString(body.assetId, 'assetId'),
    sourceDocuments: parseRefs(body.sourceDocuments),
    brandGuidance: parseRefs(body.brandGuidance),
    channels,
  };
}

function isFixtureLibrary(root: string): boolean {
  return (
    root.includes(`${path.sep}fixtures${path.sep}libraries${path.sep}`) ||
    root.includes('/fixtures/libraries/')
  );
}

function pushRecentLibrary(root: string): string[] {
  const normalised = path.resolve(root);
  const current = loadSettings().recentLibraries ?? [];
  return [normalised, ...current.filter((r) => path.resolve(r) !== normalised)].slice(
    0,
    RECENT_LIBRARIES_CAP,
  );
}

function openLibraryAt(target: string, getWindow: () => BrowserWindow | null) {
  const normalised = path.resolve(target);
  forgetDemoCache();
  const opened = libraryService.open(normalised, { fixture: isFixtureLibrary(normalised) });
  if (opened.ok) {
    const patch: Parameters<typeof saveSettings>[0] = {
      libraryRoot: opened.status.root,
      librariesHome: null,
      recentLibraries: opened.status.root
        ? pushRecentLibrary(opened.status.root)
        : loadSettings().recentLibraries,
    };
    saveSettings(patch);
    if (opened.status.root) recordLocalOpen(opened.status.root);
    globalTrackerService.invalidate();
    const win = getWindow();
    if (win) {
      libraryWatcher.start(win);
      documentsRootsWatcher.start(win);
    }
  }
  return opened;
}

function knownLibraryRoots(): string[] {
  const settings = loadSettings();
  const productRoot = findProductRoot(path.dirname(fileURLToPath(import.meta.url)));
  const candidates = [
    settings.libraryRoot,
    ...(settings.recentLibraries ?? []),
    ...(settings.trackedLibraryRoots ?? []),
    ...listKnownLibraries().libraries.filter((item) => item.location === 'local').map((item) => item.root),
  ];
  const seen = new Set<string>();
  const roots: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate.trim().length === 0) continue;
    const resolved = relocatedLibraryRoot(candidate, productRoot);
    const key = resolved.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (readLibrarySummary(resolved)) roots.push(resolved);
  }
  return roots;
}

function libraryFolderError(target: string): string | null {
  const productRoot = findProductRoot(path.dirname(fileURLToPath(import.meta.url)));
  return libraryInsideProductError(target, productRoot);
}

async function openMaterialized(
  target: string,
  reveal: boolean,
): Promise<{ ok: boolean; message?: string }> {
  const local = await preferLocalDocumentsFile(target);
  if (local) {
    if (reveal) return revealInMyFileExplorer(local);
    const err = await shell.openPath(local);
    return err ? { ok: false, message: err } : { ok: true };
  }
  const mapped = await mapDocumentsPath(target);
  if (mapped) {
    return { ok: false, message: 'That Dropbox file is not on this computer yet. Wait for Dropbox to finish syncing.' };
  }
  if (!isLibraryPathToken(target) && !remoteLibrarySelected()) {
    const authorised = libraryService.resolveAuthorisedPath(target);
    if (reveal) return revealInMyFileExplorer(authorised);
    const err = await shell.openPath(authorised);
    return err ? { ok: false, message: err } : { ok: true };
  }
  const materialized = await materializeLibraryFile(target);
  if (!materialized.ok || !materialized.file) return { ok: false, message: materialized.message };
  if (reveal) {
    const result = await revealInMyFileExplorer(materialized.file);
    return result.ok ? { ok: true, message: materialized.message } : result;
  }
  const err = await shell.openPath(materialized.file);
  return err ? { ok: false, message: err } : { ok: true, message: materialized.message };
}

function sameLibraryPath(a: string, b: string): boolean {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function replaceLibraryPath(roots: string[], from: string, to: string): string[] {
  const nextPath = path.resolve(to);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const root of roots) {
    const next = sameLibraryPath(root, from) ? nextPath : path.resolve(root);
    const key = next.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(next);
  }
  const key = nextPath.toLowerCase();
  if (!seen.has(key)) out.unshift(nextPath);
  return out;
}

export function registerIpcHandlers(getWindow: () => BrowserWindow | null): void {
  installLibraryIpcRouter();
  ipcMain.handle(IPC.libraryOpen, async (_event, root?: unknown) => {
    if (typeof root !== 'string' || root.length === 0) {
      return {
        ok: false as const,
        error: 'Use the Library Manager to select or create a library.',
      };
    }
    return openLibraryAt(root, getWindow);
  });

  ipcMain.handle(IPC.libraryStatus, async () => currentLibraryStatus());

  ipcMain.handle(IPC.libraryValidate, async () => libraryService.validate());

  ipcMain.handle(IPC.libraryRebuildIndex, async () => libraryService.rebuild());

  ipcMain.handle(IPC.librarySelect, async (_event, id: unknown) => selectLibraryById(requireString(id, 'id')));

  ipcMain.handle(IPC.libraryAccessStatus, async () => accessStatus());
  ipcMain.handle(IPC.libraryAccessPair, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return pairWithServer(requireString(body.baseUrl, 'baseUrl'), requireString(body.token, 'token'));
  });
  ipcMain.handle(IPC.libraryAccessUnpair, async () => unpairFromServer());
  ipcMain.handle(IPC.libraryAccessRefresh, async () => {
    await refreshDiscovery(false);
    return listKnownLibraries();
  });
  ipcMain.handle(IPC.libraryAccessConfigureServer, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return configureLibraryServer({
      enabled: body.enabled === true,
      listenHost: typeof body.listenHost === 'string' ? body.listenHost : '',
      port: typeof body.port === 'number' ? body.port : 0,
    });
  });
  ipcMain.handle(IPC.libraryAccessRevealToken, async () => ({ token: revealServerToken() }));
  ipcMain.handle(IPC.libraryAccessDetectTailscale, async () => ({ ipv4: await detectTailscaleAddress() }));
  ipcMain.handle(IPC.libraryAccessFirewallRule, async () => addLibraryFirewallRule());

  ipcMain.handle(IPC.libraryListAvailable, async () => listKnownLibraries());

  ipcMain.handle(IPC.libraryPickHome, async () => {
    const win = getWindow();
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: 'Open a library folder',
          buttonLabel: 'Open library',
          properties: [...OPEN_DIRECTORY],
        })
      : await dialog.showOpenDialog({
          title: 'Open a library folder',
          buttonLabel: 'Open library',
          properties: [...OPEN_DIRECTORY],
        });
    if (result.canceled || !result.filePaths[0]) {
      return { ok: false as const, error: 'Selection cancelled', cancelled: true };
    }

    const target = path.resolve(result.filePaths[0]);
    const blocked = libraryFolderError(target);
    if (blocked) return { ok: false as const, error: blocked };
    if (!fs.existsSync(path.join(target, 'mmg.json'))) {
      return {
        ok: false as const,
        error:
          'That folder is not a library. Choose the library’s own folder, not a parent that contains several libraries.',
      };
    }

    const opened = openLibraryAt(target, getWindow);
    const libraries = knownLibraryRoots()
      .map((root) => readLibrarySummary(root))
      .filter((summary): summary is NonNullable<typeof summary> => summary != null);
    if (!opened.ok) return { ok: false as const, error: opened.error };
    return {
      ok: true as const,
      home: null,
      libraries,
      opened: opened.status,
    };
  });

  ipcMain.handle(IPC.libraryCreate, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const name = requireString(body.name, 'name');
    if (body.where === 'server') return createRemoteLibrary(name);
    const win = getWindow();
    const picked = win
      ? await dialog.showOpenDialog(win, {
          title: `Choose an empty folder for “${name}”`,
          buttonLabel: 'Use this folder',
          properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
        })
      : await dialog.showOpenDialog({
          title: `Choose an empty folder for “${name}”`,
          buttonLabel: 'Use this folder',
          properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
        });
    if (picked.canceled || !picked.filePaths[0]) {
      return { ok: false as const, error: 'Selection cancelled', cancelled: true };
    }

    const target = path.resolve(picked.filePaths[0]);
    const blocked = libraryFolderError(target);
    if (blocked) return { ok: false as const, error: blocked };
    if (fs.existsSync(path.join(target, 'mmg.json'))) {
      return { ok: false as const, error: 'That folder is already a library.' };
    }
    const existing = fs.existsSync(target) ? fs.readdirSync(target) : [];
    if (existing.length > 0) {
      return {
        ok: false as const,
        error: 'Choose an empty folder. Each library is its own folder.',
      };
    }

    try {
      initLibrary({ root: target, name });
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    return openLibraryAt(target, getWindow);
  });

  ipcMain.handle(IPC.libraryRename, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const name = requireString(body.name, 'name');
    if (typeof body.id === 'string' && body.id && (body.root == null || body.root === '')) {
      return renameRemoteLibrary(body.id, name);
    }
    const root = requireString(body.root, 'root');
    return renameLibrary(root, name);
  });

  ipcMain.handle(IPC.libraryDelete, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const mode =
      body.mode === 'unlink' || body.mode === 'delete' ? (body.mode as 'unlink' | 'delete') : undefined;
    const remoteId =
      typeof body.id === 'string' && body.id && (body.root == null || body.root === '') ? body.id : null;

    if (remoteId) {
      if (mode === 'unlink') return unlinkRemoteLibrary(remoteId);
      const win = getWindow();
      const choice =
        mode === 'delete'
          ? 2
          : (
              win
                ? await dialog.showMessageBox(win, {
                    type: 'warning',
                    buttons: ['Cancel', 'Remove from list', 'Delete on home computer'],
                    defaultId: 1,
                    cancelId: 0,
                    message: 'Remove this home library?',
                    detail:
                      'Remove from list only forgets it on this computer. Delete on home computer permanently removes the library folder and all its files on the home machine.',
                  })
                : await dialog.showMessageBox({
                    type: 'warning',
                    buttons: ['Cancel', 'Remove from list', 'Delete on home computer'],
                    defaultId: 1,
                    cancelId: 0,
                    message: 'Remove this home library?',
                    detail:
                      'Remove from list only forgets it on this computer. Delete on home computer permanently removes the library folder and all its files on the home machine.',
                  })
            ).response;
      if (choice === 0) return { ok: false as const, cancelled: true };
      if (choice === 1) return unlinkRemoteLibrary(remoteId);
      return deleteRemoteLibrary(remoteId);
    }

    const root = requireString(body.root, 'root');
    if (mode === 'unlink') return unlinkLocalLibrary({ root, id: typeof body.id === 'string' ? body.id : undefined });

    const win = getWindow();
    if (mode === 'delete') {
      const deleted = await deleteLibrary(root, async () => true);
      if (deleted.ok) forgetDeletedLocalLibrary({ root, id: typeof body.id === 'string' ? body.id : undefined });
      return deleted;
    }

    const resolved = path.resolve(root);
    const choice = (
      win
        ? await dialog.showMessageBox(win, {
            type: 'warning',
            buttons: ['Cancel', 'Remove from list', 'Delete folder'],
            defaultId: 1,
            cancelId: 0,
            message: 'Remove this library?',
            detail: `Remove from list keeps every file on disk and only forgets this entry in Library Manager.\n\nDelete folder permanently removes:\n${resolved}\n\nThat cannot be undone.`,
          })
        : await dialog.showMessageBox({
            type: 'warning',
            buttons: ['Cancel', 'Remove from list', 'Delete folder'],
            defaultId: 1,
            cancelId: 0,
            message: 'Remove this library?',
            detail: `Remove from list keeps every file on disk and only forgets this entry in Library Manager.\n\nDelete folder permanently removes:\n${resolved}\n\nThat cannot be undone.`,
          })
    ).response;
    if (choice === 0) return { ok: false as const, cancelled: true };
    if (choice === 1) return unlinkLocalLibrary({ root, id: typeof body.id === 'string' ? body.id : undefined });
    const deleted = await deleteLibrary(root, async () => true);
    if (deleted.ok) forgetDeletedLocalLibrary({ root, id: typeof body.id === 'string' ? body.id : undefined });
    return deleted;
  });

  ipcMain.handle(IPC.libraryRelocate, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const from = path.resolve(requireString(body.from, 'from'));
    const win = getWindow();
    const pickOpts = {
      title: 'Choose the library’s new folder',
      buttonLabel: 'Use this folder',
      properties: [...OPEN_DIRECTORY],
      ...(fs.existsSync(from) ? { defaultPath: from } : {}),
    };
    const picked = win
      ? await dialog.showOpenDialog(win, pickOpts)
      : await dialog.showOpenDialog(pickOpts);
    if (picked.canceled || !picked.filePaths[0]) {
      return { ok: false as const, error: 'Selection cancelled', cancelled: true };
    }
    const to = path.resolve(picked.filePaths[0]);
    const blocked = libraryFolderError(to);
    if (blocked) return { ok: false as const, error: blocked };
    const nextSummary = readLibrarySummary(to);
    if (!nextSummary) {
      return { ok: false as const, error: 'That folder is not a library. Choose the moved library folder itself.' };
    }
    const previous = readLibrarySummary(from);
    if (previous && previous.id !== nextSummary.id) {
      return { ok: false as const, error: 'That folder is a different library.' };
    }
    const settings = loadSettings();
    saveSettings({
      librariesHome: null,
      demoLibrariesHome: null,
           libraryRoot:
        settings.libraryRoot && sameLibraryPath(settings.libraryRoot, from) ? to : settings.libraryRoot,
      recentLibraries: replaceLibraryPath(settings.recentLibraries ?? [], from, to),
      trackedLibraryRoots: replaceLibraryPath(settings.trackedLibraryRoots ?? [], from, to),
    });
    const openRoot = libraryService.getRoot();
    if (openRoot && sameLibraryPath(openRoot, from)) {
      const opened = openLibraryAt(to, getWindow);
      if (!opened.ok) return { ok: false as const, error: opened.error };
    }
    return {
      ok: true as const,
      libraries: knownLibraryRoots()
        .map((root) => readLibrarySummary(root))
        .filter((summary): summary is NonNullable<typeof summary> => summary != null),
    };
  });

  ipcMain.handle(IPC.entitiesQuery, async (_event, input: unknown) => {
    const body = (input ?? {}) as { entityType?: string; ipId?: string };
    return libraryService.query(body);
  });

  ipcMain.handle(IPC.entitiesGet, async (_event, id: unknown) =>
    libraryService.get(requireString(id, 'id')),
  );

  ipcMain.handle(IPC.entitiesReadMarkdown, async (_event, filePath: unknown) =>
    libraryService.readMarkdown(requireString(filePath, 'path')),
  );

  ipcMain.handle(IPC.entitiesWriteMarkdown, async (_event, filePath: unknown, contents: unknown) => {
    if (typeof contents !== 'string') throw new Error('Invalid contents');
    return libraryService.writeMarkdown(requireString(filePath, 'path'), contents);
  });

  ipcMain.handle(IPC.entitiesRemove, async (_event, id: unknown, mode: unknown) => {
    const removeMode = mode === 'delete' ? 'delete' : 'archive';
    libraryWatcher.beginInternalMutation();
    try {
      // Do not notifyMutation here: calendar/task UIs update from onRemoved.
      // A dataChanged reload right after delete was re-painting trashed tasks
      // from a briefly stale index.
      return libraryService.remove(requireString(id, 'id'), removeMode);
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });

  ipcMain.handle(IPC.tasksList, async () => taskService.list());
  ipcMain.handle(IPC.tasksTransition, async (_event, id: unknown, to: unknown) => {
    const result = taskService.transition(requireString(id, 'id'), requireString(to, 'to') as TaskStatus);
    return { ok: result.ok, reason: result.reason };
  });
  ipcMain.handle(IPC.tasksBulkPatch, async (_event, ids: unknown, patch: unknown) => {
    if (!Array.isArray(ids)) throw new Error('ids must be an array');
    libraryWatcher.beginInternalMutation();
    try {
      const result = taskService.bulkPatch(
        ids.filter((id): id is string => typeof id === 'string'),
        requireRecord(patch),
      );
      if (result.some((r) => r.ok)) libraryWatcher.notifyMutation('tasks-bulk-patch');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.tasksAnalytics, async () => taskService.analytics());

  ipcMain.handle(IPC.sprintsList, async () => sprintService.list());
  ipcMain.handle(IPC.sprintsGet, async (_event, id: unknown) => sprintService.get(requireString(id, 'id')));
  ipcMain.handle(IPC.sprintsCreate, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid sprint create input');
    const body = input as Record<string, unknown>;
    libraryWatcher.beginInternalMutation();
    try {
      const result = sprintService.create({
        title: requireString(body.title, 'title'),
        ...(typeof body.goal === 'string' ? { goal: body.goal } : {}),
        ...(typeof body.projectId === 'string' ? { projectId: body.projectId } : {}),
        ...(typeof body.ipId === 'string' ? { ipId: body.ipId } : {}),
        ...(typeof body.startAt === 'string' ? { startAt: body.startAt } : {}),
        ...(typeof body.endAt === 'string' ? { endAt: body.endAt } : {}),
        ...(typeof body.capacityHours === 'number' ? { capacityHours: body.capacityHours } : {}),
        ...(body.status === 'active' || body.status === 'planned' ? { status: body.status } : {}),
      });
      if (result.ok) libraryWatcher.notifyMutation('sprints-create');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.sprintsUpdate, async (_event, id: unknown, patch: unknown) => {
    libraryWatcher.beginInternalMutation();
    try {
      const result = sprintService.update(requireString(id, 'id'), requireRecord(patch) as never);
      if (result.ok) libraryWatcher.notifyMutation('sprints-update');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.sprintsActivate, async (_event, id: unknown) => {
    libraryWatcher.beginInternalMutation();
    try {
      const result = sprintService.activate(requireString(id, 'id'));
      if (result.ok) libraryWatcher.notifyMutation('sprints-activate');
      return { ok: result.ok, reason: result.reason };
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.sprintsComplete, async (_event, id: unknown) => {
    libraryWatcher.beginInternalMutation();
    try {
      const result = sprintService.complete(requireString(id, 'id'));
      if (result.ok) libraryWatcher.notifyMutation('sprints-complete');
      return { ok: result.ok, reason: result.reason };
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.sprintsSetTaskSprint, async (_event, taskId: unknown, sprintId: unknown) => {
    libraryWatcher.beginInternalMutation();
    try {
      const result = sprintService.setTaskSprint(
        requireString(taskId, 'taskId'),
        sprintId == null || sprintId === '' ? null : requireString(sprintId, 'sprintId'),
      );
      if (result.ok) libraryWatcher.notifyMutation('sprints-set-task');
      return { ok: result.ok, reason: result.reason };
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });

  ipcMain.handle(IPC.entitiesSave, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid save input');
    const body = input as {
      id?: unknown;
      record?: unknown;
      expectedRevision?: unknown;
    };
    const id = requireString(body.id, 'id');
    let record = requireRecord(body.record);
    const expectedRevision = requireString(body.expectedRevision, 'expectedRevision');
    let briefAudit: TaskBriefAuditPayload | null = null;

    const existing = libraryService.get(id);
    if (existing?.summary.entityType === 'task') {
      const prepared = prepareTaskBriefSave({
        existing: existing.record,
        next: record,
        isRunning: workforceService.isAssignmentTaskRunning(id),
        isQueued: workforceService.isAssignmentTaskQueued(id),
      });
      if (!prepared.ok) {
        return {
          ok: false as const,
          code: 'validation_failed' as const,
          message: prepared.message,
        };
      }
      record = prepared.record;
      briefAudit = prepared.audit;
    }

    libraryWatcher.beginInternalMutation();
    try {
      const result = libraryService.save({
        id,
        record,
        expectedRevision,
      });
      if (result.ok) {
        libraryWatcher.notifyMutation('entity-saved');
        if (briefAudit) {
          const logged = workforceService.appendAssignmentBriefAmended(briefAudit);
          if (!logged.ok) {
            // Task brief already persisted; surface audit failure without rolling back the save.
            console.warn(`[entitiesSave] brief amend audit failed for ${id}: ${logged.message}`);
          }
        }
      }
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });

  ipcMain.handle(IPC.entitiesCreate, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid create input');
    const body = input as CreateEntityInput;
    if (typeof body.entityType !== 'string') throw new Error('Invalid entityType');
    libraryWatcher.beginInternalMutation();
    try {
      const result = libraryService.create({
        entityType: body.entityType,
        record: requireRecord(body.record),
        ipSlug: typeof body.ipSlug === 'string' ? body.ipSlug : undefined,
        assetDir: typeof body.assetDir === 'string' ? body.assetDir : undefined,
      });
      if (result.ok) libraryWatcher.notifyMutation('entity-created');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });

  ipcMain.handle(IPC.marketingReviewPromotion, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid Promotion review input');
    const body = input as {
      promotionId?: unknown;
      action?: unknown;
      expectedRevision?: unknown;
    };
    const action = requireString(body.action, 'action');
    if (!['submit', 'approve', 'reject', 'reopen'].includes(action)) {
      throw new Error('Invalid Promotion review action');
    }
    libraryWatcher.beginInternalMutation();
    try {
      const result = libraryService.reviewPromotion({
        promotionId: requireString(body.promotionId, 'promotionId'),
        action: action as PromotionReviewAction,
        expectedRevision: requireString(body.expectedRevision, 'expectedRevision'),
      });
      if (result.ok) libraryWatcher.notifyMutation('promotion-review');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.marketingBufferStatus, async () =>
    marketingTransportService.status(),
  );
  ipcMain.handle(IPC.marketingBufferConnect, async (_event, apiKey: unknown) => {
    const result = await marketingTransportService.connect(requireString(apiKey, 'apiKey'));
    if (result.ok) {
      await validatePublishingAccount({ providerId: 'buffer', destinationKey: 'buffer' });
    }
    return result;
  });
  ipcMain.handle(IPC.marketingBufferDisconnect, async () =>
    marketingTransportService.disconnect(),
  );
  ipcMain.handle(IPC.marketingBufferRefreshDestinations, async () =>
    marketingTransportService.refreshDestinations({ force: true }),
  );
  ipcMain.handle(IPC.marketingBufferMapDestination, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const mapping: BufferDestinationMapInput = {
      destinationKey: requireString(body.destinationKey, 'destinationKey'),
      channel: requireString(body.channel, 'channel'),
      bufferChannelId: requireString(body.bufferChannelId, 'bufferChannelId'),
      ...(typeof body.label === 'string' ? { label: body.label } : {}),
    };
    return marketingTransportService.mapDestination(mapping);
  });
  ipcMain.handle(IPC.marketingBufferUnmapDestination, async (_event, key: unknown) =>
    marketingTransportService.unmapDestination(requireString(key, 'destinationKey')),
  );
  ipcMain.handle(IPC.marketingPublishingRoutesList, async () => marketingTransportService.listRoutes());
  ipcMain.handle(IPC.marketingPublishingRoutesSave, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return marketingTransportService.saveRoute({
      destinationKey: requireString(body.destinationKey, 'destinationKey'),
      channel: requireString(body.channel, 'channel'),
      providerId: requireString(body.providerId, 'providerId'),
      label: requireString(body.label, 'label'),
    });
  });
  ipcMain.handle(IPC.marketingPublishingRoutesRemove, async (_event, key: unknown) =>
    marketingTransportService.removeRoute(requireString(key, 'destinationKey')),
  );
  ipcMain.handle(IPC.marketingPublishingAccountsList, async () => publishingAccounts.list());
  ipcMain.handle(IPC.marketingPublishingAccountsConnect, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const secret = requireRecord(body.secret);
    try {
      const account = publishingAccounts.connect({
        providerId: requireString(body.providerId, 'providerId'),
        label: requireString(body.label, 'label'),
        destinationKey: requireString(body.destinationKey, 'destinationKey'),
        channel: requireString(body.channel, 'channel'),
        secret: {
          ...(typeof secret.identifier === 'string' ? { identifier: secret.identifier } : {}),
          ...(typeof secret.appPassword === 'string' ? { appPassword: secret.appPassword } : {}),
          ...(typeof secret.instanceUrl === 'string' ? { instanceUrl: secret.instanceUrl } : {}),
          ...(typeof secret.accessToken === 'string' ? { accessToken: secret.accessToken } : {}),
          ...(typeof secret.authorUrn === 'string' ? { authorUrn: secret.authorUrn } : {}),
        },
      });
      const validation = await validatePublishingAccount({
        providerId: account.providerId,
        destinationKey: account.destinationKey,
      });
      return { ok: true as const, account, validation };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Credential was not saved.' };
    }
  });
  ipcMain.handle(IPC.marketingValidatePublishingAccount, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return validatePublishingAccount({
      providerId: requireString(body.providerId, 'providerId'),
      destinationKey: requireString(body.destinationKey, 'destinationKey'),
    });
  });
  ipcMain.handle(IPC.marketingPublishingExecutorStatus, async () => publishingExecutor.status());
  ipcMain.handle(IPC.marketingMailingListRead, async (_event, input: unknown) => {
    const body = input && typeof input === 'object' ? input as { query?: unknown; status?: unknown } : {};
    return readMailingList({
      ...(typeof body.query === 'string' ? { query: body.query } : {}),
      ...(typeof body.status === 'string' ? { status: body.status } : {}),
    });
  });
  ipcMain.handle(IPC.marketingPublishingAccountsDisconnect, async (_event, key: unknown) => {
    publishingAccounts.disconnect(requireString(key, 'destinationKey'));
    return { ok: true as const };
  });
  ipcMain.handle(
    IPC.marketingTransportCheck,
    async (_event, promotionId: unknown, action: unknown) => {
      if (
        action !== 'schedule' &&
        action !== 'publish_now' &&
        action !== 'update' &&
        action !== 'cancel' &&
        action !== 'confirm'
      ) {
        throw new Error('Invalid transport action');
      }
      return marketingPublishingService.check(
        requireString(promotionId, 'promotionId'),
        action,
      );
    },
  );
  ipcMain.handle(IPC.marketingTransportExecute, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const action = body.action;
    if (
      action !== 'schedule' &&
      action !== 'publish_now' &&
      action !== 'update' &&
      action !== 'cancel' &&
      action !== 'confirm'
    ) {
      throw new Error('Invalid transport action');
    }
    return marketingPublishingService.execute({
      promotionId: requireString(body.promotionId, 'promotionId'),
      expectedRevision: requireString(body.expectedRevision, 'expectedRevision'),
      action,
      ...(typeof body.confirmedFingerprint === 'string'
        ? { confirmedFingerprint: body.confirmedFingerprint }
        : {}),
      ...(typeof body.publishedUrl === 'string' ? { publishedUrl: body.publishedUrl } : {}),
    });
  });
  ipcMain.handle(IPC.marketingTransportReconcile, async (_event, promotionId: unknown) =>
    marketingPublishingService.reconcile(requireString(promotionId, 'promotionId')),
  );
  ipcMain.handle(
    IPC.marketingTransportReconcileCampaign,
    async (_event, campaignId: unknown) =>
      marketingPublishingService.reconcileCampaign(
        requireString(campaignId, 'campaignId'),
      ),
  );
  ipcMain.handle(IPC.marketingTransportHistory, async (_event, promotionId: unknown) =>
    marketingPublishingService.history(requireString(promotionId, 'promotionId')),
  );
  ipcMain.handle(
    IPC.marketingTransportResolveCandidate,
    async (_event, operationId: unknown, remotePostId: unknown) =>
      marketingPublishingService.resolveCandidate(
        requireString(operationId, 'operationId'),
        requireString(remotePostId, 'remotePostId'),
      ),
  );
  ipcMain.handle(
    IPC.marketingMetricsSyncPromotion,
    async (_event, promotionId: unknown) => {
      libraryWatcher.beginInternalMutation();
      try {
        const result = await marketingMetricsService.syncPromotion(
          requireString(promotionId, 'promotionId'),
        );
        if (
          result.counts.definitionsCreated > 0 ||
          result.counts.observationsCreated > 0 ||
          result.counts.observationsCorrected > 0
        ) {
          libraryWatcher.notifyMutation('marketing-metrics-sync');
        }
        return result;
      } finally {
        libraryWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(
    IPC.marketingMetricsSyncCampaign,
    async (_event, campaignId: unknown) => {
      libraryWatcher.beginInternalMutation();
      try {
        const result = await marketingMetricsService.syncCampaign(
          requireString(campaignId, 'campaignId'),
        );
        if (
          result.counts.definitionsCreated > 0 ||
          result.counts.observationsCreated > 0 ||
          result.counts.observationsCorrected > 0
        ) {
          libraryWatcher.notifyMutation('marketing-metrics-sync');
        }
        return result;
      } finally {
        libraryWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(
    IPC.marketingMetricsCampaignSummary,
    async (_event, campaignId: unknown) =>
      marketingMetricsService.campaignPerformance(
        requireString(campaignId, 'campaignId'),
      ),
  );
  ipcMain.handle(
    IPC.marketingInsightsCampaignSummary,
    async (_event, campaignId: unknown) => {
      const id = requireString(campaignId, 'campaignId');
      const summary = marketingInsightsService.summary(id);
      return summary
        ? { ok: true, summary }
        : {
            ok: false,
            code: 'campaign_not_found',
            message: `Campaign not found: ${id}`,
          };
    },
  );
  ipcMain.handle(IPC.marketingMetricsSchedulerStatus, async () =>
    marketingMetricsScheduler.status(),
  );
  ipcMain.handle(
    IPC.marketingMetricsSchedulerConfigure,
    async (_event, input: unknown) => {
      const body = requireRecord(input);
      const intervalMinutes = Number(body.intervalMinutes);
      if (!Number.isFinite(intervalMinutes)) {
        throw new Error('Invalid intervalMinutes');
      }
      return marketingMetricsScheduler.configure({
        enabled: body.enabled === true,
        intervalMinutes,
      });
    },
  );
  ipcMain.handle(IPC.marketingMetricsSchedulerRunNow, async () =>
    marketingMetricsScheduler.runNow(),
  );
  ipcMain.handle(
    IPC.marketingImportWebObservations,
    async (_event, input: unknown) => {
      const body = requireRecord(input);
      const observations = Array.isArray(body.observations)
        ? body.observations.map((candidate) => {
            const row = requireRecord(candidate);
            const utm = requireRecord(row.utm);
            const outcomeKind: 'visit' | 'conversion' | 'other' =
              row.outcomeKind === 'visit' ||
              row.outcomeKind === 'conversion' ||
              row.outcomeKind === 'other'
                ? row.outcomeKind
                : 'other';
            return {
              recordId: requireString(row.recordId, 'recordId'),
              metricKey: requireString(row.metricKey, 'metricKey'),
              metricTitle: requireString(row.metricTitle, 'metricTitle'),
              unit: requireString(row.unit, 'unit'),
              outcomeKind,
              value: Number(row.value),
              effectiveAt: requireString(row.effectiveAt, 'effectiveAt'),
              utm: {
                source: requireString(utm.source, 'utm.source'),
                medium: requireString(utm.medium, 'utm.medium'),
                campaign: requireString(utm.campaign, 'utm.campaign'),
                ...(typeof utm.content === 'string'
                  ? { content: utm.content }
                  : {}),
                ...(typeof utm.term === 'string' ? { term: utm.term } : {}),
              },
            };
          })
        : [];
      libraryWatcher.beginInternalMutation();
      try {
        const result = webAttributionService.import({
          campaignId: requireString(body.campaignId, 'campaignId'),
          provider: requireString(body.provider, 'provider'),
          datasetId: requireString(body.datasetId, 'datasetId'),
          observations,
        });
        if (result.created > 0 || result.corrected > 0) {
          libraryWatcher.notifyMutation('web-attribution-import');
        }
        return result;
      } finally {
        libraryWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(IPC.marketingDistributionPreview, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return previewDistributionCampaign({
      sourceId: requireString(body.sourceId, 'sourceId'),
      ...(typeof body.campaignId === 'string' ? { campaignId: body.campaignId } : {}),
      ...(typeof body.start === 'string' ? { start: body.start } : {}),
    });
  });
  ipcMain.handle(IPC.marketingDistributionApply, async (_event, input: unknown) => {
    const body = requireRecord(input);
    const accepted = Array.isArray(body.acceptedVariantIds)
      ? body.acceptedVariantIds.filter((item): item is string => typeof item === 'string')
      : [];
    libraryWatcher.beginInternalMutation();
    try {
      const result = applyDistributionCampaign({
        sourceId: requireString(body.sourceId, 'sourceId'),
        campaignId: requireString(body.campaignId, 'campaignId'),
        acceptedVariantIds: accepted,
        ...(typeof body.start === 'string' ? { start: body.start } : {}),
      });
      if (result.ok) libraryWatcher.notifyMutation('distribution-apply');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.marketingDistributionReview, async (_event, campaignId: unknown) => {
    libraryWatcher.beginInternalMutation();
    try {
      const result = reviewCampaignPromotions(requireString(campaignId, 'campaignId'));
      if (result.reviewed > 0) libraryWatcher.notifyMutation('distribution-review');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.marketingDistributionExceptions, async () => listDistributionExceptions());
  ipcMain.handle(IPC.marketingProviderReadiness, async () => listProviderReadiness());
  ipcMain.handle(IPC.marketingAutomationMeasures, async () => automationStatus());
  ipcMain.handle(IPC.marketingAutomationBaseline, async (_event, minutes: unknown) => {
    const value = Number(minutes);
    if (!Number.isFinite(value) || value <= 0) throw new Error('Baseline minutes must be a positive number.');
    return recordAutomationMeasures({ baselineMinutesPerPromotion: value });
  });
  ipcMain.handle(IPC.marketingBufferQueue, async () => marketingPublishingService.lastBufferQueue());

  ipcMain.handle(IPC.draftsGet, async (_event, entityId: unknown) =>
    readRecoveryDraft(requireString(entityId, 'entityId')),
  );
  ipcMain.handle(IPC.draftsSave, async (_event, draft: unknown) => {
    if (!draft || typeof draft !== 'object') throw new Error('Invalid draft');
    const body = draft as {
      id: string;
      entityId: string;
      entityType: string;
      targetPath: string;
      record: Record<string, unknown>;
      expectedRevision: string;
    };
    return saveRecoveryDraft(body);
  });
  ipcMain.handle(IPC.draftsDiscard, async (_event, entityId: unknown) => {
    discardRecoveryDraft(requireString(entityId, 'entityId'));
  });

  ipcMain.handle(IPC.coverageList, async (_event, assetId?: unknown) =>
    applyVerificationToCoverage(
      libraryService.coverage(typeof assetId === 'string' ? assetId : undefined),
      publicationService.readVerificationCache(),
    ),
  );

  ipcMain.handle(IPC.publicationsScientificPlatforms, async (_event, assetId: unknown) =>
    publicationService.listScientificPaperPlatforms(requireString(assetId, 'assetId')),
  );
  ipcMain.handle(IPC.publicationsScientificShoutouts, async (_event, assetId: unknown) =>
    publicationService.listScientificPaperShoutouts(requireString(assetId, 'assetId')),
  );
  ipcMain.handle(IPC.publicationsScientificVideos, async (_event, assetId: unknown) =>
    publicationService.listScientificPaperVideos(requireString(assetId, 'assetId')),
  );
  ipcMain.handle(IPC.publicationsVerifyLink, async (_event, publicationId: unknown) =>
    publicationService.verifyPublicationLinkById(requireString(publicationId, 'publicationId')),
  );
  ipcMain.handle(IPC.publicationsVerifyPromotion, async (_event, promotionId: unknown) =>
    publicationService.verifyPromotionLinkById(requireString(promotionId, 'promotionId')),
  );
  ipcMain.handle(IPC.publicationsVerifyAll, async (_event, assetId: unknown) =>
    publicationService.verifyAllScientificPaperPlatforms(requireString(assetId, 'assetId')),
  );
  ipcMain.handle(IPC.publicationsVerifyAllShoutouts, async (_event, assetId: unknown) =>
    publicationService.verifyAllScientificPaperShoutouts(requireString(assetId, 'assetId')),
  );
  ipcMain.handle(IPC.publicationsVerifyAllVideos, async (_event, assetId: unknown) =>
    publicationService.verifyAllScientificPaperVideos(requireString(assetId, 'assetId')),
  );
  ipcMain.handle(IPC.publicationsScoreAppeal, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid appeal request');
    const body = input as { publicationId?: string; disclosureAccepted?: boolean };
    return publicationService.scorePublicationAppeal({
      publicationId: requireString(body.publicationId, 'publicationId'),
      disclosureAccepted: Boolean(body.disclosureAccepted),
    });
  });

  ipcMain.handle(IPC.findingsList, async () => libraryService.findings());

  ipcMain.handle(IPC.shellReveal, async (_event, absolutePath: unknown) =>
    openMaterialized(requireString(absolutePath, 'path'), true),
  );

  ipcMain.handle(IPC.shellOpenPath, async (_event, absolutePath: unknown) =>
    openMaterialized(requireString(absolutePath, 'path'), false),
  );

  ipcMain.handle(IPC.shellOpenExternalEditor, async (_event, absolutePath: unknown) =>
    openMaterialized(requireString(absolutePath, 'path'), false),
  );

  ipcMain.handle(IPC.shellOpenExternalUrl, async (_event, url: unknown) => {
    const raw = requireString(url, 'url').trim();
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { ok: false, message: 'Invalid URL' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, message: 'Only http(s) URLs can be opened' };
    }
    await shell.openExternal(parsed.toString());
    return { ok: true };
  });

  ipcMain.handle(IPC.shellPickDirectory, async (_event, opts?: unknown) => {
    const title =
      opts && typeof opts === 'object' && typeof (opts as { title?: unknown }).title === 'string'
        ? (opts as { title: string }).title
        : 'Select folder';
    const defaultPath =
      opts &&
      typeof opts === 'object' &&
      typeof (opts as { defaultPath?: unknown }).defaultPath === 'string' &&
      (opts as { defaultPath: string }).defaultPath.trim()
        ? (opts as { defaultPath: string }).defaultPath.trim()
        : undefined;
    const win = getWindow();
    const dialogOpts = {
      title,
      properties: [...OPEN_DIRECTORY] as Array<'openDirectory'>,
      ...(defaultPath && fs.existsSync(defaultPath) ? { defaultPath } : {}),
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0] ?? null;
  });

  ipcMain.handle(IPC.shellPickFiles, async (_event, opts?: unknown) => {
    const title =
      opts && typeof opts === 'object' && typeof (opts as { title?: unknown }).title === 'string'
        ? (opts as { title: string }).title
        : 'Select files to inspect';
    const filters =
      opts &&
      typeof opts === 'object' &&
      Array.isArray((opts as { filters?: unknown }).filters)
        ? ((opts as { filters: Array<{ name: string; extensions: string[] }> }).filters)
        : undefined;
    const defaultPath =
      opts &&
      typeof opts === 'object' &&
      typeof (opts as { defaultPath?: unknown }).defaultPath === 'string' &&
      (opts as { defaultPath: string }).defaultPath.trim()
        ? (opts as { defaultPath: string }).defaultPath.trim()
        : undefined;
    const win = getWindow();
    const dialogOpts = {
      title,
      properties: [...OPEN_FILES] as Array<'openFile' | 'multiSelections'>,
      ...(filters ? { filters } : {}),
      ...(defaultPath && fs.existsSync(defaultPath) ? { defaultPath } : {}),
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);
    if (result.canceled || result.filePaths.length === 0) return [];
    return result.filePaths;
  });

  ipcMain.handle(IPC.shellRevealAbsolute, async (_event, absolutePath: unknown) => {
    const raw = requireString(absolutePath, 'path').trim();
    if (isLibraryPathToken(raw) || remoteLibrarySelected()) return openMaterialized(raw, true);
    return revealInMyFileExplorer(raw);
  });

  ipcMain.handle(IPC.shellOpenAbsolute, async (_event, absolutePath: unknown) => {
    const raw = requireString(absolutePath, 'path').trim();
    if (isLibraryPathToken(raw) || remoteLibrarySelected()) return openMaterialized(raw, false);
    const normalised = path.resolve(raw);
    if (!path.isAbsolute(normalised)) {
      return { ok: false, message: 'Path must be absolute' };
    }
    if (!fs.existsSync(normalised)) {
      return { ok: false, message: 'Folder or file does not exist' };
    }
    const err = await shell.openPath(normalised);
    if (err) return { ok: false, message: err };
    return { ok: true };
  });

  ipcMain.handle(IPC.shellPickLsmProject, async (_event, opts: unknown) => {
    const body = requireRecord(opts ?? {});
    const assetType = requireString(body.assetType, 'assetType');
    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : `Select LSM project for ${assetType}`;
    const expected = lsmLaunchService.expectedProjectKindForAssetType(assetType);
    const appId = lsmLaunchService.lsmAppForAssetType(assetType);
    if (!expected || !appId) {
      return {
        ok: false as const,
        error: `Asset type “${assetType}” cannot link to an LSM project.`,
      };
    }

    const win = getWindow();
    const defaultPath = lsmLaunchService.resolveLsmStudioRoot();
    const result = win
      ? await dialog.showOpenDialog(win, {
          title,
          defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
          properties: [...OPEN_DIRECTORY],
        })
      : await dialog.showOpenDialog({
          title,
          defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
          properties: [...OPEN_DIRECTORY],
        });
    if (result.canceled || !result.filePaths[0]) {
      return { ok: false as const, error: 'Selection cancelled', cancelled: true };
    }

    const validated = lsmLaunchService.validateLsmProjectForAssetType(result.filePaths[0], assetType);
    if (!validated.ok) return { ok: false as const, error: validated.error };
    return {
      ok: true as const,
      path: path.resolve(result.filePaths[0]),
      appTitle: lsmLaunchService.lsmAppTitle(validated.appId),
    };
  });

  ipcMain.handle(IPC.shellLaunchLsmProject, async (_event, opts: unknown) => {
    const body = requireRecord(opts ?? {});
    return lsmLaunchService.launchLsmProject({
      assetType: requireString(body.assetType, 'assetType'),
      projectPath: requireString(body.projectPath, 'projectPath'),
    });
  });

  ipcMain.handle(IPC.importScanFolder, async (_event, folderPath?: unknown) => {
    let target = typeof folderPath === 'string' ? folderPath : undefined;
    if (!target) {
      const win = getWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Select folder to scan',
            properties: [...OPEN_DIRECTORY],
          })
        : await dialog.showOpenDialog({
            title: 'Select folder to scan',
            properties: [...OPEN_DIRECTORY],
          });
      if (result.canceled || result.filePaths.length === 0) {
        throw new Error('Folder selection cancelled');
      }
      target = result.filePaths[0];
    }
    return onboardingService.scanFolder(requireString(target, 'folderPath'));
  });

  ipcMain.handle(IPC.importScanGit, async (_event, repoPath?: unknown, opts?: unknown) => {
    let target = typeof repoPath === 'string' ? repoPath : undefined;
    if (!target) {
      const win = getWindow();
      const result = win
        ? await dialog.showOpenDialog(win, {
            title: 'Select git repository',
            properties: [...OPEN_DIRECTORY],
          })
        : await dialog.showOpenDialog({
            title: 'Select git repository',
            properties: [...OPEN_DIRECTORY],
          });
      if (result.canceled || result.filePaths.length === 0) {
        throw new Error('Repository selection cancelled');
      }
      target = result.filePaths[0];
    }
    const body = (opts ?? {}) as { assetId?: string; ipId?: string; ipSlug?: string };
    return onboardingService.scanGit(requireString(target, 'repoPath'), body);
  });

  ipcMain.handle(IPC.importGetSession, async (_event, sessionId: unknown) => {
    const session = onboardingService.loadSession(requireString(sessionId, 'sessionId'));
    return session ? onboardingService.persistSession(session) : null;
  });
  ipcMain.handle(IPC.importListSessions, async () => onboardingService.listSessions());
  ipcMain.handle(
    IPC.importSetProposalState,
    async (_event, sessionId: unknown, proposalId: unknown, reviewState: unknown) =>
      onboardingService.setProposalState(
        requireString(sessionId, 'sessionId'),
        requireString(proposalId, 'proposalId'),
        requireString(reviewState, 'reviewState') as ProposalReviewState,
      ),
  );
  ipcMain.handle(IPC.importCommit, async (_event, sessionId: unknown, proposalIds?: unknown) =>
    onboardingService.commitSession(
      requireString(sessionId, 'sessionId'),
      Array.isArray(proposalIds)
        ? proposalIds.filter((id): id is string => typeof id === 'string')
        : undefined,
    ),
  );
  ipcMain.handle(IPC.importCancel, async (_event, sessionId: unknown) =>
    onboardingService.cancelSession(requireString(sessionId, 'sessionId')),
  );

  ipcMain.handle(IPC.searchQuery, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid search query');
    return searchService.runSearch(input as SearchQueryDto);
  });
  ipcMain.handle(IPC.contextSeedsList, () => contextSeedService.list());
  ipcMain.handle(IPC.contextSeedsUpsert, (_event, seed: unknown) =>
    contextSeedService.upsert((seed ?? {}) as Parameters<typeof contextSeedService.upsert>[0]));
  ipcMain.handle(IPC.contextSeedsRemove, (_event, seedId: unknown) =>
    contextSeedService.remove(String(seedId ?? '')));
  ipcMain.handle(IPC.contextSeedsValidate, (_event, seedId: unknown) =>
    contextSeedService.validate(String(seedId ?? '')));
  ipcMain.handle(IPC.contextSeedsRebuild, (_event, input: unknown) => {
    const body = (input ?? {}) as { seedId?: string; full?: boolean };
    return contextSeedService.rebuild(String(body.seedId ?? ''), body.full === true);
  });
  ipcMain.handle(IPC.contextSeedsCancel, (_event, seedId: unknown) =>
    contextSeedService.cancelRebuild(String(seedId ?? '')));
  ipcMain.handle(IPC.contextSeedsQuery, (_event, input: unknown) =>
    contextSeedService.query((input ?? {}) as Parameters<typeof contextSeedService.query>[0]));
  ipcMain.handle(IPC.contextSeedsExpand, (_event, input: unknown) => {
    const body = (input ?? {}) as { passageId?: string };
    return contextSeedService.expandPassage({ passageId: String(body.passageId ?? '') });
  });
  ipcMain.handle(IPC.contextSeedsGraph, (_event, input: unknown) => {
    const body = (input ?? {}) as { query?: string; entityId?: string };
    return contextSeedService.inspectGraph({ query: String(body.query ?? ''), entityId: body.entityId });
  });
  ipcMain.handle(IPC.contextSeedsBenchmark, (_event, input: unknown) => {
    const body = (input ?? {}) as { seedId?: string; k?: number };
    return contextSeedService.runBenchmark({ seedId: String(body.seedId ?? ''), k: body.k });
  });
  ipcMain.handle(IPC.contextSeedsExport, (_event, input: unknown) => {
    const body = (input ?? {}) as { targetDir?: string; packageName?: string };
    return contextSeedService.exportSeed({ targetDir: String(body.targetDir ?? ''), packageName: body.packageName });
  });
  ipcMain.handle(IPC.contextSeedsResolveSource, (_event, input: unknown) => {
    const body = (input ?? {}) as { seedId?: string; relativePath?: string };
    return contextSeedService.resolveSourceTarget({ seedId: String(body.seedId ?? ''), relativePath: String(body.relativePath ?? '') });
  });
  ipcMain.handle(IPC.contextIntelGetState, () => contextIntelligenceService.getState());
  ipcMain.handle(IPC.contextIntelUpsertProfile, (_event, profile: unknown) =>
    contextIntelligenceService.upsertProfile((profile ?? {}) as Parameters<typeof contextIntelligenceService.upsertProfile>[0]));
  ipcMain.handle(IPC.contextIntelUpsertOverride, (_event, override: unknown) =>
    contextIntelligenceService.upsertEmployeeOverride((override ?? {}) as Parameters<typeof contextIntelligenceService.upsertEmployeeOverride>[0]));
  ipcMain.handle(IPC.contextIntelRunIntegrity, () => contextIntelligenceService.runIntegrityCheck());
  ipcMain.handle(IPC.contextIntelRecordMemory, (_event, input: unknown) =>
    contextIntelligenceService.recordMemory((input ?? {}) as Parameters<typeof contextIntelligenceService.recordMemory>[0]));
  ipcMain.handle(IPC.contextIntelPromoteMemory, (_event, input: unknown) =>
    contextIntelligenceService.promoteMemory((input ?? {}) as Parameters<typeof contextIntelligenceService.promoteMemory>[0]));
  ipcMain.handle(IPC.contextIntelSupersedeMemory, (_event, input: unknown) =>
    contextIntelligenceService.supersedeMemory((input ?? {}) as Parameters<typeof contextIntelligenceService.supersedeMemory>[0]));
  ipcMain.handle(IPC.contextIntelReportGap, (_event, input: unknown) =>
    contextIntelligenceService.reportManualGap((input ?? {}) as Parameters<typeof contextIntelligenceService.reportManualGap>[0]));
  ipcMain.handle(IPC.contextIntelProposeCuratorTask, (_event, gapId: unknown) =>
    contextIntelligenceService.proposeCuratorTaskForGap(String(gapId ?? '')));
  ipcMain.handle(IPC.contextIntelProposeEvolution, () => contextIntelligenceService.proposeEvolutionFromGaps());
  ipcMain.handle(IPC.contextIntelPreviewCompile, (_event, req: unknown) =>
    contextIntelligenceService.previewCompile((req ?? {}) as Parameters<typeof contextIntelligenceService.previewCompile>[0]));
  ipcMain.handle(IPC.contextIntelCompileSeed, (_event, req: unknown) =>
    contextIntelligenceService.compileSeed((req ?? {}) as Parameters<typeof contextIntelligenceService.compileSeed>[0]));
  ipcMain.handle(IPC.searchContextPackage, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid context package request');
    const body = input as {
      scope?: string;
      focusId?: string;
      includeRecords?: boolean;
    };
    if (
      body.scope !== 'global' &&
      body.scope !== 'ip' &&
      body.scope !== 'asset' &&
      body.scope !== 'excerpts'
    ) {
      throw new Error('Invalid context scope');
    }
    return searchService.runContextPackage({
      scope: body.scope as ContextScope,
      focusId: typeof body.focusId === 'string' ? body.focusId : undefined,
      includeRecords: Boolean(body.includeRecords),
    });
  });
  ipcMain.handle(IPC.savedSearchList, async () => searchService.listSavedSearches());
  ipcMain.handle(IPC.savedSearchSave, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid saved search');
    const body = input as { id?: string; name?: string; query?: SearchQueryDto };
    if (typeof body.name !== 'string' || !body.query) throw new Error('name and query required');
    return searchService.saveSavedSearch({
      id: typeof body.id === 'string' ? body.id : undefined,
      name: body.name,
      query: body.query,
    });
  });
  ipcMain.handle(IPC.savedSearchDelete, async (_event, id: unknown) => {
    searchService.deleteSavedSearch(requireString(id, 'id'));
  });

  ipcMain.handle(IPC.aiDescribeDisclosure, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid disclosure request');
    const body = input as { scope?: string; focusId?: string; sourcePaths?: unknown };
    if (
      body.scope !== 'global' &&
      body.scope !== 'ip' &&
      body.scope !== 'asset' &&
      body.scope !== 'excerpts'
    ) {
      throw new Error('Invalid context scope');
    }
    const sourcePaths = Array.isArray(body.sourcePaths)
      ? body.sourcePaths.filter((p): p is string => typeof p === 'string')
      : undefined;
    return aiService.previewDisclosure({
      scope: body.scope as ContextScope,
      focusId: typeof body.focusId === 'string' ? body.focusId : undefined,
      sourcePaths,
    });
  });
  ipcMain.handle(IPC.aiListModels, async (_event, input: unknown) => {
    if (input == null) return aiService.listAiModels();
    if (typeof input !== 'object') throw new Error('Invalid listModels request');
    const body = input as { baseUrl?: unknown; apiKey?: unknown };
    return aiService.listAiModels({
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
    });
  });
  ipcMain.handle(IPC.aiRunTask, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid AI task request');
    const body = input as {
      task?: string;
      entityId?: string;
      scope?: string;
      disclosureAccepted?: boolean;
      sourcePaths?: unknown;
    };
    const allowed: BoundedAiTask[] = [
      'summarise_asset',
      'suggest_tags',
      'propose_relationships',
      'explain_coverage_gaps',
      'score_publication_appeal',
      'add_new_asset',
    ];
    if (!allowed.includes(body.task as BoundedAiTask)) {
      throw new Error('Unsupported AI task');
    }
    const sourcePaths = Array.isArray(body.sourcePaths)
      ? body.sourcePaths.filter((p): p is string => typeof p === 'string')
      : undefined;
    return aiService.runAiTask({
      task: body.task as BoundedAiTask,
      entityId: requireString(body.entityId, 'entityId'),
      scope:
        body.scope === 'global' ||
        body.scope === 'ip' ||
        body.scope === 'asset' ||
        body.scope === 'excerpts'
          ? (body.scope as ContextScope)
          : undefined,
      disclosureAccepted: Boolean(body.disclosureAccepted),
      sourcePaths,
    });
  });
  ipcMain.handle(IPC.aiDescribeMarketingDisclosure, async (_event, input: unknown) =>
    aiService.previewMarketingDisclosure(parseMarketingGenerationRequest(input)),
  );
  ipcMain.handle(IPC.aiRunMarketingGeneration, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return aiService.runMarketingGeneration({
      request: parseMarketingGenerationRequest(body.request),
      disclosureAccepted: Boolean(body.disclosureAccepted),
    });
  });
  ipcMain.handle(
    IPC.aiDescribeMarketingAnalysisDisclosure,
    async (_event, campaignId: unknown) =>
      aiService.previewMarketingAnalysisDisclosure(
        requireString(campaignId, 'campaignId'),
      ),
  );
  ipcMain.handle(IPC.aiRunMarketingAnalysis, async (_event, input: unknown) => {
    const body = requireRecord(input);
    return aiService.runMarketingAnalysis({
      campaignId: requireString(body.campaignId, 'campaignId'),
      disclosureAccepted: Boolean(body.disclosureAccepted),
    });
  });
  ipcMain.handle(
    IPC.aiAcceptMarketingAnalysis,
    async (_event, proposalId: unknown) => {
      libraryWatcher.beginInternalMutation();
      try {
        const result = aiService.acceptMarketingAnalysis(
          requireString(proposalId, 'proposalId'),
        );
        if (result.ok) libraryWatcher.notifyMutation('marketing-analysis-report');
        return result;
      } finally {
        libraryWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(IPC.aiListProposals, async () => aiService.listAiProposals());
  ipcMain.handle(IPC.aiSetProposalStatus, async (_event, id: unknown, status: unknown) => {
    if (status !== 'approved' && status !== 'rejected') {
      throw new Error('Invalid proposal status');
    }
    return aiService.setAiProposalStatus(requireString(id, 'id'), status);
  });
  ipcMain.handle(IPC.aiApplyProposal, async (_event, id: unknown) =>
    aiService.applyAiProposal(requireString(id, 'id')),
  );
  ipcMain.handle(
    IPC.aiUpdateMarketingVariant,
    async (_event, proposalId: unknown, variantId: unknown, patch: unknown) => {
      const body = requireRecord(patch);
      const allowed = ['title', 'body', 'callToAction', 'targetUrl'] as const;
      const next: MarketingVariantPatchDto = {};
      for (const key of allowed) {
        if (body[key] != null && typeof body[key] !== 'string') {
          throw new Error(`Invalid variant ${key}`);
        }
        if (typeof body[key] === 'string') next[key] = body[key];
      }
      return aiService.updateMarketingVariant(
        requireString(proposalId, 'proposalId'),
        requireString(variantId, 'variantId'),
        next,
      );
    },
  );
  ipcMain.handle(
    IPC.aiSetMarketingVariantStatus,
    async (_event, proposalId: unknown, variantId: unknown, status: unknown) => {
      if (status !== 'accepted' && status !== 'rejected') {
        throw new Error('Invalid marketing variant status');
      }
      return aiService.setMarketingVariantStatus(
        requireString(proposalId, 'proposalId'),
        requireString(variantId, 'variantId'),
        status,
      );
    },
  );
  ipcMain.handle(
    IPC.aiApplyMarketingVariant,
    async (_event, proposalId: unknown, variantId: unknown) =>
      aiService.applyMarketingVariant(
        requireString(proposalId, 'proposalId'),
        requireString(variantId, 'variantId'),
      ),
  );
  ipcMain.handle(IPC.aiApplyMarketingStrategy, async (_event, proposalId: unknown) =>
    aiService.applyMarketingStrategy(requireString(proposalId, 'proposalId')),
  );

  ipcMain.handle(IPC.integrationsList, async () => integrationsService.listIntegrations());
  ipcMain.handle(IPC.integrationsListProposals, async () =>
    integrationsService.listIntegrationProposals(),
  );
  ipcMain.handle(IPC.integrationsSetProposalStatus, async (_event, id: unknown, status: unknown) => {
    if (status !== 'approved' && status !== 'rejected') {
      throw new Error('Invalid proposal status');
    }
    integrationsService.setIntegrationProposalStatus(requireString(id, 'id'), status);
  });
  ipcMain.handle(IPC.integrationsApplyProposal, async (_event, id: unknown) =>
    integrationsService.applyIntegrationProposal(requireString(id, 'id')),
  );
  ipcMain.handle(IPC.integrationsSave, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid integration');
    const body = input as {
      id?: string;
      name?: string;
      kind?: string;
      enabled?: boolean;
      endpointUrl?: string;
      permissions?: string[];
      securityReviewAccepted?: boolean;
      notes?: string;
    };
    if (typeof body.name !== 'string' || typeof body.kind !== 'string') {
      throw new Error('name and kind required');
    }
    return integrationsService.saveIntegration(body as Parameters<typeof integrationsService.saveIntegration>[0]);
  });
  ipcMain.handle(IPC.integrationsDelete, async (_event, id: unknown) => {
    integrationsService.deleteIntegration(requireString(id, 'id'));
  });
  ipcMain.handle(IPC.integrationsAudit, async () => integrationsService.listAudit());
  ipcMain.handle(IPC.integrationsExportContext, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid export request');
    const body = input as { integrationId?: string; scope?: string; focusId?: string };
    if (
      body.scope !== 'global' &&
      body.scope !== 'ip' &&
      body.scope !== 'asset' &&
      body.scope !== 'excerpts'
    ) {
      throw new Error('Invalid context scope');
    }
    return integrationsService.exportContext({
      integrationId: requireString(body.integrationId, 'integrationId'),
      scope: body.scope as ContextScope,
      focusId: typeof body.focusId === 'string' ? body.focusId : undefined,
    });
  });
  ipcMain.handle(IPC.integrationsImportResult, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid import request');
    const body = input as { integrationId?: string; raw?: unknown };
    return integrationsService.importResult({
      integrationId: requireString(body.integrationId, 'integrationId'),
      raw: body.raw,
    });
  });
  ipcMain.handle(IPC.integrationsInvoke, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid invoke request');
    const body = input as { integrationId?: string; payload?: Record<string, unknown> };
    return integrationsService.invokeIntegration({
      integrationId: requireString(body.integrationId, 'integrationId'),
      payload: body.payload && typeof body.payload === 'object' ? body.payload : {},
    });
  });
  ipcMain.handle(IPC.integrationsAuthorizeTool, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid authorize request');
    const body = input as { integrationId?: string; tool?: string };
    return integrationsService.authorize({
      integrationId: requireString(body.integrationId, 'integrationId'),
      tool: requireString(body.tool, 'tool'),
    });
  });

  ipcMain.handle(IPC.intelligenceRecommendations, async () => intelligenceService.recommendations());
  ipcMain.handle(IPC.intelligenceCreateTask, async (_event, draft: unknown) => {
    if (!draft || typeof draft !== 'object') throw new Error('Invalid task draft');
    const body = draft as { title?: string; priority?: string; status?: string; assetId?: string; ipId?: string };
    return intelligenceService.createTask({
      title: requireString(body.title, 'title'),
      priority: body.priority,
      status: body.status,
      assetId: body.assetId,
      ipId: body.ipId,
    });
  });
  ipcMain.handle(IPC.globalTrackerSnapshot, async (_event, opts?: unknown) => {
    const refresh = Boolean(
      opts && typeof opts === 'object' && (opts as { refresh?: unknown }).refresh === true,
    );
    return globalTrackerService.snapshot({ refresh });
  });
  ipcMain.handle(IPC.globalTrackerSetTracked, async (_event, roots: unknown) =>
    globalTrackerService.setTrackedRoots(roots),
  );
  ipcMain.handle(IPC.globalTrackerLibrarySlice, async () => {
    const root = libraryRootOverride();
    if (!root) throw new Error('That library is not on this computer.');
    return globalTrackerService.sliceForRoot(root);
  });
  ipcMain.handle(IPC.motivationDailyQuote, async (_event, opts?: unknown) => {
    const refresh = Boolean(
      opts && typeof opts === 'object' && (opts as { refresh?: unknown }).refresh === true,
    );
    return getDailyMotivationQuote({ refresh });
  });
  ipcMain.handle(IPC.motivationDeleteQuote, async (_event, id: unknown) => {
    if (typeof id !== 'string') throw new Error('Invalid quote identifier');
    return deleteDailyMotivationQuote(id);
  });
  ipcMain.handle(IPC.dailyChecksSnapshot, async (_event, opts?: unknown) => {
    const o = opts && typeof opts === 'object' ? (opts as { month?: string; categoryId?: string }) : {};
    return dailyChecksService.getSnapshot({
      month: typeof o.month === 'string' ? o.month : undefined,
      categoryId: typeof o.categoryId === 'string' ? o.categoryId : undefined,
    });
  });
  ipcMain.handle(IPC.dailyChecksUpsertCategory, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid category');
    const { id, title } = input as { id?: string; title?: string };
    if (typeof title !== 'string') throw new Error('title required');
    return dailyChecksService.upsertCategory({
      id: typeof id === 'string' ? id : undefined,
      title,
    });
  });
  ipcMain.handle(IPC.dailyChecksDeleteCategory, async (_event, categoryId: unknown) => {
    if (typeof categoryId !== 'string' || !categoryId.trim()) throw new Error('categoryId required');
    return dailyChecksService.deleteCategory(categoryId);
  });
  ipcMain.handle(IPC.dailyChecksUpsertActivity, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid activity');
    const { categoryId, id, title, description, domain } = input as {
      categoryId?: string;
      id?: string;
      title?: string;
      description?: string;
      domain?: string;
    };
    if (typeof categoryId !== 'string' || typeof title !== 'string') {
      throw new Error('categoryId and title required');
    }
    return dailyChecksService.upsertActivity({
      categoryId,
      id: typeof id === 'string' ? id : undefined,
      title,
      description: typeof description === 'string' ? description : undefined,
      domain: typeof domain === 'string' ? domain : undefined,
    });
  });
  ipcMain.handle(IPC.dailyChecksDeleteActivity, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid activity delete');
    const { categoryId, activityId } = input as { categoryId?: string; activityId?: string };
    if (typeof categoryId !== 'string' || typeof activityId !== 'string') {
      throw new Error('categoryId and activityId required');
    }
    return dailyChecksService.deleteActivity({ categoryId, activityId });
  });
  ipcMain.handle(IPC.dailyChecksReorderActivities, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid reorder');
    const { categoryId, orderedIds } = input as {
      categoryId?: string;
      orderedIds?: unknown;
    };
    if (typeof categoryId !== 'string' || !Array.isArray(orderedIds)) {
      throw new Error('categoryId and orderedIds required');
    }
    if (!orderedIds.every((id) => typeof id === 'string')) {
      throw new Error('orderedIds must be strings');
    }
    return dailyChecksService.reorderActivities({
      categoryId,
      orderedIds: orderedIds as string[],
    });
  });
  ipcMain.handle(IPC.dailyChecksReorderCategories, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid reorder');
    const { orderedIds } = input as { orderedIds?: unknown };
    if (!Array.isArray(orderedIds) || !orderedIds.every((id) => typeof id === 'string')) {
      throw new Error('orderedIds must be strings');
    }
    return dailyChecksService.reorderCategories({ orderedIds: orderedIds as string[] });
  });
  ipcMain.handle(IPC.dailyChecksToggle, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid toggle');
    const { month, day, activityId, categoryId } = input as {
      month?: string;
      day?: number;
      activityId?: string;
      categoryId?: string;
    };
    if (typeof month !== 'string' || typeof day !== 'number' || typeof activityId !== 'string') {
      throw new Error('month, day, and activityId required');
    }
    return dailyChecksService.toggle({
      month,
      day,
      activityId,
      categoryId: typeof categoryId === 'string' ? categoryId : undefined,
    });
  });
  ipcMain.handle(IPC.dailyChecksSetDay, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid setDay');
    const { month, day, categoryId, checked } = input as {
      month?: string;
      day?: number;
      categoryId?: string;
      checked?: boolean;
    };
    if (typeof month !== 'string' || typeof day !== 'number') {
      throw new Error('month and day required');
    }
    return dailyChecksService.setDay({
      month,
      day,
      categoryId: typeof categoryId === 'string' ? categoryId : undefined,
      checked: checked === true,
    });
  });
  ipcMain.handle(IPC.dailyChecksSetNote, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid setNote');
    const { month, day, activityId, note, categoryId } = input as {
      month?: string;
      day?: number;
      activityId?: string;
      note?: string;
      categoryId?: string;
    };
    if (
      typeof month !== 'string' ||
      typeof day !== 'number' ||
      typeof activityId !== 'string' ||
      typeof note !== 'string'
    ) {
      throw new Error('month, day, activityId and note required');
    }
    return dailyChecksService.setNote({
      month,
      day,
      activityId,
      note,
      categoryId: typeof categoryId === 'string' ? categoryId : undefined,
    });
  });
  ipcMain.handle(IPC.dailyChecksResonance, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid resonance');
    const { month, day } = input as { month?: string; day?: number };
    if (typeof month !== 'string' || typeof day !== 'number') {
      throw new Error('month and day required');
    }
    return dailyChecksService.resonance({ month, day });
  });
  ipcMain.handle(IPC.dailyChecksRenameDomain, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid domain rename');
    const { from, to } = input as { from?: string; to?: string };
    if (typeof from !== 'string' || typeof to !== 'string') {
      throw new Error('from and to required');
    }
    return dailyChecksService.renameDomain({ from, to });
  });
  ipcMain.handle(IPC.metricsAnalytics, async () => metricService.analytics());
  ipcMain.handle(IPC.metricsAddObservation, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid observation');
    const body = input as { metricId?: string; value?: unknown; observedAt?: string; note?: string };
    if (typeof body.value !== 'number') throw new Error('value must be a number');
    return metricService.addObservation({
      metricId: requireString(body.metricId, 'metricId'),
      value: body.value,
      observedAt: typeof body.observedAt === 'string' ? body.observedAt : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
    });
  });
  ipcMain.handle(IPC.reportsGenerate, async (_event, input: unknown) => {
    if (typeof input === 'string') {
      if (!isReportKind(input)) throw new Error('Invalid report kind');
      return reportService.generate(input);
    }
    if (!input || typeof input !== 'object') throw new Error('Invalid report request');
    const { kind, month } = input as { kind?: unknown; month?: unknown };
    if (!isReportKind(kind)) throw new Error('Invalid report kind');
    return reportService.generate({
      kind,
      month: typeof month === 'string' ? month : undefined,
    });
  });
  ipcMain.handle(IPC.reportsSave, async (_event, input: unknown) => {
    if (typeof input === 'string') {
      if (!isReportKind(input)) throw new Error('Invalid report kind');
      return reportService.save(input);
    }
    if (!input || typeof input !== 'object') throw new Error('Invalid report request');
    const { kind, month } = input as { kind?: unknown; month?: unknown };
    if (!isReportKind(kind)) throw new Error('Invalid report kind');
    return reportService.save({
      kind,
      month: typeof month === 'string' ? month : undefined,
    });
  });
  ipcMain.handle(IPC.reportsListDailyChecks, async () => reportService.listDailyChecks());
  ipcMain.handle(IPC.reportsRead, async (_event, relPath: unknown) => {
    if (typeof relPath !== 'string' || !relPath.trim()) throw new Error('path required');
    return reportService.read(relPath);
  });

  ipcMain.handle(IPC.gitStatus, async () => gitService.listStatus());
  ipcMain.handle(IPC.gitDiff, async (_event, repoPath: unknown, file: unknown) =>
    gitService.diff(requireString(repoPath, 'repoPath'), typeof file === 'string' ? file : undefined),
  );

  ipcMain.handle(IPC.systemSafeMode, async () => systemService.safeMode());
  ipcMain.handle(IPC.systemSetSafeMode, async (_event, enabled: unknown) =>
    systemService.setSafeMode(Boolean(enabled)),
  );
  ipcMain.handle(IPC.systemBackup, async (_event, label: unknown) =>
    systemService.backup(typeof label === 'string' ? label : undefined),
  );
  ipcMain.handle(IPC.systemListBackups, async () => systemService.listBackups());
  ipcMain.handle(IPC.systemRestore, async (_event, backupRoot: unknown, force: unknown) =>
    systemService.restore(requireString(backupRoot, 'backupRoot'), Boolean(force)),
  );
  ipcMain.handle(IPC.systemMigrate, async () => systemService.migrate());
  ipcMain.handle(IPC.systemSourceAvailability, async () => systemService.sourceAvailability());
  ipcMain.handle(IPC.systemConflictCopies, async () => systemService.conflictCopies());
  ipcMain.handle(IPC.systemDiagnostics, async () => systemService.diagnostics());

  ipcMain.handle(IPC.jobsList, async (_event, entityType: unknown) =>
    jobService.list(requireString(entityType, 'entityType')),
  );
  ipcMain.handle(IPC.jobsScoreRequest, async (_event, jobRequestId: unknown) =>
    jobService.scoreRequest(requireString(jobRequestId, 'jobRequestId')),
  );
  ipcMain.handle(IPC.jobsProviderPerformance, async (_event, providerId: unknown) =>
    jobService.providerPerformance(requireString(providerId, 'providerId')),
  );

  ipcMain.handle(IPC.githubListBindings, async () => githubService.listBindingsPublic());
  ipcMain.handle(IPC.githubSaveBinding, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid binding');
    const body = input as { id?: string; owner?: string; repo?: string; ipSlug?: string; token?: string };
    return githubService.saveBinding({
      id: body.id,
      owner: requireString(body.owner, 'owner'),
      repo: requireString(body.repo, 'repo'),
      ipSlug: requireString(body.ipSlug, 'ipSlug'),
      token: typeof body.token === 'string' && body.token.length > 0 ? body.token : undefined,
    });
  });
  ipcMain.handle(IPC.githubDeleteBinding, async (_event, id: unknown) => {
    githubService.deleteBinding(requireString(id, 'id'));
  });
  ipcMain.handle(IPC.githubPreviewImport, async (_event, bindingId: unknown) =>
    githubService.previewImport(requireString(bindingId, 'bindingId')),
  );
  ipcMain.handle(IPC.githubTestAccess, async (_event, bindingId: unknown) =>
    githubService.testBindingAccess(requireString(bindingId, 'bindingId')),
  );
  ipcMain.handle(IPC.githubApplyImport, async (_event, bindingId: unknown, selections: unknown) => {
    if (!Array.isArray(selections)) throw new Error('selections must be an array');
    return githubService.applyImport(
      requireString(bindingId, 'bindingId'),
      selections as Array<{ number: number; action: 'import' | 'take-remote' | 'keep-local' }>,
    );
  });

  ipcMain.handle(IPC.documentsGet, async () => {
    if (shouldServeDocumentsLocally(IPC.documentsGet)) await reloadDocumentsMirror();
    return documentsService.get();
  });
  ipcMain.handle(IPC.documentsWriteText, async (_event, absolutePath: unknown, contents: unknown, expectedRevision: unknown) => {
    if (typeof contents !== 'string') throw new Error('contents must be a string');
    documentsRootsWatcher.beginInternalMutation();
    try {
      return writeTextFile(
        requireString(absolutePath, 'path'),
        contents,
        typeof expectedRevision === 'string' ? expectedRevision : undefined,
      );
    } finally {
      documentsRootsWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.documentsSave, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid catalogue');
    documentsRootsWatcher.beginInternalMutation();
    try {
      const result = documentsService.save(input as Parameters<typeof documentsService.save>[0]);
      if (result.ok) {
        documentsRootsWatcher.syncFromCatalogue();
        await flushDocumentsMirror();
        documentAdsService.scheduleSync();
      }
      return result;
    } finally {
      documentsRootsWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.documentsScanCategory, async (_event, categoryId: unknown, showHidden: unknown) => {
    const result = documentsService.scanCategory(
      requireString(categoryId, 'categoryId'),
      Boolean(showHidden),
    );
    if (result.ok) {
      await flushDocumentsMirror();
      documentAdsService.scheduleSync();
    }
    return result;
  });
  ipcMain.handle(IPC.documentsGetCategoryTree, async (_event, categoryId: unknown, showHidden: unknown) =>
    documentsService.getCategoryTree(
      requireString(categoryId, 'categoryId'),
      Boolean(showHidden),
    ),
  );
  ipcMain.handle(
    IPC.documentsSetEntryMeta,
    async (_event, categoryId: unknown, entryId: unknown, patch: unknown) => {
      if (!patch || typeof patch !== 'object') throw new Error('Invalid patch');
      const result = documentsService.setEntryMeta(
        requireString(categoryId, 'categoryId'),
        requireString(entryId, 'entryId'),
        patch as { title?: string | null; hidden?: boolean },
      );
      if (result.ok) {
        await flushDocumentsMirror();
        documentAdsService.scheduleSync();
      }
      return result;
    },
  );
  ipcMain.handle(IPC.documentAdsGetStore, async () => documentAdsService.getStore());
  ipcMain.handle(
    IPC.documentAdsSaveCategoryPolicy,
    async (_event, categoryId: unknown, patch: unknown) => {
      if (!patch || typeof patch !== 'object') throw new Error('Invalid policy patch');
      return documentAdsService.saveCategoryPolicy(
        requireString(categoryId, 'categoryId'),
        patch as Parameters<typeof documentAdsService.saveCategoryPolicy>[1],
      );
    },
  );
  ipcMain.handle(IPC.documentAdsSetDefaults, async (_event, patch: unknown) => {
    if (!patch || typeof patch !== 'object') throw new Error('Invalid defaults patch');
    return documentAdsService.setDefaults(
      patch as Parameters<typeof documentAdsService.setDefaults>[0],
    );
  });
  ipcMain.handle(IPC.documentAdsSync, async (_event, opts: unknown) =>
    documentAdsService.syncLibrary(
      opts && typeof opts === 'object' ? (opts as Parameters<typeof documentAdsService.syncLibrary>[0]) : {},
    ),
  );
  ipcMain.handle(IPC.documentAdsPreview, async (_event, documentId: unknown) =>
    documentAdsService.getDocumentAdsPreview(requireString(documentId, 'documentId')),
  );
  ipcMain.handle(IPC.documentAdsExportMfePack, async () => documentAdsService.exportMfeMetadataPack());
  ipcMain.handle(IPC.documentAdsPlatformSupports, async () => documentAdsService.platformSupportsAds());
  ipcMain.handle(IPC.deliverablesList, async () => deliverablesService.list());
  ipcMain.handle(IPC.deliverablesGet, async (_event, id: unknown) =>
    deliverablesService.get(requireString(id, 'id')),
  );
  ipcMain.handle(IPC.deliverablesMetrics, async () => deliverablesService.metrics());
  ipcMain.handle(IPC.deliverablesSync, async () => deliverablesService.syncFromLibrary());
  ipcMain.handle(IPC.deliverablesRegister, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid register input');
    const body = input as { title?: string; description?: string; type?: string; workSpecId?: string };
    if (!body.title?.trim()) throw new Error('title required');
    return deliverablesService.registerManual({
      title: body.title,
      ...(body.description ? { description: body.description } : {}),
      ...(body.type ? { type: body.type as Parameters<typeof deliverablesService.registerManual>[0]['type'] } : {}),
      ...(body.workSpecId ? { workSpecId: body.workSpecId } : {}),
    });
  });
  ipcMain.handle(IPC.deliverablesAccept, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid accept input');
    const body = input as { id?: string; actorId?: string; reason?: string; allowPartial?: boolean };
    return deliverablesService.accept({
      id: requireString(body.id, 'id'),
      actorId: requireString(body.actorId, 'actorId'),
      reason: requireString(body.reason, 'reason'),
      allowPartial: Boolean(body.allowPartial),
    });
  });
  ipcMain.handle(IPC.deliverablesReject, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid reject input');
    const body = input as { id?: string; actorId?: string; reason?: string };
    return deliverablesService.reject({
      id: requireString(body.id, 'id'),
      actorId: requireString(body.actorId, 'actorId'),
      reason: requireString(body.reason, 'reason'),
    });
  });
  ipcMain.handle(IPC.deliverablesRevise, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid revise input');
    const body = input as { id?: string; actorId?: string; reason?: string };
    return deliverablesService.revise({
      id: requireString(body.id, 'id'),
      actorId: requireString(body.actorId, 'actorId'),
      reason: requireString(body.reason, 'reason'),
    });
  });
  ipcMain.handle(IPC.deliverablesJournal, async () => deliverablesService.journal());
  ipcMain.handle(IPC.deliverablesStories, async () => deliverablesService.stories());
  ipcMain.handle(IPC.observabilityListTraces, async () => observabilityService.listTraces());
  ipcMain.handle(IPC.observabilityGetTrace, async (_event, id: unknown) =>
    observabilityService.getTrace(requireString(id, 'traceIdOrSpecId')),
  );
  ipcMain.handle(IPC.observabilityAnalyse, async (_event, id: unknown) =>
    observabilityService.analyse(requireString(id, 'traceIdOrSpecId')),
  );
  ipcMain.handle(IPC.observabilityHealth, async () => observabilityService.health());
  ipcMain.handle(IPC.observabilityBottlenecks, async (_event, limit: unknown) =>
    observabilityService.listBottlenecks(typeof limit === 'number' ? limit : 20),
  );
  ipcMain.handle(
    IPC.documentsMkdir,
    async (_event, categoryId: unknown, parentRelativePath: unknown, folderName: unknown) => {
      documentsRootsWatcher.beginInternalMutation();
      try {
        return documentsService.mkdir(
          requireString(categoryId, 'categoryId'),
          typeof parentRelativePath === 'string' ? parentRelativePath : '',
          requireString(folderName, 'folderName'),
        );
      } finally {
        documentsRootsWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(
    IPC.documentsMove,
    async (
      _event,
      categoryId: unknown,
      sourceRelativePath: unknown,
      destDirRelativePath: unknown,
    ) => {
      documentsRootsWatcher.beginInternalMutation();
      try {
        return documentsService.move(
          requireString(categoryId, 'categoryId'),
          requireString(sourceRelativePath, 'sourceRelativePath'),
          typeof destDirRelativePath === 'string' ? destDirRelativePath : '',
        );
      } finally {
        documentsRootsWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(IPC.documentsResolveEntryLink, async (_event, value: unknown) =>
    documentsService.resolveEntryLink(requireString(value, 'value')),
  );
  ipcMain.handle(IPC.documentsShowContextMenu, async (event, request: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? getWindow();
    if (!win) return { action: 'none' as const };
    if (!request || typeof request !== 'object') throw new Error('Invalid context menu request');
    const req = request as {
      categoryId: string;
      target?: {
        relativePath: string;
        absolutePath: string;
        kind: 'file' | 'folder';
        name: string;
        entryId?: string;
      } | null;
      pasteDirectoryRelativePath: string;
      documentLinked?: boolean;
    };
    const { showDocumentsContextMenu } = await import('./documentsContextMenu.js');
    const remote = remoteLibrarySelected() && !shouldServeDocumentsLocally(IPC.documentsDiskAction)
      ? {
          open: (absolutePath: string, kind: 'file' | 'folder') => materializeLibraryFile(absolutePath, kind).then(async (opened) => {
            if (!opened.ok || !opened.file) return { ok: false as const, message: opened.message };
            const error = kind === 'folder' ? opened.message : await shell.openPath(opened.file);
            if (kind === 'folder') return { ok: false as const, message: opened.message ?? 'Could not open that folder.' };
            return error ? { ok: false as const, message: error } : { ok: true as const, message: opened.message };
          }),
          run: async (input: Record<string, unknown>) => {
            try {
              const { librarySession } = await import('./libraryAccess/session.js');
              return await librarySession().forward(IPC.documentsDiskAction, [input], 45_000) as import('./documentsContextMenu.js').DocumentsContextMenuResult;
            } catch (error) {
              return {
                action: 'error' as const,
                message: error instanceof Error ? error.message : 'The home library did not complete that action.',
              };
            }
          },
        }
      : undefined;
    return showDocumentsContextMenu(win, {
      categoryId: requireString(req.categoryId, 'categoryId'),
      target: req.target ?? null,
      pasteDirectoryRelativePath:
        typeof req.pasteDirectoryRelativePath === 'string' ? req.pasteDirectoryRelativePath : '',
      documentLinked: req.documentLinked === true,
    }, remote);
  });
  ipcMain.handle(IPC.documentsDiskAction, async (_event, input: unknown) => {
    const { runDocumentsDiskAction } = await import('./documentsContextMenu.js');
    if (!input || typeof input !== 'object') return { action: 'error' as const, message: 'Invalid documents action.' };
    documentsRootsWatcher.beginInternalMutation();
    try {
      return runDocumentsDiskAction(input as Record<string, unknown>);
    } finally {
      documentsRootsWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(
    IPC.documentsRenameOnDisk,
    async (_event, categoryId: unknown, sourceRelativePath: unknown, newBaseName: unknown) => {
      const cat = documentsService
        .get()
        .categories.find((c) => c.id === requireString(categoryId, 'categoryId'));
      if (!cat?.rootFolder?.trim()) return { ok: false as const, message: 'Category root folder required' };
      documentsRootsWatcher.beginInternalMutation();
      try {
        const { renameDocumentOnDisk } = await import('./documentsFsOps.js');
        return renameDocumentOnDisk(
          cat.rootFolder,
          requireString(sourceRelativePath, 'sourceRelativePath'),
          requireString(newBaseName, 'newBaseName'),
        );
      } finally {
        documentsRootsWatcher.endInternalMutation();
      }
    },
  );
  ipcMain.handle(IPC.shellPreviewLocalFile, async (_event, absolutePath: unknown) => {
    const target = requireString(absolutePath, 'path');
    const local = await preferLocalDocumentsFile(target);
    if (local) return previewLocalFile(local);
    const mapped = await mapDocumentsPath(target);
    if (mapped) {
      return { ok: false as const, message: 'That Dropbox file is not on this computer yet. Wait for Dropbox to finish syncing.' };
    }
    if (!isLibraryPathToken(target) && !remoteLibrarySelected()) return previewLocalFile(target);
    const materialized = await materializeLibraryFile(target, 'file');
    if (!materialized.ok || !materialized.file) return { ok: false as const, message: materialized.message ?? 'Could not preview that file.' };
    return previewLocalFile(materialized.file);
  });

  ipcMain.handle(IPC.appGetInfo, async () => ({
    version: app.getVersion(),
    packaged: isProductionBuild(),
    schemaVersion: SCHEMA_VERSION,
  }));

  ipcMain.handle(IPC.appCheckUpdate, async () => checkForAppUpdate());
  ipcMain.handle(IPC.appInstallUpdate, async (_event, installerPath: unknown) =>
    installAppUpdate(requireString(installerPath, 'installerPath')),
  );
  ipcMain.handle(IPC.appCheckRemoteUpdate, async () => checkRemoteAppUpdate());
  ipcMain.handle(IPC.appRequestRemoteUpdate, async () => requestRemoteAppUpdate());
  ipcMain.handle(IPC.appInstallRemoteUpdate, async () => installRemoteAppUpdate());
  ipcMain.handle(IPC.appOpenHelp, async () => openAppHelp());

  registerJournalHandlers();
  registerDemoHandlers({
    getWindow,
    openLibraryAt: (root) => openLibraryAt(root, getWindow),
    libraryFolderError,
    knownLibraryRoots,
  });
  registerSoeHandlers();

  ipcMain.handle(IPC.installAuthStatus, () => {
    return { ok: true as const, ...getInstallAuthState(true) };
  });
  ipcMain.handle(IPC.installAuthExportRequest, () => {
    const request = buildInstallAuthRequest();
    return { ok: true as const, request, text: `${JSON.stringify(request, null, 2)}\n` };
  });
  ipcMain.handle(IPC.installAuthInstallLicence, (_event, text: unknown) => {
    const result = installLicenceText(typeof text === 'string' ? text : '');
    if (!result.ok) return result;
    return { ok: true as const, message: result.state.message };
  });
  ipcMain.handle(IPC.installAuthSignRequest, (_event, input: unknown) => {
    if (!input || typeof input !== 'object') return { ok: false as const, error: 'Invalid sign input.' };
    const body = input as {
      requestJson?: string;
      privateKeyPkcs8B64?: string;
      purpose?: 'production' | 'development';
    };
    if (typeof body.requestJson !== 'string' || typeof body.privateKeyPkcs8B64 !== 'string') {
      return { ok: false as const, error: 'Request JSON and private key are required.' };
    }
    return signInstallAuthRequest({
      requestJson: body.requestJson,
      privateKeyPkcs8B64: body.privateKeyPkcs8B64,
      ...(body.purpose ? { purpose: body.purpose } : {}),
    });
  });
  ipcMain.handle(IPC.installAuthRequestAccess, async (_event, input: unknown) => {
    const homeBaseUrl =
      input && typeof input === 'object' && typeof (input as { homeBaseUrl?: unknown }).homeBaseUrl === 'string'
        ? (input as { homeBaseUrl: string }).homeBaseUrl.trim()
        : '';
    if (!homeBaseUrl) return { ok: false as const, error: 'Enter the home computer address.' };
    return remoteSubmitAccessRequest(homeBaseUrl);
  });
  ipcMain.handle(IPC.installAuthPollTicket, async (_event, input: unknown) => {
    const homeBaseUrl =
      input && typeof input === 'object' && typeof (input as { homeBaseUrl?: unknown }).homeBaseUrl === 'string'
        ? (input as { homeBaseUrl: string }).homeBaseUrl.trim()
        : '';
    if (!homeBaseUrl) return { ok: false as const, error: 'Enter the home computer address.' };
    const ticket = await remotePollAccessTicket(homeBaseUrl);
    if ('error' in ticket) return { ok: false as const, error: ticket.error };
    if (ticket.status === 'ready') {
      const installed = installLicenceText(ticket.licenceText);
      if (!installed.ok) return { ok: false as const, error: installed.error };
      return { ok: true as const, status: 'ready' as const, installed: true };
    }
    return {
      ok: true as const,
      status: ticket.status,
      ...('note' in ticket && ticket.note ? { note: ticket.note } : {}),
    };
  });
  ipcMain.handle(IPC.installAuthRegistry, async () => {
    if (isHomeServerEnabled() || isHomeServerRunning() || getOwnerKeyStatus().ready) {
      return { ok: true as const, registry: getAccessRegistryView(), source: 'local' as const };
    }
    const paired = pairedHomeCredentials();
    if (paired) {
      const remote = await remoteFetchAccessRegistry(paired.baseUrl, paired.token);
      if (!remote.ok) return remote;
      return { ok: true as const, registry: remote.registry, source: 'remote' as const };
    }
    return { ok: true as const, registry: getAccessRegistryView(), source: 'local' as const };
  });
  ipcMain.handle(IPC.installAuthDecide, async (_event, input: unknown) => {
    if (!input || typeof input !== 'object') return { ok: false as const, error: 'Invalid decision.' };
    const body = input as {
      fingerprint?: string;
      decision?: string;
      tier?: 'operator' | 'admin';
      note?: string;
      purpose?: 'production' | 'development';
      breakGlassLastAdmin?: boolean;
    };
    if (typeof body.fingerprint !== 'string' || typeof body.decision !== 'string') {
      return { ok: false as const, error: 'Fingerprint and decision are required.' };
    }
    const useLocal = isHomeServerEnabled() || isHomeServerRunning() || getOwnerKeyStatus().ready;
    if (useLocal) {
      const result = decideDeviceAccess({
        fingerprint: body.fingerprint,
        decision: body.decision as 'grant' | 'block' | 'unblock' | 'revoke' | 'change_tier',
        tier: body.tier,
        note: body.note,
        purpose: body.purpose,
        breakGlassLastAdmin: body.breakGlassLastAdmin === true,
      });
      if (!result.ok) return { ok: false as const, error: result.message, code: result.code };
      return { ok: true as const, registry: result.view };
    }
    const paired = pairedHomeCredentials();
    if (!paired) {
      return { ok: false as const, error: 'Pair with the home computer to manage access remotely.' };
    }
    const remote = await remoteDecideAccess(paired.baseUrl, paired.token, {
      fingerprint: body.fingerprint,
      decision: body.decision,
      ...(body.tier ? { tier: body.tier } : {}),
      ...(body.note ? { note: body.note } : {}),
      ...(body.purpose ? { purpose: body.purpose } : {}),
      ...(body.breakGlassLastAdmin ? { breakGlassLastAdmin: true } : {}),
    });
    if (!remote.ok) return remote;
    return { ok: true as const, registry: remote.registry };
  });
  ipcMain.handle(IPC.installAuthOwnerKeyStatus, () => getOwnerKeyStatus());
  ipcMain.handle(IPC.installAuthImportOwnerKey, (_event, key: unknown) =>
    importAccessSigningKey(typeof key === 'string' ? key : ''));
  ipcMain.handle(IPC.installAuthGenerateOwnerKey, () => generateAccessSigningKey());
  ipcMain.handle(IPC.installAuthClearOwnerKey, () => {
    clearAccessSigningKey();
    return { ok: true as const };
  });
  ipcMain.handle(IPC.supervisorStatus, () => supervisorStatus());
  ipcMain.handle(IPC.supervisorRestart, () => supervisorRestart());
  ipcMain.handle(IPC.workforceSnapshot, () => workforceService.snapshot());
  ipcMain.handle(IPC.workforceWorkLog, (_event, filters: unknown) =>
    workforceService.workLog((filters ?? {}) as Parameters<typeof workforceService.workLog>[0]));
  ipcMain.handle(IPC.workforceAddMilestone, (_event, input: unknown) =>
    workforceService.addMilestone((input ?? {}) as Parameters<typeof workforceService.addMilestone>[0]));
  ipcMain.handle(IPC.workforceCapabilityPreview, (_event, input: unknown) =>
    capabilityService.preview((input ?? {}) as Parameters<typeof capabilityService.preview>[0]));
  ipcMain.handle(IPC.workforceCapabilityRunSimulated, (_event, input: unknown) =>
    capabilityService.runSimulated((input ?? {}) as Parameters<typeof capabilityService.runSimulated>[0]));
  ipcMain.handle(IPC.workforceCapabilityListRuns, () => capabilityService.listRuns());
  ipcMain.handle(IPC.workforceCapabilityGetRun, (_event, runId: unknown) =>
    capabilityService.getRun(String(runId ?? '')));
  ipcMain.handle(IPC.workforcePlanningList, () => planningService.list());
  ipcMain.handle(IPC.workforcePlanningRunReview, (_event, input: unknown) =>
    planningService.runReview((input ?? {}) as Parameters<typeof planningService.runReview>[0]));
  ipcMain.handle(IPC.workforcePlanningTransition, (_event, input: unknown) =>
    planningService.transition((input ?? {}) as Parameters<typeof planningService.transition>[0]));
  ipcMain.handle(IPC.workforcePlanningApprove, (_event, input: unknown) =>
    planningService.approveAndAssign((input ?? {}) as Parameters<typeof planningService.approveAndAssign>[0]));
  ipcMain.handle(IPC.workforcePlanningAdvisorChallenge, (_event, input: unknown) =>
    planningService.advisorChallenge((input ?? {}) as Parameters<typeof planningService.advisorChallenge>[0]));
  ipcMain.handle(IPC.workforcePlanningSetSchedule, (_event, input: unknown) =>
    planningService.setSchedule((input ?? {}) as Parameters<typeof planningService.setSchedule>[0]));
  ipcMain.handle(IPC.workforceImprovementList, () => improvementReviewService.list());
  ipcMain.handle(IPC.workforceImprovementRunReview, (_event, input: unknown) =>
    improvementReviewService.runReview((input ?? {}) as Parameters<typeof improvementReviewService.runReview>[0]));
  ipcMain.handle(IPC.workforceImprovementTransition, (_event, input: unknown) =>
    improvementReviewService.transition((input ?? {}) as Parameters<typeof improvementReviewService.transition>[0]));
  ipcMain.handle(IPC.workforceImprovementEvaluate, (_event, input: unknown) =>
    improvementReviewService.evaluate((input ?? {}) as Parameters<typeof improvementReviewService.evaluate>[0]));
  ipcMain.handle(IPC.workforceImprovementRollback, (_event, input: unknown) =>
    improvementReviewService.rollback((input ?? {}) as Parameters<typeof improvementReviewService.rollback>[0]));
  ipcMain.handle(IPC.workforceImprovementAdvisorChallenge, (_event, input: unknown) =>
    improvementReviewService.advisorChallenge((input ?? {}) as Parameters<typeof improvementReviewService.advisorChallenge>[0]));
  ipcMain.handle(IPC.workforceDashboardSummary, () => dashboardService.summary());
  ipcMain.handle(IPC.workforceDashboardRunPreset, (_event, input: unknown) =>
    dashboardService.runPreset((input ?? {}) as Parameters<typeof dashboardService.runPreset>[0]));
  ipcMain.handle(IPC.workforceDashboardStop, () => dashboardService.stopActiveTest());
  ipcMain.handle(IPC.workforceDashboardSetAutonomy, (_event, input: unknown) =>
    dashboardService.setAutonomyPolicy((input ?? {}) as Parameters<typeof dashboardService.setAutonomyPolicy>[0]));
  ipcMain.handle(IPC.workforceEvolutionList, () => productEvolutionService.listWithSupervisor());
  ipcMain.handle(IPC.workforceEvolutionDiscover, (_event, input: unknown) =>
    productEvolutionService.discover((input ?? {}) as Parameters<typeof productEvolutionService.discover>[0]));
  ipcMain.handle(IPC.workforceEvolutionApprove, (_event, input: unknown) =>
    productEvolutionService.approveAndStartSupervised((input ?? {}) as Parameters<typeof productEvolutionService.approveAndStartSupervised>[0]));
  ipcMain.handle(IPC.workforceEvolutionTransition, (_event, input: unknown) =>
    productEvolutionService.transition((input ?? {}) as Parameters<typeof productEvolutionService.transition>[0]));
  ipcMain.handle(IPC.workforceEvolutionSync, (_event, proposalId: unknown) =>
    productEvolutionService.syncSupervisedState(String(proposalId ?? '')));
  ipcMain.handle(IPC.workforceEvolutionEvaluate, (_event, input: unknown) =>
    productEvolutionService.evaluateOutcome((input ?? {}) as Parameters<typeof productEvolutionService.evaluateOutcome>[0]));
  ipcMain.handle(IPC.workforceWorkList, () => workEngineService.list());
  const attentionInput = (input: unknown) => (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  ipcMain.handle(IPC.workforceAttentionList, (_event, input: unknown) => {
    const raw = attentionInput(input);
    return attentionService.list({ ...(text(raw.employeeId) ? { employeeId: text(raw.employeeId) } : {}), includeClosed: raw.includeClosed === true });
  });
  ipcMain.handle(IPC.workforceAttentionScan, () => attentionService.scan());
  ipcMain.handle(IPC.workforceAttentionAct, (_event, input: unknown) => {
    const raw = attentionInput(input);
    return attentionService.act({ itemId: text(raw.itemId), action: text(raw.action) as Parameters<typeof attentionService.act>[0]['action'], ...(text(raw.until) ? { until: text(raw.until) } : {}), ...(text(raw.note) ? { note: text(raw.note) } : {}) });
  });
  ipcMain.handle(IPC.workforceAttentionPropose, (_event, input: unknown) => attentionService.propose({ itemId: text(attentionInput(input).itemId) }));
  ipcMain.handle(IPC.workforceAttentionAssign, (_event, input: unknown) => {
    const raw = attentionInput(input);
    return attentionService.assign({ itemId: text(raw.itemId), employeeId: text(raw.employeeId) });
  });
  ipcMain.handle(IPC.workforceAttentionAnalyse, (_event, input: unknown) => attentionService.analyse({ itemId: text(attentionInput(input).itemId), requestedBy: 'owner' }));
  ipcMain.handle(IPC.workforceAttentionCancelAnalysis, (_event, input: unknown) => attentionService.cancelAnalysis({ itemId: text(attentionInput(input).itemId) }));
  ipcMain.handle(IPC.workforceAttentionSetPreferences, (_event, input: unknown) => attentionService.setPreferences(attentionInput(input)));
  ipcMain.handle(IPC.workforceAttentionVerifyReplay, () => attentionService.verifyReplay());
  ipcMain.handle(IPC.workforceCapabilityGraphInventory, () => capabilityGraphService.inventory());
  ipcMain.handle(IPC.workforceCapabilityGraphReadiness, (_event, input: unknown) => capabilityGraphService.readiness((input ?? {}) as Parameters<typeof capabilityGraphService.readiness>[0]));
  ipcMain.handle(IPC.workforceCapabilityGraphResolve, (_event, capabilityId: unknown) => capabilityGraphService.resolve(String(capabilityId ?? '')));
  ipcMain.handle(IPC.workforceCapabilityGraphPlan, (_event, input: unknown) => capabilityGraphService.plan((input ?? {}) as Parameters<typeof capabilityGraphService.plan>[0]));
  ipcMain.handle(IPC.workforceCapabilityGraphUpsert, (_event, definition: unknown) => capabilityGraphService.upsertCapability((definition ?? {}) as Parameters<typeof capabilityGraphService.upsertCapability>[0]));
  ipcMain.handle(IPC.workforceAssumptionsList, (_event, input: unknown) => assumptionService.list((input ?? {}) as Parameters<typeof assumptionService.list>[0]));
  ipcMain.handle(IPC.workforceAssumptionsCreate, (_event, input: unknown) => assumptionService.create((input ?? {}) as Parameters<typeof assumptionService.create>[0]));
  ipcMain.handle(IPC.workforceAssumptionsExtract, (_event, input: unknown) => assumptionService.extract((input ?? {}) as Parameters<typeof assumptionService.extract>[0]));
  ipcMain.handle(IPC.workforceAssumptionsEvidence, (_event, input: unknown) => assumptionService.evidence((input ?? {}) as Parameters<typeof assumptionService.evidence>[0]));
  ipcMain.handle(IPC.workforceAssumptionsSetStatus, (_event, input: unknown) => assumptionService.setStatus((input ?? {}) as Parameters<typeof assumptionService.setStatus>[0]));
  ipcMain.handle(IPC.workforceAssumptionsLink, (_event, input: unknown) => assumptionService.link((input ?? {}) as Parameters<typeof assumptionService.link>[0]));
  ipcMain.handle(IPC.workforceAssumptionsImpact, (_event, assumptionId: unknown) => assumptionService.impact(String(assumptionId ?? '')));
  ipcMain.handle(IPC.workforceAssumptionsAdvisorBrief, (_event, input: unknown) => assumptionService.advisorBrief((input ?? {}) as Parameters<typeof assumptionService.advisorBrief>[0]));
  ipcMain.handle(IPC.workforceAssumptionsForWork, (_event, workSpecId: unknown) => assumptionService.forWork(String(workSpecId ?? '')));
  ipcMain.handle(IPC.workforceAssumptionsSupersede, (_event, input: unknown) => assumptionService.supersede((input ?? {}) as Parameters<typeof assumptionService.supersede>[0]));
  ipcMain.handle(IPC.workforcePreferencesList, (_event, input: unknown) => preferenceService.list((input ?? {}) as Parameters<typeof preferenceService.list>[0]));
  ipcMain.handle(IPC.workforcePreferencesUpsert, (_event, input: unknown) => preferenceService.upsert((input ?? {}) as Parameters<typeof preferenceService.upsert>[0]));
  ipcMain.handle(IPC.workforcePreferencesDerive, () => preferenceService.derive());
  ipcMain.handle(IPC.workforcePreferencesConfirm, (_event, input: unknown) => preferenceService.confirm((input ?? {}) as Parameters<typeof preferenceService.confirm>[0]));
  ipcMain.handle(IPC.workforcePreferencesOverride, (_event, input: unknown) => preferenceService.override((input ?? {}) as Parameters<typeof preferenceService.override>[0]));
  ipcMain.handle(IPC.workforcePreferencesSetStatus, (_event, input: unknown) => preferenceService.setStatus((input ?? {}) as Parameters<typeof preferenceService.setStatus>[0]));
  ipcMain.handle(IPC.workforcePreferencesSetScope, (_event, input: unknown) => preferenceService.setScope((input ?? {}) as Parameters<typeof preferenceService.setScope>[0]));
  ipcMain.handle(IPC.workforcePreferencesResolveNeed, (_event, input: unknown) => preferenceService.resolveNeed((input ?? {}) as Parameters<typeof preferenceService.resolveNeed>[0]));
  ipcMain.handle(IPC.workforcePreferencesBrief, (_event, input: unknown) => preferenceService.brief((input ?? {}) as Parameters<typeof preferenceService.brief>[0]));
  ipcMain.handle(IPC.workforceLearningList, () => learningService.list());
  ipcMain.handle(IPC.workforceLearningDashboard, () => learningService.dashboard());
  ipcMain.handle(IPC.workforceLearningIngest, () => learningService.ingest());
  ipcMain.handle(IPC.workforceLearningDerive, () => learningService.derive());
  ipcMain.handle(IPC.workforceLearningSetPolicy, (_event, input: unknown) => learningService.setPolicy((input ?? {}) as Parameters<typeof learningService.setPolicy>[0]));
  ipcMain.handle(IPC.workforceLearningSetLessonStatus, (_event, input: unknown) => learningService.setLessonStatus((input ?? {}) as Parameters<typeof learningService.setLessonStatus>[0]));
  ipcMain.handle(IPC.workforceLearningDraftExperiment, (_event, input: unknown) => learningService.draftExperiment((input ?? {}) as Parameters<typeof learningService.draftExperiment>[0]));
  ipcMain.handle(IPC.workforceLearningTransitionExperiment, (_event, input: unknown) => learningService.transitionExperiment((input ?? {}) as Parameters<typeof learningService.transitionExperiment>[0]));
  ipcMain.handle(IPC.workforceLearningAttachObservations, (_event, input: unknown) => learningService.attachObservations((input ?? {}) as Parameters<typeof learningService.attachObservations>[0]));
  ipcMain.handle(IPC.workforceLearningCompleteExperiment, (_event, input: unknown) => learningService.completeExperiment((input ?? {}) as Parameters<typeof learningService.completeExperiment>[0]));
  ipcMain.handle(IPC.workforceLearningPromoteProposal, (_event, input: unknown) => learningService.promoteProposal((input ?? {}) as Parameters<typeof learningService.promoteProposal>[0]));
  ipcMain.handle(IPC.workforceLearningBrief, () => learningService.brief());
  ipcMain.handle(IPC.workforceCapabilityPackagesList, () => capabilityPackageService.list());
  ipcMain.handle(IPC.workforceCapabilityPackagesInspect, (_event, input: unknown) => capabilityPackageService.inspect((input ?? {}) as Parameters<typeof capabilityPackageService.inspect>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesReadiness, (_event, input: unknown) => capabilityPackageService.readiness((input ?? {}) as Parameters<typeof capabilityPackageService.readiness>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesInstall, (_event, input: unknown) => capabilityPackageService.install((input ?? {}) as Parameters<typeof capabilityPackageService.install>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesSetMappings, (_event, input: unknown) => capabilityPackageService.setMappings((input ?? {}) as Parameters<typeof capabilityPackageService.setMappings>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesGrantPermission, (_event, input: unknown) => capabilityPackageService.grantPermission((input ?? {}) as Parameters<typeof capabilityPackageService.grantPermission>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesUninstall, (_event, input: unknown) => capabilityPackageService.uninstall((input ?? {}) as Parameters<typeof capabilityPackageService.uninstall>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesUninstallImpact, (_event, input: unknown) => capabilityPackageService.uninstallImpact((input ?? {}) as Parameters<typeof capabilityPackageService.uninstallImpact>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesUpgradePreview, (_event, input: unknown) => capabilityPackageService.upgradePreview((input ?? {}) as Parameters<typeof capabilityPackageService.upgradePreview>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesRollback, (_event, input: unknown) => capabilityPackageService.rollback((input ?? {}) as Parameters<typeof capabilityPackageService.rollback>[0]));
  ipcMain.handle(IPC.workforceCapabilityPackagesMaterialiseWorkflow, (_event, input: unknown) => capabilityPackageService.materialiseWorkflow((input ?? {}) as Parameters<typeof capabilityPackageService.materialiseWorkflow>[0]));
  ipcMain.handle(IPC.workforceStrategicScenariosList, () => strategicScenarioService.list());
  ipcMain.handle(IPC.workforceStrategicScenariosCaptureTwin, (_event, input: unknown) => strategicScenarioService.captureTwin((input ?? {}) as Parameters<typeof strategicScenarioService.captureTwin>[0]));
  ipcMain.handle(IPC.workforceStrategicScenariosPropose, (_event, input: unknown) => strategicScenarioService.propose((input ?? {}) as Parameters<typeof strategicScenarioService.propose>[0]));
  ipcMain.handle(IPC.workforceStrategicScenariosSimulate, (_event, input: unknown) => strategicScenarioService.simulate((input ?? {}) as Parameters<typeof strategicScenarioService.simulate>[0]));
  ipcMain.handle(IPC.workforceStrategicScenariosSetStatus, (_event, input: unknown) => strategicScenarioService.setStatus((input ?? {}) as Parameters<typeof strategicScenarioService.setStatus>[0]));
  ipcMain.handle(IPC.workforceStrategicScenariosPromote, (_event, input: unknown) => strategicScenarioService.promote((input ?? {}) as Parameters<typeof strategicScenarioService.promote>[0]));
  ipcMain.handle(IPC.workforceStrategicScenariosAdvisorBrief, (_event, input: unknown) => strategicScenarioService.advisorBrief((input ?? {}) as Parameters<typeof strategicScenarioService.advisorBrief>[0]));
  ipcMain.handle(IPC.workforceIntelligenceOverview, () => intelligenceSpineService.overview());
  ipcMain.handle(IPC.workforceIntelligenceExecutive, (_event, input: unknown) => intelligenceSpineService.executive((input ?? {}) as Parameters<typeof intelligenceSpineService.executive>[0]));
  ipcMain.handle(IPC.workforceIntelligenceScan, () => intelligenceSpineService.scanAndOverview());
  ipcMain.handle(IPC.workforceIntelligenceInvestigate, (_event, input: unknown) => intelligenceSpineService.investigate((input ?? {}) as Parameters<typeof intelligenceSpineService.investigate>[0]));
  ipcMain.handle(IPC.workforceIntelligencePropose, (_event, input: unknown) => intelligenceSpineService.proposeFromAttention((input ?? {}) as Parameters<typeof intelligenceSpineService.proposeFromAttention>[0]));
  ipcMain.handle(IPC.workforceIntelligenceResolveCapabilities, (_event, input: unknown) => intelligenceSpineService.resolveCapabilities((input ?? {}) as Parameters<typeof intelligenceSpineService.resolveCapabilities>[0]));
  ipcMain.handle(IPC.workforceIntelligenceRecordLearning, (_event, input: unknown) => intelligenceSpineService.recordDeliveryLearning((input ?? {}) as Parameters<typeof intelligenceSpineService.recordDeliveryLearning>[0]));
  ipcMain.handle(IPC.workforceIntelligenceFixtureDemo, () => intelligenceSpineService.runFixtureDemo());
  ipcMain.handle(IPC.workforceConstitutionGet, () => constitutionService.get());
  ipcMain.handle(IPC.workforceConstitutionBrief, (_event, input: unknown) => constitutionService.brief((input ?? {}) as Parameters<typeof constitutionService.brief>[0]));
  ipcMain.handle(IPC.workforceConstitutionProposeAmendment, (_event, input: unknown) => constitutionService.proposeAmendment((input ?? {}) as Parameters<typeof constitutionService.proposeAmendment>[0]));
  ipcMain.handle(IPC.workforceConstitutionDecideAmendment, (_event, input: unknown) => constitutionService.decideAmendment((input ?? {}) as Parameters<typeof constitutionService.decideAmendment>[0]));
  ipcMain.handle(IPC.workforceConstitutionTestPolicy, (_event, input: unknown) => constitutionService.testPolicy((input ?? {}) as Parameters<typeof constitutionService.testPolicy>[0]));
  ipcMain.handle(IPC.workforceMetacognitionLatest, () => metacognitionService.latest());
  ipcMain.handle(IPC.workforceMetacognitionAssess, () => metacognitionService.assess());
  ipcMain.handle(IPC.workforceMetacognitionPromoteProposal, (_event, input: unknown) => metacognitionService.promoteProposal((input ?? {}) as Parameters<typeof metacognitionService.promoteProposal>[0]));
  ipcMain.handle(IPC.workforceResearchList, () => researchInnovationService.list());
  ipcMain.handle(IPC.workforceResearchGet, (_event, campaignId: unknown) => researchInnovationService.get(String(campaignId ?? '')));
  ipcMain.handle(IPC.workforceResearchCreate, (_event, input: unknown) => researchInnovationService.create((input ?? {}) as Parameters<typeof researchInnovationService.create>[0]));
  ipcMain.handle(IPC.workforceResearchRetrieveKnowledge, (_event, input: unknown) => researchInnovationService.retrieveKnowledge((input ?? {}) as Parameters<typeof researchInnovationService.retrieveKnowledge>[0]));
  ipcMain.handle(IPC.workforceResearchAddEvidence, (_event, input: unknown) => researchInnovationService.addEvidence((input ?? {}) as Parameters<typeof researchInnovationService.addEvidence>[0]));
  ipcMain.handle(IPC.workforceResearchMarkConflict, (_event, input: unknown) => researchInnovationService.markConflict((input ?? {}) as Parameters<typeof researchInnovationService.markConflict>[0]));
  ipcMain.handle(IPC.workforceResearchAddHypothesis, (_event, input: unknown) => researchInnovationService.addHypothesis((input ?? {}) as Parameters<typeof researchInnovationService.addHypothesis>[0]));
  ipcMain.handle(IPC.workforceResearchRecordFinding, (_event, input: unknown) => researchInnovationService.recordFinding((input ?? {}) as Parameters<typeof researchInnovationService.recordFinding>[0]));
  ipcMain.handle(IPC.workforceResearchPlanExperiment, (_event, input: unknown) => researchInnovationService.planExperiment((input ?? {}) as Parameters<typeof researchInnovationService.planExperiment>[0]));
  ipcMain.handle(IPC.workforceResearchCompleteExperiment, (_event, input: unknown) => researchInnovationService.completeExperiment((input ?? {}) as Parameters<typeof researchInnovationService.completeExperiment>[0]));
  ipcMain.handle(IPC.workforceResearchPreviewInvestigation, (_event, input: unknown) => researchInnovationService.previewInvestigation((input ?? {}) as Parameters<typeof researchInnovationService.previewInvestigation>[0]));
  ipcMain.handle(IPC.workforceResearchSubmitInvestigation, (_event, input: unknown) => researchInnovationService.submitInvestigation((input ?? {}) as Parameters<typeof researchInnovationService.submitInvestigation>[0]));
  ipcMain.handle(IPC.workforceResearchPreviewPrototype, (_event, input: unknown) => researchInnovationService.previewPrototype((input ?? {}) as Parameters<typeof researchInnovationService.previewPrototype>[0]));
  ipcMain.handle(IPC.workforceResearchSubmitPrototype, (_event, input: unknown) => researchInnovationService.submitPrototype((input ?? {}) as Parameters<typeof researchInnovationService.submitPrototype>[0]));
  ipcMain.handle(IPC.workforceResearchPromoteProposal, (_event, input: unknown) => researchInnovationService.promoteProposal((input ?? {}) as Parameters<typeof researchInnovationService.promoteProposal>[0]));
  ipcMain.handle(IPC.workforceResearchConclude, (_event, input: unknown) => researchInnovationService.conclude((input ?? {}) as Parameters<typeof researchInnovationService.conclude>[0]));
  ipcMain.handle(IPC.workforceResearchFixtureDemo, () => researchInnovationService.runFixtureDemo());
  ipcMain.handle(IPC.workforceCreativeList, () => creativeProductionService.list());
  ipcMain.handle(IPC.workforceCreativeGet, (_event, projectId: unknown) => creativeProductionService.get(String(projectId ?? '')));
  ipcMain.handle(IPC.workforceCreativeTemplates, () => creativeProductionService.templates());
  ipcMain.handle(IPC.workforceCreativeCapabilities, () => creativeProductionService.capabilities());
  ipcMain.handle(IPC.workforceCreativeCreate, (_event, input: unknown) => creativeProductionService.create((input ?? {}) as Parameters<typeof creativeProductionService.create>[0]));
  ipcMain.handle(IPC.workforceCreativeAdvance, (_event, input: unknown) => creativeProductionService.advance((input ?? {}) as Parameters<typeof creativeProductionService.advance>[0]));
  ipcMain.handle(IPC.workforceCreativeRevise, (_event, input: unknown) => creativeProductionService.revise((input ?? {}) as Parameters<typeof creativeProductionService.revise>[0]));
  ipcMain.handle(IPC.workforceMediaSubmitImage, (_event, input: unknown) => mediaServicesService.submitImage({ ...(input as object), requestingHuman: true } as Parameters<typeof mediaServicesService.submitImage>[0]));
  ipcMain.handle(IPC.workforceMediaListJobs, (_event, input: unknown) => mediaServicesService.listJobs(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.workforceMediaGetJob, (_event, jobId: unknown) => mediaServicesService.getJob(String(jobId ?? '')));
  ipcMain.handle(IPC.workforceMediaListAssets, (_event, input: unknown) => mediaServicesService.listAssets((input ?? {}) as Parameters<typeof mediaServicesService.listAssets>[0]));
  ipcMain.handle(IPC.workforceMediaPrepareMeeting, (_event, input: unknown) => mediaServicesService.prepareMeetingNotes((input ?? {}) as Parameters<typeof mediaServicesService.prepareMeetingNotes>[0]));
  ipcMain.handle(IPC.workforceMediaImportMeeting, (_event, input: unknown) => mediaServicesService.submitMeetingImport((input ?? {}) as Parameters<typeof mediaServicesService.submitMeetingImport>[0]));
  ipcMain.handle(IPC.workforceMediaListMeetings, (_event, input: unknown) => mediaServicesService.listMeetings(Number((input as { limit?: number } | undefined)?.limit) || 20));
  ipcMain.handle(IPC.screenshotCapture, (_event, mode: unknown) => screenshotService.capture(
    mode === 'region' || mode === 'window' || mode === 'screen' || mode === 'all_monitors' ? mode : undefined,
  ));
  ipcMain.handle(IPC.screenshotGetDraft, () => screenshotService.getDraft());
  ipcMain.handle(IPC.screenshotUpdatePrompt, (_event, prompt: unknown) => screenshotService.updatePrompt(String(prompt ?? '')));
  ipcMain.handle(IPC.screenshotDismiss, () => screenshotService.dismissDraft());
  ipcMain.handle(IPC.screenshotDiscard, () => screenshotService.discardDraft());
  ipcMain.handle(IPC.screenshotRemoveAttachment, (_event, assetId: unknown) => screenshotService.removeAttachment(String(assetId ?? '')));
  ipcMain.handle(IPC.screenshotReorder, (_event, assetIds: unknown) => screenshotService.reorderAttachments(
    Array.isArray(assetIds) ? assetIds.map((id) => String(id)) : [],
  ));
  ipcMain.handle(IPC.screenshotSend, () => screenshotService.sendToCosner());
  ipcMain.handle(IPC.screenshotList, (_event, input: unknown) => screenshotService.list((input ?? {}) as { q?: string; includeArchived?: boolean; source?: 'all' | 'capture' | 'chat_attachment' }));
  ipcMain.handle(IPC.screenshotGet, (_event, assetId: unknown) => screenshotService.get(String(assetId ?? '')));
  ipcMain.handle(IPC.screenshotReadDataUrl, (_event, assetId: unknown, thumb: unknown) => screenshotService.readDataUrl(String(assetId ?? ''), Boolean(thumb)));
  ipcMain.handle(IPC.screenshotPaste, (_event, dataUrl: unknown) => screenshotService.pasteImage(String(dataUrl ?? '')));
  ipcMain.handle(IPC.screenshotUploadFromPhone, (_event, input: unknown) => screenshotService.uploadFromPhone(
    (input ?? {}) as { dataUrl: string; route?: string; title?: string; copyToClipboard?: boolean },
  ));
  ipcMain.handle(IPC.screenshotOpenComposer, () => screenshotService.openComposer());
  ipcMain.handle(IPC.screenshotSetShortcut, (_event, accelerator: unknown) => screenshotService.setShortcut(String(accelerator ?? '')));
  ipcMain.handle(IPC.screenshotShortcutStatus, () => screenshotService.getShortcutStatus());
  ipcMain.handle(IPC.workforceChatAttachmentsGetDraft, (_event, input: unknown) =>
    chatAttachmentService.getDraft((input ?? {}) as { employeeId: string; conversationId: string }));
  ipcMain.handle(IPC.workforceTranscribeAudio, async (_event, input: unknown) => {
    const { transcribeAudio } = await import('./workforce/audioTranscriptionService.js');
    return transcribeAudio((input ?? {}) as { audioBase64: string; mimeType?: string; language?: string });
  });
  ipcMain.handle(IPC.workforceChatAttachmentsUpdatePrompt, (_event, input: unknown) =>
    chatAttachmentService.updatePrompt((input ?? {}) as { employeeId: string; conversationId: string; prompt: string; mode?: 'agent' | 'plan' | 'ask' }));
  ipcMain.handle(IPC.workforceChatAttachmentsStagePaths, (_event, input: unknown) =>
    chatAttachmentService.stagePaths((input ?? {}) as { employeeId: string; conversationId: string; paths: string[] }));
  ipcMain.handle(IPC.workforceChatAttachmentsStageClipboard, (_event, input: unknown) =>
    chatAttachmentService.stageClipboardImage((input ?? {}) as {
      employeeId: string;
      conversationId: string;
      dataUrl: string;
      name?: string;
    }));
  ipcMain.handle(IPC.workforceChatAttachmentsRemove, (_event, input: unknown) =>
    chatAttachmentService.remove((input ?? {}) as { employeeId: string; conversationId: string; attachmentId: string }));
  ipcMain.handle(IPC.workforceChatAttachmentsReorder, (_event, input: unknown) =>
    chatAttachmentService.reorder((input ?? {}) as { employeeId: string; conversationId: string; attachmentIds: string[] }));
  ipcMain.handle(IPC.workforceChatAttachmentsClear, (_event, input: unknown) =>
    chatAttachmentService.clearDraft((input ?? {}) as { employeeId: string; conversationId: string }));
  ipcMain.handle(IPC.workforceChatAttachmentsOpenPreview, (_event, input: unknown) => {
    const record = (input ?? {}) as { attachmentId?: string; employeeId?: string; conversationId?: string };
    return chatAttachmentService.openPreview(
      String(record.attachmentId ?? ''),
      record.employeeId ? String(record.employeeId) : undefined,
      record.conversationId ? String(record.conversationId) : undefined,
    );
  });
  ipcMain.handle(IPC.workforceChatAttachmentsReadPreview, (_event, input: unknown) => {
    const record = (input ?? {}) as { attachmentId?: string; stagedPath?: string };
    return chatAttachmentService.readPreview({
      ...(typeof record.attachmentId === 'string' ? { attachmentId: record.attachmentId } : {}),
      ...(typeof record.stagedPath === 'string' ? { stagedPath: record.stagedPath } : {}),
    });
  });
  ipcMain.handle(IPC.screenshotCompleteRegion, (_event, payload: unknown) => {
    screenshotService.completeRegion((payload ?? {}) as { cancelled?: boolean; x?: number; y?: number; width?: number; height?: number });
    return { ok: true };
  });
  ipcMain.handle(IPC.mediaManagerList, (_event, input: unknown) => mediaManagerService.list((input ?? {}) as Parameters<typeof mediaManagerService.list>[0]));
  ipcMain.handle(IPC.mediaManagerGet, (_event, assetId: unknown) => mediaManagerService.get(String(assetId ?? '')));
  ipcMain.handle(IPC.mediaManagerCollection, (_event, collectionId: unknown) => mediaManagerService.collection(String(collectionId ?? '')));
  ipcMain.handle(IPC.mediaManagerCreateCollection, (_event, input: unknown) => mediaManagerService.createCollection((input ?? {}) as Parameters<typeof mediaManagerService.createCollection>[0]));
  ipcMain.handle(IPC.mediaManagerUpdateAsset, (_event, input: unknown) => mediaManagerService.updateAsset((input ?? {}) as Parameters<typeof mediaManagerService.updateAsset>[0]));
  ipcMain.handle(IPC.mediaManagerReadDataUrl, (_event, assetId: unknown, thumb: unknown) => mediaManagerService.readDataUrl(String(assetId ?? ''), Boolean(thumb)));
  ipcMain.handle(IPC.mediaManagerImport, (_event, paths: unknown) => mediaManagerService.importFiles(Array.isArray(paths) ? paths.map((item) => String(item)) : []));
  ipcMain.handle(IPC.mediaManagerRunAction, (_event, input: unknown) => mediaManagerService.runAction((input ?? {}) as Parameters<typeof mediaManagerService.runAction>[0]));
  ipcMain.handle(IPC.mediaManagerRebuild, () => mediaManagerService.rebuild());
  ipcMain.handle(IPC.notebookLmCapabilities, () => notebookLmService.capabilities());
  ipcMain.handle(IPC.notebookLmListPresets, () => notebookLmService.listPresets());
  ipcMain.handle(IPC.notebookLmCompilePrompt, (_event, input: unknown) => notebookLmService.compilePrompt((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.notebookLmPreparePackage, (_event, input: unknown) => notebookLmService.preparePackage({ ...(input as object), requestingHuman: true } as Parameters<typeof notebookLmService.preparePackage>[0]));
  ipcMain.handle(IPC.notebookLmListPackages, (_event, input: unknown) => notebookLmService.listPackages(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.notebookLmGetPackage, (_event, packageId: unknown) => notebookLmService.getPackage(String(packageId ?? '')));
  ipcMain.handle(IPC.notebookLmPrepareHandoff, (_event, input: unknown) => {
    const row = (input ?? {}) as { packageId?: string; openBrowser?: boolean };
    return notebookLmService.prepareHandoff(String(row.packageId ?? ''), { openBrowser: row.openBrowser !== false });
  });
  ipcMain.handle(IPC.notebookLmImportOutput, (_event, input: unknown) => notebookLmService.importOutput((input ?? {}) as Parameters<typeof notebookLmService.importOutput>[0]));
  ipcMain.handle(IPC.notebookLmSetEnterprise, (_event, enabled: unknown) => notebookLmService.setEnterpriseConfigured(Boolean(enabled)));
  ipcMain.handle(IPC.mediaProductionCapabilities, () => mediaProductionService.capabilities());
  ipcMain.handle(IPC.mediaProductionPrepareProject, (_event, input: unknown) => mediaProductionService.prepareProject((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.mediaProductionPreparePublication, (_event, input: unknown) => mediaProductionService.preparePublication((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.mediaProductionAnalysePublication, (_event, packageId: unknown) => mediaProductionService.analysePublication(String(packageId ?? '')));
  ipcMain.handle(IPC.mediaProductionListPackages, (_event, input: unknown) => mediaProductionService.listPackages(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.mediaProductionGetPackage, (_event, packageId: unknown) => mediaProductionService.getPackage(String(packageId ?? '')));
  ipcMain.handle(IPC.mediaProductionListDocuments, (_event, input: unknown) => mediaProductionService.listDocuments(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.mediaProductionGetDocument, (_event, documentId: unknown) => mediaProductionService.getDocument(String(documentId ?? '')));
  ipcMain.handle(IPC.videoStudioCapabilities, () => videoStudioService.capabilities());
  ipcMain.handle(IPC.videoStudioListProjects, (_event, input: unknown) => videoStudioService.listProjects(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.videoStudioGetProject, (_event, documentId: unknown) => videoStudioService.getProject(String(documentId ?? '')));
  ipcMain.handle(IPC.videoStudioCreateProject, (_event, input: unknown) => videoStudioService.createProject((input ?? {}) as Parameters<typeof videoStudioService.createProject>[0]));
  ipcMain.handle(IPC.videoStudioApplyCommand, (_event, documentId: unknown, command: unknown) => videoStudioService.applyCommand(String(documentId ?? ''), command as Parameters<typeof videoStudioService.applyCommand>[1]));
  ipcMain.handle(IPC.videoStudioUndo, (_event, documentId: unknown) => videoStudioService.undo(String(documentId ?? '')));
  ipcMain.handle(IPC.videoStudioRedo, (_event, documentId: unknown) => videoStudioService.redo(String(documentId ?? '')));
  ipcMain.handle(IPC.videoStudioRender, (_event, documentId: unknown) => videoStudioService.render(String(documentId ?? '')));
  ipcMain.handle(IPC.meetingRoomCapabilities, () => meetingRoomService.capabilities());
  ipcMain.handle(IPC.meetingRoomList, (_event, input: unknown) => meetingRoomService.listMeetings(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.meetingRoomGet, (_event, meetingId: unknown) => meetingRoomService.getMeeting(String(meetingId ?? '')));
  ipcMain.handle(IPC.meetingRoomCandidates, () => meetingRoomService.listParticipantCandidates());
  ipcMain.handle(IPC.meetingRoomCreate, (_event, input: unknown) => meetingRoomService.createMeeting((input ?? {}) as Parameters<typeof meetingRoomService.createMeeting>[0]));
  ipcMain.handle(IPC.meetingRoomUpdateAgenda, (_event, meetingId: unknown, agenda: unknown) => meetingRoomService.updateAgenda(String(meetingId ?? ''), (agenda ?? []) as Array<{ title: string; notes?: string }>));
  ipcMain.handle(IPC.meetingRoomWriteMessage, (_event, input: unknown) => meetingRoomService.writeMessage((input ?? {}) as Parameters<typeof meetingRoomService.writeMessage>[0]));
  ipcMain.handle(IPC.meetingRoomAdvance, (_event, input: unknown) => meetingRoomService.advance((input ?? {}) as Parameters<typeof meetingRoomService.advance>[0]));
  ipcMain.handle(IPC.meetingRoomProposeDecision, (_event, input: unknown) => meetingRoomService.proposeDecision((input ?? {}) as Parameters<typeof meetingRoomService.proposeDecision>[0]));
  ipcMain.handle(IPC.meetingRoomProposeAction, (_event, input: unknown) => meetingRoomService.proposeActionItem((input ?? {}) as Parameters<typeof meetingRoomService.proposeActionItem>[0]));
  ipcMain.handle(IPC.meetingRoomConvertActions, (_event, input: unknown) => meetingRoomService.convertActionItems((input ?? {}) as Parameters<typeof meetingRoomService.convertActionItems>[0]));
  ipcMain.handle(IPC.meetingRoomSubmitSummary, (_event, input: unknown) => meetingRoomService.submitSummary((input ?? {}) as Parameters<typeof meetingRoomService.submitSummary>[0]));
  ipcMain.handle(IPC.meetingRoomSetStatus, (_event, meetingId: unknown, status: unknown) => meetingRoomService.setStatus(String(meetingId ?? ''), String(status ?? '') as Parameters<typeof meetingRoomService.setStatus>[1]));
  ipcMain.handle(IPC.applicationStudioCapabilities, () => applicationStudioService.capabilities());
  ipcMain.handle(IPC.applicationStudioList, (_event, input: unknown) => applicationStudioService.listProjects(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.applicationStudioGet, (_event, projectId: unknown) => applicationStudioService.getProject(String(projectId ?? '')));
  ipcMain.handle(IPC.applicationStudioCreate, (_event, input: unknown) => applicationStudioService.createProject((input ?? {}) as Parameters<typeof applicationStudioService.createProject>[0]));
  ipcMain.handle(IPC.applicationStudioUpdateSpec, (_event, input: unknown) => applicationStudioService.updateSpec((input ?? {}) as Parameters<typeof applicationStudioService.updateSpec>[0]));
  ipcMain.handle(IPC.applicationStudioStartPreview, (_event, projectId: unknown) => applicationStudioService.startPreview(String(projectId ?? '')));
  ipcMain.handle(IPC.applicationStudioStopPreview, (_event, projectId: unknown) => applicationStudioService.stopPreview(String(projectId ?? '')));
  ipcMain.handle(IPC.applicationStudioPrepareDeliverable, (_event, projectId: unknown) => applicationStudioService.prepareDeliverable(String(projectId ?? '')));
  ipcMain.handle(IPC.scenarioLabCapabilities, () => scenarioLaboratoryService.capabilities());
  ipcMain.handle(IPC.scenarioLabListModels, () => scenarioLaboratoryService.listModels());
  ipcMain.handle(IPC.scenarioLabList, (_event, input: unknown) => scenarioLaboratoryService.listProjects(Number((input as { limit?: number } | undefined)?.limit) || 40));
  ipcMain.handle(IPC.scenarioLabGet, (_event, projectId: unknown) => scenarioLaboratoryService.getProject(String(projectId ?? '')));
  ipcMain.handle(IPC.scenarioLabCreate, (_event, input: unknown) => scenarioLaboratoryService.createProject((input ?? {}) as Parameters<typeof scenarioLaboratoryService.createProject>[0]));
  ipcMain.handle(IPC.scenarioLabAddVariant, (_event, input: unknown) => scenarioLaboratoryService.addVariant((input ?? {}) as Parameters<typeof scenarioLaboratoryService.addVariant>[0]));
  ipcMain.handle(IPC.scenarioLabUpdateAssumptions, (_event, input: unknown) => scenarioLaboratoryService.updateAssumptions((input ?? {}) as Parameters<typeof scenarioLaboratoryService.updateAssumptions>[0]));
  ipcMain.handle(IPC.scenarioLabRun, (_event, input: unknown) => scenarioLaboratoryService.run((input ?? {}) as Parameters<typeof scenarioLaboratoryService.run>[0]));
  ipcMain.handle(IPC.scenarioLabSweep, (_event, input: unknown) => scenarioLaboratoryService.sweep((input ?? {}) as Parameters<typeof scenarioLaboratoryService.sweep>[0]));
  ipcMain.handle(IPC.scenarioLabMonteCarlo, (_event, input: unknown) => scenarioLaboratoryService.monteCarlo((input ?? {}) as Parameters<typeof scenarioLaboratoryService.monteCarlo>[0]));
  ipcMain.handle(IPC.scenarioLabSensitivity, (_event, input: unknown) => scenarioLaboratoryService.sensitivity((input ?? {}) as Parameters<typeof scenarioLaboratoryService.sensitivity>[0]));
  ipcMain.handle(IPC.scenarioLabCompare, (_event, projectId: unknown) => scenarioLaboratoryService.compare(String(projectId ?? '')));
  ipcMain.handle(IPC.scenarioLabDecisionReport, (_event, projectId: unknown) => scenarioLaboratoryService.prepareDecisionReport(String(projectId ?? '')));
  ipcMain.handle(IPC.externalPortalCapabilities, () => externalCollaborationService.capabilities());
  ipcMain.handle(IPC.externalPortalList, () => externalCollaborationService.list());
  ipcMain.handle(IPC.externalPortalCreatePackage, (_event, input: unknown) => externalCollaborationService.createPackage((input ?? {}) as Parameters<typeof externalCollaborationService.createPackage>[0]));
  ipcMain.handle(IPC.externalPortalCreateInvitation, (_event, input: unknown) => externalCollaborationService.createInvitation((input ?? {}) as Parameters<typeof externalCollaborationService.createInvitation>[0]));
  ipcMain.handle(IPC.externalPortalRevoke, (_event, invitationId: unknown) => externalCollaborationService.revoke(String(invitationId ?? '')));
  ipcMain.handle(IPC.externalPortalOpenSession, (_event, token: unknown) => externalCollaborationService.openSession(String(token ?? '')));
  ipcMain.handle(IPC.externalPortalView, (_event, invitationId: unknown) => externalCollaborationService.portalView(String(invitationId ?? '')));
  ipcMain.handle(IPC.externalPortalComment, (_event, input: unknown) => externalCollaborationService.comment((input ?? {}) as Parameters<typeof externalCollaborationService.comment>[0]));
  ipcMain.handle(IPC.externalPortalFeedback, (_event, input: unknown) => externalCollaborationService.feedback((input ?? {}) as Parameters<typeof externalCollaborationService.feedback>[0]));
  ipcMain.handle(IPC.externalPortalAuthorize, (_event, input: unknown) => externalCollaborationService.authorize((input ?? {}) as Parameters<typeof externalCollaborationService.authorize>[0]));
  ipcMain.handle(IPC.externalPortalHandoff, (_event, packageId: unknown) => externalCollaborationService.handoff(String(packageId ?? '')));
  ipcMain.handle(IPC.memoryExplorerCapabilities, () => memoryExplorerService.capabilities());
  ipcMain.handle(IPC.memoryExplorerQuery, (_event, input: unknown) => memoryExplorerService.query((input ?? {}) as Parameters<typeof memoryExplorerService.query>[0]));
  ipcMain.handle(IPC.memoryExplorerInspect, (_event, nodeId: unknown) => memoryExplorerService.inspect(String(nodeId ?? '')));
  ipcMain.handle(IPC.memoryExplorerExpand, (_event, input: unknown) => memoryExplorerService.expand((input ?? {}) as Parameters<typeof memoryExplorerService.expand>[0]));
  ipcMain.handle(IPC.memoryExplorerImpact, (_event, focusNodeId: unknown) => memoryExplorerService.impact(String(focusNodeId ?? '')));
  ipcMain.handle(IPC.memoryExplorerContradictions, () => memoryExplorerService.contradictions());
  ipcMain.handle(IPC.memoryExplorerArchaeology, (_event, decisionId: unknown) => memoryExplorerService.archaeology(String(decisionId ?? '')));
  ipcMain.handle(IPC.memoryExplorerListViews, () => memoryExplorerService.listViews());
  ipcMain.handle(IPC.memoryExplorerSaveView, (_event, input: unknown) => memoryExplorerService.saveView((input ?? {}) as Parameters<typeof memoryExplorerService.saveView>[0]));
  ipcMain.handle(IPC.memoryExplorerDeleteView, (_event, viewId: unknown) => memoryExplorerService.deleteView(String(viewId ?? '')));
  ipcMain.handle(IPC.memoryExplorerRecordDecision, (_event, input: unknown) => memoryExplorerService.recordDecision((input ?? {}) as Parameters<typeof memoryExplorerService.recordDecision>[0]));
  ipcMain.handle(IPC.executiveCommandCapabilities, () => executiveCommandService.capabilities());
  ipcMain.handle(IPC.executiveCommandHome, () => executiveCommandService.home());
  ipcMain.handle(IPC.executiveCommandPrepareBriefing, (_event, input: unknown) => executiveCommandService.prepareBriefing((input ?? {}) as Parameters<typeof executiveCommandService.prepareBriefing>[0]));
  ipcMain.handle(IPC.executiveCommandListBriefings, () => executiveCommandService.listBriefings());
  ipcMain.handle(IPC.executiveCommandGetBriefing, (_event, briefingId: unknown) => executiveCommandService.getBriefing(String(briefingId ?? '')));
  ipcMain.handle(IPC.executiveCommandAck, (_event, input: unknown) => executiveCommandService.ack((input ?? {}) as Parameters<typeof executiveCommandService.ack>[0]));
  ipcMain.handle(IPC.executiveCommandSavePrefs, (_event, input: unknown) => executiveCommandService.savePrefs((input ?? {}) as Parameters<typeof executiveCommandService.savePrefs>[0]));
  ipcMain.handle(IPC.executiveCommandSearchFocus, (_event, query: unknown) => executiveCommandService.searchFocus(String(query ?? '')));
  ipcMain.handle(IPC.emailIntelligenceCapabilities, () => emailIntelligenceService.capabilities());
  ipcMain.handle(IPC.emailIntelligenceList, () => emailIntelligenceService.list());
  ipcMain.handle(IPC.emailIntelligenceGet, (_event, messageId: unknown) => emailIntelligenceService.get(String(messageId ?? '')));
  ipcMain.handle(IPC.emailIntelligenceGetThread, (_event, threadId: unknown) => emailIntelligenceService.getThread(String(threadId ?? '')));
  ipcMain.handle(IPC.emailIntelligenceSaveAccount, (_event, input: unknown) => emailIntelligenceService.saveAccount((input ?? {}) as Parameters<typeof emailIntelligenceService.saveAccount>[0]));
  ipcMain.handle(IPC.emailIntelligenceTestAccount, (_event, accountId: unknown) => emailIntelligenceService.testAccount(String(accountId ?? '')));
  ipcMain.handle(IPC.emailIntelligencePauseAccount, (_event, input: unknown) => {
    const row = (input ?? {}) as { accountId?: unknown; paused?: unknown };
    return emailIntelligenceService.pauseAccount(String(row.accountId ?? ''), Boolean(row.paused));
  });
  ipcMain.handle(IPC.emailIntelligenceRemoveAccount, (_event, accountId: unknown) => emailIntelligenceService.removeAccount(String(accountId ?? '')));
  ipcMain.handle(IPC.emailIntelligenceSyncMailbox, (_event, input: unknown) => emailIntelligenceService.syncMailbox((input ?? {}) as Parameters<typeof emailIntelligenceService.syncMailbox>[0]));
  ipcMain.handle(IPC.emailIntelligencePrepareReply, (_event, input: unknown) => emailIntelligenceService.prepareReply((input ?? {}) as Parameters<typeof emailIntelligenceService.prepareReply>[0]));
  ipcMain.handle(IPC.emailIntelligencePrepareCompose, (_event, input: unknown) => emailIntelligenceService.prepareCompose((input ?? {}) as Parameters<typeof emailIntelligenceService.prepareCompose>[0]));
  ipcMain.handle(IPC.emailIntelligenceSendApprovedDraft, (_event, input: unknown) => {
    const row = (input ?? {}) as { draftId?: unknown; hitlActionId?: unknown; approveFirst?: unknown; followUpDays?: unknown };
    return emailIntelligenceService.sendApprovedDraft({
      draftId: typeof row.draftId === 'string' ? row.draftId : undefined,
      hitlActionId: typeof row.hitlActionId === 'string' ? row.hitlActionId : undefined,
      approveFirst: Boolean(row.approveFirst),
      followUpDays: typeof row.followUpDays === 'number' ? row.followUpDays : undefined,
      origin: 'human',
    });
  });
  ipcMain.handle(IPC.emailIntelligenceClassify, (_event, messageId: unknown) => emailIntelligenceService.classify(String(messageId ?? '')));
  ipcMain.handle(IPC.emailIntelligenceMailboxAction, (_event, input: unknown) => emailIntelligenceService.mailboxAction((input ?? {}) as Parameters<typeof emailIntelligenceService.mailboxAction>[0]));
  ipcMain.handle(IPC.emailIntelligenceProposeFollow, (_event, input: unknown) => emailIntelligenceService.proposeFollow((input ?? {}) as Parameters<typeof emailIntelligenceService.proposeFollow>[0]));
  ipcMain.handle(IPC.emailIntelligenceProposeEngagement, (_event, input: unknown) => emailIntelligenceService.proposeEngagement((input ?? {}) as Parameters<typeof emailIntelligenceService.proposeEngagement>[0]));
  ipcMain.handle(IPC.emailIntelligenceRadar, () => emailIntelligenceService.radar());
  ipcMain.handle(IPC.emailIntelligenceSearch, (_event, query: unknown) => emailIntelligenceService.search(String(query ?? '')));
  ipcMain.handle(IPC.businessOperationsCapabilities, () => businessOperationsService.capabilities());
  ipcMain.handle(IPC.businessOperationsList, () => businessOperationsService.list());
  ipcMain.handle(IPC.businessOperationsGetParty, (_event, partyId: unknown) => businessOperationsService.getParty(String(partyId ?? '')));
  ipcMain.handle(IPC.businessOperationsListLeads, (_event, filter: unknown) => businessOperationsService.listLeads((filter ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsGetLead, (_event, leadId: unknown) => businessOperationsService.getLead(String(leadId ?? '')));
  ipcMain.handle(IPC.businessOperationsPrepareLeadCreate, (_event, input: unknown) => businessOperationsService.prepareLeadCreate((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsPrepareLeadStateUpdate, (_event, input: unknown) => businessOperationsService.prepareLeadStateUpdate((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsRegisterLeadStage, (_event, input: unknown) => businessOperationsService.registerLeadStage((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsPrepareParty, (_event, input: unknown) => businessOperationsService.prepareParty((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsPrepareInteraction, (_event, input: unknown) => businessOperationsService.prepareInteraction((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsListDeadlines, () => businessOperationsService.listDeadlines());
  ipcMain.handle(IPC.businessOperationsPrepareDeadline, (_event, input: unknown) => businessOperationsService.prepareDeadline((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsPrepareOpportunity, (_event, input: unknown) => businessOperationsService.prepareOpportunity((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsIngestEmail, () => businessOperationsService.ingestEmail());
  ipcMain.handle(IPC.businessOperationsListPublications, () => businessOperationsService.listPublications());
  ipcMain.handle(IPC.businessOperationsPreparePublication, (_event, input: unknown) => businessOperationsService.preparePublication((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsPreparePublicationStage, (_event, input: unknown) => businessOperationsService.preparePublicationStage((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsListWebsites, () => businessOperationsService.listWebsites());
  ipcMain.handle(IPC.businessOperationsPrepareWebsite, (_event, input: unknown) => businessOperationsService.prepareWebsite((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsPrepareWebsiteHealth, (_event, propertyId: unknown) => businessOperationsService.prepareWebsiteHealth(typeof propertyId === 'string' ? propertyId : undefined));
  ipcMain.handle(IPC.businessOperationsPrepareWebsiteHandoff, (_event, input: unknown) => businessOperationsService.prepareWebsiteHandoff((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.businessOperationsSearch, (_event, query: unknown) => businessOperationsService.search(String(query ?? '')));
  ipcMain.handle(IPC.advancedOperationsCapabilities, () => advancedOperationsService.capabilities());
  ipcMain.handle(IPC.advancedOperationsList, () => advancedOperationsService.list());
  ipcMain.handle(IPC.advancedOperationsListProjects, () => advancedOperationsService.listProjects());
  ipcMain.handle(IPC.advancedOperationsGetManuscript, (_event, manuscriptId: unknown) => advancedOperationsService.getManuscript(String(manuscriptId ?? '')));
  ipcMain.handle(IPC.advancedOperationsPrepareProject, (_event, input: unknown) => advancedOperationsService.prepareProject((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.advancedOperationsPrepareManuscript, (_event, input: unknown) => advancedOperationsService.prepareManuscript((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.advancedOperationsPrepareScan, (_event, manuscriptId: unknown) => advancedOperationsService.prepareScan(String(manuscriptId ?? '')));
  ipcMain.handle(IPC.advancedOperationsPrepareRevision, (_event, input: unknown) => advancedOperationsService.prepareRevision((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.advancedOperationsSearch, (_event, query: unknown) => advancedOperationsService.search(String(query ?? '')));
  ipcMain.handle(IPC.capabilityDiscoveryCapabilities, () => capabilityDiscoveryService.capabilities());
  ipcMain.handle(IPC.capabilityDiscoveryList, () => capabilityDiscoveryService.list());
  ipcMain.handle(IPC.capabilityDiscoveryGet, (_event, capabilityId: unknown) => capabilityDiscoveryService.get(String(capabilityId ?? '')));
  ipcMain.handle(IPC.capabilityDiscoverySearch, (_event, objective: unknown) => capabilityDiscoveryService.search(String(objective ?? '')));
  ipcMain.handle(IPC.capabilityDiscoveryAnalyseReadiness, (_event, capabilityId: unknown) => capabilityDiscoveryService.analyseReadiness(String(capabilityId ?? '')));
  ipcMain.handle(IPC.capabilityDiscoveryListAffordances, (_event, eventText: unknown) => capabilityDiscoveryService.listAffordances(String(eventText ?? '')));
  ipcMain.handle(IPC.capabilityDiscoveryPrepareComposition, (_event, objective: unknown) => capabilityDiscoveryService.prepareComposition(String(objective ?? '')));
  ipcMain.handle(IPC.capabilityDiscoveryPrepareGap, (_event, objective: unknown) => capabilityDiscoveryService.prepareGap(String(objective ?? '')));

  ipcMain.handle(IPC.knowledgeFoundationsListPackages, () => knowledgeFoundationsService.listPackages());
  ipcMain.handle(IPC.knowledgeFoundationsGetManifest, (_event, slugOrId: unknown) => knowledgeFoundationsService.getManifest(String(slugOrId ?? '')));
  ipcMain.handle(IPC.knowledgeFoundationsPreviewInstall, (_event, input: unknown) => knowledgeFoundationsService.previewInstall((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsInstallPackage, (_event, input: unknown) => knowledgeFoundationsService.installPackage((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsInstallDefaults, () => knowledgeFoundationsService.installDefaults());
  ipcMain.handle(IPC.knowledgeFoundationsSetPackageEnabled, (_event, input: unknown) => knowledgeFoundationsService.setPackageEnabled((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsUninstallPackage, (_event, input: unknown) => knowledgeFoundationsService.uninstallPackage((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsValidateAll, () => knowledgeFoundationsService.validateAll());
  ipcMain.handle(IPC.knowledgeFoundationsExportPackage, (_event, input: unknown) => knowledgeFoundationsService.exportPackage((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsImportPackage, (_event, input: unknown) => knowledgeFoundationsService.importPackage((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsSearchEntries, (_event, filter: unknown) => knowledgeFoundationsService.searchEntries((filter ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsGetEntry, (_event, id: unknown) => knowledgeFoundationsService.getEntry(String(id ?? '')));
  ipcMain.handle(IPC.knowledgeFoundationsRetrieveForTask, (_event, input: unknown) => knowledgeFoundationsService.retrieveForTask((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsPlanCompliance, (_event, input: unknown) => knowledgeFoundationsService.planCompliance((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsRecommendPatterns, (_event, input: unknown) => knowledgeFoundationsService.recommendPatterns((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsCheckDecisions, (_event, input: unknown) => knowledgeFoundationsService.checkDecisions((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsAnalyzeMaintenance, (_event, input: unknown) => knowledgeFoundationsService.analyzeMaintenance((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsProposeSeedSync, (_event, input: unknown) => knowledgeFoundationsService.proposeSeedSync((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsInterrogateIdea, (_event, input: unknown) => knowledgeFoundationsService.interrogateIdea((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsEvaluateSpec, (_event, input: unknown) => knowledgeFoundationsService.evaluateSpecification((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsDecomposeTickets, (_event, input: unknown) => knowledgeFoundationsService.decomposeTickets((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsSubmitSdlc, (_event, input: unknown) => knowledgeFoundationsService.submitSdlcToWorkEngine((input ?? {}) as never));
  ipcMain.handle(IPC.knowledgeFoundationsRunBenchmark, () => knowledgeFoundationsService.runBenchmark());
  ipcMain.handle(IPC.principalContextPickZip, () => principalContextService.pickZipFile());
  ipcMain.handle(IPC.principalContextPreviewZip, (_event, input: unknown) => principalContextService.previewZipImport((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextImportZip, (_event, input: unknown) => principalContextService.importZip((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextStatus, () => principalContextService.getStatus());
  ipcMain.handle(IPC.principalContextSearchNotes, (_event, input: unknown) => principalContextService.searchNotes((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextReadNote, (_event, input: unknown) => principalContextService.readNote((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextSaveNote, (_event, input: unknown) => principalContextService.saveNoteEdit((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextDeleteNote, (_event, input: unknown) => principalContextService.deleteNote((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextPreviewContext, (_event, input: unknown) => principalContextService.previewContext((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextReviewQueue, (_event, input: unknown) => principalContextService.getReviewQueue((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextRecordReview, (_event, input: unknown) => principalContextService.recordReviewDecision((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextProposeUpdate, (_event, input: unknown) => principalContextService.proposeUpdate((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextDecideProposal, (_event, input: unknown) => principalContextService.decideProposal((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextGrantAccess, (_event, input: unknown) => principalContextService.grantAccess((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextRevokeAccess, (_event, input: unknown) => principalContextService.revokeAccess((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextRestrictNote, (_event, input: unknown) => principalContextService.restrictNote((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextClearAuditLog, () => principalContextService.clearAuditLog());
  ipcMain.handle(IPC.principalContextExportVault, (_event, input: unknown) => principalContextService.exportVault((input ?? {}) as never));
  ipcMain.handle(IPC.principalContextRunBenchmark, (_event, input: unknown) => principalContextService.runBenchmark((input ?? {}) as never));
  ipcMain.handle(IPC.pasdSupportStatus, () => pasdSupportService.status());
  ipcMain.handle(IPC.pasdSupportSync, (_event, input: unknown) => pasdSupportService.sync((input ?? {}) as { force?: boolean }));
  ipcMain.handle(IPC.pasdSupportAsk, (_event, input: unknown) => pasdSupportService.ask((input ?? {}) as Parameters<typeof pasdSupportService.ask>[0]));
  ipcMain.handle(IPC.pasdSupportSearchOffline, (_event, query: unknown) => pasdSupportService.searchOffline(String(query ?? '')));
  ipcMain.handle(IPC.pasdSupportConsult, (_event, input: unknown) => pasdSupportService.consult((input ?? {}) as Parameters<typeof pasdSupportService.consult>[0]));
  ipcMain.handle(IPC.pasdSupportUiContext, (_event, input: unknown) => pasdSupportService.uiContext((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.pasdSupportResolveGuidance, (_event, input: unknown) => pasdSupportService.resolveGuidance((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.pasdSupportLiveSession, () => pasdSupportService.liveSession());
  ipcMain.handle(IPC.pasdSupportLiveStart, (_event, input: unknown) => pasdSupportService.startLive((input ?? {}) as { providerId?: string; appVersion?: string }));
  ipcMain.handle(IPC.pasdSupportLiveAction, (_event, input: unknown) => pasdSupportService.liveAction((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.pasdSupportRealtimeOffer, () => pasdSupportService.createRealtimeOffer());
  ipcMain.handle(IPC.pasdSupportCaptureWindow, () => pasdSupportService.captureWindow(getWindow));
  ipcMain.handle(IPC.pasdSupportPrivileges, () => pasdSupportService.privileges());
  ipcMain.handle(IPC.pasdSupportReportIssue, (_event, input: unknown) => {
    const snap = workforceService.snapshot();
    const roster = snap.ok
      ? (snap.desk as { employees?: Array<{ id: string; name?: string; title?: string; status: string; actorKind: string; positionId?: string }>; positions?: Array<{ id: string; title?: string; templateKey?: string }> }).employees?.map((employee) => {
        const positions = (snap.desk as { positions?: Array<{ id: string; title?: string; templateKey?: string }> }).positions ?? [];
        const position = positions.find((item) => item.id === employee.positionId);
        return {
          id: employee.id,
          ...(employee.name ? { name: employee.name } : {}),
          title: employee.title || position?.title || employee.id,
          ...(position?.templateKey ? { templateKey: position.templateKey } : {}),
          status: employee.status,
          actorKind: employee.actorKind,
        };
      }) ?? []
      : [];
    return pasdSupportService.reportIssue((input ?? {}) as Record<string, unknown>, roster);
  });
  ipcMain.handle(IPC.pasdSupportEscalate, (_event, input: unknown) => {
    const snap = workforceService.snapshot();
    const roster = snap.ok
      ? (snap.desk as { employees?: Array<{ id: string; name?: string; title?: string; status: string; actorKind: string; positionId?: string }>; positions?: Array<{ id: string; title?: string; templateKey?: string }> }).employees?.map((employee) => {
        const positions = (snap.desk as { positions?: Array<{ id: string; title?: string; templateKey?: string }> }).positions ?? [];
        const position = positions.find((item) => item.id === employee.positionId);
        return {
          id: employee.id,
          ...(employee.name ? { name: employee.name } : {}),
          title: employee.title || position?.title || employee.id,
          ...(position?.templateKey ? { templateKey: position.templateKey } : {}),
          status: employee.status,
          actorKind: employee.actorKind,
        };
      }) ?? []
      : [];
    return pasdSupportService.escalate((input ?? {}) as Record<string, unknown>, roster);
  });
  ipcMain.handle(IPC.pasdSupportListEscalations, () => pasdSupportService.listEscalations());
  ipcMain.handle(IPC.jarvisStatus, () => jarvisService.status());
  ipcMain.handle(IPC.jarvisListModels, () => jarvisService.listModels());
  ipcMain.handle(IPC.jarvisSetModel, (_event, input: unknown) =>
    jarvisService.setModel((input ?? {}) as Parameters<typeof jarvisService.setModel>[0]));
  ipcMain.handle(IPC.jarvisListThreads, (_event, input: unknown) =>
    jarvisService.listThreads((input ?? {}) as Parameters<typeof jarvisService.listThreads>[0]));
  ipcMain.handle(IPC.jarvisGetThread, (_event, threadId: unknown) =>
    jarvisService.getThread(String(threadId ?? '')));
  ipcMain.handle(IPC.jarvisEnsureThread, (_event, input: unknown) =>
    jarvisService.ensureThread((input ?? {}) as Parameters<typeof jarvisService.ensureThread>[0]));
  ipcMain.handle(IPC.jarvisCreateThread, (_event, input: unknown) =>
    jarvisService.createThread((input ?? {}) as Parameters<typeof jarvisService.createThread>[0]));
  ipcMain.handle(IPC.jarvisRenameThread, (_event, input: unknown) =>
    jarvisService.renameThread((input ?? {}) as Parameters<typeof jarvisService.renameThread>[0]));
  ipcMain.handle(IPC.jarvisDeleteThread, (_event, threadId: unknown) =>
    jarvisService.deleteThread(String(threadId ?? '')));
  ipcMain.handle(IPC.jarvisSend, (_event, input: unknown) =>
    jarvisService.send((input ?? {}) as Parameters<typeof jarvisService.send>[0]));
  ipcMain.handle(IPC.jarvisCancel, () => jarvisService.cancel());
  ipcMain.handle(IPC.jarvisVoiceConnect, (_event, input: unknown) =>
    jarvisService.voiceConnect((input ?? {}) as Parameters<typeof jarvisService.voiceConnect>[0]));
  ipcMain.handle(IPC.jarvisVoiceRunTool, (_event, input: unknown) =>
    jarvisService.voiceRunTool((input ?? {}) as Parameters<typeof jarvisService.voiceRunTool>[0]));
  ipcMain.handle(IPC.jarvisCaptureScreen, (_event, input: unknown) => {
    const opts = input && typeof input === 'object' ? (input as {
      saveToScreenshots?: unknown;
      copyToClipboard?: unknown;
      screenLabel?: unknown;
    }) : undefined;
    return jarvisService.captureScreen(
      opts
        ? {
            saveToScreenshots: opts.saveToScreenshots === true,
            copyToClipboard: opts.copyToClipboard === true,
            screenLabel: typeof opts.screenLabel === 'string' ? opts.screenLabel : undefined,
          }
        : undefined,
    );
  });
  ipcMain.handle(IPC.jarvisVoiceAppend, (_event, input: unknown) =>
    jarvisService.voiceAppend((input ?? {}) as { threadId: string; role: 'user' | 'assistant'; text: string }));
  ipcMain.handle(IPC.jarvisVoicePreview, (_event, input: unknown) =>
    jarvisService.voicePreview((input ?? undefined) as { voice?: string; speed?: number } | undefined));
  ipcMain.handle(IPC.jarvisVoiceTranscribe, (_event, input: unknown) =>
    jarvisService.voiceTranscribe((input ?? {}) as { audioBase64: string; mimeType?: string; language?: string }));
  ipcMain.handle(IPC.jarvisVoiceSynthesize, (_event, input: unknown) =>
    jarvisService.voiceSynthesize((input ?? {}) as { text: string; voice?: string; speed?: number }));
  ipcMain.handle(IPC.jarvisCapsLockWatch, (_event, input: unknown) => {
    const row = (input && typeof input === 'object' ? input : {}) as {
      enabled?: unknown;
      gateMode?: 'hold_or_toggle' | 'hold_only' | 'toggle_only';
    };
    const enabled = Boolean(row.enabled);
    return setCapsLockHoldWatch(enabled, row.gateMode);
  });
  ipcMain.handle(IPC.jarvisListPersonas, () => jarvisService.listPersonas());
  ipcMain.handle(IPC.jarvisSetActivePersona, (_event, personaId: unknown) =>
    jarvisService.setActivePersona(String(personaId ?? '')));
  ipcMain.handle(IPC.jarvisCreatePersona, (_event, input: unknown) =>
    jarvisService.createPersona((input ?? {}) as Parameters<typeof jarvisService.createPersona>[0]));
  ipcMain.handle(IPC.jarvisDuplicatePersona, (_event, personaId: unknown) =>
    jarvisService.duplicatePersona(String(personaId ?? '')));
  ipcMain.handle(IPC.jarvisUpdatePersona, (_event, input: unknown) =>
    jarvisService.updatePersona((input ?? {}) as Parameters<typeof jarvisService.updatePersona>[0]));
  ipcMain.handle(IPC.jarvisResetPersona, (_event, personaId: unknown) =>
    jarvisService.resetPersona(String(personaId ?? '')));
  ipcMain.handle(IPC.jarvisDeletePersona, (_event, personaId: unknown) =>
    jarvisService.deletePersona(String(personaId ?? '')));
  ipcMain.handle(IPC.workforceResourceOverview, () => resourceEconomicsService.overview());
  ipcMain.handle(IPC.workforceResourceSyncDemands, () => resourceEconomicsService.syncDemandsFromWork());
  ipcMain.handle(IPC.workforceResourcePlan, (_event, input: unknown) => resourceEconomicsService.plan((input ?? {}) as Parameters<typeof resourceEconomicsService.plan>[0]));
  ipcMain.handle(IPC.workforceResourceApplyPlan, () => resourceEconomicsService.applyLatestPlan());
  ipcMain.handle(IPC.workforceResourceRelease, (_event, input: unknown) => resourceEconomicsService.releaseDemand((input ?? {}) as Parameters<typeof resourceEconomicsService.releaseDemand>[0]));
  ipcMain.handle(IPC.workforceResourceRecordActual, (_event, input: unknown) => resourceEconomicsService.recordActual((input ?? {}) as Parameters<typeof resourceEconomicsService.recordActual>[0]));
  ipcMain.handle(IPC.workforceResourceSetStrategy, (_event, input: unknown) => {
    const strategy = String((input as { strategy?: string } | undefined)?.strategy ?? 'balanced') as Parameters<typeof resourceEconomicsService.setStrategy>[0];
    return resourceEconomicsService.setStrategy(strategy);
  });
  ipcMain.handle(IPC.workforceOpportunitiesList, () => strategicOpportunityService.list());
  ipcMain.handle(IPC.workforceOpportunitiesScan, () => strategicOpportunityService.scan());
  ipcMain.handle(IPC.workforceOpportunitiesAdvance, (_event, input: unknown) => strategicOpportunityService.advance((input ?? {}) as Parameters<typeof strategicOpportunityService.advance>[0]));
  ipcMain.handle(IPC.workforceOpportunitiesDecide, (_event, input: unknown) => strategicOpportunityService.decide((input ?? {}) as Parameters<typeof strategicOpportunityService.decide>[0]));
  ipcMain.handle(IPC.workforceOpportunitiesPromotePlanning, (_event, input: unknown) => strategicOpportunityService.promotePlanning((input ?? {}) as Parameters<typeof strategicOpportunityService.promotePlanning>[0]));
  ipcMain.handle(IPC.workforceOpportunitiesPromoteProduct, (_event, input: unknown) => strategicOpportunityService.promoteProduct((input ?? {}) as Parameters<typeof strategicOpportunityService.promoteProduct>[0]));
  ipcMain.handle(IPC.workforceOpportunitiesFixtureDemo, () => strategicOpportunityService.runFixtureDemo());
  ipcMain.handle(IPC.workforceEvolutionOverview, () => institutionalEvolutionService.overview());
  ipcMain.handle(IPC.workforceEvolutionUpsertSuccession, (_event, input: unknown) => institutionalEvolutionService.upsertSuccession((input ?? {}) as Parameters<typeof institutionalEvolutionService.upsertSuccession>[0]));
  ipcMain.handle(IPC.workforceEvolutionActivateBackup, (_event, input: unknown) => institutionalEvolutionService.activateBackup((input ?? {}) as Parameters<typeof institutionalEvolutionService.activateBackup>[0]));
  ipcMain.handle(IPC.workforceEvolutionPreviewHandoff, (_event, input: unknown) => institutionalEvolutionService.previewHandoff((input ?? {}) as Parameters<typeof institutionalEvolutionService.previewHandoff>[0]));
  ipcMain.handle(IPC.workforceEvolutionVerifyHandoff, (_event, input: unknown) => institutionalEvolutionService.verifyHandoff((input ?? {}) as Parameters<typeof institutionalEvolutionService.verifyHandoff>[0]));
  ipcMain.handle(IPC.workforceEvolutionStartHandoff, (_event, input: unknown) => institutionalEvolutionService.startHandoff((input ?? {}) as Parameters<typeof institutionalEvolutionService.startHandoff>[0]));
  ipcMain.handle(IPC.workforceEvolutionInterruptHandoff, (_event, input: unknown) => institutionalEvolutionService.interruptHandoff((input ?? {}) as Parameters<typeof institutionalEvolutionService.interruptHandoff>[0]));
  ipcMain.handle(IPC.workforceEvolutionResumeHandoff, (_event, input: unknown) => institutionalEvolutionService.resumeHandoff((input ?? {}) as Parameters<typeof institutionalEvolutionService.resumeHandoff>[0]));
  ipcMain.handle(IPC.workforceEvolutionCompleteHandoff, (_event, input: unknown) => institutionalEvolutionService.completeHandoff((input ?? {}) as Parameters<typeof institutionalEvolutionService.completeHandoff>[0]));
  ipcMain.handle(IPC.workforceEvolutionReplaceModel, (_event, input: unknown) => institutionalEvolutionService.replaceModel((input ?? {}) as Parameters<typeof institutionalEvolutionService.replaceModel>[0]));
  ipcMain.handle(IPC.workforceEvolutionScan, () => institutionalEvolutionService.scanEvolution());
  ipcMain.handle(IPC.workforceEvolutionDecide, (_event, input: unknown) => institutionalEvolutionService.decideEvolution((input ?? {}) as Parameters<typeof institutionalEvolutionService.decideEvolution>[0]));
  ipcMain.handle(IPC.workforceEvolutionApply, (_event, input: unknown) => institutionalEvolutionService.applyEvolution((input ?? {}) as Parameters<typeof institutionalEvolutionService.applyEvolution>[0]));
  ipcMain.handle(IPC.workforceHumanAttentionOverview, () => humanAttentionService.overview());
  ipcMain.handle(IPC.workforceHumanAttentionRebuild, () => humanAttentionService.rebuild());
  ipcMain.handle(IPC.workforceHumanAttentionSetPolicy, (_event, input: unknown) => humanAttentionService.setPolicy((input ?? {}) as Parameters<typeof humanAttentionService.setPolicy>[0]));
  ipcMain.handle(IPC.workforceHumanAttentionGroup, (_event, input: unknown) => humanAttentionService.groupApprovals((input ?? {}) as Parameters<typeof humanAttentionService.groupApprovals>[0]));
  ipcMain.handle(IPC.workforceHumanAttentionDecideBundle, (_event, input: unknown) => humanAttentionService.decideBundle((input ?? {}) as Parameters<typeof humanAttentionService.decideBundle>[0]));
  ipcMain.handle(IPC.workforceHumanAttentionFeedback, (_event, input: unknown) => humanAttentionService.feedback((input ?? {}) as Parameters<typeof humanAttentionService.feedback>[0]));
  ipcMain.handle(IPC.workforceCausalList, () => causalExperimentService.list());
  ipcMain.handle(IPC.workforceCausalCreate, (_event, input: unknown) => causalExperimentService.create((input ?? {}) as Parameters<typeof causalExperimentService.create>[0]));
  ipcMain.handle(IPC.workforceCausalTransition, (_event, input: unknown) => causalExperimentService.transition((input ?? {}) as Parameters<typeof causalExperimentService.transition>[0]));
  ipcMain.handle(IPC.workforceCausalRecordOutcomes, (_event, input: unknown) => causalExperimentService.recordOutcomes((input ?? {}) as Parameters<typeof causalExperimentService.recordOutcomes>[0]));
  ipcMain.handle(IPC.workforceCausalAnalyse, (_event, input: unknown) => causalExperimentService.analyse((input ?? {}) as Parameters<typeof causalExperimentService.analyse>[0]));
  ipcMain.handle(IPC.workforceCausalDecide, (_event, input: unknown) => causalExperimentService.decide((input ?? {}) as Parameters<typeof causalExperimentService.decide>[0]));
  ipcMain.handle(IPC.workforceCausalFixtureDemo, () => causalExperimentService.runFixtureDemo());
  ipcMain.handle(IPC.workforceExternalWorldOverview, () => externalWorldAwarenessService.overview());
  ipcMain.handle(IPC.workforceExternalWorldSetPolicy, (_event, input: unknown) => externalWorldAwarenessService.setPolicy((input ?? {}) as Parameters<typeof externalWorldAwarenessService.setPolicy>[0]));
  ipcMain.handle(IPC.workforceExternalWorldCancelMonitoring, () => externalWorldAwarenessService.cancelMonitoring());
  ipcMain.handle(IPC.workforceExternalWorldSuggestInterests, () => externalWorldAwarenessService.suggestInterests());
  ipcMain.handle(IPC.workforceExternalWorldAddInterest, (_event, input: unknown) => externalWorldAwarenessService.addInterest((input ?? {}) as Parameters<typeof externalWorldAwarenessService.addInterest>[0]));
  ipcMain.handle(IPC.workforceExternalWorldConfirmCostly, (_event, input: unknown) => externalWorldAwarenessService.confirmCostlyInterest((input ?? {}) as Parameters<typeof externalWorldAwarenessService.confirmCostlyInterest>[0]));
  ipcMain.handle(IPC.workforceExternalWorldToggleInterest, (_event, input: unknown) => externalWorldAwarenessService.toggleInterest((input ?? {}) as Parameters<typeof externalWorldAwarenessService.toggleInterest>[0]));
  ipcMain.handle(IPC.workforceExternalWorldUpsertSource, (_event, input: unknown) => externalWorldAwarenessService.upsertSource((input ?? {}) as Parameters<typeof externalWorldAwarenessService.upsertSource>[0]));
  ipcMain.handle(IPC.workforceExternalWorldRefreshFixtures, () => externalWorldAwarenessService.refreshFixtures());
  ipcMain.handle(IPC.workforceExternalWorldPropose, (_event, input: unknown) => externalWorldAwarenessService.propose((input ?? {}) as Parameters<typeof externalWorldAwarenessService.propose>[0]));
  ipcMain.handle(IPC.workforceExternalWorldDismiss, (_event, input: unknown) => externalWorldAwarenessService.dismiss((input ?? {}) as Parameters<typeof externalWorldAwarenessService.dismiss>[0]));
  ipcMain.handle(IPC.workforceExternalWorldExplain, (_event, input: unknown) => externalWorldAwarenessService.explainRelevance((input ?? {}) as Parameters<typeof externalWorldAwarenessService.explainRelevance>[0]));
  ipcMain.handle(IPC.hitlListPending, () => hitlService.listPending());
  ipcMain.handle(IPC.hitlDecide, (_event, input: unknown) => hitlService.decide((input ?? {}) as Parameters<typeof hitlService.decide>[0]));
  ipcMain.handle(IPC.hitlSubmit, (_event, input: unknown) => hitlService.submitOutbound((input ?? {}) as Parameters<typeof hitlService.submitOutbound>[0]));
  ipcMain.handle(IPC.computerUseList, () => ({ ok: true, sessions: computerUseService.listSessions() }));
  ipcMain.handle(IPC.computerUseGet, (_event, sessionId: unknown) => ({
    ok: true,
    session: computerUseService.getSession(String(sessionId ?? '')),
  }));
  ipcMain.handle(IPC.computerUseRequest, (_event, input: unknown) =>
    computerUseService.requestSession((input ?? {}) as Parameters<typeof computerUseService.requestSession>[0]),
  );
  ipcMain.handle(IPC.computerUseApprove, (_event, sessionId: unknown) =>
    computerUseService.approveSession(String(sessionId ?? '')),
  );
  ipcMain.handle(IPC.computerUseReject, (_event, input: unknown) => {
    const rec = (input ?? {}) as { sessionId?: string; reason?: string };
    return computerUseService.rejectSession(String(rec.sessionId ?? ''), rec.reason);
  });
  ipcMain.handle(IPC.computerUseAction, (_event, input: unknown) => {
    const rec = (input ?? {}) as {
      sessionId?: string;
      action?: Parameters<typeof computerUseService.performAction>[1];
    };
    if (!rec.sessionId || !rec.action) {
      return { ok: false, code: 'INVALID_ACTION', message: 'sessionId and action are required.', durationMs: 0 };
    }
    return computerUseService.performAction(rec.sessionId, rec.action);
  });
  ipcMain.handle(IPC.computerUseClose, async (_event, input: unknown) => {
    const rec = (input ?? {}) as { sessionId?: string; reason?: string };
    await computerUseService.closeSession(String(rec.sessionId ?? ''), rec.reason);
    return { ok: true };
  });
  ipcMain.handle(IPC.computerUseEmergencyStop, async (_event, sessionId?: unknown) => {
    const res = await computerUseService.emergencyStop(
      typeof sessionId === 'string' && sessionId.trim() ? sessionId.trim() : undefined,
    );
    return { ok: true, ...res };
  });
  ipcMain.handle(IPC.newsOverview, () => newsIntelligenceService.overview());
  ipcMain.handle(IPC.newsSetConfig, (_event, input: unknown) => newsIntelligenceService.setConfig((input ?? {}) as Parameters<typeof newsIntelligenceService.setConfig>[0]));
  ipcMain.handle(IPC.newsUpsertFeed, (_event, input: unknown) => newsIntelligenceService.upsertFeed((input ?? {}) as Parameters<typeof newsIntelligenceService.upsertFeed>[0]));
  ipcMain.handle(IPC.newsRemoveFeed, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsIntelligenceService.removeFeed(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.newsUpsertFolder, (_event, input: unknown) => newsIntelligenceService.upsertFolder((input ?? {}) as Parameters<typeof newsIntelligenceService.upsertFolder>[0]));
  ipcMain.handle(IPC.newsUpsertProfile, (_event, input: unknown) => newsIntelligenceService.upsertProfile((input ?? {}) as Parameters<typeof newsIntelligenceService.upsertProfile>[0]));
  ipcMain.handle(IPC.newsRemoveProfile, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsIntelligenceService.removeProfile(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.newsImportOpml, (_event, input: unknown) => {
    const body = (input ?? {}) as { xml?: string };
    return newsIntelligenceService.importOpml(String(body.xml ?? ''));
  });
  ipcMain.handle(IPC.newsExportOpml, () => newsIntelligenceService.exportOpml());
  ipcMain.handle(IPC.newsDiscover, (_event, input: unknown) => {
    const body = (input ?? {}) as { url?: string };
    return newsIntelligenceService.discoverFromSite(String(body.url ?? ''));
  });
  ipcMain.handle(IPC.newsRefresh, (_event, input: unknown) => {
    const body = (input ?? {}) as { feedId?: string };
    return newsIntelligenceService.refreshFeed(body.feedId);
  });
  ipcMain.handle(IPC.newsSetItemFlags, (_event, input: unknown) => newsIntelligenceService.setItemFlags((input ?? {}) as Parameters<typeof newsIntelligenceService.setItemFlags>[0]));
  ipcMain.handle(IPC.newsSearch, (_event, input: unknown) => newsIntelligenceService.search((input ?? {}) as Parameters<typeof newsIntelligenceService.search>[0]));
  ipcMain.handle(IPC.newsCreateDigest, (_event, input: unknown) => newsIntelligenceService.createDigest((input ?? {}) as Parameters<typeof newsIntelligenceService.createDigest>[0]));
  ipcMain.handle(IPC.newsFolioOverview, () => newsFolioService.overview());
  ipcMain.handle(IPC.newsFolioSaveTopic, (_event, input: unknown) => newsFolioService.saveTopic((input ?? {}) as Parameters<typeof newsFolioService.saveTopic>[0]));
  ipcMain.handle(IPC.newsFolioDeleteTopic, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsFolioService.deleteTopic(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.newsFolioReorderTopics, (_event, input: unknown) => {
    const body = (input ?? {}) as { orderedIds?: string[] };
    return newsFolioService.reorderTopics(Array.isArray(body.orderedIds) ? body.orderedIds.map(String) : []);
  });
  ipcMain.handle(IPC.newsFolioSaveSource, (_event, input: unknown) => newsFolioService.saveSource((input ?? {}) as Parameters<typeof newsFolioService.saveSource>[0]));
  ipcMain.handle(IPC.newsFolioRemoveSource, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsFolioService.removeSource(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.newsFolioTestSource, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsFolioService.testSource(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.newsFolioSetArticle, (_event, input: unknown) => newsFolioService.setArticle((input ?? {}) as Parameters<typeof newsFolioService.setArticle>[0]));
  ipcMain.handle(IPC.newsFolioMarkAllRead, (_event, input: unknown) => newsFolioService.markAllRead((input ?? {}) as Parameters<typeof newsFolioService.markAllRead>[0]));
  ipcMain.handle(IPC.newsFolioGetMarkdown, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsFolioService.getMarkdown(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.newsFolioSummarizeArticle, (_event, input: unknown) => newsFolioService.summarizeArticle((input ?? {}) as Parameters<typeof newsFolioService.summarizeArticle>[0]));
  ipcMain.handle(IPC.newsFolioRecategorize, () => newsFolioService.recategorize());
  ipcMain.handle(IPC.newsFolioRefresh, () => newsFolioService.refresh());
  ipcMain.handle(IPC.newsFolioSeedDefaults, (_event, input: unknown) => newsFolioService.seedDefaults((input ?? {}) as Parameters<typeof newsFolioService.seedDefaults>[0]));
  ipcMain.handle(IPC.newsFolioImportVault, (_event, input: unknown) => newsFolioService.importVault((input ?? {}) as Parameters<typeof newsFolioService.importVault>[0]));
  ipcMain.handle(IPC.newsFolioGenerateTopic, (_event, input: unknown) => newsFolioService.generateTopicWithAi((input ?? {}) as Parameters<typeof newsFolioService.generateTopicWithAi>[0]));
  ipcMain.handle(IPC.newsFolioCreateTopicFromAi, (_event, input: unknown) => newsFolioService.createTopicFromAi((input ?? {}) as Parameters<typeof newsFolioService.createTopicFromAi>[0]));
  ipcMain.handle(IPC.newsFolioFetchFullArticle, (_event, input: unknown) => newsFolioService.fetchFullArticle((input ?? {}) as Parameters<typeof newsFolioService.fetchFullArticle>[0]));
  ipcMain.handle(IPC.newsProposeActions, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return newsIntelligenceService.proposeActions(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.channelsOverview, () => channelIntelligenceService.overview());
  ipcMain.handle(IPC.channelsUpsert, (_event, input: unknown) => channelIntelligenceService.upsertChannel((input ?? {}) as Parameters<typeof channelIntelligenceService.upsertChannel>[0]));
  ipcMain.handle(IPC.channelsRemove, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return channelIntelligenceService.removeChannel(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.channelsRescore, (_event, input: unknown) => {
    const body = (input ?? {}) as { topicKeywords?: string[] };
    return channelIntelligenceService.rescore(body.topicKeywords);
  });
  ipcMain.handle(IPC.channelsAnalyseGaps, (_event, input: unknown) => {
    const body = (input ?? {}) as { strategicTopics?: string[] };
    return channelIntelligenceService.analyseGaps(body.strategicTopics);
  });
  ipcMain.handle(IPC.channelsUpsertOpportunity, (_event, input: unknown) => channelIntelligenceService.upsertOpportunity((input ?? {}) as Parameters<typeof channelIntelligenceService.upsertOpportunity>[0]));
  ipcMain.handle(IPC.channelsSetOpportunityStatus, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string; status?: string; note?: string };
    return channelIntelligenceService.setOpportunityStatus(
      String(body.id ?? ''),
      body.status as Parameters<typeof channelIntelligenceService.setOpportunityStatus>[1],
      body.note,
    );
  });
  ipcMain.handle(IPC.channelsLinkCampaign, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string; campaignId?: string };
    return channelIntelligenceService.linkCampaign(String(body.id ?? ''), String(body.campaignId ?? ''));
  });
  ipcMain.handle(IPC.channelsIngestNews, () => channelIntelligenceService.ingestNewsSignals());
  const rb = (input: unknown) => (input ?? {}) as Record<string, unknown>;
  ipcMain.handle(IPC.reviewBoardState, () => reviewBoardService.state());
  ipcMain.handle(IPC.reviewBoardGet, (_event, input: unknown) => reviewBoardService.get(String(rb(input).reviewId ?? '')));
  ipcMain.handle(IPC.reviewBoardExample, (_event, input: unknown) => reviewBoardService.example(String(rb(input).exampleId ?? '')));
  ipcMain.handle(IPC.reviewBoardSuggest, (_event, input: unknown) => reviewBoardService.suggestPanel(rb(input) as Parameters<typeof reviewBoardService.suggestPanel>[0]));
  ipcMain.handle(IPC.reviewBoardEstimate, (_event, input: unknown) => reviewBoardService.estimate(rb(input) as unknown as ReviewSubmitInput));
  ipcMain.handle(IPC.reviewBoardSubmit, (_event, input: unknown) => reviewBoardService.submit(rb(input) as unknown as ReviewSubmitInput));
  ipcMain.handle(IPC.reviewBoardCancel, (_event, input: unknown) => reviewBoardService.cancel(String(rb(input).reviewId ?? '')));
  ipcMain.handle(IPC.reviewBoardRerun, (_event, input: unknown) => {
    const body = rb(input);
    return reviewBoardService.rerun({ reviewId: String(body.reviewId ?? ''), hatIds: Array.isArray(body.hatIds) ? body.hatIds.map(String) : [] });
  });
  ipcMain.handle(IPC.reviewBoardCompare, (_event, input: unknown) => {
    const body = rb(input);
    return reviewBoardService.compare({ baselineReviewId: String(body.baselineReviewId ?? ''), revisedReviewId: String(body.revisedReviewId ?? '') });
  });
  ipcMain.handle(IPC.reviewBoardSaveHat, (_event, input: unknown) => reviewBoardService.saveHat(rb(input) as Parameters<typeof reviewBoardService.saveHat>[0]));
  ipcMain.handle(IPC.reviewBoardCreateHat, (_event, input: unknown) => reviewBoardService.createHatFromDescription(rb(input) as Parameters<typeof reviewBoardService.createHatFromDescription>[0]));
  ipcMain.handle(IPC.reviewBoardDuplicateHat, (_event, input: unknown) => reviewBoardService.duplicateHat(rb(input) as Parameters<typeof reviewBoardService.duplicateHat>[0]));
  ipcMain.handle(IPC.reviewBoardSetHatStatus, (_event, input: unknown) => reviewBoardService.setHatStatus(rb(input) as Parameters<typeof reviewBoardService.setHatStatus>[0]));
  ipcMain.handle(IPC.reviewBoardDeleteHat, (_event, input: unknown) => reviewBoardService.deleteHat(rb(input) as Parameters<typeof reviewBoardService.deleteHat>[0]));
  ipcMain.handle(IPC.reviewBoardSavePersonality, (_event, input: unknown) => reviewBoardService.savePersonality(rb(input) as Parameters<typeof reviewBoardService.savePersonality>[0]));
  ipcMain.handle(IPC.reviewBoardDeletePersonality, (_event, input: unknown) => reviewBoardService.deletePersonality(rb(input) as Parameters<typeof reviewBoardService.deletePersonality>[0]));
  ipcMain.handle(IPC.reviewBoardSavePreset, (_event, input: unknown) => reviewBoardService.savePreset(rb(input) as Parameters<typeof reviewBoardService.savePreset>[0]));
  ipcMain.handle(IPC.reviewBoardDecideRecommendation, (_event, input: unknown) => reviewBoardService.decideRecommendation(rb(input) as Parameters<typeof reviewBoardService.decideRecommendation>[0]));
  ipcMain.handle(IPC.reviewBoardRecordFeedback, (_event, input: unknown) => reviewBoardService.recordRealFeedback(rb(input) as Parameters<typeof reviewBoardService.recordRealFeedback>[0]));
  ipcMain.handle(IPC.reviewBoardCalibration, () => reviewBoardService.calibration());
  ipcMain.handle(IPC.reviewBoardUpdateSettings, (_event, input: unknown) => reviewBoardService.updateSettings(rb(input) as Parameters<typeof reviewBoardService.updateSettings>[0]));
  ipcMain.handle(IPC.editorialLoopState, () => editorialLoopService.state());
  ipcMain.handle(IPC.editorialLoopGet, (_event, input: unknown) => editorialLoopService.get(String(rb(input).cycleId ?? '')));
  ipcMain.handle(IPC.editorialLoopStart, (_event, input: unknown) => editorialLoopService.startCycle(rb(input) as unknown as StartEditorialCycleInput));
  ipcMain.handle(IPC.illustrationsList, (_event, input: unknown) => {
    const body = (input ?? {}) as { surface?: string };
    return illustrationsService.list(body);
  });
  ipcMain.handle(IPC.illustrationsGet, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return illustrationsService.get(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.marketingEngineOverview, () => marketingCampaignEngineService.overview());
  ipcMain.handle(IPC.marketingEnginePropose, (_event, input: unknown) =>
    marketingCampaignEngineService.propose((input ?? {}) as Parameters<typeof marketingCampaignEngineService.propose>[0]),
  );
  ipcMain.handle(IPC.marketingEngineApprovePrep, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return marketingCampaignEngineService.approvePreparation(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.marketingEngineSubmitHitl, (_event, input: unknown) => {
    const body = (input ?? {}) as { id?: string };
    return marketingCampaignEngineService.submitForHitl(String(body.id ?? ''));
  });
  ipcMain.handle(IPC.marketingEngineDecideItem, (_event, input: unknown) =>
    marketingCampaignEngineService.decideItem((input ?? {}) as Parameters<typeof marketingCampaignEngineService.decideItem>[0]),
  );
  ipcMain.handle(IPC.marketingEngineAcceptanceDemo, () => marketingCampaignEngineService.runAcceptanceDemo());
  ipcMain.handle(IPC.marketingEnginePrepareTop, (_event, input: unknown) =>
    marketingCampaignEngineService.prepareTopOpportunities((input ?? {}) as Parameters<typeof marketingCampaignEngineService.prepareTopOpportunities>[0]),
  );
  ipcMain.handle(IPC.marketingEngineWriteItem, (_event, input: unknown) =>
    marketingCampaignEngineService.writeItem({
      ...((input ?? {}) as Parameters<typeof marketingCampaignEngineService.writeItem>[0]),
      authoredBy: 'human',
    }),
  );
  ipcMain.handle(IPC.marketingEngineSubmitItems, (_event, input: unknown) =>
    marketingCampaignEngineService.submitItemsForApproval((input ?? {}) as Parameters<typeof marketingCampaignEngineService.submitItemsForApproval>[0]),
  );
  ipcMain.handle(IPC.marketingEngineRecordResult, (_event, input: unknown) =>
    marketingCampaignEngineService.recordResult((input ?? {}) as Parameters<typeof marketingCampaignEngineService.recordResult>[0]),
  );
  ipcMain.handle(IPC.marketingEngineRecommendNext, () => marketingCampaignEngineService.recommendNext());
  ipcMain.handle(IPC.workforceResilienceOverview, () => institutionalResilienceService.overview());
  ipcMain.handle(IPC.workforceResilienceReportIncident, (_event, input: unknown) => institutionalResilienceService.reportIncident((input ?? {}) as Parameters<typeof institutionalResilienceService.reportIncident>[0]));
  ipcMain.handle(IPC.workforceResilienceRecoverIncident, (_event, input: unknown) => institutionalResilienceService.recoverIncident((input ?? {}) as Parameters<typeof institutionalResilienceService.recoverIncident>[0]));
  ipcMain.handle(IPC.workforceResilienceIntegrityCheck, () => institutionalResilienceService.runIntegrityCheck());
  ipcMain.handle(IPC.workforceResilienceRecordBackup, () => institutionalResilienceService.recordBackupStatus());
  ipcMain.handle(IPC.workforceResilienceStartDeployPlan, (_event, input: unknown) => institutionalResilienceService.startDeploymentPlan((input ?? {}) as Parameters<typeof institutionalResilienceService.startDeploymentPlan>[0]));
  ipcMain.handle(IPC.workforceResilienceAdvanceGate, (_event, input: unknown) => institutionalResilienceService.advanceDeploymentGate((input ?? {}) as Parameters<typeof institutionalResilienceService.advanceDeploymentGate>[0]));
  ipcMain.handle(IPC.workforceResilienceProviderFailover, (_event, input: unknown) => institutionalResilienceService.providerFailover((input ?? {}) as Parameters<typeof institutionalResilienceService.providerFailover>[0]));
  ipcMain.handle(IPC.workforceResilienceEnqueueWork, (_event, input: unknown) => institutionalResilienceService.enqueueWorkRecovery((input ?? {}) as Parameters<typeof institutionalResilienceService.enqueueWorkRecovery>[0]));
  ipcMain.handle(IPC.workforceResilienceFaultDemo, () => institutionalResilienceService.runFaultInjectionDemo());
  ipcMain.handle(IPC.workforceAutonomyLabOverview, () => autonomyLabService.overview());
  ipcMain.handle(IPC.workforceAutonomyLabCreate, (_event, input: unknown) => autonomyLabService.create((input ?? {}) as Parameters<typeof autonomyLabService.create>[0]));
  ipcMain.handle(IPC.workforceAutonomyLabStart, (_event, input: unknown) => autonomyLabService.start((input ?? {}) as Parameters<typeof autonomyLabService.start>[0]));
  ipcMain.handle(IPC.workforceAutonomyLabPause, (_event, input: unknown) => autonomyLabService.pause((input ?? {}) as Parameters<typeof autonomyLabService.pause>[0]));
  ipcMain.handle(IPC.workforceAutonomyLabResume, (_event, input: unknown) => autonomyLabService.resume((input ?? {}) as Parameters<typeof autonomyLabService.resume>[0]));
  ipcMain.handle(IPC.workforceAutonomyLabCancel, (_event, input: unknown) => autonomyLabService.cancel((input ?? {}) as Parameters<typeof autonomyLabService.cancel>[0]));
  ipcMain.handle(IPC.workforceAutonomyLabAcceptanceDemo, () => autonomyLabService.runAcceptanceDemo());
  ipcMain.handle(IPC.workforceAutonomyLabCompare, (_event, input: unknown) => autonomyLabService.compare((input ?? {}) as Parameters<typeof autonomyLabService.compare>[0]));
  ipcMain.handle(IPC.workforceBenchmarkSuiteOverview, () => benchmarkSuiteService.overview());
  ipcMain.handle(IPC.workforceBenchmarkSuiteListScenarios, () => benchmarkSuiteService.listScenarios());
  ipcMain.handle(IPC.workforceBenchmarkSuiteRunDeterministic, (_event, input: unknown) =>
    benchmarkSuiteService.runDeterministic((input ?? {}) as Parameters<typeof benchmarkSuiteService.runDeterministic>[0]),
  );
  ipcMain.handle(IPC.workforceBenchmarkSuiteCompare, (_event, input: unknown) =>
    benchmarkSuiteService.compare((input ?? {}) as Parameters<typeof benchmarkSuiteService.compare>[0]),
  );
  ipcMain.handle(IPC.workforceCompetencyReadinessOverview, () => competencyReadinessService.overview());
  ipcMain.handle(IPC.workforceCompetencyReadinessPassport, (_event, employeeId: unknown) =>
    competencyReadinessService.getPassport(String(employeeId ?? '')),
  );
  ipcMain.handle(IPC.workforceCompetencyReadinessAssess, (_event, input: unknown) =>
    competencyReadinessService.assess((input ?? {}) as Parameters<typeof competencyReadinessService.assess>[0]),
  );
  ipcMain.handle(IPC.workforceCompetencyReadinessListAssessments, () =>
    competencyReadinessService.listAssessments(),
  );
  ipcMain.handle(IPC.workforceWorkGet, (_event, specId: unknown) => workEngineService.get(String(specId ?? '')));
  ipcMain.handle(IPC.workforceWorkPreview, (_event, input: unknown) =>
    workEngineService.preview((input ?? {}) as Parameters<typeof workEngineService.preview>[0]));
  ipcMain.handle(IPC.workforceWorkSubmit, (_event, input: unknown) =>
    workEngineService.submit((input ?? {}) as Parameters<typeof workEngineService.submit>[0]));
  ipcMain.handle(IPC.workforceWorkAdvance, (_event, specId: unknown) => workEngineService.advance(String(specId ?? '')));
  ipcMain.handle(IPC.workforceWorkDecide, (_event, input: unknown) =>
    workEngineService.decide((input ?? {}) as Parameters<typeof workEngineService.decide>[0]));
  ipcMain.handle(IPC.workforceWorkCancel, (_event, specId: unknown) => workEngineService.cancel(String(specId ?? '')));
  ipcMain.handle(IPC.workforceWorkRetry, (_event, input: unknown) =>
    workEngineService.retry((input ?? {}) as Parameters<typeof workEngineService.retry>[0]));
  ipcMain.handle(IPC.workforceWorkReassign, (_event, input: unknown) =>
    workEngineService.reassign((input ?? {}) as Parameters<typeof workEngineService.reassign>[0]));
  ipcMain.handle(IPC.workforceWorkReviewRecordFinding, (_event, input: unknown) =>
    workEngineService.recordReviewFinding((input ?? {}) as Parameters<typeof workEngineService.recordReviewFinding>[0]));
  ipcMain.handle(IPC.workforceWorkReviewResolveFinding, (_event, input: unknown) =>
    workEngineService.resolveReviewFinding((input ?? {}) as Parameters<typeof workEngineService.resolveReviewFinding>[0]));
  ipcMain.handle(IPC.workforceWorkRevise, (_event, input: unknown) =>
    workEngineService.revise((input ?? {}) as Parameters<typeof workEngineService.revise>[0]));
  ipcMain.handle(IPC.workforceModelsGetState, () => modelIntelligenceService.getState());
  ipcMain.handle(IPC.workforceModelsRefresh, () => modelIntelligenceService.refreshDiscovery());
  ipcMain.handle(IPC.workforceModelsSetPolicy, (_event, policy: unknown) =>
    modelIntelligenceService.setDefaultPolicy((policy ?? {}) as Parameters<typeof modelIntelligenceService.setDefaultPolicy>[0]));
  ipcMain.handle(IPC.workforceModelsSetEmployeeConstraints, (_event, input: unknown) => {
    const body = (input ?? {}) as { employeeId?: string; constraints?: Record<string, unknown> };
    return modelIntelligenceService.setEmployeeConstraints(String(body.employeeId ?? ''), (body.constraints ?? {}) as never);
  });
  ipcMain.handle(IPC.workforceModelsSetPricing, (_event, input: unknown) =>
    modelIntelligenceService.setManualPricing((input ?? {}) as Parameters<typeof modelIntelligenceService.setManualPricing>[0]));
  ipcMain.handle(IPC.workforceModelsSetAvailability, (_event, input: unknown) => {
    const body = (input ?? {}) as { modelId?: string; availability?: string };
    return modelIntelligenceService.setAvailability(String(body.modelId ?? ''), body.availability as never);
  });
  ipcMain.handle(IPC.workforceModelsRoutePreview, (_event, input: unknown) =>
    modelIntelligenceService.routeTask((input ?? {}) as Parameters<typeof modelIntelligenceService.routeTask>[0]));
  ipcMain.handle(IPC.workforceModelsResolveForDispatch, (_event, input: unknown) =>
    modelIntelligenceService.resolveForDispatchWithJev((input ?? {}) as Parameters<typeof modelIntelligenceService.resolveForDispatchWithJev>[0]));
  ipcMain.handle(IPC.workforceModelsRecordUsage, (_event, input: unknown) =>
    modelIntelligenceService.recordUsage((input ?? {}) as Parameters<typeof modelIntelligenceService.recordUsage>[0]));
  ipcMain.handle(IPC.workforceModelsListUsage, (_event, input: unknown) =>
    modelIntelligenceService.listUsage((input ?? {}) as { limit?: number } | undefined));
  ipcMain.handle(IPC.workforceModelsUpsertBudget, (_event, input: unknown) =>
    modelIntelligenceService.upsertBudget((input ?? {}) as Parameters<typeof modelIntelligenceService.upsertBudget>[0]));
  ipcMain.handle(IPC.workforceModelsUsageOverview, () => modelIntelligenceService.usageOverview());
  ipcMain.handle(IPC.workforceModelsRunEvaluation, (_event, input: unknown) =>
    modelIntelligenceService.runEvaluation((input ?? {}) as Parameters<typeof modelIntelligenceService.runEvaluation>[0]));
  ipcMain.handle(IPC.workforceModelsProposeLifecycle, () => modelIntelligenceService.proposeLifecycleUpdates());
  ipcMain.handle(IPC.workforceModelsVerifyCapabilities, (_event, input: unknown) =>
    modelIntelligenceService.verifyModelCapabilities((input ?? {}) as Parameters<typeof modelIntelligenceService.verifyModelCapabilities>[0]));
  ipcMain.handle(IPC.workforceModelsGetRoutingTable, () => modelIntelligenceService.getRoutingTable());
  ipcMain.handle(IPC.workforceCommand, (_event, input: unknown) => {
    const record = (input ?? {}) as Record<string, unknown>;
    if (record.action === 'dispatch') return workforceService.dispatch(record);
    if (record.action === 'say') return workforceService.converse(record);
    if (record.action === 'listCopilotModels') return workforceService.listCopilotModels();
    if (record.action === 'listProviderModels') return workforceService.listProviderModels(String(record.providerId ?? ''));
    if (record.action === 'approveRun') return workforceService.approveRun(record);
    if (record.action === 'resolveConflict') return workforceService.resolveConflict(record);
    if (record.action === 'requestChanges') return workforceService.requestChanges(record);
    if (record.action === 'discardRun') return workforceService.discardRun(record);
    if (record.action === 'stopRun') return workforceService.stopRun(record);
    if (record.action === 'runDiff') return workforceService.runDiff(record);
    if (record.action === 'previewBranch') return workforceService.previewBranch(record);
    if (record.action === 'stopPreview') return workforceService.stopPreview(record);
    if (record.action === 'queueIntent') return workforceService.queueIntent(record);
    // Pause the library watcher so the employee/unit write cannot race a filesystem
    // reload that would stomp the renderer with a pre-save snapshot.
    libraryWatcher.beginInternalMutation();
    try {
      const result = workforceService.command(record);
      if (result.ok) libraryWatcher.notifyMutation('workforce');
      return result;
    } finally {
      libraryWatcher.endInternalMutation();
    }
  });
  ipcMain.handle(IPC.wikiStatus, (_event, input?: unknown) => {
    const record = (input ?? {}) as { mode?: unknown };
    const mode = record.mode === 'list' || record.mode === 'full' ? record.mode : undefined;
    return wikiService.status(mode ? { mode } : undefined);
  });
  ipcMain.handle(IPC.wikiStamp, () => wikiService.stamp());
  ipcMain.handle(IPC.wikiCommand, (_event, input: unknown) => wikiService.command((input ?? {}) as Record<string, unknown>));
  ipcMain.handle(IPC.wikiAsk, (_event, input: unknown) => {
    const record = (input ?? {}) as { prompt?: unknown; kind?: unknown };
    return wikiService.ask({
      prompt: String(record.prompt ?? ''),
      kind: record.kind === 'document' ? 'document' : 'query',
    });
  });
  ipcMain.handle(IPC.workforceSaveCredential, (_event, providerId: unknown, secret: unknown) =>
    workforceService.saveCredential(String(providerId ?? ''), String(secret ?? '')),
  );
  ipcMain.handle(IPC.skillsList, () => skillsBankService.list());
  ipcMain.handle(IPC.skillsPaths, () => skillsBankService.paths());
  ipcMain.handle(IPC.skillsOpenFolder, (_event, which: unknown) =>
    skillsBankService.openFolder(which === 'inbox' ? 'inbox' : 'bank'));
  ipcMain.handle(IPC.skillsImportInbox, (_event, input: unknown) => {
    const record = (input ?? {}) as { replace?: unknown };
    return skillsBankService.importInbox({ replace: record.replace === true });
  });
  ipcMain.handle(IPC.skillsGet, (_event, skillId: unknown) => skillsBankService.get(String(skillId ?? '')));
  ipcMain.handle(IPC.skillsCreate, (_event, input: unknown) => {
    const record = (input ?? {}) as { id?: unknown; markdown?: unknown };
    return skillsBankService.create({ id: String(record.id ?? ''), markdown: String(record.markdown ?? '') });
  });
  ipcMain.handle(IPC.skillsSaveMarkdown, (_event, input: unknown) => {
    const record = (input ?? {}) as { skillId?: unknown; markdown?: unknown; bumpVersion?: unknown };
    return skillsBankService.saveMarkdown({
      skillId: String(record.skillId ?? ''),
      markdown: String(record.markdown ?? ''),
      bumpVersion: record.bumpVersion === true,
    });
  });
  ipcMain.handle(IPC.skillsRetire, (_event, skillId: unknown) => skillsBankService.retire(String(skillId ?? '')));
  ipcMain.handle(IPC.skillsPickFolder, () => skillsBankService.pickFolder());
  ipcMain.handle(IPC.skillsPickZip, () => skillsBankService.pickZip());
  ipcMain.handle(IPC.skillsDiscover, (_event, folder: unknown) => skillsBankService.discover(String(folder ?? '')));
  ipcMain.handle(IPC.skillsImportFolder, (_event, input: unknown) => {
    const record = (input ?? {}) as { folder?: unknown; selectedRelativeDirs?: unknown; replace?: unknown };
    return skillsBankService.importFolder({
      folder: String(record.folder ?? ''),
      selectedRelativeDirs: Array.isArray(record.selectedRelativeDirs) ? record.selectedRelativeDirs.map(String) : undefined,
      replace: record.replace === true,
    });
  });
  ipcMain.handle(IPC.skillsImportZip, (_event, input: unknown) => {
    const record = (input ?? {}) as { zipPath?: unknown; selectedRelativeDirs?: unknown; replace?: unknown };
    return skillsBankService.importZip({
      zipPath: String(record.zipPath ?? ''),
      selectedRelativeDirs: Array.isArray(record.selectedRelativeDirs) ? record.selectedRelativeDirs.map(String) : undefined,
      replace: record.replace === true,
    });
  });
  ipcMain.handle(IPC.skillsDiscoverGithub, (_event, url: unknown) => skillsBankService.discoverGithub(String(url ?? '')));
  ipcMain.handle(IPC.skillsImportGithub, (_event, input: unknown) => {
    const record = (input ?? {}) as { url?: unknown; selectedRelativeDirs?: unknown; replace?: unknown };
    return skillsBankService.importGithub({
      url: String(record.url ?? ''),
      selectedRelativeDirs: Array.isArray(record.selectedRelativeDirs) ? record.selectedRelativeDirs.map(String) : undefined,
      replace: record.replace === true,
    });
  });
  ipcMain.handle(IPC.skillsCompatibility, (_event, input: unknown) => {
    const record = (input ?? {}) as { skillId?: unknown; providerId?: unknown };
    return skillsBankService.compatibility({
      skillId: String(record.skillId ?? ''),
      providerId: String(record.providerId ?? ''),
    });
  });
  ipcMain.handle(IPC.skillsCatalogSources, () => skillsBankService.catalogSources());
  ipcMain.handle(IPC.skillsCatalogSearch, (_event, input: unknown) => {
    const record = (input ?? {}) as {
      query?: unknown;
      limit?: unknown;
      sources?: unknown;
      occupation?: unknown;
      category?: unknown;
    };
    return skillsBankService.catalogSearch({
      query: String(record.query ?? ''),
      ...(typeof record.limit === 'number' ? { limit: record.limit } : {}),
      ...(Array.isArray(record.sources) ? { sources: record.sources.map(String) as never } : {}),
      ...(typeof record.occupation === 'string' ? { occupation: record.occupation } : {}),
      ...(typeof record.category === 'string' ? { category: record.category } : {}),
    });
  });
  ipcMain.handle(IPC.skillsCatalogTop, (_event, input: unknown) => {
    const record = (input ?? {}) as { force?: unknown; limit?: unknown };
    return skillsBankService.catalogTop({
      force: record.force === true,
      ...(typeof record.limit === 'number' ? { limit: record.limit } : {}),
    });
  });
  ipcMain.handle(IPC.skillsCatalogInstall, (_event, input: unknown) => {
    const record = (input ?? {}) as { hit?: unknown; replace?: unknown };
    return skillsBankService.catalogInstall({
      hit: record.hit as never,
      replace: record.replace === true,
    });
  });
  ipcMain.handle(IPC.skillsCatalogSuggestForPosition, (_event, input: unknown) => {
    const record = (input ?? {}) as {
      title?: unknown;
      responsibilities?: unknown;
      requiredCapabilities?: unknown;
    };
    return skillsBankService.catalogSuggestForPosition({
      title: String(record.title ?? ''),
      ...(Array.isArray(record.responsibilities) ? { responsibilities: record.responsibilities.map(String) } : {}),
      ...(Array.isArray(record.requiredCapabilities) ? { requiredCapabilities: record.requiredCapabilities.map(String) } : {}),
    });
  });
  ipcMain.handle(IPC.skillsAssignments, () => skillsBankService.assignments());
  ipcMain.handle(IPC.skillsAssign, (_event, input: unknown) => {
    const record = (input ?? {}) as { skillId?: unknown; version?: unknown; target?: unknown; targetId?: unknown };
    const target = record.target === 'position' || record.target === 'org_unit' ? record.target : 'employee';
    return skillsBankService.assign({
      skillId: String(record.skillId ?? ''),
      version: String(record.version ?? '1'),
      target,
      targetId: String(record.targetId ?? ''),
    });
  });
  ipcMain.handle(IPC.skillsUnassign, (_event, input: unknown) => {
    const record = (input ?? {}) as { skillId?: unknown; target?: unknown; targetId?: unknown };
    const target = record.target === 'position' || record.target === 'org_unit' ? record.target : 'employee';
    return skillsBankService.unassign({
      skillId: String(record.skillId ?? ''),
      target,
      targetId: String(record.targetId ?? ''),
    });
  });
  ipcMain.handle(IPC.skillsExclude, (_event, input: unknown) => {
    const record = (input ?? {}) as { exclusion?: { skillId?: unknown; targetId?: unknown }; exclude?: unknown };
    return skillsBankService.exclude({
      exclusion: {
        skillId: String(record.exclusion?.skillId ?? ''),
        target: 'employee',
        targetId: String(record.exclusion?.targetId ?? ''),
      },
      exclude: record.exclude === true,
    });
  });
  ipcMain.handle(IPC.skillsEffective, (_event, input: unknown) => {
    const record = (input ?? {}) as { employeeId?: unknown; positionId?: unknown; unitId?: unknown };
    return skillsBankService.effective({
      employeeId: String(record.employeeId ?? ''),
      ...(typeof record.positionId === 'string' ? { positionId: record.positionId } : {}),
      ...(typeof record.unitId === 'string' ? { unitId: record.unitId } : {}),
    });
  });
  ipcMain.handle(IPC.jevStatus, () => jevService.status());
  ipcMain.handle(IPC.jevSetApiKey, (_event, secret: unknown) => jevService.setApiKey(String(secret ?? '')));
  ipcMain.handle(IPC.jevSetOptions, (_event, input: unknown) => {
    const record = (input ?? {}) as { baseUrl?: unknown; model?: unknown };
    return jevService.setOptions({
      ...(typeof record.baseUrl === 'string' ? { baseUrl: record.baseUrl } : {}),
      ...(typeof record.model === 'string' ? { model: record.model } : {}),
    });
  });
  ipcMain.handle(IPC.jevDecide, (_event, input: unknown) => {
    const record = (input ?? {}) as Record<string, unknown>;
    return jevService.decide({
      state: record.state as string | Record<string, unknown> | unknown[],
      questions: (record.questions ?? {}) as never,
      fit: (record.fit ?? {}) as never,
      ...(typeof record.model === 'string' ? { model: record.model } : {}),
      ...(typeof record.policyProfile === 'string' ? { policyProfile: record.policyProfile } : {}),
      ...(typeof record.traceId === 'string' ? { traceId: record.traceId } : {}),
      allowConfidential: record.allowConfidential === true,
    });
  });
  ipcMain.handle(IPC.webAccessGetConfig, () => ({ ok: true as const, config: webAccessService.getConfig() }));
  ipcMain.handle(IPC.webAccessSaveConfig, (_event, input: unknown) => {
    const record = (input ?? {}) as Record<string, unknown>;
    return webAccessService.saveConfig({
      ...(typeof record.enabled === 'boolean' ? { enabled: record.enabled } : {}),
      ...(typeof record.preferredProvider === 'string'
        ? { preferredProvider: record.preferredProvider as 'auto' | 'duckduckgo' | 'brave' | 'tavily' }
        : {}),
      ...(typeof record.braveApiKey === 'string' ? { braveApiKey: record.braveApiKey } : {}),
      ...(typeof record.tavilyApiKey === 'string' ? { tavilyApiKey: record.tavilyApiKey } : {}),
    });
  });
  ipcMain.handle(IPC.webAccessTestSearch, (_event, input: unknown) => {
    const record = (input ?? {}) as { query?: unknown; maxResults?: unknown };
    return webAccessService.testSearch({
      ...(typeof record.query === 'string' ? { query: record.query } : {}),
      ...(typeof record.maxResults === 'number' ? { maxResults: record.maxResults } : {}),
    });
  });
  ipcMain.handle(IPC.telegramStatus, () => telegramController().status());
  ipcMain.handle(IPC.telegramSetEnabled, (_event, enabled: unknown) => telegramController().setEnabled(enabled === true));
  ipcMain.handle(IPC.telegramSetToken, (_event, token: unknown) => telegramController().setToken(String(token ?? '')));
  ipcMain.handle(IPC.telegramClearToken, () => telegramController().clearToken());
  ipcMain.handle(IPC.telegramTest, (_event, token: unknown) => telegramController().test(typeof token === 'string' ? token : undefined));
  ipcMain.handle(IPC.telegramBeginPairing, () => telegramController().beginPairing());
  ipcMain.handle(IPC.telegramConfirmPairing, () => telegramController().confirmPairing());
  ipcMain.handle(IPC.telegramRejectPairing, () => telegramController().rejectPairing());
  ipcMain.handle(IPC.telegramRevoke, () => telegramController().revoke());
  ipcMain.handle(IPC.telegramSetDefaults, (_event, input: unknown) => {
    const record = (input ?? {}) as { libraryId?: string | null; conversationId?: string | null };
    return telegramController().setDefaults(record);
  });
  ipcMain.handle(IPC.telegramSetNotifications, (_event, input: unknown) => {
    const record = (input ?? {}) as { completed?: boolean; failed?: boolean; approvals?: boolean };
    return telegramController().setNotifications(record);
  });
  ipcMain.handle(IPC.telegramReleaseHeld, (_event, updateId: unknown) => telegramController().releaseHeld(Number(updateId)));
  ipcMain.handle(IPC.telegramDismissHeld, (_event, updateId: unknown) => telegramController().dismissHeld(Number(updateId)));
  ipcMain.handle(IPC.telegramClearHeld, () => telegramController().clearHeld());

  ipcMain.handle(IPC.settingsGet, async () => loadSettings());
  ipcMain.handle(IPC.shellLocalisePath, async (_event, value: unknown) => {
    const raw = typeof value === 'string' ? value : '';
    const mapped = await mapDocumentsPath(raw);
    return mapped ?? raw;
  });

  ipcMain.handle(IPC.settingsSet, async (_event, patch: unknown) => {
    if (!patch || typeof patch !== 'object') throw new Error('Invalid settings patch');
    const body = patch as Parameters<typeof saveSettings>[0];
    const saved = saveSettings(body);
    if ('documentsDropboxRoot' in body || 'pathAliases' in body) clearDocumentsMirror();
    return saved;
  });

  ipcMain.handle(IPC.uiStateGet, async () => loadUiState());
  ipcMain.on(IPC.uiConfirmSync, (event, message: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? getWindow();
    const opts = {
      type: 'question' as const,
      buttons: ['Cancel', 'OK'],
      defaultId: 1,
      cancelId: 0,
      noLink: true,
      title: 'Automated Testing Framework',
      message: String(message ?? ''),
    };
    const choice = win
      ? dialog.showMessageBoxSync(win, opts)
      : dialog.showMessageBoxSync(opts);
    // Restore renderer focus after modal dialog so Windows Electron inputs never lock.
    if (win && !win.isDestroyed()) {
      win.focus();
      win.webContents.focus();
    }
    event.returnValue = choice === 1;
  });
  ipcMain.handle(IPC.uiStateSet, async (_event, patch: unknown) => {
    if (!patch || typeof patch !== 'object') throw new Error('Invalid ui state patch');
    return saveUiState(patch as Parameters<typeof saveUiState>[0]);
  });

  // ── Testing Suite (Phase 1) ────────────────────────────────────────────────
  testRunnerService.onRunProgress((run) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC.eventsTestingRunProgress, run);
    }
  });
  ipcMain.handle(IPC.testingListTargets, () => testRunnerService.listTargets());
  ipcMain.handle(IPC.testingSaveTarget, (_event, input: unknown) =>
    testRunnerService.saveTarget(input as Parameters<typeof testRunnerService.saveTarget>[0]),
  );
  ipcMain.handle(IPC.testingDeleteTarget, (_event, id: unknown) => testRunnerService.deleteTarget(String(id ?? '')));
  ipcMain.handle(IPC.testingHealthCheckTarget, (_event, id: unknown) =>
    testRunnerService.healthCheckTarget(String(id ?? '')),
  );
  ipcMain.handle(IPC.testingListCases, () => testRunnerService.listCases());
  const scriptsRoot = (expected: unknown) => {
    const root = libraryService.getRoot();
    if (!root) throw new Error('Open a library first.');
    if (expected !== root) throw new Error('The open library changed; reopen the script.');
    return root;
  };
  ipcMain.handle(IPC.testingListScripts, (_event, root: unknown) => scriptService.listScripts(scriptsRoot(root)));
  ipcMain.handle(IPC.testingReadScript, (_event, root: unknown, name: unknown) => scriptService.readScript(scriptsRoot(root), name));
  ipcMain.handle(IPC.testingCreateScript, (_event, root: unknown, name: unknown, text: unknown) =>
    scriptService.createScript(scriptsRoot(root), name, text));
  ipcMain.handle(IPC.testingSaveScript, (_event, root: unknown, name: unknown, text: unknown, expected: unknown) =>
    scriptService.saveScript(scriptsRoot(root), name, text, expected));
  ipcMain.handle(IPC.testingAnalyzeScript, (_event, input: unknown) =>
    scriptService.analyzeScript(input as Parameters<typeof scriptService.analyzeScript>[0]));
  ipcMain.handle(IPC.testingPreviewTestComplete, async (_event, root: unknown) => {
    scriptsRoot(root);
    const options = { title: 'Select a TestComplete project', properties: ['openFile'] as Array<'openFile'>,
      filters: [{ name: 'TestComplete project', extensions: ['mds'] }] };
    const win = getWindow();
    const selected = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (selected.canceled || !selected.filePaths[0]) return null;
    return testCompleteImport.prepareTestCompleteImport(scriptsRoot(root), selected.filePaths[0]);
  });
  ipcMain.handle(IPC.testingImportTestComplete, (_event, root: unknown, token: unknown) =>
    testCompleteImport.commitTestCompleteImport(scriptsRoot(root), token));
  ipcMain.handle(IPC.testingListTestCompleteProjects, (_event, root: unknown) =>
    testCompleteImport.listTestCompleteProjects(scriptsRoot(root)));
  ipcMain.handle(IPC.testingStartTestCompleteRun, (_event, root: unknown, projectId: string, selection: Parameters<typeof testCompleteRunner.startTestCompleteRun>[2]) =>
    testCompleteRunner.startTestCompleteRun(scriptsRoot(root), projectId, selection));
  ipcMain.handle(IPC.testingGetTestCompleteRun, (_event, root: unknown, id: string) =>
    testCompleteRunner.getTestCompleteRun(scriptsRoot(root), id));
  ipcMain.handle(IPC.testingCancelTestCompleteRun, (_event, root: unknown, id: string) =>
    testCompleteRunner.cancelTestCompleteRun(scriptsRoot(root), id));
  ipcMain.handle(IPC.testingSaveTestCompleteKeywordEdit, (_event, root: unknown, input: Parameters<typeof testCompleteImport.saveTestCompleteKeywordEdit>[1]) =>
    testCompleteImport.saveTestCompleteKeywordEdit(scriptsRoot(root), input));
  ipcMain.handle(IPC.testingListSavedTestCompleteRuns, (_event, root: unknown) =>
    testCompleteRunner.listSavedTestCompleteRuns(scriptsRoot(root)));
  ipcMain.handle(IPC.testingSaveCase, (_event, input: unknown) =>
    testRunnerService.saveCase(input as Parameters<typeof testRunnerService.saveCase>[0]),
  );
  ipcMain.handle(IPC.testingDeleteCase, (_event, id: unknown) => testRunnerService.deleteCase(String(id ?? '')));
  ipcMain.handle(IPC.testingListSuites, () => testRunnerService.listSuites());
  ipcMain.handle(IPC.testingSaveSuite, (_event, input: unknown) =>
    testRunnerService.saveSuite(input as Parameters<typeof testRunnerService.saveSuite>[0]),
  );
  ipcMain.handle(IPC.testingDeleteSuite, (_event, id: unknown) => testRunnerService.deleteSuite(String(id ?? '')));
  ipcMain.handle(IPC.testingListRuns, (_event, limit: unknown) =>
    testRunnerService.listRuns(typeof limit === 'number' ? limit : 50),
  );
  ipcMain.handle(IPC.testingGetRun, (_event, runId: unknown) => testRunnerService.getRun(String(runId ?? '')));
  ipcMain.handle(IPC.testingDeleteRun, (_event, runId: unknown) =>
    typeof runId === 'string' ? testRunnerService.deleteRun(runId) : false,
  );
  ipcMain.handle(IPC.testingRunCases, (_event, input: unknown) =>
    testRunnerService.runCases(input as Parameters<typeof testRunnerService.runCases>[0]),
  );
  ipcMain.handle(IPC.testingStopRun, (_event, runId: unknown) => testRunnerService.stopRun(String(runId ?? '')));
  ipcMain.handle(IPC.testingRecordManualResult, (_event, input: unknown) =>
    testRunnerService.recordManualResult(input),
  );
  ipcMain.handle(IPC.testingGetAnalytics, () => testRunnerService.getAnalytics());
  ipcMain.handle(IPC.testingExportJUnit, (_event, runId: unknown) => testRunnerService.exportRunJUnit(String(runId ?? '')));
  ipcMain.handle(IPC.testingExportMarkdown, (_event, runId: unknown) =>
    testRunnerService.exportRunMarkdown(String(runId ?? '')),
  );

  // ── Visual Test Flows (Phase 2) ────────────────────────────────────────────
  flowRunnerService.onProgress((run) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC.eventsTestingFlowProgress, run);
    }
  });
  ipcMain.handle(IPC.testingListFlows, () => flowRunnerService.listFlows());
  ipcMain.handle(IPC.testingSaveFlow, (_event, input: unknown) =>
    flowRunnerService.saveFlow(input as Parameters<typeof flowRunnerService.saveFlow>[0]),
  );
  ipcMain.handle(IPC.testingDeleteFlow, (_event, id: unknown) => flowRunnerService.deleteFlow(String(id ?? '')));
  ipcMain.handle(IPC.testingRunFlow, (_event, flowId: unknown, rowIndex: unknown, startNodeId: unknown) =>
    flowRunnerService.runFlow(
      String(flowId ?? ''),
      typeof rowIndex === 'number' ? rowIndex : undefined,
      typeof startNodeId === 'string' && startNodeId ? startNodeId : undefined,
    ),
  );
  ipcMain.handle(IPC.testingSeedNxExamples, () => flowRunnerService.seedNxExamples());
  ipcMain.handle(IPC.testingApproveGolden, (_event, input: unknown) =>
    testRunnerService.approveGolden(input as Parameters<typeof testRunnerService.approveGolden>[0]),
  );
  ipcMain.handle(IPC.testingApprovePlot, (_event, input: unknown) =>
    testRunnerService.approvePlot(input as Parameters<typeof testRunnerService.approvePlot>[0]),
  );
  ipcMain.handle(IPC.testingStopFlowRun, (_event, runId: unknown) => flowRunnerService.stopRun(String(runId ?? '')));
  ipcMain.handle(IPC.testingExportFlowPlaywright, (_event, flowId: unknown) => {
    const code = flowRunnerService.exportPlaywright(String(flowId ?? ''));
    // The renderer clipboard is refused once save/export have awaited. The desktop clipboard is not.
    clipboard.writeText(code);
    return code;
  });

  // ── Object Repository & Windows UIA Spy (Phase 3) ──────────────────────────
  ipcMain.handle(IPC.testingListObjects, () => testRunnerService.listObjects());
  ipcMain.handle(IPC.testingSaveObject, (_event, input: unknown) =>
    testRunnerService.saveObject(input as Parameters<typeof testRunnerService.saveObject>[0]),
  );
  ipcMain.handle(IPC.testingDeleteObject, (_event, id: unknown) => testRunnerService.deleteObject(String(id ?? '')));
  ipcMain.handle(IPC.testingProposeObjectHeal, (_event, input: unknown) =>
    testRunnerService.proposeObjectHeal(input as Parameters<typeof testRunnerService.proposeObjectHeal>[0]),
  );
  ipcMain.handle(IPC.testingResolveObjectHeal, (_event, input: unknown) =>
    testRunnerService.resolveObjectHeal(input as Parameters<typeof testRunnerService.resolveObjectHeal>[0]),
  );
  ipcMain.handle(IPC.testingSyncObjectsToUiMap, () => testRunnerService.syncObjectsToUiMap());
  ipcMain.handle(IPC.testingListBaselines, () => testRunnerService.listBaselines());
  ipcMain.handle(IPC.testingDeleteBaseline, (_e, id: string) => testRunnerService.deleteBaseline(id));
  ipcMain.handle(IPC.testingQuarantineCase, (_e, caseId: string, quarantined: boolean) =>
    testRunnerService.quarantineCase(caseId, quarantined));
  ipcMain.handle(IPC.testingCompileTraceToFlow, (_e, input) => flowRunnerService.compileTraceToFlow(input));
  ipcMain.handle(IPC.testingSpyWindowsUia, (_event, input: unknown) =>
    testRunnerService.spyWindowsUia(input as { windowTitlePattern?: string; maxElements?: number } | undefined),
  );
  ipcMain.handle(IPC.testingReadUiaProperties, (_event, input: { windowTitlePattern?: string; locator: string }) =>
    testRunnerService.readUiaProperties(input),
  );
  ipcMain.handle(IPC.testingSampleFocusedUia, () => testRunnerService.sampleFocusedUia());
  ipcMain.handle(IPC.testingListOpenWindows, () => testRunnerService.listOpenWindows());
  ipcMain.handle(IPC.testingStartUiaRecorder, () =>
    startUiaRecorder((ev) => {
      const win = getWindow();
      if (win && !win.isDestroyed()) win.webContents.send(IPC.eventsTestingUiaRecordSample, ev);
    }),
  );
  ipcMain.handle(IPC.testingStopUiaRecorder, () => stopUiaRecorder());
  ipcMain.handle(IPC.testingTestLaunchTarget, (_event, input) =>
    testRunnerService.testLaunchTarget(input as Parameters<typeof testRunnerService.testLaunchTarget>[0]),
  );
  ipcMain.handle(IPC.testingCompileUiaRecording, (_event, input) => flowRunnerService.compileUiaRecording(input));
}
