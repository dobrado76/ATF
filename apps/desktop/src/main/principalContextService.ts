/**
 * Owning desktop main-process service for Principal Context Vaults (Iteration 46).
 * Reuses existing libraryService and @mmg/domain/principalContext + @mmg/domain/wiki atomic writers.
 * Enforces backend permissions BEFORE retrieval and invalidates caches on policy/revocation changes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { dialog } from 'electron';
import {
  addPrincipalUpdateProposal,
  applyPrincipalVaultZipImport,
  buildOwnerReviewQueue,
  createAuditEntry,
  createDefaultAccessPolicy,
  createEmptyReviewStore,
  decidePrincipalUpdateProposal,
  evaluateNoteAccess,
  exportPrincipalVaultToDirectory,
  exportPrincipalVaultToZip,
  filterAuthorisedNotes,
  grantAdviserAccess,
  loadPrincipalVaultNotes,
  previewPrincipalVaultZipImport,
  recordOwnerReviewDecision,
  resolveInside,
  restrictNotePath,
  revokeAdviserAccess,
  routePrincipalContext,
  runPrincipalContextBenchmark,
  searchPrincipalNotes,
  sha256,
  writeAtomic,
  type AccessAuditEntry,
  type ContextPreviewResult,
  type EvidenceBasis,
  type OwnerReviewStore,
  type PrincipalAccessPolicy,
  type PrincipalCallerContext,
  type PrincipalIdentity,
  type PrincipalNote,
  type PrincipalUpdateProposal,
  type PrincipalVaultMetadata,
  type ReviewState,
} from '@mmg/domain/principalContext';
import type { PrincipalContextToolView } from '@mmg/domain/agentSurfaces';
import { isRemoteCaller } from './libraryAccess/context.js';
import { FOLDER_STAYS_MESSAGE } from './libraryAccess/policy.js';
import { libraryService } from './libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

type PrincipalRegistryStore = {
  vaults: PrincipalVaultMetadata[];
  activeVaultId: string | null;
  updatedAt: string;
};

type PrincipalPoliciesStore = {
  policies: Record<string, PrincipalAccessPolicy>;
  updatedAt: string;
};

type PrincipalReviewsStore = {
  reviews: Record<string, OwnerReviewStore>;
  updatedAt: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function openRoot(): { libraryRoot: string; businessLibraryId: string } | { ok: false; message: string } {
  const libraryRoot = libraryService.getRoot();
  if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
  let businessLibraryId = path.basename(libraryRoot);
  try {
    const libJson = path.join(libraryRoot, 'library.json');
    if (fs.existsSync(libJson)) {
      const parsed = JSON.parse(fs.readFileSync(libJson, 'utf8')) as {
        id?: string;
        name?: string;
        owner?: string;
        organisationName?: string;
      };
      businessLibraryId = parsed.id || parsed.organisationName || parsed.owner || parsed.name || businessLibraryId;
    }
  } catch {
    // fallback to folder name
  }
  return { libraryRoot, businessLibraryId };
}

function dataDir(libraryRoot: string): string {
  return resolveInside(libraryRoot, 'data/principal-context');
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, value: unknown): void {
  writeAtomic(filePath, Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8'));
}

function readRegistry(libraryRoot: string): PrincipalRegistryStore {
  return readJsonFile<PrincipalRegistryStore>(path.join(dataDir(libraryRoot), 'registry.json'), {
    vaults: [],
    activeVaultId: null,
    updatedAt: nowIso(),
  });
}

function writeRegistry(libraryRoot: string, store: PrincipalRegistryStore): void {
  writeJsonFile(path.join(dataDir(libraryRoot), 'registry.json'), { ...store, updatedAt: nowIso() });
}

function readPolicies(libraryRoot: string): PrincipalPoliciesStore {
  return readJsonFile<PrincipalPoliciesStore>(path.join(dataDir(libraryRoot), 'policies.json'), {
    policies: {},
    updatedAt: nowIso(),
  });
}

function writePolicies(libraryRoot: string, store: PrincipalPoliciesStore): void {
  writeJsonFile(path.join(dataDir(libraryRoot), 'policies.json'), { ...store, updatedAt: nowIso() });
}

function readReviews(libraryRoot: string): PrincipalReviewsStore {
  return readJsonFile<PrincipalReviewsStore>(path.join(dataDir(libraryRoot), 'reviews.json'), {
    reviews: {},
    updatedAt: nowIso(),
  });
}

function writeReviews(libraryRoot: string, store: PrincipalReviewsStore): void {
  writeJsonFile(path.join(dataDir(libraryRoot), 'reviews.json'), { ...store, updatedAt: nowIso() });
}

const MAX_AUDIT_ENTRIES = 200;

function appendAudit(libraryRoot: string, entry: AccessAuditEntry): void {
  const filePath = path.join(dataDir(libraryRoot), 'audit.jsonl');
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const lines = existing ? existing.split(/\r?\n/).filter(Boolean) : [];
  lines.push(JSON.stringify(entry));
  const bounded = lines.slice(-MAX_AUDIT_ENTRIES);
  writeAtomic(filePath, Buffer.from(bounded.join('\n') + '\n', 'utf8'));
}

function readAuditEntries(libraryRoot: string, limit = 80): AccessAuditEntry[] {
  const filePath = path.join(dataDir(libraryRoot), 'audit.jsonl');
  if (!fs.existsSync(filePath)) return [];
  try {
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
    return lines
      .slice(-limit)
      .reverse()
      .map((l) => JSON.parse(l) as AccessAuditEntry);
  } catch {
    return [];
  }
}

class PrincipalContextService {
  /** Cache keyed by `${vaultId}:${policyEpoch}:${callerKey}:${queryKey}` — invalidated automatically on policyEpoch bump. */
  private readonly previewCache = new Map<string, ContextPreviewResult>();

  private invalidateCacheForVault(vaultId: string): void {
    for (const key of this.previewCache.keys()) {
      if (key.startsWith(`${vaultId}:`)) this.previewCache.delete(key);
    }
  }

  private resolveVault(
    libraryRoot: string,
    businessLibraryId: string,
    vaultId?: string,
  ): {
    registry: PrincipalRegistryStore;
    vault: PrincipalVaultMetadata;
    policy: PrincipalAccessPolicy;
    reviewStore: OwnerReviewStore;
    notes: PrincipalNote[];
  } | null {
    const registry = readRegistry(libraryRoot);
    const id = vaultId || registry.activeVaultId || registry.vaults[0]?.vaultId;
    const vault = registry.vaults.find((v) => v.vaultId === id);
    if (!vault) return null;

    const policies = readPolicies(libraryRoot);
    const policy =
      policies.policies[vault.vaultId] ??
      createDefaultAccessPolicy({
        vaultId: vault.vaultId,
        businessLibraryId,
        ownerPrincipalId: vault.owner.principalId,
      });

    const reviews = readReviews(libraryRoot);
    const reviewStore = reviews.reviews[vault.vaultId] ?? createEmptyReviewStore(vault.vaultId);
    const notes = loadPrincipalVaultNotes(libraryRoot, vault, policy);
    return { registry, vault, policy, reviewStore, notes };
  }

  private ownerCaller(vault: PrincipalVaultMetadata, businessLibraryId: string): PrincipalCallerContext {
    return {
      callerKind: 'owner',
      callerId: vault.owner.principalId,
      callerLabel: vault.owner.displayName,
      businessLibraryId,
    };
  }

  async pickZipFile(): Promise<Result<{ zipPath: string | null }>> {
    if (isRemoteCaller()) return { ok: false, message: FOLDER_STAYS_MESSAGE };
    const picked = await dialog.showOpenDialog({
      title: 'Select Principal Context Vault ZIP',
      properties: ['openFile'],
      filters: [{ name: 'ZIP Archives', extensions: ['zip'] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return { ok: true, zipPath: null };
    return { ok: true, zipPath: picked.filePaths[0] };
  }

  previewZipImport(input: { zipPath: string; vaultId?: string }): Result<{ preview: ReturnType<typeof previewPrincipalVaultZipImport> }> {
    const root = openRoot();
    if ('ok' in root) return root;
    if (!input.zipPath || !fs.existsSync(input.zipPath)) {
      return { ok: false, message: `ZIP file not found: ${input.zipPath}` };
    }
    try {
      const existing = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
      const preview = previewPrincipalVaultZipImport({
        zipPath: input.zipPath,
        existingVault: existing?.vault ?? null,
        existingNotes: existing?.notes ?? [],
        policy: existing?.policy,
      });
      return { ok: true, preview };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  importZip(input: {
    zipPath: string;
    owner?: Partial<PrincipalIdentity>;
    overwriteConflicts?: boolean;
    removeMissing?: boolean;
    vaultId?: string;
  }): Result<{
    vault: PrincipalVaultMetadata;
    policy: PrincipalAccessPolicy;
    report: PrincipalVaultMetadata['importHistory'][number];
  }> {
    const root = openRoot();
    if ('ok' in root) return root;
    if (!input.zipPath || !fs.existsSync(input.zipPath)) {
      return { ok: false, message: `ZIP file not found: ${input.zipPath}` };
    }
    try {
      const existing = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
      const owner: PrincipalIdentity = {
        principalId: input.owner?.principalId?.trim() || existing?.vault.owner.principalId || 'principal_owner',
        displayName: input.owner?.displayName?.trim() || existing?.vault.owner.displayName || 'Principal Owner',
        roleTitle: input.owner?.roleTitle?.trim() || existing?.vault.owner.roleTitle || 'Founder / Principal',
      };

      const applied = applyPrincipalVaultZipImport({
        libraryRoot: root.libraryRoot,
        businessLibraryId: root.businessLibraryId,
        zipPath: input.zipPath,
        owner,
        existingVault: existing?.vault ?? null,
        existingNotes: existing?.notes ?? [],
        policy: existing?.policy,
        overwriteConflicts: input.overwriteConflicts,
        removeMissing: input.removeMissing,
      });

      const registry = readRegistry(root.libraryRoot);
      const nextVaults = [
        ...registry.vaults.filter((v) => v.vaultId !== applied.vault.vaultId),
        applied.vault,
      ];
      writeRegistry(root.libraryRoot, {
        vaults: nextVaults,
        activeVaultId: applied.vault.vaultId,
        updatedAt: nowIso(),
      });

      const policies = readPolicies(root.libraryRoot);
      const policy =
        policies.policies[applied.vault.vaultId] ??
        createDefaultAccessPolicy({
          vaultId: applied.vault.vaultId,
          businessLibraryId: root.businessLibraryId,
          ownerPrincipalId: owner.principalId,
        });
      policies.policies[applied.vault.vaultId] = policy;
      writePolicies(root.libraryRoot, policies);

      const reviews = readReviews(root.libraryRoot);
      if (!reviews.reviews[applied.vault.vaultId]) {
        reviews.reviews[applied.vault.vaultId] = createEmptyReviewStore(applied.vault.vaultId);
        writeReviews(root.libraryRoot, reviews);
      }

      this.invalidateCacheForVault(applied.vault.vaultId);
      appendAudit(
        root.libraryRoot,
        createAuditEntry({
          vaultId: applied.vault.vaultId,
          businessLibraryId: root.businessLibraryId,
          action: 'import',
          caller: this.ownerCaller(applied.vault, root.businessLibraryId),
          allowed: true,
          paths: applied.notes.map((n) => n.relativePath),
          reason: `Imported ${applied.report.sourceFileName} (${applied.report.added} added, ${applied.report.updated} updated, ${applied.report.unchanged} unchanged).`,
        }),
      );

      return { ok: true, vault: applied.vault, policy, report: applied.report };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  getStatus(): Result<{
    businessLibraryId: string;
    vaults: PrincipalVaultMetadata[];
    activeVaultId: string | null;
    activePolicy: PrincipalAccessPolicy | null;
    auditLog: AccessAuditEntry[];
  }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const registry = readRegistry(root.libraryRoot);
    const policies = readPolicies(root.libraryRoot);
    const activeId = registry.activeVaultId ?? registry.vaults[0]?.vaultId ?? null;
    const activePolicy = activeId ? (policies.policies[activeId] ?? null) : null;
    return {
      ok: true,
      businessLibraryId: root.businessLibraryId,
      vaults: registry.vaults,
      activeVaultId: activeId,
      activePolicy,
      auditLog: readAuditEntries(root.libraryRoot, 60),
    };
  }

  searchNotes(input: {
    vaultId?: string;
    caller?: PrincipalCallerContext;
    query?: string;
    category?: string;
    basis?: EvidenceBasis;
    review?: ReviewState;
    tag?: string;
    limit?: number;
  }): Result<{ results: ReturnType<typeof searchPrincipalNotes>['results']; deniedCount: number; categories: string[] }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: true, results: [], deniedCount: 0, categories: [] };

    const caller = input.caller ?? this.ownerCaller(resolved.vault, root.businessLibraryId);
    const searched = searchPrincipalNotes({
      policy: resolved.policy,
      notes: resolved.notes,
      caller,
      query: input.query,
      category: input.category,
      basis: input.basis,
      review: input.review,
      tag: input.tag,
      limit: input.limit,
    });
    const categories = [...new Set(searched.results.map((r) => r.category))].sort();
    return { ok: true, results: searched.results, deniedCount: searched.deniedCount, categories };
  }

  readNote(input: {
    vaultId?: string;
    pathOrDocId: string;
    caller?: PrincipalCallerContext;
  }): Result<{ note: PrincipalNote }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported in this library.' };

    const needle = input.pathOrDocId.replaceAll('\\', '/').toLowerCase();
    const note = resolved.notes.find(
      (n) => n.docId === input.pathOrDocId || n.relativePath.toLowerCase() === needle,
    );
    if (!note) return { ok: false, message: `Note not found: ${input.pathOrDocId}` };

    const caller = input.caller ?? this.ownerCaller(resolved.vault, root.businessLibraryId);
    const decision = evaluateNoteAccess(resolved.policy, note, caller, {
      allowHighlySensitiveForTask: Boolean(caller.explicitSensitiveConsent),
    });
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'read',
        caller,
        allowed: decision.allowed,
        paths: [note.relativePath],
        reason: decision.reason,
      }),
    );
    if (!decision.allowed) return { ok: false, message: decision.reason };
    return { ok: true, note };
  }

  saveNoteEdit(input: {
    vaultId?: string;
    relativePath: string;
    rawMarkdown: string;
  }): Result<{ note: PrincipalNote }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const destRoot = resolveInside(root.libraryRoot, `wiki/principal-context/${resolved.vault.vaultId}`);
    const targetFile = resolveInside(destRoot, input.relativePath);
    writeAtomic(targetFile, Buffer.from(input.rawMarkdown, 'utf8'));

    const existingNote = resolved.notes.find(
      (n) => n.relativePath.toLowerCase() === input.relativePath.replaceAll('\\', '/').toLowerCase(),
    );
    const docId = existingNote?.docId ?? resolved.vault.pathToDocId[input.relativePath];
    if (docId) {
      const newHash = sha256(input.rawMarkdown);
      const prev = resolved.vault.docHashes[docId];
      resolved.vault.docHashes[docId] = {
        importedHash: prev?.importedHash ?? newHash,
        currentHash: newHash,
        locallyModified: true,
      };
      writeRegistry(root.libraryRoot, resolved.registry);
    }

    this.invalidateCacheForVault(resolved.vault.vaultId);
    const reloaded = loadPrincipalVaultNotes(root.libraryRoot, resolved.vault, resolved.policy);
    const updated = reloaded.find(
      (n) => n.relativePath.toLowerCase() === input.relativePath.replaceAll('\\', '/').toLowerCase(),
    );
    if (!updated) return { ok: false, message: 'Saved note could not be reloaded.' };
    return { ok: true, note: updated };
  }

  deleteNote(input: { vaultId?: string; relativePath: string }): Result<{ deletedPath: string }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const destRoot = resolveInside(root.libraryRoot, `wiki/principal-context/${resolved.vault.vaultId}`);
    const targetFile = resolveInside(destRoot, input.relativePath);
    if (fs.existsSync(targetFile)) fs.unlinkSync(targetFile);

    const policies = readPolicies(root.libraryRoot);
    const nextPolicy = {
      ...resolved.policy,
      policyEpoch: resolved.policy.policyEpoch + 1,
      updatedAt: nowIso(),
    };
    policies.policies[resolved.vault.vaultId] = nextPolicy;
    writePolicies(root.libraryRoot, policies);

    const remaining = loadPrincipalVaultNotes(root.libraryRoot, resolved.vault, nextPolicy);
    resolved.vault.documentCount = remaining.length;
    resolved.vault.indexedCount = remaining.length;
    writeRegistry(root.libraryRoot, resolved.registry);

    this.invalidateCacheForVault(resolved.vault.vaultId);
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'delete',
        caller: this.ownerCaller(resolved.vault, root.businessLibraryId),
        allowed: true,
        paths: [input.relativePath],
        reason: 'Owner deleted note from Principal Context Vault and invalidated retrieval cache.',
      }),
    );
    return { ok: true, deletedPath: input.relativePath };
  }

  previewContext(input: {
    vaultId?: string;
    taskObjective: string;
    caller?: PrincipalCallerContext;
    categoryFilter?: string[];
    requiredBasis?: EvidenceBasis[];
    maxNotes?: number;
    maxTokens?: number;
    includeSensitiveIfRelevant?: boolean;
    currentExplicitInstruction?: string;
  }): Result<{ preview: ContextPreviewResult }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported in this library.' };

    const caller = input.caller ?? this.ownerCaller(resolved.vault, root.businessLibraryId);
    const cacheKey = `${resolved.vault.vaultId}:${resolved.policy.policyEpoch}:${caller.callerKind}:${caller.callerId}:${caller.callerRole ?? ''}:${caller.businessLibraryId}:${Boolean(caller.explicitSensitiveConsent)}:${input.taskObjective}:${input.currentExplicitInstruction ?? ''}:${Boolean(input.includeSensitiveIfRelevant)}`;
    const cached = this.previewCache.get(cacheKey);
    if (cached) return { ok: true, preview: cached };

    const preview = routePrincipalContext({
      vaultId: resolved.vault.vaultId,
      policy: resolved.policy,
      notes: resolved.notes,
      reviewStore: resolved.reviewStore,
      request: {
        vaultId: resolved.vault.vaultId,
        taskObjective: input.taskObjective,
        caller,
        categoryFilter: input.categoryFilter,
        requiredBasis: input.requiredBasis,
        maxNotes: input.maxNotes,
        maxTokens: input.maxTokens,
        includeSensitiveIfRelevant: input.includeSensitiveIfRelevant,
        currentExplicitInstruction: input.currentExplicitInstruction,
      },
    });

    this.previewCache.set(cacheKey, preview);
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'retrieve',
        caller,
        allowed: preview.selected.length > 0 || preview.deniedCount === 0,
        paths: preview.selected.map((s) => s.relativePath),
        reason: `Task (${preview.taskCategory}): selected ${preview.selected.length}, denied ${preview.deniedCount}`,
      }),
    );
    return { ok: true, preview };
  }

  getReviewQueue(input?: { vaultId?: string }): Result<{
    items: ReturnType<typeof buildOwnerReviewQueue>;
    store: OwnerReviewStore;
  }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input?.vaultId);
    if (!resolved) {
      return { ok: true, items: [], store: createEmptyReviewStore('none') };
    }
    const items = buildOwnerReviewQueue(resolved.notes, resolved.reviewStore);
    return { ok: true, items, store: resolved.reviewStore };
  }

  recordReviewDecision(input: {
    vaultId?: string;
    pathOrDocId: string;
    newState: ReviewState;
    newBasis?: EvidenceBasis;
    claimRef?: string;
    claimExcerpt?: string;
    revisedText?: string;
    clarification?: string;
    reason: string;
    reviewer?: string;
  }): Result<{ store: OwnerReviewStore }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const needle = input.pathOrDocId.replaceAll('\\', '/').toLowerCase();
    const note = resolved.notes.find(
      (n) => n.docId === input.pathOrDocId || n.relativePath.toLowerCase() === needle,
    );
    if (!note) return { ok: false, message: `Note not found: ${input.pathOrDocId}` };

    const res = recordOwnerReviewDecision(resolved.reviewStore, note, {
      newState: input.newState,
      newBasis: input.newBasis,
      claimRef: input.claimRef,
      claimExcerpt: input.claimExcerpt,
      revisedText: input.revisedText,
      clarification: input.clarification,
      reason: input.reason || `Marked ${input.newState}`,
      reviewer: input.reviewer || resolved.vault.owner.displayName,
    });

    if (res.updatedMarkdown) {
      this.saveNoteEdit({
        vaultId: resolved.vault.vaultId,
        relativePath: note.relativePath,
        rawMarkdown: res.updatedMarkdown,
      });
    }

    const reviews = readReviews(root.libraryRoot);
    reviews.reviews[resolved.vault.vaultId] = res.store;
    writeReviews(root.libraryRoot, reviews);

    // Update review queue count in registry
    const refreshedNotes = loadPrincipalVaultNotes(root.libraryRoot, resolved.vault, resolved.policy);
    resolved.vault.reviewQueueCount = refreshedNotes.filter((n) => n.frontmatter.review === 'owner-review-required').length;
    writeRegistry(root.libraryRoot, resolved.registry);

    this.invalidateCacheForVault(resolved.vault.vaultId);
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'review',
        caller: this.ownerCaller(resolved.vault, root.businessLibraryId),
        allowed: true,
        paths: [note.relativePath],
        reason: `Review decision: ${note.frontmatter.review} -> ${input.newState} (${input.claimRef ?? 'whole note'})`,
      }),
    );

    return { ok: true, store: res.store };
  }

  proposeUpdate(input: {
    vaultId?: string;
    kind: PrincipalUpdateProposal['kind'];
    targetPath?: string;
    proposedTitle: string;
    proposedContent: string;
    rationale: string;
    proposedBy: string;
  }): Result<{ proposal: PrincipalUpdateProposal }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const { store, proposal } = addPrincipalUpdateProposal(resolved.reviewStore, input);
    const reviews = readReviews(root.libraryRoot);
    reviews.reviews[resolved.vault.vaultId] = store;
    writeReviews(root.libraryRoot, reviews);
    return { ok: true, proposal };
  }

  decideProposal(input: {
    vaultId?: string;
    proposalId: string;
    decision: 'approved' | 'rejected';
    reviewer?: string;
    reviewNote?: string;
  }): Result<{ store: OwnerReviewStore }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const next = decidePrincipalUpdateProposal(
      resolved.reviewStore,
      input.proposalId,
      input.decision,
      input.reviewer || resolved.vault.owner.displayName,
      input.reviewNote,
    );
    const reviews = readReviews(root.libraryRoot);
    reviews.reviews[resolved.vault.vaultId] = next;
    writeReviews(root.libraryRoot, reviews);
    return { ok: true, store: next };
  }

  grantAccess(input: {
    vaultId?: string;
    granteeType: 'employee' | 'role';
    granteeId: string;
    granteeLabel: string;
    allowedCategories?: string[];
    allowHighlySensitive?: boolean;
    deniedPaths?: string[];
    grantedBy?: string;
  }): Result<{ policy: PrincipalAccessPolicy }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const next = grantAdviserAccess(resolved.policy, {
      ...input,
      grantedBy: input.grantedBy || resolved.vault.owner.displayName,
    });
    const policies = readPolicies(root.libraryRoot);
    policies.policies[resolved.vault.vaultId] = next;
    writePolicies(root.libraryRoot, policies);
    this.invalidateCacheForVault(resolved.vault.vaultId);
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'policy-change',
        caller: this.ownerCaller(resolved.vault, root.businessLibraryId),
        allowed: true,
        paths: [],
        reason: `Granted ${input.granteeType} "${input.granteeLabel}" access (sensitive=${Boolean(input.allowHighlySensitive)}).`,
      }),
    );
    return { ok: true, policy: next };
  }

  revokeAccess(input: { vaultId?: string; granteeId: string; reason?: string }): Result<{ policy: PrincipalAccessPolicy }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const next = revokeAdviserAccess(resolved.policy, input.granteeId, input.reason);
    const policies = readPolicies(root.libraryRoot);
    policies.policies[resolved.vault.vaultId] = next;
    writePolicies(root.libraryRoot, policies);
    this.invalidateCacheForVault(resolved.vault.vaultId);
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'revoke',
        caller: this.ownerCaller(resolved.vault, root.businessLibraryId),
        allowed: true,
        paths: [],
        reason: `Revoked access for "${input.granteeId}": ${input.reason ?? 'Owner revoked access'}`,
      }),
    );
    return { ok: true, policy: next };
  }

  restrictNote(input: { vaultId?: string; relativePath: string; restricted: boolean }): Result<{ policy: PrincipalAccessPolicy }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const next = restrictNotePath(resolved.policy, input.relativePath, input.restricted);
    const policies = readPolicies(root.libraryRoot);
    policies.policies[resolved.vault.vaultId] = next;
    writePolicies(root.libraryRoot, policies);
    this.invalidateCacheForVault(resolved.vault.vaultId);
    return { ok: true, policy: next };
  }

  clearAuditLog(): Result<{ cleared: number }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const filePath = path.join(dataDir(root.libraryRoot), 'audit.jsonl');
    const existing = readAuditEntries(root.libraryRoot, MAX_AUDIT_ENTRIES);
    if (fs.existsSync(filePath)) {
      writeAtomic(filePath, Buffer.from('', 'utf8'));
    }
    return { ok: true, cleared: existing.length };
  }

  async exportVault(input: {
    vaultId?: string;
    format: 'zip' | 'directory';
    targetPath?: string;
    caller?: PrincipalCallerContext;
  }): Promise<Result<{ targetPath: string; exportedCount: number }>> {
    if (isRemoteCaller()) return { ok: false, message: FOLDER_STAYS_MESSAGE };
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input.vaultId);
    if (!resolved) return { ok: false, message: 'No Principal Context Vault imported.' };

    const caller = input.caller ?? this.ownerCaller(resolved.vault, root.businessLibraryId);
    const { permitted } = filterAuthorisedNotes(resolved.policy, resolved.notes, caller, {
      allowHighlySensitiveForTask: caller.callerKind === 'owner' || Boolean(caller.explicitSensitiveConsent),
    });

    let targetPath = input.targetPath;
    if (!targetPath) {
      if (input.format === 'zip') {
        const saved = await dialog.showSaveDialog({
          title: 'Export Principal Context Vault (Obsidian ZIP)',
          defaultPath: `${resolved.vault.packageName}_${resolved.vault.version}.zip`,
          filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
        });
        if (saved.canceled || !saved.filePath) return { ok: false, message: 'Export cancelled.' };
        targetPath = saved.filePath;
      } else {
        const picked = await dialog.showOpenDialog({
          title: 'Choose Folder for Principal Context Export',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (picked.canceled || !picked.filePaths[0]) return { ok: false, message: 'Export cancelled.' };
        targetPath = picked.filePaths[0];
      }
    }

    if (input.format === 'zip') {
      const out = exportPrincipalVaultToZip({
        targetZipPath: targetPath,
        wrapperFolder: `${resolved.vault.packageName}_${resolved.vault.version}`,
        notes: permitted,
      });
      appendAudit(
        root.libraryRoot,
        createAuditEntry({
          vaultId: resolved.vault.vaultId,
          businessLibraryId: root.businessLibraryId,
          action: 'export',
          caller,
          allowed: true,
          paths: out.exportedFiles,
          reason: `Exported ${out.exportedFiles.length} notes to ZIP (${out.bytes} bytes).`,
        }),
      );
      return { ok: true, targetPath: out.targetZipPath, exportedCount: out.exportedFiles.length };
    }

    const out = exportPrincipalVaultToDirectory({ targetDir: targetPath, notes: permitted });
    appendAudit(
      root.libraryRoot,
      createAuditEntry({
        vaultId: resolved.vault.vaultId,
        businessLibraryId: root.businessLibraryId,
        action: 'export',
        caller,
        allowed: true,
        paths: out.exportedFiles,
        reason: `Exported ${out.exportedFiles.length} notes to Markdown directory.`,
      }),
    );
    return { ok: true, targetPath: out.targetDir, exportedCount: out.exportedFiles.length };
  }

  runBenchmark(input?: { vaultId?: string }): Result<{ report: ReturnType<typeof runPrincipalContextBenchmark> }> {
    const root = openRoot();
    if ('ok' in root) return root;
    const resolved = this.resolveVault(root.libraryRoot, root.businessLibraryId, input?.vaultId);
    if (!resolved) return { ok: false, message: 'Import a Principal Context Vault first before running the benchmark.' };
    const report = runPrincipalContextBenchmark({
      vault: resolved.vault,
      policy: resolved.policy,
      notes: resolved.notes,
    });
    return { ok: true, report };
  }

  /** Build a caller-bound agent tool view for workforceService tool execution. */
  toolViewForCaller(caller: {
    employeeId: string;
    role?: string;
    label?: string;
  }): PrincipalContextToolView {
    const root = openRoot();
    const businessLibraryId = 'ok' in root ? 'unknown' : root.businessLibraryId;
    const callerCtx: PrincipalCallerContext = {
      callerKind: 'agent',
      callerId: caller.employeeId,
      callerRole: caller.role,
      callerLabel: caller.label,
      businessLibraryId,
    };

    return {
      getStatus: () => {
        const res = this.getStatus();
        return res.ok ? { vaults: res.vaults, activeVaultId: res.activeVaultId } : { vaults: [], activeVaultId: null };
      },
      searchContext: (args) => {
        const res = this.searchNotes({ ...args, caller: callerCtx });
        return res.ok ? { results: res.results, deniedCount: res.deniedCount } : { results: [], deniedCount: 0 };
      },
      readNote: ({ pathOrDocId }) => {
        const res = this.readNote({ pathOrDocId, caller: callerCtx });
        if (!res.ok) return { ok: false, reason: res.message };
        const n = res.note;
        return {
          ok: true,
          note: {
            docId: n.docId,
            relativePath: n.relativePath,
            frontmatter: n.frontmatter,
            sensitivity: n.sensitivity,
            body: n.body,
            links: n.links,
            backlinks: n.backlinks,
            updatedAt: n.updatedAt,
          },
        };
      },
      prepareContextBrief: (args) => {
        const res = this.previewContext({ ...args, caller: callerCtx });
        return res.ok ? res.preview : { ok: false, message: res.message };
      },
      listReviewQueue: () => {
        const res = this.getReviewQueue();
        return res.ok ? { items: res.items, count: res.items.length } : { items: [], count: 0 };
      },
      proposeUpdate: (args) => {
        const res = this.proposeUpdate({
          ...args,
          proposedBy: caller.label || caller.employeeId,
        });
        return res.ok ? { ok: true, proposal: res.proposal } : { ok: false, message: res.message };
      },
    };
  }
}

export const principalContextService = new PrincipalContextService();
