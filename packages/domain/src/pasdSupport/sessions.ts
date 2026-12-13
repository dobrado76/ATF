import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';

export const PASD_LIVE_SESSION_SCHEMA = 'mcc.pasd-live-session' as const;

export type PasdHelpMode = 'text' | 'visual' | 'live';

export type PasdLiveSessionStatus =
  | 'not_started'
  | 'connecting'
  | 'connected'
  | 'sharing'
  | 'paused'
  | 'reconnecting'
  | 'ending'
  | 'ended'
  | 'failed';

export type PasdLiveProviderId = 'mock' | 'openai_realtime' | 'gemini_live';

export type PasdLiveProviderCapability = {
  providerId: PasdLiveProviderId;
  readiness: 'ready' | 'planned' | 'unsupported';
  audioInput: boolean;
  audioOutput: boolean;
  frameInput: boolean;
  imageInput: boolean;
  toolCalling: boolean;
  interruptions: boolean;
  notes: string;
};

export type PasdLiveTranscriptTurn = {
  id: string;
  at: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  source: 'typed' | 'speech' | 'mock';
};

export type PasdLiveSession = {
  schema: typeof PASD_LIVE_SESSION_SCHEMA;
  id: string;
  status: PasdLiveSessionStatus;
  mode: PasdHelpMode;
  providerId: PasdLiveProviderId;
  appVersion?: string;
  pasdDocumentVersionHint?: string;
  documentHash?: string;
  sharingConsent: boolean;
  micConsent: boolean;
  sharingActive: boolean;
  micActive: boolean;
  captureSource?: 'mcc_window' | 'monitor' | 'screenshot' | 'none';
  startedAt?: string;
  endedAt?: string;
  lastError?: string;
  transcript: PasdLiveTranscriptTurn[];
  guidanceTargetIds: string[];
  estimatedCostUsd: number;
  gpuRequired: false;
  recordingsRetained: false;
  updatedAt: string;
};

export const PASD_LIVE_PROVIDER_CAPABILITIES: readonly PasdLiveProviderCapability[] = [
  {
    providerId: 'mock',
    readiness: 'ready',
    audioInput: false,
    audioOutput: false,
    frameInput: false,
    imageInput: true,
    toolCalling: true,
    interruptions: true,
    notes: 'Deterministic CI adapter — consults PASD via backend bridge; no paid realtime stream.',
  },
  {
    providerId: 'openai_realtime',
    readiness: 'ready',
    audioInput: true,
    audioOutput: true,
    frameInput: true,
    imageInput: true,
    toolCalling: true,
    interruptions: true,
    notes:
      'OpenAI Realtime (BYOK). Mic + optional MCC window frames. PASD File Search via consult_pasd tool — never invents undocumented steps. Highlight-only; no auto-click.',
  },
  {
    providerId: 'gemini_live',
    readiness: 'planned',
    audioInput: true,
    audioOutput: true,
    frameInput: true,
    imageInput: true,
    toolCalling: true,
    interruptions: true,
    notes: 'Gemini Live adapter not wired yet — use OpenAI Realtime or mock. Capability negotiation only.',
  },
];

export function listPasdLiveProviderCapabilities(): PasdLiveProviderCapability[] {
  return [...PASD_LIVE_PROVIDER_CAPABILITIES];
}

export function emptyLiveSession(now = new Date().toISOString()): PasdLiveSession {
  return {
    schema: PASD_LIVE_SESSION_SCHEMA,
    id: '',
    status: 'not_started',
    mode: 'text',
    providerId: 'mock',
    sharingConsent: false,
    micConsent: false,
    sharingActive: false,
    micActive: false,
    captureSource: 'none',
    transcript: [],
    guidanceTargetIds: [],
    estimatedCostUsd: 0,
    gpuRequired: false,
    recordingsRetained: false,
    updatedAt: now,
  };
}

export function createLiveSession(input: {
  providerId?: PasdLiveProviderId;
  appVersion?: string;
  pasdDocumentVersionHint?: string;
  documentHash?: string;
  now?: string;
}): PasdLiveSession {
  const now = input.now ?? new Date().toISOString();
  const providerId = input.providerId ?? 'mock';
  const cap = PASD_LIVE_PROVIDER_CAPABILITIES.find((c) => c.providerId === providerId);
  if (cap && cap.readiness !== 'ready') {
    return {
      ...emptyLiveSession(now),
      id: randomUUID(),
      status: 'failed',
      providerId,
      lastError: `${providerId} is ${cap.readiness}: ${cap.notes}`,
      appVersion: input.appVersion,
      pasdDocumentVersionHint: input.pasdDocumentVersionHint,
      documentHash: input.documentHash,
      startedAt: now,
      endedAt: now,
    };
  }
  return {
    ...emptyLiveSession(now),
    id: randomUUID(),
    status: 'connected',
    mode: 'live',
    providerId,
    appVersion: input.appVersion,
    pasdDocumentVersionHint: input.pasdDocumentVersionHint,
    documentHash: input.documentHash,
    startedAt: now,
  };
}

