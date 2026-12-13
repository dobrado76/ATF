import path from 'node:path';
import { app, type BrowserWindow } from 'electron';
import {
  getPasdEscalationPrivilegesAction,
  getPasdLiveSession,
  getPasdSupportStatus,
  getPasdUiContextAction,
  listPasdEscalationsAction,
  preparePasdConsult,
  preparePasdEscalationSubmit,
  preparePasdLiveSessionAction,
  preparePasdLiveSessionStart,
  preparePasdSupportAsk,
  preparePasdSupportSync,
  resolvePasdGuidanceAction,
  searchPasdOfflineAction,
  type PasdAskContext,
  type PasdActorContext,
  type PasdEscalationKind,
  type PasdInstanceContext,
  type PasdLiveProviderId,
} from '@mmg/domain/pasdSupport';
import { loadSettings } from '../settingsStore.js';
import { libraryService } from '../libraryService.js';
import { accessStatus, currentLibraryStatus, remoteLibrarySelected } from '../libraryAccess/service.js';
import { createPasdRealtimeEphemeralSession } from './pasdRealtimeSession.js';

type WorkRosterEntry = {
  id: string;
  name?: string;
  title: string;
  templateKey?: string;
  status: string;
  actorKind: string;
};

function statePath(): string {
  return path.join(app.getPath('userData'), 'pasd-support-sync.json');
}

function sessionPath(): string {
  return path.join(app.getPath('userData'), 'pasd-live-session.json');
}

function documentRoots(): { cwd: string; appPath: string } {
  return {
    cwd: process.cwd(),
    appPath: app.getAppPath(),
  };
}

function byokCredentials(): { apiKey: string; baseUrl?: string; model: string } {
  const s = loadSettings();
  return {
    apiKey: (s.aiApiKey ?? '').trim(),
    baseUrl: s.aiBaseUrl?.trim() || undefined,
    model: (s.aiModel ?? '').trim() || 'gpt-4.1',
  };
}

function buildInstanceContext(): PasdInstanceContext {
  const status = accessStatus();
  const lib = currentLibraryStatus();
  const location: PasdInstanceContext['location'] = !lib.open
    ? 'none'
    : remoteLibrarySelected()
      ? 'remote'
      : 'local';
  const pairedConnected = Boolean(status.paired?.connected);
  return {
    location,
    instanceId: String(status.instanceId ?? 'unknown'),
    pairedConnected,
    remoteInstanceId: null,
    // Overridden by library policy on evaluate/submit
    developmentEscalationAllowed: true,
  };
}

/**
 * M1 actor model: local open library ⇒ this installation is the owner principal.
 * Remote paired clients are ordinary unless policy grantedActorIds / future user auth.
 */
function buildActorContext(): PasdActorContext {
  const instance = buildInstanceContext();
  return {
    actorId: instance.instanceId,
    actorLabel: instance.location === 'local' ? 'Local library owner' : 'Remote client',
    actorKind: 'human',
    isLibraryOwner: instance.location === 'local',
  };
}

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

