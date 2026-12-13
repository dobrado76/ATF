import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileCheck2,
  FolderDown,
  Layers,
  Lock,
  Pencil,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { ProgressiveMarkdownView } from '../../components/ProgressiveMarkdownView';
import { flashStatus } from '../../state/statusBar';

type SubTab = 'overview' | 'browse' | 'preview' | 'privacy' | 'benchmark';

type VaultMeta = {
  vaultId: string;
  packageName: string;
  version: string;
  sourceFileName: string;
  owner: { principalId: string; displayName: string; roleTitle?: string };
  businessLibraryId: string;
  importedAt: string;
  updatedAt: string;
  documentCount: number;
  indexedCount: number;
  brokenLinkCount: number;
  reviewQueueCount: number;
};

type AccessGrant = {
  grantId: string;
  granteeType: 'employee' | 'role';
  granteeId: string;
  granteeLabel: string;
  allowedCategories: string[];
  allowHighlySensitive: boolean;
  grantedAt: string;
  revokedAt?: string;
  revocationReason?: string;
};

type AccessPolicy = {
  vaultId: string;
  businessLibraryId: string;
  ownerPrincipalId: string;
  defaultAccess: string;
  restrictedPaths: string[];
  highlySensitivePaths: string[];
  grants: AccessGrant[];
  policyEpoch: number;
};

type AuditEntry = {
  auditId: string;
  at: string;
  action: string;
  callerId: string;
  callerKind: string;
  allowed: boolean;
  noteCount: number;
  reason: string;
};

type SearchRow = {
  docId: string;
  relativePath: string;
  title: string;
  category: string;
  basis: string;
  review: string;
  access: string;
  sensitivity: string;
  tags: string[];
  score: number;
  snippet: string;
};

type NoteDetail = {
  docId: string;
  relativePath: string;
  rawMarkdown: string;
  body: string;
  sensitivity: string;
  locallyModified: boolean;
  frontmatter: {
    title: string;
    category: string;
    basis: string;
    review: string;
    access: string;
    updated?: string;
    source_scope?: string;
    tags: string[];
  };
  links: Array<{ target: string; resolvedPath?: string; broken: boolean }>;
  backlinks: Array<{ fromPath: string; fromTitle: string }>;
  sections: Array<{ id: string; heading: string; epistemicHint: string }>;
};

type ContextPreview = {
  vaultId: string;
  businessLibraryId: string;
  taskCategory: string;
  shouldUsePersonalContext: boolean;
  abstainReason?: string;
  authorityNotice: string;
  policyEpoch: number;
  selected: Array<{
    docId: string;
    relativePath: string;
    title: string;
    category: string;
    basis: string;
    review: string;
    sensitivity: string;
    sectionHeading?: string;
    excerpt: string;
    estimatedTokens: number;
    relevanceScore: number;
    selectionReason: string;
    epistemicWarning?: string;
    supersededConflict?: { currentInstruction: string; note: string };
  }>;
  excludedCount: number;
  deniedCount: number;
  totalEstimatedTokens: number;
  temporalConflicts: Array<{ conflictId: string; relativePath: string; olderStatement: string; currentInstruction: string }>;
};

type ReviewQueueItem = {
  docId: string;
  relativePath: string;
  title: string;
  category: string;
  basis: string;
  review: string;
  sensitivity: string;
  priorityFromQueueNote: boolean;
  sections: Array<{ id: string; heading: string; epistemicHint: string }>;
  decisionCount: number;
};

type BenchmarkReport = {
  ranAt: string;
  vaultVersion: string;
  totalCases: number;
  passedCases: number;
  passRate: number;
  precisionScore: number;
  privacyCompliance: boolean;
  epistemicCompliance: boolean;
  cases: Array<{
    id: string;
    category: string;
    title: string;
    passed: boolean;
    expectedSummary: string;
    actualSummary: string;
    tokenEstimate: number;
    failures: string[];
  }>;
};

