import { askPasdSupport, consultPasdSupport } from './ask.js';
import { PASD_SUPPORT_BENCHMARKS } from './benchmarks.js';
import { resolveGuidanceFromAnswer } from './guidance.js';
import { PASD_SUPPORT_INSTRUCTIONS } from './instructions.js';
import {
  defaultPasdCandidates,
  resolvePasdDocumentPath,
  searchPasdOffline,
  sha256File,
  extractDocumentVersionHint,
} from './localPasd.js';
import { createOpenAiFsClient } from './openaiFileSearch.js';
import { readPasdSyncRecord } from './records.js';
import {
  applyLiveSessionAction,
  createLiveSession,
  listPasdLiveProviderCapabilities,
  readLiveSessionFile,
  sanitizeSessionAfterRestart,
  writeLiveSessionFile,
  type PasdLiveProviderId,
  type PasdLiveSession,
} from './sessions.js';
import { syncPasdToOpenAi } from './sync.js';
import {
  buildUiContextSnapshot,
  getPasdUiTarget,
  listPasdUiTargets,
} from './uiTargets.js';
import type { PasdAskContext } from './types.js';
import { evaluatePasdPrivileges } from './escalationPolicy.js';
import { listPasdEscalations, readPasdEscalationPolicy, submitPasdEscalation } from './escalationStore.js';
import type { PasdActorContext, PasdEscalationKind, PasdInstanceContext } from './escalationTypes.js';
import type { WorkRosterEntry } from '../workforce/workEngine/types.js';

export function getPasdSupportStatus(input: {
  statePath: string;
  documentCandidates?: string[];
  cwd?: string;
  appPath?: string;
  sessionPath?: string;
}) {
  const candidates = input.documentCandidates ?? defaultPasdCandidates(input.cwd, input.appPath);
  const documentPath = resolvePasdDocumentPath(candidates);
  const record = readPasdSyncRecord(input.statePath);
  let hash = record.documentHash;
  let bytes = record.documentBytes;
  let versionHint = record.documentVersionHint;
  if (documentPath) {
    const current = sha256File(documentPath);
    hash = current.hash;
    bytes = current.bytes;
    versionHint = extractDocumentVersionHint(current.text) ?? versionHint;
  }
  const stale = Boolean(record.documentHash && documentPath && record.documentHash !== hash);
  let liveSession: PasdLiveSession | null = null;
  if (input.sessionPath) {
    const raw = readLiveSessionFile(input.sessionPath);
    liveSession = raw ? sanitizeSessionAfterRestart(raw) : null;
  }
  return {
    ok: true as const,
    documentPath,
    documentHash: hash,
    documentBytes: bytes,
    documentVersionHint: versionHint,
    sync: record,
    stale,
    indexedReady: record.lastSyncStatus === 'ready' && Boolean(record.vectorStoreId) && !stale,
    gpuRequired: false,
    localLlmRequired: false,
    customRag: false,
    accountMode: 'byok' as const,
    helpModes: ['text', 'visual', 'live'] as const,
    liveProviders: listPasdLiveProviderCapabilities(),
    liveSession,
    uiTargetCount: listPasdUiTargets().length,
    honesty:
      'PASD Support uses OpenAI hosted File Search (BYOK). Visual Help may attach screenshots. Live realtime providers are capability-negotiated — mock ready; OpenAI Realtime / Gemini Live planned. No LM Studio / resident GPU. Publisher-managed support deferred.',
    instructionPreviewChars: PASD_SUPPORT_INSTRUCTIONS.length,
    benchmarkCaseCount: PASD_SUPPORT_BENCHMARKS.length,
  };
}

