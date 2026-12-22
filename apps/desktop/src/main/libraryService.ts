import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  rebuildIndex,
  readIndex,
  getIndexLookup,
  invalidateIndexCache,
  validateLibrary,
  LibraryQuery,
  atomicWriteJson,
  computeRevisionToken,
  computeRevisionTokenFromBuffer,
  incrementalRebuild,
  invalidateSnapshotCache,
  libraryFileSlug,
  noteCachedRecord,
  patchIndexedDisplayOrder,
  archiveEntity,
  deleteEntity,
  moveAssetToIp,
  reconcilePromotionEditorialSave,
  transitionPromotionApproval,
  findProductRoot,
  libraryInsideProductError,
  relocatedLibraryRoot,
  renameSyncWithRetry,
  type DeleteEntityResult,
} from '@mmg/domain';
import { migrateBlogLibrary } from './journalLayout.js';
import {
  generateEntityId,
  SCHEMA_VERSION,
  ENTITY_TYPE_PREFIX,
  type EntityType,
  type PromotionRecord,
} from '@mmg/schemas';
import type {
  CoverageRow,
  CreateEntityInput,
  EntityDetail,
  EntitySummary,
  FindingRow,
  LibraryStatus,
  OpenLibraryResult,
  PromotionReviewInput,
  SaveEntityInput,
  SaveEntityResult,
} from '../shared/contracts.js';
import { libraryRootOverride } from './libraryAccess/context.js';
import { confineToRoot } from './libraryAccess/paths.js';

type CachedRecordEntry = {
  mtimeMs: number;
  size: number;
  record: Record<string, unknown>;
  revision: string;
};

export class LibraryService {
  private root: string | null = null;
  private fixtureMode = false;
  private version = 1;
  private recordCache = new Map<string, CachedRecordEntry>();
  private batchDepth = 0;
  private batchRoot: string | null = null;
  private batchPaths = new Set<string>();

  /** Monotonic counter bumped on library open/close/mutation/external-sync for downstream caches. */
  getVersion(): number {
    return this.version;
  }

  private bumpVersion(): void {
    this.version += 1;
  }

  /**
   * Coalesce multiple save/create calls into a single incremental index rebuild at the end.
   * Avoids rewriting `.generated/index.json` N times during multi-entity writes (e.g. workforce persist).
   */
  runBatch<T>(fn: () => T): T {
    this.batchDepth += 1;
    try {
      return fn();
    } finally {
      this.batchDepth = Math.max(0, this.batchDepth - 1);
      if (this.batchDepth === 0 && this.batchPaths.size > 0 && this.batchRoot) {
        const root = this.batchRoot;
        const paths = [...this.batchPaths];
        this.batchPaths.clear();
        this.batchRoot = null;
        incrementalRebuild(root, paths, { sweepMissing: false });
        this.bumpVersion();
      } else if (this.batchDepth === 0) {
        this.batchPaths.clear();
        this.batchRoot = null;
      }
    }
  }

  private scheduleIncrementalRebuild(root: string, filePath: string): void {
    if (this.batchDepth > 0) {
      this.batchRoot = root;
      this.batchPaths.add(filePath);
      return;
    }
    incrementalRebuild(root, [filePath], { sweepMissing: false });
  }

