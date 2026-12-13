/**
 * PASD Support Assistant (I45) — OpenAI hosted File Search.
 * No custom RAG. No LM Studio. No resident GPU model. BYOK credentials.
 */

export const PASD_SUPPORT_SCHEMA = 'mcc.pasd-support' as const;
export const PASD_SUPPORT_SCHEMA_VERSION = 1 as const;

export type EpistemicState = 'SUPPORTED' | 'EXPLICITLY_UNSUPPORTED' | 'UNKNOWN_UNDOCUMENTED' | 'RETRIEVAL_INCONCLUSIVE';

export type PasdSyncRecord = {
  schema: typeof PASD_SUPPORT_SCHEMA;
  schemaVersion: typeof PASD_SUPPORT_SCHEMA_VERSION;
  documentPath: string;
  documentHash: string;
  documentBytes: number;
  documentVersionHint?: string;
  vectorStoreId?: string;
  fileId?: string;
  indexedAt?: string;
  lastSyncAt?: string;
  lastSyncStatus: 'never' | 'ready' | 'uploading' | 'failed' | 'stale';
  lastError?: string;
  accountMode: 'byok' | 'publisher_deferred';
  updatedAt: string;
};

export type PasdAskContext = {
  appVersion?: string;
  route?: string;
  moduleId?: string;
  tab?: string;
  clientServerMode?: string;
  /** Visible error text (user-visible only). */
  visibleErrorText?: string;
  /** Stable control ids from UI catalogue. */
  controlIds?: string[];
  /** Short screen description from user or vision — not a substitute for PASD. */
  screenDescription?: string;
  helpMode?: 'text' | 'visual' | 'live';
};

export type PasdCitation = {
  fileId?: string;
  filename?: string;
  quote?: string;
};

export type PasdAskResult = {
  ok: true;
  answer: string;
  epistemicHint?: EpistemicState;
  citations: PasdCitation[];
  model: string;
  documentHash: string;
  vectorStoreId: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
  retrievalIncluded: boolean;
  honesty: string;
  guidanceTargetIds?: string[];
  imageAttached?: boolean;
};

export type PasdOfflineHit = {
  heading: string;
  excerpt: string;
  startLine: number;
};