export const pasdSupportService = {
  status(): Result<Record<string, unknown>> {
    const roots = documentRoots();
    const got = getPasdSupportStatus({
      statePath: statePath(),
      sessionPath: sessionPath(),
      cwd: roots.cwd,
      appPath: roots.appPath,
    });
    const creds = byokCredentials();
    const libraryRoot = libraryService.getRoot() ?? '';
    const privileges = libraryRoot
      ? getPasdEscalationPrivilegesAction({
        libraryRoot,
        instance: buildInstanceContext(),
        actor: buildActorContext(),
      })
      : null;
    return {
      ...got,
      ok: true,
      hasApiKey: Boolean(creds.apiKey),
      configuredModel: creds.model,
      privileges: privileges && privileges.ok ? privileges.privileges : null,
      escalationPolicy: privileges && privileges.ok ? privileges.policy : null,
      instance: buildInstanceContext(),
    };
  },

  async sync(input?: { force?: boolean }): Promise<Result<Record<string, unknown>>> {
    const roots = documentRoots();
    const creds = byokCredentials();
    const got = await preparePasdSupportSync({
      statePath: statePath(),
      apiKey: creds.apiKey,
      baseUrl: creds.baseUrl,
      cwd: roots.cwd,
      appPath: roots.appPath,
      force: input?.force === true,
    });
    if (!got.ok) return { ok: false, message: got.message };
    return { ok: true, uploaded: got.uploaded, record: got.record as unknown as Record<string, unknown> };
  },

  async ask(input: {
    question: string;
    context?: PasdAskContext;
    includeSearchResults?: boolean;
    model?: string;
    imageUrl?: string;
  }): Promise<Result<Record<string, unknown>>> {
    const creds = byokCredentials();
    const got = await preparePasdSupportAsk({
      statePath: statePath(),
      apiKey: creds.apiKey,
      baseUrl: creds.baseUrl,
      model: (input.model ?? creds.model).trim(),
      question: input.question,
      context: input.context,
      includeSearchResults: input.includeSearchResults === true,
      imageUrl: input.imageUrl,
    });
    if (!got.ok) return { ok: false, message: got.message };
    return { ...got, ok: true };
  },

  async consult(input: {
    question: string;
    context?: PasdAskContext;
    includeSearchResults?: boolean;
    model?: string;
  }): Promise<Result<Record<string, unknown>>> {
    const creds = byokCredentials();
    const got = await preparePasdConsult({
      statePath: statePath(),
      apiKey: creds.apiKey,
      baseUrl: creds.baseUrl,
      model: (input.model ?? creds.model).trim(),
      question: input.question,
      context: input.context,
      includeSearchResults: input.includeSearchResults === true,
    });
    if (!got.ok) return { ok: false, message: got.message };
    return { ...got, ok: true };
  },

  searchOffline(query: string): Result<Record<string, unknown>> {
    const roots = documentRoots();
    const got = searchPasdOfflineAction({
      cwd: roots.cwd,
      appPath: roots.appPath,
      query,
    });
    if (!got.ok) return { ok: false, message: got.message };
    return { ...got, ok: true };
  },

  uiContext(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const got = getPasdUiContextAction({
      route: String(input.route ?? '/'),
      appVersion: typeof input.appVersion === 'string' ? input.appVersion : undefined,
      tab: typeof input.tab === 'string' ? input.tab : undefined,
      dialog: typeof input.dialog === 'string' ? input.dialog : undefined,
      focusedTargetId: typeof input.focusedTargetId === 'string' ? input.focusedTargetId : undefined,
      visibleErrors: Array.isArray(input.visibleErrors)
        ? input.visibleErrors.map(String)
        : undefined,
      clientServerMode: typeof input.clientServerMode === 'string' ? input.clientServerMode : undefined,
    });
    return { ...got, ok: true };
  },

  resolveGuidance(input: Record<string, unknown>): Result<Record<string, unknown>> {
    if (typeof input.targetId === 'string' && input.targetId.trim()) {
      const got = resolvePasdGuidanceAction({ targetId: input.targetId.trim() });
      if (!got.ok) return { ok: false, message: got.message };
      return { ...got, ok: true };
    }
    const answer = String(input.answer ?? '');
    const got = resolvePasdGuidanceAction({ answer });
    return { ...got, ok: true };
  },

  liveSession(): Result<Record<string, unknown>> {
    return { ...getPasdLiveSession({ sessionPath: sessionPath() }), ok: true };
  },

  startLive(input?: { providerId?: string; appVersion?: string }): Result<Record<string, unknown>> {
    const got = preparePasdLiveSessionStart({
      sessionPath: sessionPath(),
      statePath: statePath(),
      providerId: (input?.providerId as PasdLiveProviderId | undefined) ?? 'mock',
      appVersion: input?.appVersion,
    });
    if (!got.ok) {
      return {
        ok: false,
        message: got.message ?? 'Live session failed.',
      };
    }
    return { ok: true, session: got.session as unknown as Record<string, unknown>, providers: got.providers };
  },

  /** Ephemeral OpenAI Realtime client secret for the renderer WebSocket (BYOK). */
  async createRealtimeOffer(): Promise<Result<Record<string, unknown>>> {
    const creds = byokCredentials();
    const got = await createPasdRealtimeEphemeralSession({
      apiKey: creds.apiKey,
      baseUrl: creds.baseUrl,
      model: 'gpt-4o-realtime-preview',
    });
    if (!got.ok) return { ok: false, message: got.message };
    return {
      ok: true,
      model: got.model,
      clientSecret: got.clientSecret,
      expiresAt: got.expiresAt,
      instructions: got.instructions,
      tools: got.tools,
    };
  },

  /** PNG data URL of the main MCC window for Visual / Live frame input. */
  async captureWindow(getWin: () => BrowserWindow | null): Promise<Result<{ imageUrl: string }>> {
    const win = getWin();
    if (!win || win.isDestroyed()) {
      return { ok: false, message: 'No MCC window to capture.' };
    }
    try {
      const image = await win.webContents.capturePage();
      const png = image.toPNG();
      if (!png.length) return { ok: false, message: 'Window capture was empty.' };
      return { ok: true, imageUrl: `data:image/png;base64,${png.toString('base64')}` };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Window capture failed.',
      };
    }
  },

  liveAction(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const type = String(input.type ?? '');
    const got = preparePasdLiveSessionAction({
      sessionPath: sessionPath(),
      action: {
        type: type as 'consent_sharing' | 'consent_mic' | 'start_sharing' | 'pause' | 'resume' | 'stop_sharing' | 'mute_mic' | 'unmute_mic' | 'end' | 'append_transcript' | 'set_guidance',
        captureSource: input.captureSource as 'mcc_window' | 'monitor' | 'screenshot' | 'none' | undefined,
        guidanceTargetIds: Array.isArray(input.guidanceTargetIds)
          ? input.guidanceTargetIds.map(String)
          : undefined,
        turn: input.turn && typeof input.turn === 'object'
          ? input.turn as { role: 'user' | 'assistant' | 'system'; text: string; source: 'typed' | 'speech' | 'mock' }
          : undefined,
      },
    });
    if (!got.ok) return { ok: false, message: got.message };
    return { ok: true, session: got.session as unknown as Record<string, unknown> };
  },

  privileges(): Result<Record<string, unknown>> {
    const libraryRoot = libraryService.getRoot();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const got = getPasdEscalationPrivilegesAction({
      libraryRoot,
      instance: buildInstanceContext(),
      actor: buildActorContext(),
    });
    if (!got.ok) return { ok: false, message: got.message };
    return { ...got, ok: true };
  },

  reportIssue(input: Record<string, unknown>, roster: WorkRosterEntry[]): Result<Record<string, unknown>> {
    return this.submitKind('feedback', input, roster);
  },

  escalate(input: Record<string, unknown>, roster: WorkRosterEntry[]): Result<Record<string, unknown>> {
    return this.submitKind('escalation', input, roster);
  },

  submitKind(
    kind: PasdEscalationKind,
    input: Record<string, unknown>,
    roster: WorkRosterEntry[],
  ): Result<Record<string, unknown>> {
    const libraryRoot = libraryService.getRoot();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const sync = getPasdSupportStatus({
      statePath: statePath(),
      cwd: process.cwd(),
      appPath: app.getAppPath(),
    });
    const got = preparePasdEscalationSubmit({
      libraryRoot,
      kind,
      instance: buildInstanceContext(),
      actor: buildActorContext(),
      roster,
      summary: String(input.summary ?? input.description ?? ''),
      expectedBehaviour: typeof input.expectedBehaviour === 'string' ? input.expectedBehaviour : undefined,
      actualBehaviour: typeof input.actualBehaviour === 'string' ? input.actualBehaviour : undefined,
      userImpact: typeof input.userImpact === 'string' ? input.userImpact : undefined,
      proposedImprovement: typeof input.proposedImprovement === 'string' ? input.proposedImprovement : undefined,
      originalQuestion: typeof input.originalQuestion === 'string' ? input.originalQuestion : undefined,
      conversationExcerpt: typeof input.conversationExcerpt === 'string' ? input.conversationExcerpt : undefined,
      epistemicStatus: typeof input.epistemicStatus === 'string' ? input.epistemicStatus : undefined,
      documentationGap: input.documentationGap === true,
      appVersion: typeof input.appVersion === 'string' ? input.appVersion : undefined,
      route: typeof input.route === 'string' ? input.route : undefined,
      moduleId: typeof input.moduleId === 'string' ? input.moduleId : undefined,
      pasdDocumentVersionHint: sync.documentVersionHint,
      documentHash: sync.documentHash,
      screenshotRefs: Array.isArray(input.screenshotRefs) ? input.screenshotRefs.map(String) : undefined,
    });
    if (!got.ok) return { ok: false, message: got.message };
    return {
      ok: true,
      item: got.item as unknown as Record<string, unknown>,
      privileges: got.privileges as unknown as Record<string, unknown>,
    };
  },

  listEscalations(): Result<Record<string, unknown>> {
    const libraryRoot = libraryService.getRoot();
    if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
    const got = listPasdEscalationsAction({ libraryRoot });
    if (!got.ok) return { ok: false, message: got.message };
    return { ok: true, items: got.items as unknown as Record<string, unknown>[] };
  },
};