  private readCachedRecord(
    absolutePath: string,
    clone = true,
  ): { record: Record<string, unknown>; revision: string } | null {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(absolutePath);
    } catch {
      this.recordCache.delete(absolutePath);
      return null;
    }
    const cached = this.recordCache.get(absolutePath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return {
        record: clone ? structuredClone(cached.record) : cached.record,
        revision: cached.revision,
      };
    }
    let raw: Buffer;
    let record: Record<string, unknown>;
    try {
      raw = fs.readFileSync(absolutePath);
      record = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
    } catch {
      this.recordCache.delete(absolutePath);
      return null;
    }
    const revision = computeRevisionTokenFromBuffer(raw, stat);
    syncSlugFromFolder(record, absolutePath);
    this.recordCache.set(absolutePath, { mtimeMs: stat.mtimeMs, size: stat.size, record, revision });
    return {
      record: clone ? structuredClone(record) : record,
      revision,
    };
  }

  private cacheWrittenRecord(absolutePath: string, record: Record<string, unknown>, revision: string): void {
    try {
      const stat = fs.statSync(absolutePath);
      const copy = structuredClone(record);
      syncSlugFromFolder(copy, absolutePath);
      this.recordCache.set(absolutePath, { mtimeMs: stat.mtimeMs, size: stat.size, record: copy, revision });
    } catch {
      this.recordCache.delete(absolutePath);
    }
  }

  /** The open library, or the library pinned to the current remote request. */
  private activeRoot(): string | null {
    return libraryRootOverride() ?? this.root;
  }

  getRoot(): string | null {
    return this.activeRoot();
  }

  isFixture(): boolean {
    return this.fixtureMode;
  }

  assertOpen(): string {
    const root = this.activeRoot();
    if (!root) throw new Error('No library open');
    return root;
  }

  open(root: string, opts?: { fixture?: boolean }): OpenLibraryResult {
    const productRoot = findProductRoot(path.dirname(fileURLToPath(import.meta.url)));
    const resolved = relocatedLibraryRoot(root, productRoot);
    const blocked = libraryInsideProductError(resolved, productRoot);
    if (blocked) return { ok: false, error: blocked };
    const manifest = path.join(resolved, 'mmg.json');
    if (!fs.existsSync(manifest)) {
      return { ok: false, error: `Not a valid library root (missing mmg.json): ${resolved}` };
    }
    // Local libraries (including new businesses and demos) never require a device licence.
    // Device Access Manager only gates pairing to a remote home library.
    this.root = resolved;
    this.fixtureMode = Boolean(opts?.fixture);
    this.recordCache.clear();
    this.bumpVersion();
    const moved = migrateBlogLibrary(resolved);
    const hasExistingIndex = !moved && !opts?.fixture && Boolean(readIndex(resolved));
    if (hasExistingIndex) {
      // Avoid blocking Electron startup on a full synchronous library re-scan when a valid index exists.
      setImmediate(() => {
        if (this.root === resolved) {
          try {
            rebuildIndex(resolved);
            this.bumpVersion();
          } catch {
            // Non-fatal background refresh.
          }
        }
      });
    } else {
      rebuildIndex(resolved, moved ? { fresh: true } : undefined);
    }
    return { ok: true, status: this.status() };
  }

  close(): void {
    this.root = null;
    this.fixtureMode = false;
    this.recordCache.clear();
    this.bumpVersion();
  }

  status(): LibraryStatus {
    const root = this.activeRoot();
    if (!root) {
      return {
        open: false,
        root: null,
        libraryId: null,
        name: null,
        entityCount: 0,
        isFixture: false,
        location: 'local',
        availability: 'closed',
      };
    }
    const index = readIndex(root) ?? rebuildIndex(root);
    let name: string | null = null;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, 'mmg.json'), 'utf8')) as {
        name?: string;
      };
      name = manifest.name ?? null;
    } catch {
      name = null;
    }
    return {
      open: true,
      root,
      libraryId: index.libraryId,
      name,
      entityCount: index.entities.length,
      isFixture: this.fixtureMode,
      location: 'local',
      placeLabel: 'This computer',
      ownerLabel: 'This computer',
      availability: 'ready',
    };
  }

  validate(): { ok: boolean; findings: FindingRow[] } {
    const root = this.assertOpen();
    const result = validateLibrary(root);
    return { ok: result.ok, findings: result.findings };
  }

  rebuild(): { entityCount: number } {
    const root = this.assertOpen();
    this.recordCache.clear();
    const index = rebuildIndex(root, { fresh: true });
    this.bumpVersion();
    return { entityCount: index.entities.length };
  }

  /** Apply external filesystem changes via the incremental path (undefined = full sync). */
  applyExternalChanges(changedPaths?: string[]): void {
    const root = this.assertOpen();
    if (!changedPaths) this.recordCache.clear();
    else {
      for (const p of changedPaths) this.recordCache.delete(path.resolve(p));
    }
    incrementalRebuild(root, changedPaths);
    this.bumpVersion();
  }

  /** Raw generated index (entities + coverage + findings) for read-only analytics. */
  getIndex() {
    const root = this.assertOpen();
    return readIndex(root) ?? rebuildIndex(root);
  }

  private getLookup(root: string) {
    let lookup = getIndexLookup(root);
    if (!lookup) {
      rebuildIndex(root);
      lookup = getIndexLookup(root);
    }
    return lookup!;
  }

  query(input: { entityType?: string; ipId?: string }): EntitySummary[] {
    const root = this.activeRoot();
    // Closed is an empty library, not a failure. Callers (boot, Workforce) read
    // before a library is chosen; throwing here is logged as an IPC error.
    if (!root) return [];
    const lookup = this.getLookup(root);
    let rows = input.entityType
      ? (lookup.byType.get(input.entityType) ?? [])
      : lookup.index.entities;
    if (input.ipId) rows = rows.filter((r) => r.ipId === input.ipId);
    return rows.map((row) => enrichSummary(root, toSummary(row), row.path));
  }

  get(id: string): EntityDetail | null {
    const root = this.assertOpen();
    const lookup = this.getLookup(root);
    const summaryRow = lookup.byId.get(id);
    if (!summaryRow) return null;
    const absolutePath = path.resolve(root, summaryRow.path);
    const loaded = this.readCachedRecord(absolutePath);
    if (!loaded) return null;
    const summary = enrichSummary(root, toSummary(summaryRow), summaryRow.path, loaded.record);
    return {
      summary,
      record: loaded.record,
      absolutePath,
      revision: loaded.revision,
    };
  }

  /**
   * High-throughput read-only batch fetch by entityType. Resolves the index once and returns
   * cached record references without per-entity index lookups or deep cloning. Callers must
   * not mutate returned `record` objects in place.
   */
  getRecordsByTypeReadonly(
    entityType: string,
  ): Array<{ id: string; title: string; record: Record<string, unknown>; revision: string }> {
    const root = this.assertOpen();
    const lookup = this.getLookup(root);
    const rows = lookup.byType.get(entityType);
    if (!rows || rows.length === 0) return [];
    const results: Array<{ id: string; title: string; record: Record<string, unknown>; revision: string }> = [];
    for (const row of rows) {
      const loaded = this.readCachedRecord(path.resolve(root, row.path), false);
      if (!loaded) continue;
      results.push({ id: row.id, title: row.title ?? '', record: loaded.record, revision: loaded.revision });
    }
    return results;
  }

  readMarkdown(candidate: string): string | null {
    const root = this.assertOpen();
    const absolute = path.isAbsolute(candidate) ? candidate : path.join(root, candidate);
    const normalised = confineToRoot(root, absolute);
    if (!fs.existsSync(normalised) || !normalised.endsWith('.md')) return null;
    return fs.readFileSync(normalised, 'utf8');
  }

  save(
    input: SaveEntityInput,
    options: { allowPromotionApprovalTransition?: boolean; replace?: boolean } = {},
  ): SaveEntityResult {
    const root = this.assertOpen();
    const existing = this.get(input.id);
    if (!existing) {
      return { ok: false, code: 'not_found', message: `Entity not found: ${input.id}` };
    }

    // Merge onto the on-disk record so partial patches (e.g. displayOrder reorder)
    // and IPC round-trips cannot drop required fields or invent invalid shapes.
    // Callers writing a full canonical record (e.g. workforceService.persist) pass
    // `replace: true` so cleared/deleted optional keys are removed instead of
    // resurrected from `existing.record`, while preserving schema/envelope metadata.
    // Slug is never taken from the client — the discovered folder name owns it.
    const rawMerged = options.replace
      ? {
          ...(existing.record.$schema !== undefined ? { $schema: existing.record.$schema } : {}),
          ...(existing.record.schemaVersion !== undefined ? { schemaVersion: existing.record.schemaVersion } : {}),
          ...(existing.record.entityType !== undefined ? { entityType: existing.record.entityType } : {}),
          ...(existing.record.createdAt !== undefined ? { createdAt: existing.record.createdAt } : {}),
          ...input.record,
        }
      : { ...existing.record, ...input.record };
    const merged = coerceEntityRecord(rawMerged);
    delete merged.slug;
    const entityType = existing.summary.entityType;
    let record = coerceEntityRecord({ ...merged });
    if (entityType === 'promotion') {
      const previous = existing.record as unknown as PromotionRecord;
      const candidate = record as unknown as PromotionRecord;
      if (!options.allowPromotionApprovalTransition) {
        if (typeof previous.approvalState === 'string') {
          candidate.approvalState = previous.approvalState;
        } else {
          delete candidate.approvalState;
        }
      }
      record = reconcilePromotionEditorialSave(previous, candidate) as unknown as Record<
        string,
        unknown
      >;
    }
    syncSlugFromFolder(record, existing.absolutePath);

    let manifestPath = existing.absolutePath;

    // Asset → different IP class: move folder first, then write (avoids split-brain).
    const oldIpId = entityType === 'asset' && typeof existing.record.ipId === 'string' ? existing.record.ipId : null;
    const newIpId = entityType === 'asset' && typeof record.ipId === 'string' ? record.ipId : null;
    if (oldIpId && newIpId && oldIpId !== newIpId) {
      const index = readIndex(root) ?? rebuildIndex(root);
      const targetIp = index.entities.find((e) => e.id === newIpId && e.entityType === 'ip');
      if (!targetIp) {
        return { ok: false, code: 'write_failed', message: `Target IP class not found: ${newIpId}` };
      }
      const targetSlug = targetIp.path.split('/')[1];
      if (!targetSlug) {
        return { ok: false, code: 'write_failed', message: 'Target IP path is invalid' };
      }

      // Honour revision on the pre-move file before touching the filesystem.
      const currentRev = computeRevisionToken(existing.absolutePath);
      if (input.expectedRevision !== undefined && currentRev !== input.expectedRevision) {
        return {
          ok: false,
          code: 'stale_revision',
          message: 'File changed on disk since it was loaded',
          currentRevision: currentRev,
        };
      }

      const moved = moveAssetToIp(root, existing.absolutePath, targetSlug);
      if (!moved.ok) {
        return { ok: false, code: 'write_failed', message: moved.message };
      }
      manifestPath = moved.newAbsolutePath;
      syncSlugFromFolder(record, manifestPath);
    }

    const result = atomicWriteJson({
      absolutePath: manifestPath,
      record,
      // After a relocate the path changed; content revision was checked above when needed.
      expectedRevision:
        manifestPath === existing.absolutePath ? input.expectedRevision : undefined,
      backup: true,
    });

    if (!result.ok) {
      return {
        ok: false,
        code: result.code,
        message: result.findings?.map((f) => f.message).filter(Boolean).join('; ') || result.message,
        findings: result.findings,
        currentRevision: result.currentRevision,
      };
    }

    if (manifestPath !== existing.absolutePath) {
      this.recordCache.delete(path.resolve(existing.absolutePath));
      this.cacheWrittenRecord(path.resolve(manifestPath), record, result.revision);
      invalidateSnapshotCache(root);
      invalidateIndexCache(root);
      rebuildIndex(root, { fresh: true });
      this.bumpVersion();
    } else if (
      displayOrderOnlyChange(existing.record, record) &&
      noteCachedRecord(root, manifestPath, record) &&
      patchIndexedDisplayOrder(
        root,
        existing.summary.id,
        typeof record.displayOrder === 'number' ? record.displayOrder : undefined,
      )
    ) {
      this.cacheWrittenRecord(path.resolve(manifestPath), record, result.revision);
      this.bumpVersion();
      // Order-only edits skip the full coverage rebuild. The file and the cache match.
    } else {
      this.cacheWrittenRecord(path.resolve(manifestPath), record, result.revision);
      this.scheduleIncrementalRebuild(root, manifestPath);
      this.bumpVersion();
    }

    if (this.batchDepth > 0) {
      const relativePath = path.relative(root, manifestPath).replaceAll('\\', '/');
      return {
        ok: true,
        detail: {
          summary: enrichSummary(root, { ...existing.summary, path: relativePath }, relativePath, record),
          record: structuredClone(record),
          absolutePath: path.resolve(manifestPath),
          revision: result.revision,
        },
      };
    }

    const detail = this.get(input.id);
    if (!detail) {
      return { ok: false, code: 'write_failed', message: 'Saved but entity could not be reloaded' };
    }
    return { ok: true, detail };
  }

  reviewPromotion(input: PromotionReviewInput): SaveEntityResult {
    const existing = this.get(input.promotionId);
    if (!existing || existing.summary.entityType !== 'promotion') {
      return {
        ok: false,
        code: 'not_found',
        message: `Promotion not found: ${input.promotionId}`,
      };
    }
    const transition = transitionPromotionApproval(
      existing.record as unknown as PromotionRecord,
      input.action,
    );
    if (!transition.ok) {
      return {
        ok: false,
        code: 'validation_failed',
        message: transition.reason,
      };
    }
    const saved = this.save(
      {
        id: input.promotionId,
        expectedRevision: input.expectedRevision,
        record: { approvalState: transition.to },
      },
      { allowPromotionApprovalTransition: true },
    );
    if (saved.ok && transition.to === 'approved') {
      try {
        const { hitlService } = require('./hitlService.js') as typeof import('./hitlService.js');
        hitlService.syncPromotionApproval(saved.detail.record as unknown as PromotionRecord);
      } catch {
        // HITL sync is best-effort; promotion approval still stands.
      }
    }
    return saved;
  }

  create(input: CreateEntityInput): SaveEntityResult {
    const root = this.assertOpen();
    const record = { ...input.record };
    if (typeof record.schemaVersion !== 'string') record.schemaVersion = SCHEMA_VERSION;
    if (typeof record.$schema !== 'string') {
      record.$schema = `mmg://schemas/${input.entityType}/1.0.0`;
    }
    if (typeof record.entityType !== 'string') record.entityType = input.entityType;
    if (typeof record.id !== 'string') {
      record.id = generateEntityId(ENTITY_TYPE_PREFIX[input.entityType as EntityType] ?? 'ASSET');
    }
    // Approval is only reachable through reviewPromotion, never on create.
    if (input.entityType === 'promotion' && record.approvalState != null) {
      record.approvalState = 'draft';
    }

    const absolutePath = this.resolveCreatePath(root, input, record);
    if (fs.existsSync(absolutePath)) {
      return {
        ok: false,
        code: 'write_failed',
        message: `Target already exists: ${absolutePath}`,
      };
    }

    const result = atomicWriteJson({ absolutePath, record, backup: false });
    if (!result.ok) {
      return {
        ok: false,
        code: result.code,
        message: result.message,
        findings: result.findings,
      };
    }

    this.cacheWrittenRecord(path.resolve(absolutePath), record, result.revision);
    this.scheduleIncrementalRebuild(root, absolutePath);
    this.bumpVersion();

    if (this.batchDepth > 0) {
      const relativePath = path.relative(root, absolutePath).replaceAll('\\', '/');
      const summary: EntitySummary = {
        id: String(record.id),
        entityType: String(record.entityType),
        path: relativePath,
        title: typeof record.title === 'string' ? record.title : typeof record.name === 'string' ? record.name : undefined,
        status: typeof record.status === 'string' ? record.status : undefined,
      };
      return {
        ok: true,
        detail: {
          summary: enrichSummary(root, summary, relativePath, record),
          record: structuredClone(record),
          absolutePath: path.resolve(absolutePath),
          revision: result.revision,
        },
      };
    }

    const detail = this.get(String(record.id));
    if (!detail) {
      return { ok: false, code: 'write_failed', message: 'Created but entity could not be reloaded' };
    }
    return { ok: true, detail };
  }

  writeMarkdown(candidate: string, contents: string): { ok: boolean; message?: string } {
    const root = this.assertOpen();
    const absolute = path.isAbsolute(candidate) ? candidate : path.join(root, candidate);
    let normalised: string;
    try {
      normalised = confineToRoot(root, absolute);
    } catch {
      return { ok: false, message: 'Path escapes authorised library root' };
    }
    if (!normalised.endsWith('.md')) {
      return { ok: false, message: 'Only Markdown (.md) files may be written here' };
    }
    fs.mkdirSync(path.dirname(normalised), { recursive: true });
    const temp = `${normalised}.${process.pid}.mcc-tmp`;
    fs.writeFileSync(temp, contents, 'utf8');
    renameSyncWithRetry(temp, normalised);
    return { ok: true };
  }

  remove(id: string, mode: 'archive' | 'delete'): DeleteEntityResult {
    const root = this.assertOpen();
    const detail = this.get(id);
    if (!detail) return { ok: false, message: `Entity not found: ${id}` };
    const result = mode === 'archive'
      ? archiveEntity(root, detail.absolutePath)
      : deleteEntity(root, detail.absolutePath);
    if (result.ok) {
      this.recordCache.delete(path.resolve(detail.absolutePath));
      invalidateSnapshotCache(root);
      invalidateIndexCache(root);
      rebuildIndex(root, { fresh: true });
      this.bumpVersion();
    }
    return result;
  }

  /**
   * Remove many entities in a single pass with ONE index rebuild at the end.
   * `'purge'` permanently deletes ephemeral telemetry files inside the open library root.
   */
  removeBatch(ids: readonly string[], mode: 'archive' | 'delete' | 'purge'): { removed: number } {
    if (ids.length === 0) return { removed: 0 };
    const root = this.assertOpen();
    const lookup = this.getLookup(root);
    let removed = 0;
    for (const id of ids) {
      const row = lookup.byId.get(id);
      if (!row) continue;
      const absolutePath = path.resolve(root, row.path);
      if (mode === 'purge') {
        try {
          const confined = confineToRoot(root, absolutePath);
          if (fs.existsSync(confined)) {
            fs.unlinkSync(confined);
            this.recordCache.delete(confined);
            removed += 1;
          }
        } catch {
          // Ignore already-removed or inaccessible telemetry files.
        }
      } else {
        const result = mode === 'archive'
          ? archiveEntity(root, absolutePath)
          : deleteEntity(root, absolutePath);
        if (result.ok) {
          this.recordCache.delete(absolutePath);
          removed += 1;
        }
      }
    }
    if (removed > 0) {
      invalidateSnapshotCache(root);
      invalidateIndexCache(root);
      rebuildIndex(root, { fresh: true });
      this.bumpVersion();
    }
    return { removed };
  }

  coverage(assetId?: string): CoverageRow[] {
    const root = this.activeRoot();
    if (!root) return [];
    const index = readIndex(root) ?? rebuildIndex(root);
    return new LibraryQuery(index).coverage(assetId);
  }

  findings(): FindingRow[] {
    const root = this.activeRoot();
    if (!root) return [];
    const index = readIndex(root) ?? rebuildIndex(root);
    return index.findings;
  }

  resolveAuthorisedPath(absolutePath: string): string {
    return confineToRoot(this.assertOpen(), absolutePath);
  }

  private resolveCreatePath(
    root: string,
    input: CreateEntityInput,
    record: Record<string, unknown>,
  ): string {
    const id = String(record.id);
    switch (input.entityType) {
      case 'company': {
        return path.join(root, 'company', 'company.json');
      }
      case 'ip': {
        const slug = requireSlug(String(record.slug ?? ''), 'slug');
        return path.join(root, 'ip', slug, 'ip.json');
      }
      case 'source': {
        const assetDir = requireSlug(input.assetDir, 'assetDir');
        return path.join(root, assetDir, 'sources', `${id}.json`);
      }
      case 'asset': {
        const ipSlug = requireSlug(input.ipSlug, 'ipSlug');
        const slug = requireSlug(String(record.slug ?? ''), 'slug');
        return path.join(root, 'ip', ipSlug, 'assets', slug, 'asset.json');
      }
      case 'publication': {
        const assetDir = requireSlug(input.assetDir, 'assetDir');
        return path.join(root, assetDir, 'publications', `${id}.json`);
      }
      case 'promotion': {
        const assetDir = requireSlug(input.assetDir, 'assetDir');
        return path.join(root, assetDir, 'promotions', `${id}.json`);
      }
      case 'marketing_idea':
        return path.join(root, 'marketing', 'ideas', `${id}.json`);
      case 'marketing_profile':
        return path.join(root, 'marketing', 'profiles', `${id}.json`);
      case 'relationship': {
        const assetDir = requireSlug(input.assetDir, 'assetDir');
        return path.join(root, assetDir, 'relationships', `${id}.json`);
      }
      case 'project': {
        const ipSlug = requireSlug(input.ipSlug, 'ipSlug');
        return path.join(root, 'ip', ipSlug, 'projects', `${id}.json`);
      }
      case 'sprint': {
        return path.join(root, 'sprints', `${id}.json`);
      }
      case 'task': {
        // Library-level todos live under tasks/; IP-scoped work under ip/<slug>/tasks/.
        if (input.ipSlug && input.ipSlug.trim()) {
          const ipSlug = requireSlug(input.ipSlug, 'ipSlug');
          return path.join(root, 'ip', ipSlug, 'tasks', `${id}.json`);
        }
        return path.join(root, 'tasks', `${id}.json`);
      }
      case 'campaign': {
        const ipSlug = requireSlug(input.ipSlug, 'ipSlug');
        const slug = requireSlug(String(record.slug ?? id.toLowerCase()), 'slug');
        return path.join(root, 'ip', ipSlug, 'campaigns', slug, 'campaign.json');
      }
      case 'provider':
        return path.join(root, 'providers', `${id}.json`);
      case 'rights':
        return path.join(root, 'jobs', 'rights', `${id}.json`);
      case 'job_request':
        return path.join(root, 'jobs', 'requests', `${id}.json`);
      case 'job_proposal':
        return path.join(root, 'jobs', 'proposals', `${id}.json`);
      case 'engagement':
        return path.join(root, 'jobs', 'engagements', `${id}.json`);
      case 'milestone':
        return path.join(root, 'jobs', 'milestones', `${id}.json`);
      case 'submission':
        return path.join(root, 'jobs', 'submissions', `${id}.json`);
      case 'review':
        return path.join(root, 'jobs', 'reviews', `${id}.json`);
      case 'revision':
        return path.join(root, 'jobs', 'revisions', `${id}.json`);
      case 'payment':
        return path.join(root, 'jobs', 'payments', `${id}.json`);
      case 'metric_definition':
        return path.join(root, 'metrics', 'definitions', `${id}.json`);
      case 'metric_observation':
        return path.join(root, 'metrics', 'observations', `${id}.json`);
      case 'organisation':
        return path.join(root, 'contacts', 'organisations', `${id}.json`);
      case 'contact':
        return path.join(root, 'contacts', 'people', `${id}.json`);
      case 'decision':
        return path.join(root, 'operations', 'decisions', `${id}.json`);
      case 'version':
        return path.join(root, 'operations', 'versions', `${id}.json`);
      case 'release':
        return path.join(root, 'operations', 'releases', `${id}.json`);
      case 'distribution':
        return path.join(root, 'operations', 'distributions', `${id}.json`);
      case 'report':
        return path.join(root, 'reports', `${id}.json`);
      case 'import_session':
        return path.join(root, 'inbox', 'import-sessions', `${id}.json`);
      case 'journal_article': {
        const article = record.article && typeof record.article === 'object' ? record.article as { slug?: unknown } : {};
        const blogId = typeof record.blogId === 'string' ? record.blogId : '';
        const blog = blogId ? this.get(blogId) : null;
        const blogName = blog && typeof blog.record.slug === 'string' && blog.record.slug
          ? blog.record.slug
          : blog && typeof blog.record.title === 'string'
            ? blog.record.title
            : 'meaningfulness-journal';
        const blogSlug = libraryFileSlug(String(record.blogSlug ?? blogName), 'blog');
        const articleSlug = libraryFileSlug(typeof article.slug === 'string' ? article.slug : id, 'article');
        return path.join(root, 'blogs', blogSlug, `${articleSlug}.json`);
      }
      case 'org_unit':
        return path.join(root, 'workforce', 'units', `${id}.json`);
      case 'position':
        return path.join(root, 'workforce', 'positions', `${id}.json`);
      case 'employee':
        return path.join(root, 'workforce', 'employees', `${id}.json`);
      case 'assignment_team':
        return path.join(root, 'workforce', 'teams', `${id}.json`);
      case 'workforce_proposal':
        return path.join(root, 'workforce', 'proposals', `${id}.json`);
      case 'workforce_plan':
        return path.join(root, 'workforce', 'plans', `${id}.json`);
      case 'workforce_execution':
        return path.join(root, 'workforce', 'executions', `${id}.json`);
      case 'workforce_event':
        return path.join(root, 'workforce', 'events', `${id}.json`);
      case 'budget_policy':
        return path.join(root, 'workforce', 'budgets', `${id}.json`);
      case 'capability_gap':
        return path.join(root, 'workforce', 'gaps', `${id}.json`);
      case 'agent_intent':
        return path.join(root, 'workforce', 'intents', `${id}.json`);
      default:
        throw new Error(`Unsupported create type`);
    }
  }
}

