import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDeterministicZipBuffer } from '../../packages/domain/src/contextSeeds/zipReader.js';
import { catalogueById } from '@mmg/domain/capabilityDiscovery';
import {
  PRINCIPAL_CONTEXT_TOOL_NAMES,
  executePrincipalContextTool,
  type PrincipalContextToolView,
} from '@mmg/domain/agentSurfaces';
import {
  addPrincipalUpdateProposal,
  applyPrincipalVaultZipImport,
  buildOwnerReviewQueue,
  createDefaultAccessPolicy,
  createEmptyReviewStore,
  decidePrincipalUpdateProposal,
  detectTemporalConflicts,
  evaluateNoteAccess,
  exportPrincipalVaultToDirectory,
  exportPrincipalVaultToZip,
  grantAdviserAccess,
  loadPrincipalVaultNotes,
  previewPrincipalVaultZipImport,
  recordOwnerReviewDecision,
  revokeAdviserAccess,
  routePrincipalContext,
  runPrincipalContextBenchmark,
  searchPrincipalNotes,
  type PrincipalCallerContext,
} from '@mmg/domain/principalContext';

const REAL_V04_ZIP = 'c:/Users/domin/Downloads/BCC_Principal_Context_Vault_v0.4.zip';
const HAS_REAL_V04_ZIP = fs.existsSync(REAL_V04_ZIP);

const tmpDirs: string[] = [];
function makeTmpDir(prefix = 'bcc-pcv-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup race on Windows
    }
  }
});

describe('Principal Context Vault — ZIP security & synthetic ingestion (Part C2)', () => {
  it('rejects executable payloads and path traversal inside ZIP archives', () => {
    const dir = makeTmpDir();
    const execZip = path.join(dir, 'malicious-exec.zip');
    fs.writeFileSync(
      execZip,
      buildDeterministicZipBuffer([
        { relativePath: 'vault/00-Start/START.md', bytes: Buffer.from('# Hi\n', 'utf8') },
        { relativePath: 'vault/payload.exe', bytes: Buffer.from('MZ', 'utf8') },
      ]),
    );
    expect(() => previewPrincipalVaultZipImport({ zipPath: execZip })).toThrow(/executable|script/i);

    const traversalZip = path.join(dir, 'malicious-traversal.zip');
    fs.writeFileSync(
      traversalZip,
      buildDeterministicZipBuffer([
        { relativePath: '../outside.md', bytes: Buffer.from('# Escape\n', 'utf8') },
      ]),
    );
    expect(() => previewPrincipalVaultZipImport({ zipPath: traversalZip })).toThrow(/traversal/i);
  });

  it('registers cap.principal.context in Capability Discovery and enforces tool permissions', () => {
    const cap = catalogueById('cap.principal.context');
    expect(cap).toBeDefined();
    expect(cap?.implementationStatus).toBe('verified');
    expect(cap?.operations.some((o) => o.id === 'principal-context.retrieve')).toBe(true);
    expect(PRINCIPAL_CONTEXT_TOOL_NAMES).toContain('preparePrincipalContextBrief');
    expect(PRINCIPAL_CONTEXT_TOOL_NAMES).toContain('proposePrincipalContextUpdate');

    const mockView: PrincipalContextToolView = {
      getStatus: () => ({ vaults: [], activeVaultId: null }),
      searchContext: () => ({ results: [], deniedCount: 3 }),
      readNote: () => ({ ok: false, reason: 'Denied' }),
      prepareContextBrief: () => ({ ok: false, message: 'No vault' }),
      listReviewQueue: () => ({ items: [], count: 0 }),
      proposeUpdate: (args) => ({
        ok: true,
        proposal: {
          proposalId: 'pcprop_1',
          vaultId: 'v1',
          kind: args.kind,
          proposedTitle: args.proposedTitle,
          proposedContent: args.proposedContent,
          rationale: args.rationale,
          proposedBy: 'adviser',
          proposedAt: new Date().toISOString(),
          status: 'pending-owner-review',
        },
      }),
    };

    const res = executePrincipalContextTool(mockView, 'proposePrincipalContextUpdate', {
      kind: 'clarification',
      proposedTitle: 'Clarify review cadence',
      proposedContent: 'Prefer concise summaries during release weeks.',
      rationale: 'Observed in release review.',
    });
    expect(res.ok).toBe(true);
    expect((res.data as { proposal: { status: string } }).proposal.status).toBe('pending-owner-review');
  });
});