export function applyLiveSessionAction(
  session: PasdLiveSession,
  action: {
    type: 'consent_sharing' | 'consent_mic' | 'start_sharing' | 'pause' | 'resume' | 'stop_sharing' | 'mute_mic' | 'unmute_mic' | 'end' | 'append_transcript' | 'set_guidance';
    captureSource?: PasdLiveSession['captureSource'];
    turn?: Omit<PasdLiveTranscriptTurn, 'id' | 'at'> & { id?: string; at?: string };
    guidanceTargetIds?: string[];
    now?: string;
  },
): PasdLiveSession {
  const now = action.now ?? new Date().toISOString();
  if (session.status === 'ended' || session.status === 'failed') {
    return { ...session, lastError: 'Session already ended.', updatedAt: now };
  }

  switch (action.type) {
    case 'consent_sharing':
      return { ...session, sharingConsent: true, updatedAt: now };
    case 'consent_mic':
      return { ...session, micConsent: true, updatedAt: now };
    case 'start_sharing': {
      if (!session.sharingConsent) {
        return { ...session, lastError: 'Sharing consent required before capture.', updatedAt: now };
      }
      return {
        ...session,
        sharingActive: true,
        status: 'sharing',
        captureSource: action.captureSource ?? 'mcc_window',
        lastError: undefined,
        updatedAt: now,
      };
    }
    case 'pause':
      return {
        ...session,
        status: 'paused',
        sharingActive: false,
        micActive: false,
        updatedAt: now,
      };
    case 'resume':
      return {
        ...session,
        status: session.sharingConsent ? 'sharing' : 'connected',
        sharingActive: session.sharingConsent,
        updatedAt: now,
      };
    case 'stop_sharing':
      return {
        ...session,
        sharingActive: false,
        status: session.status === 'sharing' ? 'connected' : session.status,
        captureSource: 'none',
        updatedAt: now,
      };
    case 'mute_mic':
      return { ...session, micActive: false, updatedAt: now };
    case 'unmute_mic': {
      if (!session.micConsent) {
        return { ...session, lastError: 'Microphone consent required.', updatedAt: now };
      }
      return { ...session, micActive: true, updatedAt: now };
    }
    case 'append_transcript': {
      const turn = action.turn;
      if (!turn?.text?.trim()) return session;
      const row: PasdLiveTranscriptTurn = {
        id: turn.id ?? randomUUID(),
        at: turn.at ?? now,
        role: turn.role,
        text: turn.text.trim(),
        source: turn.source,
      };
      return { ...session, transcript: [...session.transcript, row].slice(-80), updatedAt: now };
    }
    case 'set_guidance':
      return { ...session, guidanceTargetIds: action.guidanceTargetIds ?? [], updatedAt: now };
    case 'end':
      return {
        ...session,
        status: 'ended',
        sharingActive: false,
        micActive: false,
        endedAt: now,
        updatedAt: now,
      };
    default:
      return session;
  }
}

/** Session file helpers — Electron userData path supplied by desktop service. */
export function readLiveSessionFile(filePath: string): PasdLiveSession | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PasdLiveSession;
    if (parsed.schema !== PASD_LIVE_SESSION_SCHEMA) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeLiveSessionFile(filePath: string, session: PasdLiveSession): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  writeAtomic(filePath, Buffer.from(`${JSON.stringify(session, null, 2)}\n`, 'utf8'));
}

/** Restart must not silently restore capture — strip active sharing/mic. */
export function sanitizeSessionAfterRestart(session: PasdLiveSession, now = new Date().toISOString()): PasdLiveSession {
  if (session.status === 'ended' || session.status === 'failed' || session.status === 'not_started') {
    return { ...session, sharingActive: false, micActive: false, updatedAt: now };
  }
  return {
    ...session,
    status: 'paused',
    sharingActive: false,
    micActive: false,
    lastError: 'Capture was not restored after restart — re-consent and start sharing explicitly.',
    updatedAt: now,
  };
}

export function sessionFingerprint(session: PasdLiveSession): string {
  return createHash('sha256').update(`${session.id}:${session.status}:${session.transcript.length}`).digest('hex').slice(0, 16);
}