function requireSlug(value: string | undefined, name: string): string {
  if (!value || value.includes('..') || path.isAbsolute(value)) {
    throw new Error(`Invalid ${name}`);
  }
  return value.replaceAll('\\', '/');
}

/** True when the only difference is displayOrder. Other edits take the full index path. */
function displayOrderOnlyChange(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): boolean {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  let orderChanged = false;
  for (const key of keys) {
    if (key === 'displayOrder') {
      if (before.displayOrder !== after.displayOrder) orderChanged = true;
      continue;
    }
    if (!sameRecordValue(before[key], after[key])) return false;
  }
  return orderChanged;
}

function sameRecordValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a == null || b == null) return false;
  if (typeof a !== 'object') return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Normalize fields that often break AJV after IPC / form edits. */
function coerceEntityRecord(record: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...record };
  for (const key of Object.keys(next)) {
    const raw = next[key];
    // Employee records explicitly allow `title: ""` (inherit attached position title),
    // while `title` remains a required string property in `employee.schema.json`.
    if (key === 'title' && raw === '' && next.entityType === 'employee') {
      continue;
    }
    // null / '' / undefined from the editor or replace saves means "clear this optional field"
    if (raw === '' || raw === null || raw === undefined) {
      delete next[key];
      continue;
    }
  }
  if ('displayOrder' in next) {
    const raw = next.displayOrder;
    if (raw === '' || raw === null || raw === undefined) {
      delete next.displayOrder;
    } else {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(n)) delete next.displayOrder;
      else next.displayOrder = Math.max(0, Math.round(n));
    }
  }
  return next;
}

