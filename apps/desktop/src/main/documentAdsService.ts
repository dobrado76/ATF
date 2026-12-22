import fs from 'node:fs';
import path from 'node:path';
import {
  buildDocumentAdsProjection,
  buildMfeMetadataPack,
  emptyDocumentAdsStore,
  listEligibleDocumentFiles,
  mergeMfeMetaProjection,
  resolveCategoryPolicy,
  stripMccOwnedMfeKeys,
  MCC_DOCUMENT_STREAM,
  MFE_META_STREAM,
  type DocumentAdsCategoryPolicy,
  type DocumentAdsProjectionRecord,
  type DocumentAdsStore,
  type DocumentsCatalogue,
  type EligibleDocumentFile,
  type MccDocumentAdsPayload,
} from '@mmg/domain';
import { serializeCanonicalJson } from '@mmg/schemas';
import {
  adsSupportedOnPlatform,
  deleteStream,
  readStreamText,
  streamExists,
  volumeSupportsAds,
  writeStreamText,
} from './ads/adsWin32.js';
import { documentsService, resolveUnderRoot } from './documentsService.js';
import { libraryService } from './libraryService.js';
import { renameSyncWithRetry } from '@mmg/domain';

const STORE_REL = path.join('documents', 'ads-projection.json');

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncRunning = false;
const volumeAdsCache = new Map<string, boolean>();

function storePath(libraryRoot: string): string {
  return path.join(libraryRoot, STORE_REL);
}

function readStore(libraryRoot: string, libraryId: string): DocumentAdsStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyDocumentAdsStore(libraryId);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as DocumentAdsStore;
    if (raw?.schema !== 'mcc.document-ads-projection') return emptyDocumentAdsStore(libraryId);
    return {
      ...emptyDocumentAdsStore(libraryId),
      ...raw,
      libraryId,
      categoryPolicies: Array.isArray(raw.categoryPolicies) ? raw.categoryPolicies : [],
      projections: Array.isArray(raw.projections) ? raw.projections : [],
    };
  } catch {
    return emptyDocumentAdsStore(libraryId);
  }
}