export async function preparePasdSupportSync(input: {
  statePath: string;
  apiKey: string;
  baseUrl?: string;
  documentCandidates?: string[];
  cwd?: string;
  appPath?: string;
  force?: boolean;
  fetchImpl?: typeof fetch;
}) {
  if (!input.apiKey.trim()) {
    return { ok: false as const, message: 'OpenAI API key required (BYOK). Configure AI settings — never ship a publisher key in the Electron app.' };
  }
  const client = createOpenAiFsClient({
    apiKey: input.apiKey.trim(),
    baseUrl: input.baseUrl,
    fetchImpl: input.fetchImpl,
  });
  return syncPasdToOpenAi({
    statePath: input.statePath,
    documentCandidates: input.documentCandidates ?? defaultPasdCandidates(input.cwd, input.appPath),
    client,
    force: input.force,
  });
}

export async function preparePasdSupportAsk(input: {
  statePath: string;
  apiKey: string;
  baseUrl?: string;
  model: string;
  question: string;
  context?: PasdAskContext;
  includeSearchResults?: boolean;
  imageUrl?: string;
  fetchImpl?: typeof fetch;
}) {
  if (!input.apiKey.trim()) {
    return { ok: false as const, message: 'OpenAI API key required (BYOK).' };
  }
  if (!input.model.trim()) {
    return { ok: false as const, message: 'Select a frontier text model that supports File Search.' };
  }
  const client = createOpenAiFsClient({
    apiKey: input.apiKey.trim(),
    baseUrl: input.baseUrl,
    fetchImpl: input.fetchImpl,
  });
  return askPasdSupport({
    statePath: input.statePath,
    client,
    question: input.question,
    model: input.model.trim(),
    context: input.context,
    includeSearchResults: input.includeSearchResults,
    imageUrl: input.imageUrl,
  });
}

/** Live/visual → same PASD File Search authority (no second index). */
export async function preparePasdConsult(input: {
  statePath: string;
  apiKey: string;
  baseUrl?: string;
  model: string;
  question: string;
  context?: PasdAskContext;
  includeSearchResults?: boolean;
  fetchImpl?: typeof fetch;
}) {
  if (!input.apiKey.trim()) {
    return { ok: false as const, message: 'OpenAI API key required (BYOK).' };
  }
  const client = createOpenAiFsClient({
    apiKey: input.apiKey.trim(),
    baseUrl: input.baseUrl,
    fetchImpl: input.fetchImpl,
  });
  return consultPasdSupport({
    statePath: input.statePath,
    client,
    question: input.question,
    model: input.model.trim(),
    context: input.context,
    includeSearchResults: input.includeSearchResults,
  });
}

export function searchPasdOfflineAction(input: {
  documentCandidates?: string[];
  cwd?: string;
  appPath?: string;
  query: string;
}) {
  const documentPath = resolvePasdDocumentPath(input.documentCandidates ?? defaultPasdCandidates(input.cwd, input.appPath));
  if (!documentPath) return { ok: false as const, message: 'AI-SUPPORT.md not found for offline search.' };
  const { text, hash } = sha256File(documentPath);
  const hits = searchPasdOffline(text, input.query);
  return {
    ok: true as const,
    documentPath,
    documentHash: hash,
    hits,
    honesty: 'Offline CPU lexical search over PASD — not File Search and not a custom RAG engine.',
  };
}

export function getPasdUiContextAction(input: {
  route: string;
  appVersion?: string;
  tab?: string;
  dialog?: string;
  focusedTargetId?: string;
  visibleErrors?: string[];
  clientServerMode?: string;
}) {
  return { ok: true as const, ...buildUiContextSnapshot(input) };
}

export function resolvePasdGuidanceAction(input: { answer: string } | { targetId: string }) {
  if ('targetId' in input) {
    const target = getPasdUiTarget(input.targetId);
    if (!target) {
      return {
        ok: false as const,
        message: `Unknown UI target: ${input.targetId}`,
        honesty: 'Missing catalogue entry is uncertainty — not an unsupported product feature.',
      };
    }
    return { ok: true as const, target, targetIds: [target.id], steps: [{ index: 1, instruction: `Look at: ${target.label}`, targetId: target.id, target, resolved: true }] };
  }
  return { ok: true as const, ...resolveGuidanceFromAnswer(input.answer) };
}