/**
 * Compound entities live in a named folder (`…/<folder>/asset.json` etc.).
 * The folder name is discovered from disk; `slug` in JSON is only a mirror for schema.
 */
function syncSlugFromFolder(record: Record<string, unknown>, absolutePath: string): void {
  const base = path.basename(absolutePath).toLowerCase();
  if (base !== 'asset.json' && base !== 'ip.json' && base !== 'campaign.json') return;
  const folder = path.basename(path.dirname(absolutePath));
  if (folder && folder !== '.' && folder !== '..') {
    record.slug = folder;
  }
}

function enrichSummary(
  root: string,
  summary: EntitySummary,
  relativePath: string,
  record?: Record<string, unknown>,
): EntitySummary {
  const needsAssetType = summary.entityType === 'asset' && !summary.assetType;
  const needsCode = summary.entityType === 'asset' && !summary.code;
  const needsDisplayOrder =
    (summary.entityType === 'ip' || summary.entityType === 'asset') &&
    typeof summary.displayOrder !== 'number';
  if (!needsAssetType && !needsCode && !needsDisplayOrder) return summary;
  try {
    const body =
      record ??
      (JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8')) as Record<string, unknown>);
    let next = summary;
    if (needsAssetType && typeof body.assetType === 'string') {
      next = { ...next, assetType: body.assetType };
    }
    if (needsCode) {
      const code = codeFromAssetRecord(body);
      if (code) next = { ...next, code };
    }
    if (needsDisplayOrder && typeof body.displayOrder === 'number') {
      next = { ...next, displayOrder: body.displayOrder };
    }
    // Also lift path links while the record is already open (avoids a second read).
    if (summary.entityType === 'asset') {
      if (
        !next.lsmProject &&
        typeof body.lsmProject === 'string' &&
        body.lsmProject.trim()
      ) {
        next = { ...next, lsmProject: body.lsmProject.trim() };
      }
      if (
        !next.externalAssetFolder &&
        typeof body.externalAssetFolder === 'string' &&
        body.externalAssetFolder.trim()
      ) {
        next = { ...next, externalAssetFolder: body.externalAssetFolder.trim() };
      }
    }
    return next;
  } catch {
    // leave blank
  }
  return summary;
}

function codeFromAssetRecord(record: Record<string, unknown>): string | undefined {
  if (typeof record.code === 'string' && record.code.trim()) return record.code.trim();
  const extensions = record.extensions;
  if (extensions && typeof extensions === 'object' && !Array.isArray(extensions)) {
    const catalogCode = (extensions as Record<string, unknown>).catalogCode;
    if (typeof catalogCode === 'string' && catalogCode.trim()) return catalogCode.trim();
  }
  return undefined;
}

function toSummary(row: {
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
  lsmProject?: string;
  externalAssetFolder?: string;
  externalLinks?: EntitySummary['externalLinks'];
  openLink?: EntitySummary['openLink'];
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
}): EntitySummary {
  return {
    id: row.id,
    entityType: row.entityType,
    path: row.path,
    title: row.title,
    status: row.status,
    priority: row.priority,
    ipId: row.ipId,
    assetId: row.assetId,
    assetType: row.assetType,
    code: row.code,
    displayOrder: row.displayOrder,
    lsmProject: row.lsmProject,
    externalAssetFolder: row.externalAssetFolder,
    externalLinks: row.externalLinks,
    openLink: row.openLink,
    health: row.health,
    phase: row.phase,
    nextAction: row.nextAction,
    urgency: row.urgency,
    dueAt: row.dueAt,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    scheduledAt: row.scheduledAt,
    publishedAt: row.publishedAt,
    projectId: row.projectId,
    campaignId: row.campaignId,
    approvalState: row.approvalState,
    channel: row.channel,
    destinationKey: row.destinationKey,
    transportStatus: row.transportStatus,
    transportOutOfSync: row.transportOutOfSync,
    tags: row.tags,
    channels: row.channels,
    marketingProfileId: row.marketingProfileId,
    sourceIdeaId: row.sourceIdeaId,
    metricId: row.metricId,
    promotionId: row.promotionId,
    observedAt: row.observedAt,
  };
}

export const libraryService = new LibraryService();