function writeStore(libraryRoot: string, store: DocumentAdsStore): void {
  const file = storePath(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const next: DocumentAdsStore = { ...store, updatedAt: new Date().toISOString() };
  fs.writeFileSync(tmp, serializeCanonicalJson(next), 'utf8');
  renameSyncWithRetry(tmp, file);
}

function resolveLibraryId(libraryRoot: string): string {
  const statusId = libraryService.status().libraryId;
  if (typeof statusId === 'string' && statusId.trim()) return statusId.trim();
  return path.basename(libraryRoot);
}

async function volumeAllowsAds(absolutePath: string): Promise<boolean> {
  const root = path.parse(absolutePath).root.toLowerCase();
  const cached = volumeAdsCache.get(root);
  if (cached != null) return cached;
  const ok = await volumeSupportsAds(absolutePath);
  volumeAdsCache.set(root, ok);
  return ok;
}

function upsertProjection(store: DocumentAdsStore, record: DocumentAdsProjectionRecord): void {
  const idx = store.projections.findIndex((p) => p.documentId === record.documentId);
  if (idx >= 0) store.projections[idx] = record;
  else store.projections.push(record);
}

async function projectOne(
  file: EligibleDocumentFile,
  store: DocumentAdsStore,
  force: boolean,
): Promise<DocumentAdsProjectionRecord> {
  const now = new Date().toISOString();
  const policy = resolveCategoryPolicy(store, file.categoryIds[0]!);
  const prior = store.projections.find((p) => p.documentId === file.documentId);

  if (!fs.existsSync(file.absolutePath) || !fs.statSync(file.absolutePath).isFile()) {
    return {
      documentId: file.documentId,
      absolutePath: file.absolutePath,
      categoryIds: file.categoryIds,
      status: 'file_unavailable',
      lastAttemptAt: now,
      lastError: 'File missing or not a regular file',
      fingerprint: prior?.fingerprint,
      lastSuccessAt: prior?.lastSuccessAt,
    };
  }

  if (!adsSupportedOnPlatform()) {
    return {
      documentId: file.documentId,
      absolutePath: file.absolutePath,
      categoryIds: file.categoryIds,
      status: 'unsupported_filesystem',
      lastAttemptAt: now,
      lastError: 'ADS requires Windows NTFS',
      fingerprint: prior?.fingerprint,
      lastSuccessAt: prior?.lastSuccessAt,
    };
  }

  if (!(await volumeAllowsAds(file.absolutePath))) {
    return {
      documentId: file.documentId,
      absolutePath: file.absolutePath,
      categoryIds: file.categoryIds,
      status: 'unsupported_filesystem',
      lastAttemptAt: now,
      lastError: 'Volume does not support named streams',
      fingerprint: prior?.fingerprint,
      lastSuccessAt: prior?.lastSuccessAt,
    };
  }

  const plan = buildDocumentAdsProjection({
    file,
    policy,
    enrichment: {
      documentType: undefined,
      updatedAt: prior?.lastSuccessAt,
      fieldProvenance: { title: 'canonical' },
    },
  });

  if (
    !force &&
    prior?.status === 'up_to_date' &&
    prior.fingerprint === plan.mccDocument.projectionFingerprint
  ) {
    return { ...prior, lastAttemptAt: now, categoryIds: file.categoryIds, absolutePath: file.absolutePath };
  }

  try {
    const mccJson = JSON.stringify(plan.mccDocument, null, 2);
    await writeStreamText(file.absolutePath, MCC_DOCUMENT_STREAM, mccJson);

    let mfeKeysWritten: string[] = prior?.mfeKeysWritten ?? [];
    if (plan.writeMfeMeta) {
      const existing = await readStreamText(file.absolutePath, MFE_META_STREAM);
      const merged = mergeMfeMetaProjection({
        existingText: existing || null,
        mccValues: plan.mfeValues,
        updatedAt: plan.mccDocument.projectedAt,
      });
      if (!merged.ok) {
        return {
          documentId: file.documentId,
          absolutePath: file.absolutePath,
          categoryIds: file.categoryIds,
          status: 'conflict',
          lastAttemptAt: now,
          lastError: merged.message,
          fingerprint: plan.mccDocument.projectionFingerprint,
          lastSuccessAt: prior?.lastSuccessAt,
          mccStreamPresent: true,
          mfeKeysWritten,
        };
      }
      if (merged.changed) {
        if (Object.keys(merged.document.values).length === 0) {
          deleteStream(file.absolutePath, MFE_META_STREAM);
        } else {
          await writeStreamText(
            file.absolutePath,
            MFE_META_STREAM,
            JSON.stringify(merged.document, null, 2),
          );
        }
      }
      mfeKeysWritten = merged.wroteKeys;
    }

    return {
      documentId: file.documentId,
      absolutePath: file.absolutePath,
      categoryIds: file.categoryIds,
      status: 'up_to_date',
      fingerprint: plan.mccDocument.projectionFingerprint,
      lastAttemptAt: now,
      lastSuccessAt: now,
      mccStreamPresent: true,
      mfeKeysWritten,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      /EPERM|EACCES|access denied/i.test(message) ? 'permission_denied' : 'failed';
    return {
      documentId: file.documentId,
      absolutePath: file.absolutePath,
      categoryIds: file.categoryIds,
      status,
      lastAttemptAt: now,
      lastError: message,
      fingerprint: prior?.fingerprint,
      lastSuccessAt: prior?.lastSuccessAt,
    };
  }
}

async function markUnmanaged(
  prior: DocumentAdsProjectionRecord,
  cleanupMcc: boolean,
): Promise<DocumentAdsProjectionRecord> {
  const now = new Date().toISOString();
  if (!cleanupMcc) {
    return {
      ...prior,
      status: 'not_managed',
      lastAttemptAt: now,
      categoryIds: [],
    };
  }
  try {
    if (fs.existsSync(prior.absolutePath)) {
      if (streamExists(prior.absolutePath, MCC_DOCUMENT_STREAM)) {
        deleteStream(prior.absolutePath, MCC_DOCUMENT_STREAM);
      }
      const existing = await readStreamText(prior.absolutePath, MFE_META_STREAM);
      const stripped = stripMccOwnedMfeKeys(existing || null);
      if (stripped.ok && stripped.changed) {
        if (Object.keys(stripped.document.values).length === 0) {
          deleteStream(prior.absolutePath, MFE_META_STREAM);
        } else {
          await writeStreamText(
            prior.absolutePath,
            MFE_META_STREAM,
            JSON.stringify(stripped.document, null, 2),
          );
        }
      }
    }
    return {
      ...prior,
      status: 'not_managed',
      lastAttemptAt: now,
      lastSuccessAt: now,
      categoryIds: [],
      mccStreamPresent: false,
      mfeKeysWritten: [],
    };
  } catch (err) {
    return {
      ...prior,
      status: 'failed',
      lastAttemptAt: now,
      lastError: err instanceof Error ? err.message : String(err),
    };
  }
}

export type DocumentAdsSyncSummary = {
  scanned: number;
  updated: number;
  skipped: number;
  failed: number;
  unsupported: number;
};

export const documentAdsService = {
  getStore(): DocumentAdsStore {
    const root = libraryService.assertOpen();
    return readStore(root, resolveLibraryId(root));
  },

  saveCategoryPolicy(
    categoryId: string,
    patch: Partial<Omit<DocumentAdsCategoryPolicy, 'categoryId'>>,
  ): DocumentAdsStore {
    const root = libraryService.assertOpen();
    const libraryId = resolveLibraryId(root);
    const store = readStore(root, libraryId);
    const current = resolveCategoryPolicy(store, categoryId);
    const next: DocumentAdsCategoryPolicy = {
      ...current,
      ...patch,
      categoryId,
    };
    const policies = store.categoryPolicies.filter((p) => p.categoryId !== categoryId);
    policies.push(next);
    store.categoryPolicies = policies;
    writeStore(root, store);
    this.scheduleSync();
    return store;
  },

  setDefaults(patch: { defaultEnabled?: boolean; defaultWriteMfeMeta?: boolean }): DocumentAdsStore {
    const root = libraryService.assertOpen();
    const libraryId = resolveLibraryId(root);
    const store = readStore(root, libraryId);
    if (typeof patch.defaultEnabled === 'boolean') store.defaultEnabled = patch.defaultEnabled;
    if (typeof patch.defaultWriteMfeMeta === 'boolean') {
      store.defaultWriteMfeMeta = patch.defaultWriteMfeMeta;
    }
    writeStore(root, store);
    this.scheduleSync();
    return store;
  },

  scheduleSync(delayMs = 750): void {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncTimer = null;
      void this.syncLibrary({ force: false }).catch(() => {
        /* soft-fail — document save must not fail */
      });
    }, delayMs);
  },

  async syncLibrary(opts?: {
    force?: boolean;
    categoryId?: string;
    documentId?: string;
    cleanupUnmanaged?: boolean;
  }): Promise<{ ok: true; summary: DocumentAdsSyncSummary; store: DocumentAdsStore }> {
    if (syncRunning) {
      const root = libraryService.assertOpen();
      return {
        ok: true,
        summary: { scanned: 0, updated: 0, skipped: 0, failed: 0, unsupported: 0 },
        store: readStore(root, resolveLibraryId(root)),
      };
    }
    syncRunning = true;
    try {
      const root = libraryService.assertOpen();
      const libraryId = resolveLibraryId(root);
      const catalogue = documentsService.get() as DocumentsCatalogue;
      const store = readStore(root, libraryId);
      const eligible = listEligibleDocumentFiles({
        libraryId,
        catalogue,
        store,
        resolveAbsolutePath: resolveUnderRoot,
      }).filter((f) => {
        if (opts?.categoryId && !f.categoryIds.includes(opts.categoryId)) return false;
        if (opts?.documentId && f.documentId !== opts.documentId) return false;
        return true;
      });

      const summary: DocumentAdsSyncSummary = {
        scanned: eligible.length,
        updated: 0,
        skipped: 0,
        failed: 0,
        unsupported: 0,
      };

      const eligibleIds = new Set(eligible.map((f) => f.documentId));

      for (const file of eligible) {
        const record = await projectOne(file, store, Boolean(opts?.force));
        upsertProjection(store, record);
        if (record.status === 'up_to_date') {
          if (record.lastSuccessAt === record.lastAttemptAt) summary.updated += 1;
          else summary.skipped += 1;
        } else if (record.status === 'unsupported_filesystem') summary.unsupported += 1;
        else if (
          record.status === 'failed' ||
          record.status === 'permission_denied' ||
          record.status === 'conflict' ||
          record.status === 'file_unavailable'
        ) {
          summary.failed += 1;
        } else {
          summary.skipped += 1;
        }
      }

      for (const prior of [...store.projections]) {
        if (eligibleIds.has(prior.documentId)) continue;
        if (opts?.documentId && prior.documentId !== opts.documentId) continue;
        if (opts?.categoryId && !prior.categoryIds.includes(opts.categoryId)) continue;
        if (prior.status === 'not_managed') continue;
        const next = await markUnmanaged(prior, Boolean(opts?.cleanupUnmanaged));
        upsertProjection(store, next);
      }

      writeStore(root, store);
      return { ok: true, summary, store };
    } finally {
      syncRunning = false;
    }
  },

  async getDocumentAdsPreview(documentId: string): Promise<{
    ok: true;
    eligible: boolean;
    absolutePath?: string;
    status?: DocumentAdsProjectionRecord;
    proposed?: MccDocumentAdsPayload;
    currentMcc?: string | null;
    currentMfe?: string | null;
  } | { ok: false; message: string }> {
    const root = libraryService.assertOpen();
    const libraryId = resolveLibraryId(root);
    const catalogue = documentsService.get() as DocumentsCatalogue;
    const store = readStore(root, libraryId);
    const eligible = listEligibleDocumentFiles({
      libraryId,
      catalogue,
      store,
      resolveAbsolutePath: resolveUnderRoot,
    }).find((f) => f.documentId === documentId);

    if (!eligible) {
      const prior = store.projections.find((p) => p.documentId === documentId);
      return {
        ok: true,
        eligible: false,
        status: prior,
      };
    }

    const policy = resolveCategoryPolicy(store, eligible.categoryIds[0]!);
    const plan = buildDocumentAdsProjection({ file: eligible, policy });
    let currentMcc: string | null = null;
    let currentMfe: string | null = null;
    try {
      if (fs.existsSync(eligible.absolutePath)) {
        currentMcc = (await readStreamText(eligible.absolutePath, MCC_DOCUMENT_STREAM)) || null;
        currentMfe = (await readStreamText(eligible.absolutePath, MFE_META_STREAM)) || null;
      }
    } catch {
      /* soft */
    }

    return {
      ok: true,
      eligible: true,
      absolutePath: eligible.absolutePath,
      status: store.projections.find((p) => p.documentId === documentId),
      proposed: plan.mccDocument,
      currentMcc,
      currentMfe,
    };
  },

  exportMfeMetadataPack(): { ok: true; pack: ReturnType<typeof buildMfeMetadataPack> } {
    libraryService.assertOpen();
    return { ok: true, pack: buildMfeMetadataPack() };
  },

  platformSupportsAds(): boolean {
    return adsSupportedOnPlatform();
  },
};