export function preparePasdLiveSessionStart(input: {
  sessionPath: string;
  providerId?: PasdLiveProviderId;
  appVersion?: string;
  statePath: string;
}) {
  const sync = readPasdSyncRecord(input.statePath);
  const session = createLiveSession({
    providerId: input.providerId,
    appVersion: input.appVersion,
    pasdDocumentVersionHint: sync.documentVersionHint,
    documentHash: sync.documentHash,
  });
  writeLiveSessionFile(input.sessionPath, session);
  if (session.status === 'failed') {
    return {
      ok: false as const,
      session,
      message: session.lastError ?? 'Live provider not ready.',
      providers: listPasdLiveProviderCapabilities(),
    };
  }
  return {
    ok: true as const,
    session,
    providers: listPasdLiveProviderCapabilities(),
  };
}

export function preparePasdLiveSessionAction(input: {
  sessionPath: string;
  action: Parameters<typeof applyLiveSessionAction>[1];
}) {
  const existing = readLiveSessionFile(input.sessionPath);
  if (!existing) return { ok: false as const, message: 'No live session. Start Live Help first.' };
  const session = applyLiveSessionAction(existing, input.action);
  writeLiveSessionFile(input.sessionPath, session);
  return { ok: true as const, session };
}

export function getPasdLiveSession(input: { sessionPath: string }) {
  const raw = readLiveSessionFile(input.sessionPath);
  if (!raw) return { ok: true as const, session: null as PasdLiveSession | null };
  const session = sanitizeSessionAfterRestart(raw);
  if (session !== raw) writeLiveSessionFile(input.sessionPath, session);
  return { ok: true as const, session };
}

export function getPasdEscalationPrivilegesAction(input: {
  libraryRoot: string;
  instance: PasdInstanceContext;
  actor: PasdActorContext;
}) {
  if (!input.libraryRoot.trim()) {
    return { ok: false as const, message: 'Open a library first.' };
  }
  const policy = readPasdEscalationPolicy(input.libraryRoot);
  const privileges = evaluatePasdPrivileges({
    instance: { ...input.instance, developmentEscalationAllowed: policy.developmentEscalationAllowed },
    actor: input.actor,
    policy,
  });
  return {
    ok: true as const,
    privileges,
    policy: {
      developmentEscalationAllowed: policy.developmentEscalationAllowed,
      escalationRoleKeys: policy.escalationRoleKeys,
    },
  };
}

export function preparePasdEscalationSubmit(input: {
  libraryRoot: string;
  kind: PasdEscalationKind;
  instance: PasdInstanceContext;
  actor: PasdActorContext;
  roster: readonly WorkRosterEntry[];
  summary: string;
  expectedBehaviour?: string;
  actualBehaviour?: string;
  userImpact?: string;
  proposedImprovement?: string;
  originalQuestion?: string;
  conversationExcerpt?: string;
  epistemicStatus?: string;
  documentationGap?: boolean;
  appVersion?: string;
  route?: string;
  moduleId?: string;
  pasdDocumentVersionHint?: string;
  documentHash?: string;
  screenshotRefs?: string[];
}) {
  if (!input.libraryRoot.trim()) {
    return { ok: false as const, message: 'Open a library first.' };
  }
  return submitPasdEscalation(input);
}

export function listPasdEscalationsAction(input: { libraryRoot: string; limit?: number }) {
  if (!input.libraryRoot.trim()) {
    return { ok: false as const, message: 'Open a library first.' };
  }
  return {
    ok: true as const,
    items: listPasdEscalations(input.libraryRoot, input.limit ?? 50),
  };
}

export { PASD_SUPPORT_BENCHMARKS, PASD_SUPPORT_INSTRUCTIONS, listPasdUiTargets, listPasdLiveProviderCapabilities };