describe.skipIf(!HAS_REAL_V04_ZIP)('Principal Context Vault — Real BCC_Principal_Context_Vault_v0.4.zip End-to-End', () => {
  const owner = {
    principalId: 'principal_owner',
    displayName: 'Principal Owner',
    roleTitle: 'Founder',
  };

  it('imports all 34 Markdown files faithfully, preserves frontmatter/links, and is idempotent on reimport', () => {
    const libRoot = makeTmpDir('bcc-pcv-real-');
    const preview = previewPrincipalVaultZipImport({ zipPath: REAL_V04_ZIP });
    expect(preview.ok).toBe(true);
    expect(preview.totalMarkdownFiles).toBe(34);
    expect(preview.rootPrefixStripped).toBe(true);
    expect(preview.detectedVersion).toBe('v0.4');
    expect(preview.counts.added).toBe(34);

    const first = applyPrincipalVaultZipImport({
      libraryRoot: libRoot,
      businessLibraryId: 'lib_mmg',
      zipPath: REAL_V04_ZIP,
      owner,
    });
    expect(first.vault.documentCount).toBe(34);
    expect(first.report.added).toBe(34);
    expect(first.notes.length).toBe(34);

    // Inspect persisted files directly from disk (no fake success)
    const reloaded = loadPrincipalVaultNotes(libRoot, first.vault);
    expect(reloaded.length).toBe(34);

    const hardNote = reloaded.find((n) => n.relativePath === '08-Personal-Experience/It-Is-Hard-to-Be-Me.md');
    expect(hardNote).toBeDefined();
    expect(hardNote?.frontmatter.basis).toBe('mixed');
    expect(hardNote?.frontmatter.review).toBe('owner-review-required');
    expect(hardNote?.frontmatter.access).toBe('owner-private');
    expect(hardNote?.sensitivity).toBe('highly-sensitive');
    expect(hardNote?.links.some((l) => !l.broken && l.target === 'Systems-Architecture-and-Conceptual-Unity')).toBe(true);

    // Idempotent reimport creates 0 duplicates and 0 updates
    const second = applyPrincipalVaultZipImport({
      libraryRoot: libRoot,
      businessLibraryId: 'lib_mmg',
      zipPath: REAL_V04_ZIP,
      owner,
      existingVault: first.vault,
      existingNotes: reloaded,
    });
    expect(second.vault.documentCount).toBe(34);
    expect(second.report.added).toBe(0);
    expect(second.report.updated).toBe(0);
    expect(second.report.unchanged).toBe(34);

    // Local owner edit protection: never silently overwrite
    const editedNote = reloaded.find((n) => n.relativePath === '04-Collaboration-and-Judgment/Collaboration-Contract.md')!;
    const modifiedNotes = reloaded.map((n) =>
      n.docId === editedNote.docId
        ? { ...n, rawMarkdown: `${n.rawMarkdown}\n\nOwner local addition.\n`, contentHash: 'modified_local_hash', locallyModified: true }
        : n,
    );
    const conflictPreview = previewPrincipalVaultZipImport({
      zipPath: REAL_V04_ZIP,
      existingVault: first.vault,
      existingNotes: modifiedNotes,
    });
    expect(conflictPreview.counts.conflicts).toBe(1);
    const third = applyPrincipalVaultZipImport({
      libraryRoot: libRoot,
      businessLibraryId: 'lib_mmg',
      zipPath: REAL_V04_ZIP,
      owner,
      existingVault: first.vault,
      existingNotes: modifiedNotes,
    });
    expect(third.report.skippedConflicts).toBe(1);
  });

  it('enforces privacy, multi-business isolation, sensitive-note gating, and instant revocation', () => {
    const libRoot = makeTmpDir('bcc-pcv-privacy-');
    const { vault, notes } = applyPrincipalVaultZipImport({
      libraryRoot: libRoot,
      businessLibraryId: 'lib_mmg',
      zipPath: REAL_V04_ZIP,
      owner,
    });

    let policy = createDefaultAccessPolicy({
      vaultId: vault.vaultId,
      businessLibraryId: 'lib_mmg',
      ownerPrincipalId: owner.principalId,
    });

    const devCaller: PrincipalCallerContext = {
      callerKind: 'agent',
      callerId: 'emp_dev_1',
      callerRole: 'software-engineer',
      businessLibraryId: 'lib_mmg',
    };
    const adviserCaller: PrincipalCallerContext = {
      callerKind: 'agent',
      callerId: 'emp_cos_1',
      callerRole: 'chief-of-staff',
      businessLibraryId: 'lib_mmg',
    };
    const otherBusinessOwner: PrincipalCallerContext = {
      callerKind: 'owner',
      callerId: owner.principalId,
      businessLibraryId: 'lib_other_business',
    };

    // Default owner-private blocks both dev and ungranted adviser
    expect(searchPrincipalNotes({ policy, notes, caller: devCaller, query: 'values' }).results).toHaveLength(0);
    expect(searchPrincipalNotes({ policy, notes, caller: adviserCaller, query: 'values' }).results).toHaveLength(0);
    // Other business library is strictly isolated
    expect(searchPrincipalNotes({ policy, notes, caller: otherBusinessOwner, query: 'values' }).results).toHaveLength(0);

    // Grant adviser access WITHOUT sensitive consent
    policy = grantAdviserAccess(policy, {
      granteeType: 'role',
      granteeId: 'chief-of-staff',
      granteeLabel: 'Chief of Staff',
      allowHighlySensitive: false,
      grantedBy: owner.principalId,
    });

    const hardNote = notes.find((n) => n.relativePath === '08-Personal-Experience/It-Is-Hard-to-Be-Me.md')!;
    expect(evaluateNoteAccess(policy, hardNote, adviserCaller, { allowHighlySensitiveForTask: true }).allowed).toBe(false);

    // Strategic advice works for authorised adviser without leaking sensitive reflection
    const strat = routePrincipalContext({
      vaultId: vault.vaultId,
      policy,
      notes,
      request: {
        taskObjective: 'Evaluate whether this new project is worth pursuing',
        caller: adviserCaller,
      },
    });
    expect(strat.shouldUsePersonalContext).toBe(true);
    expect(strat.selected.length).toBeGreaterThan(0);
    expect(strat.selected.some((s) => s.relativePath.includes('It-Is-Hard-to-Be-Me'))).toBe(false);

    // Revocation immediately blocks future retrieval and increments policyEpoch
    const prevEpoch = policy.policyEpoch;
    policy = revokeAdviserAccess(policy, 'chief-of-staff', 'Access revoked by principal');
    expect(policy.policyEpoch).toBeGreaterThan(prevEpoch);
    const afterRevoke = routePrincipalContext({
      vaultId: vault.vaultId,
      policy,
      notes,
      request: {
        taskObjective: 'Evaluate whether this new project is worth pursuing',
        caller: adviserCaller,
      },
    });
    expect(afterRevoke.selected).toHaveLength(0);
  });

  it('supports Owner Review Queue, claim-level decisions, temporal conflicts, proposals, and Obsidian export round-trip', () => {
    const libRoot = makeTmpDir('bcc-pcv-review-');
    const { vault, notes } = applyPrincipalVaultZipImport({
      libraryRoot: libRoot,
      businessLibraryId: 'lib_mmg',
      zipPath: REAL_V04_ZIP,
      owner,
    });

    let store = createEmptyReviewStore(vault.vaultId);
    const queue = buildOwnerReviewQueue(notes, store);
    expect(queue.length).toBeGreaterThanOrEqual(30);
    // Priority items linked from 90-Review/Owner-Review-Queue.md appear at the top
    expect(queue[0]?.priorityFromQueueNote).toBe(true);

    // Claim-level review decision on a mixed note preserves history without rewriting the whole note
    const hardNote = notes.find((n) => n.relativePath === '08-Personal-Experience/It-Is-Hard-to-Be-Me.md')!;
    const rev = recordOwnerReviewDecision(store, hardNote, {
      newState: 'owner-confirmed',
      claimRef: 'What the user actually confirmed',
      reason: 'Confirmed direct statements while leaving assistant metaphors as interpretive.',
      reviewer: owner.displayName,
    });
    store = rev.store;
    expect(rev.updatedMarkdown).toBeUndefined(); // claim-level decision does not bulk-confirm the mixed note
    expect(store.decisions).toHaveLength(1);

    // Temporal conflict detection
    const conflicts = detectTemporalConflicts(
      vault.vaultId,
      notes,
      'Actually, keep communication brief and concise today, skip the deep dive.',
    );
    expect(conflicts.length).toBeGreaterThan(0);

    // Agent update proposal workflow
    const propRes = addPrincipalUpdateProposal(store, {
      kind: 'clarification',
      targetPath: '04-Collaboration-and-Judgment/Communication-Style-and-Corrections.md',
      proposedTitle: 'Release-week brevity preference',
      proposedContent: 'Prefer bullet summaries during active release windows.',
      rationale: 'Requested by principal during release.',
      proposedBy: 'Chief of Staff',
    });
    store = decidePrincipalUpdateProposal(propRes.store, propRes.proposal.proposalId, 'approved', owner.displayName);
    expect(store.proposals[0]?.status).toBe('approved');

    // Obsidian-compatible export to directory and ZIP round-trip
    const exportDir = makeTmpDir('bcc-pcv-export-dir-');
    const dirOut = exportPrincipalVaultToDirectory({ targetDir: exportDir, notes });
    expect(dirOut.exportedFiles.length).toBe(34);

    const exportZipPath = path.join(makeTmpDir('bcc-pcv-export-zip-'), 'exported_v0.4.zip');
    const zipOut = exportPrincipalVaultToZip({
      targetZipPath: exportZipPath,
      wrapperFolder: 'BCC_Principal_Context_Vault_v0.4',
      notes,
    });
    expect(zipOut.exportedFiles.length).toBe(34);
    const rePreview = previewPrincipalVaultZipImport({ zipPath: exportZipPath });
    expect(rePreview.totalMarkdownFiles).toBe(34);
  });

  it('passes 100% of the Part J Principal Context Quality, Epistemic, Privacy & Relevance Benchmark', () => {
    const libRoot = makeTmpDir('bcc-pcv-bench-');
    const { vault, notes } = applyPrincipalVaultZipImport({
      libraryRoot: libRoot,
      businessLibraryId: 'lib_mmg',
      zipPath: REAL_V04_ZIP,
      owner,
    });
    const policy = createDefaultAccessPolicy({
      vaultId: vault.vaultId,
      businessLibraryId: 'lib_mmg',
      ownerPrincipalId: owner.principalId,
    });

    const report = runPrincipalContextBenchmark({ vault, policy, notes });
    expect(report.cases.filter((c) => !c.passed)).toEqual([]);
    expect(report.totalCases).toBe(10);
    expect(report.passedCases).toBe(10);
    expect(report.passRate).toBe(100);
    expect(report.precisionScore).toBe(100);
    expect(report.privacyCompliance).toBe(true);
    expect(report.epistemicCompliance).toBe(true);
  });
});
