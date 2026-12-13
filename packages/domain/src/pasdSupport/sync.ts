import path from 'node:path';
import { extractDocumentVersionHint, resolvePasdDocumentPath, sha256File } from './localPasd.js';
import type { OpenAiFsClient } from './openaiFileSearch.js';
import { emptyPasdSyncRecord, readPasdSyncRecord, writePasdSyncRecord } from './records.js';
import type { PasdSyncRecord } from './types.js';

export async function syncPasdToOpenAi(input: {
  statePath: string;
  documentCandidates: string[];
  client: OpenAiFsClient;
  vectorStoreName?: string;
  force?: boolean;
  now?: string;
}): Promise<{ ok: true; record: PasdSyncRecord; uploaded: boolean } | { ok: false; message: string; record: PasdSyncRecord }> {
  const now = input.now ?? new Date().toISOString();
  const docPath = resolvePasdDocumentPath(input.documentCandidates);
  if (!docPath) {
    const record = { ...emptyPasdSyncRecord(now), lastSyncStatus: 'failed' as const, lastError: 'AI-SUPPORT.md not found.', updatedAt: now };
    writePasdSyncRecord(input.statePath, record);
    return { ok: false, message: record.lastError!, record };
  }

  const { hash, bytes, text } = sha256File(docPath);
  const previous = readPasdSyncRecord(input.statePath);
  if (
    !input.force
    && previous.documentHash === hash
    && previous.vectorStoreId
    && previous.fileId
    && previous.lastSyncStatus === 'ready'
  ) {
    const record: PasdSyncRecord = {
      ...previous,
      documentPath: docPath,
      documentBytes: bytes,
      documentVersionHint: extractDocumentVersionHint(text) ?? previous.documentVersionHint,
      lastSyncAt: now,
      lastSyncStatus: 'ready',
      lastError: undefined,
      accountMode: 'byok',
      updatedAt: now,
    };
    writePasdSyncRecord(input.statePath, record);
    return { ok: true, record, uploaded: false };
  }

  let record: PasdSyncRecord = {
    ...previous,
    documentPath: docPath,
    documentHash: hash,
    documentBytes: bytes,
    documentVersionHint: extractDocumentVersionHint(text),
    lastSyncStatus: 'uploading',
    lastError: undefined,
    accountMode: 'byok',
    updatedAt: now,
  };
  writePasdSyncRecord(input.statePath, record);

  try {
    const store = previous.vectorStoreId && previous.documentHash === hash
      ? { id: previous.vectorStoreId }
      : await input.client.createVectorStore(input.vectorStoreName ?? 'mcc-pasd-support');
    const uploaded = await input.client.uploadFile({
      filename: path.basename(docPath),
      bytes: Buffer.from(text, 'utf8'),
      purpose: 'assistants',
    });
    await input.client.attachFileToVectorStore(store.id, uploaded.id);
    const polled = await input.client.pollVectorStoreFile(store.id, uploaded.id, { timeoutMs: 180_000, intervalMs: 500 });
    if (polled.status !== 'completed') {
      throw new Error(`Indexing finished with status: ${polled.status}`);
    }
    record = {
      ...record,
      vectorStoreId: store.id,
      fileId: uploaded.id,
      indexedAt: now,
      lastSyncAt: now,
      lastSyncStatus: 'ready',
      updatedAt: now,
    };
    writePasdSyncRecord(input.statePath, record);
    return { ok: true, record, uploaded: true };
  } catch (error) {
    record = {
      ...record,
      lastSyncStatus: 'failed',
      lastError: error instanceof Error ? error.message : String(error),
      updatedAt: new Date().toISOString(),
    };
    writePasdSyncRecord(input.statePath, record);
    return { ok: false, message: record.lastError!, record };
  }
}