const PREVIEW_PRESETS = [
  { label: 'Strategic opportunity', prompt: 'Evaluate whether this new project is worth pursuing' },
  { label: 'Challenge architecture', prompt: 'Challenge my architectural proposal' },
  { label: 'Personal experience', prompt: 'Help me articulate this difficult personal experience' },
  { label: 'TypeScript build error', prompt: 'Fix the failing TypeScript build' },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pcApi = () => (window as any).mmg?.principalContext;

export function PrincipalContextPanel() {
  const [tab, setTab] = useState<SubTab>('overview');
  const [busy, setBusy] = useState(false);
  const [businessLibraryId, setBusinessLibraryId] = useState('');
  const [vaults, setVaults] = useState<VaultMeta[]>([]);
  const [policy, setPolicy] = useState<AccessPolicy | null>(null);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);

  // Import state
  const [zipPath, setZipPath] = useState('');
  const [ownerName, setOwnerName] = useState('Principal Owner');
  const [ownerRole, setOwnerRole] = useState('Founder / Principal');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [zipPreview, setZipPreview] = useState<any>(null);

  // Browse state
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [basisFilter, setBasisFilter] = useState('');
  const [reviewFilter, setReviewFilter] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [searchResults, setSearchResults] = useState<SearchRow[]>([]);
  const [selectedNote, setSelectedNote] = useState<NoteDetail | null>(null);
  const [editingRaw, setEditingRaw] = useState<string | null>(null);

  // Context Preview state
  const [previewPrompt, setPreviewPrompt] = useState(PREVIEW_PRESETS[0]!.prompt);
  const [previewInstruction, setPreviewInstruction] = useState('');
  const [previewCallerMode, setPreviewCallerMode] = useState<'owner' | 'adviser' | 'unauthorised' | 'other-business'>('owner');
  const [previewSensitive, setPreviewSensitive] = useState(false);
  const [contextPreview, setContextPreview] = useState<ContextPreview | null>(null);

  // Review state (priority paths + pending count integrated into Browse & Search)
  const [reviewItems, setReviewItems] = useState<ReviewQueueItem[]>([]);

  // Access grant form
  const [granteeType, setGranteeType] = useState<'role' | 'employee'>('role');
  const [granteeId, setGranteeId] = useState('chief-of-staff');
  const [granteeLabel, setGranteeLabel] = useState('Chief of Staff');
  const [grantSensitive, setGrantSensitive] = useState(false);

  // Benchmark state
  const [benchmark, setBenchmark] = useState<BenchmarkReport | null>(null);

  const activeVault = vaults[0] ?? null;

  const refreshStatus = useCallback(async () => {
    const api = pcApi();
    if (!api) return;
    const res = await api.getStatus();
    if (res?.ok) {
      setBusinessLibraryId(res.businessLibraryId ?? '');
      setVaults(res.vaults ?? []);
      setPolicy(res.activePolicy ?? null);
      setAuditLog(res.auditLog ?? []);
    }
  }, []);

  const refreshSearch = useCallback(async () => {
    const api = pcApi();
    if (!api) return;
    const res = await api.searchNotes({
      query: query || undefined,
      category: categoryFilter || undefined,
      basis: basisFilter || undefined,
      review: reviewFilter || undefined,
    });
    if (res?.ok) {
      setSearchResults(res.results ?? []);
      if (res.categories?.length && !categoryFilter) setCategories(res.categories);
    }
  }, [query, categoryFilter, basisFilter, reviewFilter]);

  const refreshReview = useCallback(async () => {
    const api = pcApi();
    if (!api) return;
    const res = await api.getReviewQueue({});
    if (res?.ok) {
      setReviewItems(res.items ?? []);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    void refreshReview();
  }, [refreshStatus, refreshReview]);

  useEffect(() => {
    if (tab === 'browse') void refreshSearch();
  }, [tab, refreshSearch]);

  const handlePickZip = async () => {
    const api = pcApi();
    if (!api) return;
    const res = await api.pickZipFile();
    if (res?.ok && res.zipPath) {
      setZipPath(res.zipPath);
      const prev = await api.previewZipImport({ zipPath: res.zipPath });
      if (prev?.ok) setZipPreview(prev.preview);
      else flashStatus(prev?.message ?? 'ZIP preview failed.', 'warning');
    }
  };

  const handlePreviewZip = async () => {
    const api = pcApi();
    if (!api || !zipPath.trim()) return;
    setBusy(true);
    try {
      const prev = await api.previewZipImport({ zipPath: zipPath.trim() });
      if (prev?.ok) {
        setZipPreview(prev.preview);
        flashStatus(`Previewed ${prev.preview.totalMarkdownFiles} Markdown files.`, 'info');
      } else {
        flashStatus(prev?.message ?? 'ZIP preview failed.', 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImportZip = async () => {
    const api = pcApi();
    if (!api || !zipPath.trim()) return;
    setBusy(true);
    try {
      const res = await api.importZip({
        zipPath: zipPath.trim(),
        owner: {
          principalId: 'principal_owner',
          displayName: ownerName.trim() || 'Principal Owner',
          roleTitle: ownerRole.trim() || 'Founder / Principal',
        },
      });
      if (res?.ok) {
        setZipPreview(null);
        flashStatus(
          `Imported ${res.vault.documentCount} notes (${res.report.added} added, ${res.report.updated} updated, ${res.report.unchanged} unchanged).`,
          'info',
        );
        await refreshStatus();
        await refreshSearch();
        await refreshReview();
      } else {
        flashStatus(res?.message ?? 'Import failed.', 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenNote = async (pathOrDocId: string) => {
    const api = pcApi();
    if (!api) return;
    const res = await api.readNote({ pathOrDocId });
    if (res?.ok) {
      setSelectedNote(res.note);
      setEditingRaw(null);
    } else {
      flashStatus(res?.message ?? 'Could not open note.', 'warning');
    }
  };

  const handleSaveEdit = async () => {
    const api = pcApi();
    if (!api || !selectedNote || editingRaw === null) return;
    const res = await api.saveNoteEdit({
      relativePath: selectedNote.relativePath,
      rawMarkdown: editingRaw,
    });
    if (res?.ok) {
      setSelectedNote(res.note);
      setEditingRaw(null);
      flashStatus('Saved owner edit (protected from archive overwrite).', 'info');
      await refreshSearch();
    } else {
      flashStatus(res?.message ?? 'Save failed.', 'warning');
    }
  };

  const handleRunContextPreview = async (overridePrompt?: string) => {
    const api = pcApi();
    if (!api) return;
    const prompt = (overridePrompt ?? previewPrompt).trim();
    if (!prompt) return;
    setBusy(true);
    try {
      let caller: Record<string, unknown> | undefined;
      if (previewCallerMode === 'adviser') {
        caller = {
          callerKind: 'agent',
          callerId: 'preview_adviser',
          callerRole: granteeId || 'chief-of-staff',
          callerLabel: granteeLabel || 'Authorised Adviser',
          businessLibraryId,
          explicitSensitiveConsent: previewSensitive,
        };
      } else if (previewCallerMode === 'unauthorised') {
        caller = {
          callerKind: 'agent',
          callerId: 'preview_unauth_dev',
          callerRole: 'software-engineer',
          callerLabel: 'Unauthorised Developer',
          businessLibraryId,
          explicitSensitiveConsent: false,
        };
      } else if (previewCallerMode === 'other-business') {
        caller = {
          callerKind: 'owner',
          callerId: 'principal_owner',
          callerLabel: 'Other Business Library',
          businessLibraryId: `${businessLibraryId}__other`,
          explicitSensitiveConsent: false,
        };
      } else {
        caller = {
          callerKind: 'owner',
          callerId: activeVault?.owner.principalId ?? 'principal_owner',
          callerLabel: activeVault?.owner.displayName ?? 'Principal Owner',
          businessLibraryId,
          explicitSensitiveConsent: previewSensitive,
        };
      }

      const res = await api.previewContext({
        taskObjective: prompt,
        caller,
        includeSensitiveIfRelevant: previewSensitive,
        currentExplicitInstruction: previewInstruction.trim() || undefined,
      });
      if (res?.ok) setContextPreview(res.preview);
      else flashStatus(res?.message ?? 'Context preview failed.', 'warning');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewAction = async (
    pathOrDocId: string,
    newState: 'owner-confirmed' | 'rejected' | 'superseded' | 'revised',
    claimRef?: string,
  ) => {
    const api = pcApi();
    if (!api) return;
    const res = await api.recordReviewDecision({
      pathOrDocId,
      newState,
      claimRef,
      reason: `Owner marked ${newState}`,
    });
    if (res?.ok) {
      flashStatus(`Marked as ${newState}.`, 'info');
      const currentIdx = searchResults.findIndex((r) => r.relativePath === pathOrDocId || r.docId === pathOrDocId);
      const nextPending =
        reviewFilter === 'owner-review-required'
          ? searchResults[currentIdx + 1] ?? searchResults[currentIdx - 1] ?? null
          : null;
      await Promise.all([refreshReview(), refreshStatus(), refreshSearch()]);
      if (nextPending && nextPending.relativePath !== pathOrDocId) {
        await handleOpenNote(nextPending.relativePath);
      } else {
        await handleOpenNote(pathOrDocId);
      }
    } else {
      flashStatus(res?.message ?? 'Review decision failed.', 'warning');
    }
  };

  const handleGrantAccess = async () => {
    const api = pcApi();
    if (!api || !granteeId.trim()) return;
    const res = await api.grantAccess({
      granteeType,
      granteeId: granteeId.trim(),
      granteeLabel: granteeLabel.trim() || granteeId.trim(),
      allowHighlySensitive: grantSensitive,
    });
    if (res?.ok) {
      setPolicy(res.policy);
      flashStatus(`Granted access to ${granteeLabel || granteeId}.`, 'info');
      await refreshStatus();
    } else {
      flashStatus(res?.message ?? 'Grant failed.', 'warning');
    }
  };

  const handleRevokeAccess = async (id: string) => {
    const api = pcApi();
    if (!api) return;
    const res = await api.revokeAccess({ granteeId: id, reason: 'Owner revoked from Privacy & Access panel' });
    if (res?.ok) {
      setPolicy(res.policy);
      flashStatus(`Revoked access for ${id} (cache invalidated).`, 'info');
      await refreshStatus();
    } else {
      flashStatus(res?.message ?? 'Revoke failed.', 'warning');
    }
  };

  const handleClearAuditLog = async () => {
    const api = pcApi();
    if (!api) return;
    const res = await api.clearAuditLog();
    if (res?.ok) {
      setAuditLog([]);
      flashStatus(`Cleared ${res.cleared ?? 0} audit log entries.`, 'info');
    } else {
      flashStatus(res?.message ?? 'Failed to clear audit log.', 'warning');
    }
  };

  const handleExport = async (format: 'zip' | 'directory') => {
    const api = pcApi();
    if (!api) return;
    const res = await api.exportVault({ format });
    if (res?.ok) flashStatus(`Exported ${res.exportedCount} notes to ${res.targetPath}`, 'info');
    else if (res?.message !== 'Export cancelled.') flashStatus(res?.message ?? 'Export failed.', 'warning');
  };

  const handleRunBenchmark = async () => {
    const api = pcApi();
    if (!api) return;
    setBusy(true);
    try {
      const res = await api.runBenchmark({});
      if (res?.ok) {
        setBenchmark(res.report);
        flashStatus(`Benchmark complete: ${res.report.passedCases}/${res.report.totalCases} passed.`, 'info');
      } else {
        flashStatus(res?.message ?? 'Benchmark failed.', 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="kf-root" data-testid="principal-context-panel">
      {/* Uniform sub-navigation strip matching Knowledge Foundations */}
      <div className="kf-subnav" role="tablist" aria-label="Principal Context sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className={`folio-mode-tab${tab === 'overview' ? ' is-active' : ''}`}
          onClick={() => setTab('overview')}
          data-testid="pc-tab-overview"
        >
          <Layers size={14} /> Overview &amp; Import
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'browse'}
          className={`folio-mode-tab${tab === 'browse' ? ' is-active' : ''}`}
          onClick={() => setTab('browse')}
          data-testid="pc-tab-browse"
        >
          <BookOpen size={14} /> Browse &amp; Search{reviewItems.length > 0 ? ` (${reviewItems.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          className={`folio-mode-tab${tab === 'preview' ? ' is-active' : ''}`}
          onClick={() => setTab('preview')}
          data-testid="pc-tab-preview"
        >
          <Eye size={14} /> Context Preview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'privacy'}
          className={`folio-mode-tab${tab === 'privacy' ? ' is-active' : ''}`}
          onClick={() => setTab('privacy')}
          data-testid="pc-tab-privacy"
        >
          <Lock size={14} /> Privacy &amp; Access
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'benchmark'}
          className={`folio-mode-tab${tab === 'benchmark' ? ' is-active' : ''}`}
          onClick={() => setTab('benchmark')}
          data-testid="pc-tab-benchmark"
        >
          <Sparkles size={14} /> Benchmark
        </button>
      </div>

      {/* OVERVIEW & IMPORT */}
      {tab === 'overview' && (
        <div className="kf-section">
          <div className="kf-toolbar">
            <div>
              <strong>{activeVault ? `${activeVault.packageName} (${activeVault.version})` : 'Principal Context Vault'}</strong>
              {' · '}
              {activeVault ? (
                <>
                  Owner: {activeVault.owner.displayName} ({activeVault.owner.roleTitle ?? 'Principal'}) · Library:{' '}
                  <code>{activeVault.businessLibraryId}</code> · Policy Epoch: {policy?.policyEpoch ?? 1}
                </>
              ) : (
                'Private, permission-aware personal context distinct from Organisational Context Seeds.'
              )}
            </div>
            <div className="kf-toolbar-actions">
              {activeVault && (
                <>
                  <button
                    type="button"
                    className="kf-icon-btn is-accent"
                    title="Export Obsidian-compatible ZIP"
                    aria-label="Export ZIP"
                    onClick={() => void handleExport('zip')}
                  >
                    <Download size={15} />
                  </button>
                  <button
                    type="button"
                    className="kf-icon-btn is-info"
                    title="Export Obsidian-compatible Markdown folder"
                    aria-label="Export Folder"
                    onClick={() => void handleExport('directory')}
                  >
                    <FolderDown size={15} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="kf-icon-btn"
                title="Refresh Principal Context status"
                aria-label="Refresh"
                onClick={() => void refreshStatus()}
              >
                <RefreshCw size={15} />
              </button>
            </div>
          </div>

          {activeVault ? (
            <div className="kf-stats-row">
              <div className="kf-stat">
                <span>Documents</span>
                <strong>{activeVault.documentCount}</strong>
              </div>
              <div className="kf-stat">
                <span>Indexed</span>
                <strong>{activeVault.indexedCount}</strong>
              </div>
              <button
                type="button"
                className="kf-stat"
                style={{ cursor: 'pointer', textAlign: 'left' }}
                title="Open pending notes in Browse & Search"
                onClick={() => {
                  setReviewFilter('owner-review-required');
                  setTab('browse');
                }}
              >
                <span>Pending Review</span>
                <strong>{activeVault.reviewQueueCount}</strong>
              </button>
              <div className="kf-stat">
                <span>Broken Links</span>
                <strong>{activeVault.brokenLinkCount}</strong>
              </div>
              <div className="kf-stat">
                <span>Default Access</span>
                <strong>{policy?.defaultAccess ?? 'owner-private'}</strong>
              </div>
            </div>
          ) : (
            <div className="kf-banner is-warn">
              <strong>No Principal Context Vault imported yet.</strong> Select an Obsidian-compatible ZIP archive (such as{' '}
              <code>BCC_Principal_Context_Vault_v0.4.zip</code>) below to preview and import.
            </div>
          )}

          <div className="kf-sdlc-form">
            <div className="kf-card-head">
              <div>
                <div className="kf-card-title">Import or Update Obsidian ZIP Vault</div>
                <div className="kf-card-meta">
                  Canonical Markdown is stored under <code>wiki/principal-context/</code> with YAML frontmatter, epistemic basis, and <code>[[Wiki Links]]</code> preserved. Reimporting is idempotent and protects owner edits.
                </div>
              </div>
            </div>
            <label>
              Archive Path (.zip)
              <input
                type="text"
                value={zipPath}
                onChange={(e) => setZipPath(e.target.value)}
                placeholder="Path to BCC_Principal_Context_Vault_v0.4.zip"
              />
            </label>
            <div className="kf-form-row" style={{ padding: 0, border: 'none', background: 'transparent' }}>
              <label>
                Owning Principal Name
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Owning principal name"
                />
              </label>
              <label>
                Role Title
                <input
                  type="text"
                  value={ownerRole}
                  onChange={(e) => setOwnerRole(e.target.value)}
                  placeholder="Founder / Principal"
                />
              </label>
            </div>
            <div className="kf-toolbar-actions">
              <button type="button" className="btn" onClick={() => void handlePickZip()}>
                <Upload size={14} /> Browse ZIP…
              </button>
              <button type="button" className="btn" disabled={busy || !zipPath.trim()} onClick={() => void handlePreviewZip()}>
                <Eye size={14} /> Preview Diff
              </button>
              <button type="button" className="btn primary" disabled={busy || !zipPath.trim()} onClick={() => void handleImportZip()}>
                <FileCheck2 size={14} /> Import Vault
              </button>
            </div>

            {zipPreview && (
              <div className="kf-banner is-ok">
                <strong>
                  Preview: {zipPreview.packageName} ({zipPreview.detectedVersion}) — {zipPreview.totalMarkdownFiles} Markdown files
                </strong>
                <div>
                  Added: {zipPreview.counts.added} · Modified: {zipPreview.counts.modified} · Unchanged: {zipPreview.counts.unchanged} · Local Edit Conflicts: {zipPreview.counts.conflicts} · Removed: {zipPreview.counts.removed}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BROWSE & SEARCH (matches Knowledge Browser split layout) */}
      {tab === 'browse' && (
        <div className="kf-browser">
          <div className="kf-browser-filters">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search principal context notes, values, preferences, tags…"
            />
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select value={basisFilter} onChange={(e) => setBasisFilter(e.target.value)}>
              <option value="">All evidence bases</option>
              <option value="explicit-statement">explicit-statement</option>
              <option value="recurring-observation">recurring-observation</option>
              <option value="interpretive-synthesis">interpretive-synthesis</option>
              <option value="mixed">mixed</option>
              <option value="curated-synthesis">curated-synthesis</option>
            </select>
            <select value={reviewFilter} onChange={(e) => setReviewFilter(e.target.value)}>
              <option value="">All review states</option>
              <option value="owner-review-required">owner-review-required</option>
              <option value="owner-confirmed">owner-confirmed</option>
              <option value="revised">revised</option>
              <option value="superseded">superseded</option>
              <option value="rejected">rejected</option>
            </select>
            <button
              type="button"
              className={`kf-icon-btn${reviewFilter === 'owner-review-required' ? ' is-accent' : ''}`}
              title={
                reviewFilter === 'owner-review-required'
                  ? 'Showing pending review notes (click to show all)'
                  : `Filter pending owner review (${reviewItems.length})`
              }
              aria-label="Toggle pending review filter"
              onClick={() =>
                setReviewFilter((prev) => (prev === 'owner-review-required' ? '' : 'owner-review-required'))
              }
            >
              <ClipboardCheck size={15} />
            </button>
            <span className="kf-count">
              {searchResults.length} / {activeVault?.documentCount ?? searchResults.length} notes
            </span>
          </div>

          <div className="kf-browser-split">
            <div className="kf-entry-list">
              {(() => {
                const priorityPaths = new Set(
                  reviewItems.filter((r) => r.priorityFromQueueNote).map((r) => r.relativePath),
                );
                const ordered =
                  reviewFilter === 'owner-review-required'
                    ? [...searchResults].sort(
                        (a, b) => Number(priorityPaths.has(b.relativePath)) - Number(priorityPaths.has(a.relativePath)),
                      )
                    : searchResults;
                return ordered.map((row) => (
                  <button
                    key={row.docId}
                    type="button"
                    className={`kf-entry-row${selectedNote?.docId === row.docId ? ' is-selected' : ''}`}
                    onClick={() => void handleOpenNote(row.relativePath)}
                  >
                    <div className="kf-entry-row-top">
                      <span className="kf-entry-title">{row.title}</span>
                      <div className="kf-badges">
                        {priorityPaths.has(row.relativePath) && row.review === 'owner-review-required' && (
                          <span className="kf-badge is-accent">Priority</span>
                        )}
                        <span className={`kf-badge${row.review === 'owner-confirmed' ? ' is-ok' : ''}`}>
                          {row.basis}
                        </span>
                      </div>
                    </div>
                    <div className="kf-entry-sub">
                      {row.relativePath} · {row.review}
                    </div>
                    {row.snippet ? <div className="kf-entry-excerpt">{row.snippet}</div> : null}
                  </button>
                ));
              })()}
              {searchResults.length === 0 && (
                <div className="kf-empty">No authorised notes matched your filters.</div>
              )}
            </div>

            <div className="kf-entry-viewer">
              {selectedNote ? (
                <>
                  <div className="kf-viewer-head">
                    <div>
                      <h3>{selectedNote.frontmatter.title}</h3>
                      <div className="kf-card-meta">{selectedNote.relativePath}</div>
                    </div>
                    <div className="kf-toolbar-actions">
                      {editingRaw === null ? (
                        <>
                          <button
                            type="button"
                            className="kf-icon-btn is-ok"
                            title="Confirm note (owner-confirmed)"
                            aria-label="Confirm note"
                            disabled={selectedNote.frontmatter.review === 'owner-confirmed'}
                            onClick={() => void handleReviewAction(selectedNote.relativePath, 'owner-confirmed')}
                          >
                            <CheckCircle2 size={15} />
                          </button>
                          <button
                            type="button"
                            className="kf-icon-btn is-warn"
                            title="Mark note superseded"
                            aria-label="Mark superseded"
                            disabled={selectedNote.frontmatter.review === 'superseded'}
                            onClick={() => void handleReviewAction(selectedNote.relativePath, 'superseded')}
                          >
                            <RefreshCw size={15} />
                          </button>
                          <button
                            type="button"
                            className="kf-icon-btn is-danger"
                            title="Reject note / claim"
                            aria-label="Reject note"
                            disabled={selectedNote.frontmatter.review === 'rejected'}
                            onClick={() => void handleReviewAction(selectedNote.relativePath, 'rejected')}
                          >
                            <XCircle size={15} />
                          </button>
                          <button
                            type="button"
                            className="kf-icon-btn is-info"
                            title="Edit Markdown source"
                            aria-label="Edit Markdown"
                            onClick={() => setEditingRaw(selectedNote.rawMarkdown)}
                          >
                            <Pencil size={15} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="btn primary" onClick={() => void handleSaveEdit()}>
                            Save Edit
                          </button>
                          <button type="button" className="btn" onClick={() => setEditingRaw(null)}>
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="kf-meta-strip">
                    <span className="kf-badge is-accent">basis: {selectedNote.frontmatter.basis}</span>
                    <span className={`kf-badge${selectedNote.frontmatter.review === 'owner-confirmed' ? ' is-ok' : ''}`}>
                      review: {selectedNote.frontmatter.review}
                    </span>
                    <span className="kf-badge">access: {selectedNote.frontmatter.access}</span>
                    <span className={`kf-badge${selectedNote.sensitivity === 'highly-sensitive' ? ' is-accent' : ''}`}>
                      sensitivity: {selectedNote.sensitivity}
                    </span>
                    {selectedNote.frontmatter.updated && (
                      <span className="kf-badge">updated: {selectedNote.frontmatter.updated}</span>
                    )}
                    {selectedNote.locallyModified && <span className="kf-badge is-ok">owner-edited</span>}
                  </div>

                  {editingRaw !== null ? (
                    <div className="kf-viewer-body">
                      <textarea
                        value={editingRaw}
                        onChange={(e) => setEditingRaw(e.target.value)}
                        rows={18}
                        style={{
                          width: '100%',
                          padding: '10px',
                          borderRadius: '8px',
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-surface-raised)',
                          color: 'var(--color-text)',
                          fontFamily: 'monospace',
                          fontSize: '12.5px',
                        }}
                      />
                    </div>
                  ) : (
                    <div className="kf-viewer-body">
                      <ProgressiveMarkdownView
                        markdown={selectedNote.body}
                        onFollowWiki={(target) => {
                          const match = selectedNote.links.find(
                            (l) => l.target.toLowerCase() === target.toLowerCase() && l.resolvedPath,
                          );
                          if (match?.resolvedPath) void handleOpenNote(match.resolvedPath);
                        }}
                      />
                    </div>
                  )}

                  {(selectedNote.links.length > 0 || selectedNote.backlinks.length > 0) && (
                    <div className="kf-relations">
                      {selectedNote.links.length > 0 && (
                        <>
                          <strong>Related:</strong>
                          <div className="kf-rel-chips">
                            {selectedNote.links.map((l, i) => (
                              <button
                                key={i}
                                type="button"
                                className={`kf-rel-chip${l.broken ? ' is-missing' : ''}`}
                                disabled={!l.resolvedPath}
                                onClick={() => l.resolvedPath && void handleOpenNote(l.resolvedPath)}
                              >
                                {l.target}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                      {selectedNote.backlinks.length > 0 && (
                        <>
                          <strong>Referenced by:</strong>
                          <div className="kf-rel-chips">
                            {selectedNote.backlinks.map((b, i) => (
                              <button
                                key={i}
                                type="button"
                                className="kf-rel-chip"
                                onClick={() => void handleOpenNote(b.fromPath)}
                              >
                                {b.fromTitle}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="kf-empty">
                  Select a Principal Context note to inspect its preserved Markdown, epistemic metadata, and <code>[[Wiki Links]]</code>.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CONTEXT PREVIEW */}
      {tab === 'preview' && (
        <div className="kf-section">
          <div className="kf-sdlc-form">
            <div className="kf-card-head">
              <div>
                <div className="kf-card-title">Context Preview — Inspect What Agents Would Retrieve</div>
                <div className="kf-card-meta">
                  Test any task prompt to verify when personal context is selected — and when BCC rightly abstains.
                </div>
              </div>
            </div>
            <div className="kf-toolbar-actions">
              {PREVIEW_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="btn"
                  onClick={() => {
                    setPreviewPrompt(p.prompt);
                    void handleRunContextPreview(p.prompt);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label>
              Task Objective
              <input
                type="text"
                value={previewPrompt}
                onChange={(e) => setPreviewPrompt(e.target.value)}
                placeholder="Evaluate whether this new project is worth pursuing"
                data-testid="pc-preview-prompt"
              />
            </label>
            <label>
              Current Explicit Owner Instruction (optional — tests temporal conflict precedence)
              <input
                type="text"
                value={previewInstruction}
                onChange={(e) => setPreviewInstruction(e.target.value)}
                placeholder="e.g. Actually, keep communication brief and concise today"
              />
            </label>
            <div className="kf-form-row" style={{ padding: 0, border: 'none', background: 'transparent' }}>
              <label>
                Simulated Caller
                <select value={previewCallerMode} onChange={(e) => setPreviewCallerMode(e.target.value as typeof previewCallerMode)}>
                  <option value="owner">Owning Principal</option>
                  <option value="adviser">Adviser ({granteeLabel || granteeId})</option>
                  <option value="unauthorised">Unauthorised Developer</option>
                  <option value="other-business">Other Business Library</option>
                </select>
              </label>
              <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: '0 0 auto' }}>
                <input type="checkbox" checked={previewSensitive} onChange={(e) => setPreviewSensitive(e.target.checked)} />
                Explicit sensitive consent
              </label>
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void handleRunContextPreview()}
                data-testid="pc-preview-run"
              >
                <Play size={14} /> Preview Context
              </button>
            </div>
          </div>

          {contextPreview && (
            <div className="kf-card">
              <div className="kf-card-head">
                <div className="kf-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {contextPreview.shouldUsePersonalContext ? (
                    <ShieldCheck size={16} color="#4ade80" />
                  ) : (
                    <ShieldAlert size={16} color="#fbbf24" />
                  )}
                  Category: {contextPreview.taskCategory} ·{' '}
                  {contextPreview.shouldUsePersonalContext
                    ? `Selected ${contextPreview.selected.length} note(s)`
                    : 'Abstained (0 personal notes)'}
                </div>
                <div className="kf-badges">
                  <span className="kf-badge">~{contextPreview.totalEstimatedTokens} tokens</span>
                  <span className="kf-badge">excluded: {contextPreview.excludedCount}</span>
                  <span className="kf-badge">denied: {contextPreview.deniedCount}</span>
                  <span className="kf-badge">epoch {contextPreview.policyEpoch}</span>
                </div>
              </div>

              <div className="kf-banner is-ok">
                <strong>Authority boundary:</strong> {contextPreview.authorityNotice}
              </div>

              {contextPreview.abstainReason && (
                <div className="kf-banner is-warn">
                  <strong>Why personal context was withheld:</strong> {contextPreview.abstainReason}
                </div>
              )}

              {contextPreview.temporalConflicts.length > 0 && (
                <div className="kf-banner is-warn">
                  <strong>Temporal conflicts detected ({contextPreview.temporalConflicts.length}):</strong> Current explicit instruction takes precedence over older notes.
                </div>
              )}

              {contextPreview.selected.map((item) => (
                <div key={item.docId} className="kf-card">
                  <div className="kf-card-head">
                    <div>
                      <div className="kf-card-title">{item.title}</div>
                      <div className="kf-card-meta">
                        {item.relativePath} · {item.selectionReason}
                        {item.sectionHeading ? ` · Section: ${item.sectionHeading}` : ''}
                      </div>
                    </div>
                    <div className="kf-badges">
                      <span className="kf-badge is-accent">{item.basis}</span>
                      <span className="kf-badge">{item.sensitivity}</span>
                      <span className="kf-badge">~{item.estimatedTokens} tok</span>
                    </div>
                  </div>
                  {item.epistemicWarning && (
                    <div className="kf-warn-text">{item.epistemicWarning}</div>
                  )}
                  <pre className="kf-card-desc" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
                    {item.excerpt}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PRIVACY & ACCESS */}
      {tab === 'privacy' && (
        <div className="kf-section">
          <div className="kf-form-row">
            <label>
              Grantee Type
              <select value={granteeType} onChange={(e) => setGranteeType(e.target.value as 'role' | 'employee')}>
                <option value="role">Organisational Role</option>
                <option value="employee">Specific Employee ID</option>
              </select>
            </label>
            <label>
              Role or Employee ID
              <input value={granteeId} onChange={(e) => setGranteeId(e.target.value)} placeholder="e.g. chief-of-staff" />
            </label>
            <label>
              Display Label
              <input value={granteeLabel} onChange={(e) => setGranteeLabel(e.target.value)} placeholder="Chief of Staff" />
            </label>
            <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: '0 0 auto' }}>
              <input type="checkbox" checked={grantSensitive} onChange={(e) => setGrantSensitive(e.target.checked)} />
              Allow highly sensitive (when relevant)
            </label>
            <button type="button" className="btn primary" onClick={() => void handleGrantAccess()}>
              <UserCheck size={14} /> Grant Access
            </button>
          </div>

          <div className="kf-card">
            <div className="kf-card-title">Active &amp; Historical Access Grants (Policy Epoch {policy?.policyEpoch ?? 1})</div>
            {(policy?.grants ?? []).length === 0 ? (
              <div className="kf-card-meta">Vault is strictly owner-private. No adviser grants configured.</div>
            ) : (
              (policy?.grants ?? []).map((g) => (
                <div key={g.grantId} className="kf-card-head" style={{ paddingTop: 6, borderTop: '1px solid var(--color-border)' }}>
                  <div>
                    <div className="kf-card-title">{g.granteeLabel}</div>
                    <div className="kf-card-meta">
                      {g.granteeType}: <code>{g.granteeId}</code> · Sensitive: {g.allowHighlySensitive ? 'Yes (when relevant)' : 'No'}
                      {g.revokedAt ? ` · REVOKED ${g.revokedAt.slice(0, 10)}` : ''}
                    </div>
                  </div>
                  {!g.revokedAt && (
                    <button
                      type="button"
                      className="kf-icon-btn is-warn"
                      title={`Revoke access for ${g.granteeLabel}`}
                      aria-label="Revoke"
                      onClick={() => void handleRevokeAccess(g.granteeId)}
                    >
                      <UserX size={15} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="kf-card">
            <div className="kf-card-head">
              <div className="kf-card-title">Recent Access Audit Log ({auditLog.length} · max 200)</div>
              <button
                type="button"
                className="kf-icon-btn is-danger"
                title="Clear access audit log"
                aria-label="Clear access audit log"
                disabled={auditLog.length === 0}
                onClick={() => void handleClearAuditLog()}
              >
                <Trash2 size={15} />
              </button>
            </div>
            {auditLog.length === 0 ? (
              <div className="kf-card-meta">No access audit entries recorded.</div>
            ) : (
              <div style={{ maxHeight: 260, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {auditLog.slice(0, 60).map((e) => (
                  <div key={e.auditId} className="kf-card-meta">
                    <strong>[{e.action}]</strong> {e.callerKind}:{e.callerId} · {e.allowed ? 'ALLOWED' : 'DENIED'} · {e.reason} ({e.at.slice(0, 19)})
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BENCHMARK */}
      {tab === 'benchmark' && (
        <div className="kf-section">
          <div className="kf-toolbar">
            <div>
              <strong>Part J — Principal Context Quality, Epistemic &amp; Privacy Benchmark</strong>
              <div className="kf-card-meta">
                Deterministic evaluation across strategic advice, architecture challenge, negative abstention, epistemic discipline, privacy, isolation, revocation, and temporal conflict.
              </div>
            </div>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void handleRunBenchmark()}>
              <Play size={14} /> Run Benchmark
            </button>
          </div>

          {benchmark && (
            <>
              <div className="kf-stats-row">
                <div className="kf-stat">
                  <span>Pass Rate</span>
                  <strong>{benchmark.passedCases}/{benchmark.totalCases} ({benchmark.passRate}%)</strong>
                </div>
                <div className="kf-stat">
                  <span>Precision</span>
                  <strong>{benchmark.precisionScore}%</strong>
                </div>
                <div className="kf-stat">
                  <span>Privacy</span>
                  <strong>{benchmark.privacyCompliance ? 'PASS' : 'FAIL'}</strong>
                </div>
                <div className="kf-stat">
                  <span>Epistemic</span>
                  <strong>{benchmark.epistemicCompliance ? 'PASS' : 'FAIL'}</strong>
                </div>
              </div>

              {benchmark.cases.map((c) => (
                <div key={c.id} className="kf-card">
                  <div className="kf-card-head">
                    <div className="kf-card-title">
                      {c.passed ? 'PASS' : 'FAIL'} · {c.title}
                    </div>
                    <div className="kf-badges">
                      <span className={`kf-badge ${c.passed ? 'is-ok' : ''}`}>{c.category}</span>
                      <span className="kf-badge">~{c.tokenEstimate} tok</span>
                    </div>
                  </div>
                  <div className="kf-card-meta">{c.actualSummary}</div>
                  {c.failures.length > 0 && <div className="kf-warn-text">{c.failures.join(' | ')}</div>}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
