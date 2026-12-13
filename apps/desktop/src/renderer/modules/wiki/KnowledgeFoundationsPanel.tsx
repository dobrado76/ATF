import { useCallback, useEffect, useState } from 'react';
import { usePersistedTab } from '../../hooks/useModuleMemory';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  CircleDashed,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Info,
  Layers,
  Package,
  PackagePlus,
  PauseCircle,
  Play,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { ProgressiveMarkdownView } from '../../components/ProgressiveMarkdownView';
import { flashStatus } from '../../state/statusBar';

type SubTab = 'packages' | 'browser' | 'compliance' | 'sdlc' | 'maintenance';

type PackageRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  version: string;
  installedVersion?: string;
  installed: boolean;
  enabled: boolean;
  updateAvailable: boolean;
  scope: string;
  owner: string;
  authority: string;
  domains: string[];
  languages: string[];
  entryCount: number;
  dependencies: Array<{ packageId: string; optional?: boolean; reason?: string }>;
  validationStatus: string;
  installAllowed: boolean;
  installBlockedReason?: string;
  installPath?: string;
  contextSeedId?: string;
};

type KnowledgeEntryRow = {
  id: string;
  title: string;
  type: string;
  packageId: string;
  packageSlug: string;
  version: string;
  status: string;
  authority: string;
  authorityClass: string;
  domain: string;
  language: string;
  scope: string;
  tags: string[];
  relations: Array<{ type: string; id: string }>;
  provenance: Array<{ kind: string; note?: string; verified: boolean }>;
  skillId?: string;
  relativePath: string;
  isOverride: boolean;
  excerpt: string;
  body: string;
};

type ResolvedRelation = { type: string; id: string; title?: string; entryType?: string; exists: boolean };
type LinkedEntity = { id: string; entityType: string; title: string; code?: string; route: string };

const ENTRY_TYPES = ['all', 'glossary', 'procedure', 'standard', 'pattern', 'decision', 'lesson', 'reference', 'skill'] as const;

const KF_SUB_TABS = ['packages', 'browser', 'compliance', 'sdlc', 'maintenance'] as const;

export function KnowledgeFoundationsPanel({ initialEntryId }: { initialEntryId?: string } = {}) {
  const navigate = useNavigate();
  const [subTab, setSubTab] = usePersistedTab<SubTab>(
    'wiki.foundations',
    'subTab',
    KF_SUB_TABS,
    'packages',
    { queryValue: initialEntryId ? 'browser' : null },
  );
  const [busy, setBusy] = useState(false);

  // Packages state (K2 / K9)
  const [businessId, setBusinessId] = useState('');
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [validationReport, setValidationReport] = useState<{
    valid: boolean;
    packageReports: Array<{ packageId: string; slug: string; ok: boolean; findings: Array<{ severity: string; message: string }> }>;
  } | null>(null);

  // Browser state (K3 / K4 / K6)
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [pkgFilter, setPkgFilter] = useState<string>('all');
  const [authorityFilter, setAuthorityFilter] = useState<string>('all');
  const [entries, setEntries] = useState<KnowledgeEntryRow[]>([]);
  const [totalInstalled, setTotalInstalled] = useState(0);
  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntryRow | null>(null);
  const [resolvedRelations, setResolvedRelations] = useState<ResolvedRelation[]>([]);
  const [linkedEntities, setLinkedEntities] = useState<LinkedEntity[]>([]);

  // Compliance state (K8)
  const [compLang, setCompLang] = useState('typescript');
  const [compWaivers, setCompWaivers] = useState('');
  const [compExceptions, setCompExceptions] = useState('');
  const [compliancePlan, setCompliancePlan] = useState<Record<string, unknown> | null>(null);

  // SDLC Workflow state (K7)
  const [sdlcTitle, setSdlcTitle] = useState('');
  const [sdlcIdea, setSdlcIdea] = useState('');
  const [sdlcInterrogation, setSdlcInterrogation] = useState<Record<string, unknown> | null>(null);
  const [sdlcSpec, setSdlcSpec] = useState<Record<string, unknown> | null>(null);
  const [sdlcGate, setSdlcGate] = useState<Record<string, unknown> | null>(null);
  const [sdlcGraph, setSdlcGraph] = useState<Record<string, unknown> | null>(null);
  const [sdlcWorkSpec, setSdlcWorkSpec] = useState<Record<string, unknown> | null>(null);
  const [patternResult, setPatternResult] = useState<Record<string, unknown> | null>(null);
  const [decisionResult, setDecisionResult] = useState<Record<string, unknown> | null>(null);

  // Maintenance & Benchmark state (L1 / L2 / P11)
  const [maintenance, setMaintenance] = useState<Record<string, unknown> | null>(null);
  const [impactEntryId, setImpactEntryId] = useState('eng.glossary.idempotency');
  const [benchmark, setBenchmark] = useState<Record<string, unknown> | null>(null);

  const loadPackages = useCallback(async () => {
    const res = (await window.mmg.knowledgeFoundations.listPackages()) as {
      ok?: boolean;
      libraryBusinessId?: string;
      packages?: PackageRow[];
      message?: string;
    };
    if (res.ok) {
      setBusinessId(res.libraryBusinessId ?? '');
      setPackages(res.packages ?? []);
    } else if (res.message) {
      flashStatus(res.message, 'warning');
    }
  }, []);

  const loadEntries = useCallback(async () => {
    const res = (await window.mmg.knowledgeFoundations.searchEntries({
      query: query.trim() || undefined,
      types: typeFilter === 'all' ? undefined : [typeFilter],
      packageSlug: pkgFilter === 'all' ? undefined : pkgFilter,
      authority: authorityFilter === 'all' ? undefined : authorityFilter,
      limit: 2000,
    })) as { ok?: boolean; entries?: KnowledgeEntryRow[]; totalInstalled?: number };
    if (res.ok) {
      setEntries(res.entries ?? []);
      setTotalInstalled(res.totalInstalled ?? 0);
    }
  }, [query, typeFilter, pkgFilter, authorityFilter]);

  const openEntry = useCallback(async (id: string) => {
    const res = (await window.mmg.knowledgeFoundations.getEntry(id)) as {
      ok?: boolean;
      entry?: KnowledgeEntryRow;
      resolvedRelations?: ResolvedRelation[];
      linkedEntities?: LinkedEntity[];
      message?: string;
    };
    if (res.ok && res.entry) {
      setSelectedEntry(res.entry);
      setResolvedRelations(res.resolvedRelations ?? []);
      setLinkedEntities(res.linkedEntities ?? []);
      setSubTab('browser');
    } else if (res.message) {
      flashStatus(res.message, 'warning');
    }
  }, []);

  useEffect(() => {
    void loadPackages();
  }, [loadPackages]);

  useEffect(() => {
    if (initialEntryId) {
      void openEntry(initialEntryId);
    }
  }, [initialEntryId, openEntry]);

  useEffect(() => {
    if (subTab === 'browser') void loadEntries();
  }, [subTab, loadEntries]);

  const runAction = async (fn: () => Promise<Record<string, unknown>>, after?: () => Promise<void>) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res.ok === false && typeof res.message === 'string') {
        flashStatus(res.message, 'warning');
      } else if (typeof res.message === 'string') {
        flashStatus(res.message, 'success');
      }
      if (after) await after();
      return res;
    } finally {
      setBusy(false);
    }
  };

  const runComplianceCheck = async () => {
    const split = (v: string) => v.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
    const res = await runAction(() =>
      window.mmg.knowledgeFoundations.planCompliance({
        languages: split(compLang),
        requestedWaivers: split(compWaivers),
        approvedExceptionIds: split(compExceptions),
      }),
    );
    if (res.ok && res.plan) setCompliancePlan(res.plan as Record<string, unknown>);
  };

  return (
    <div className="kf-root" data-testid="knowledge-foundations-panel">
      <div className="kf-subnav" role="tablist" aria-label="Knowledge Foundations sections">
        <button type="button" role="tab" aria-selected={subTab === 'packages'} className={`folio-mode-tab${subTab === 'packages' ? ' is-active' : ''}`} onClick={() => setSubTab('packages')}>
          <Package size={13} /> <span>Packages ({packages.filter((p) => p.installed).length}/{packages.length})</span>
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'browser'} className={`folio-mode-tab${subTab === 'browser' ? ' is-active' : ''}`} onClick={() => setSubTab('browser')}>
          <BookOpen size={13} /> <span>Knowledge Browser</span>
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'compliance'} className={`folio-mode-tab${subTab === 'compliance' ? ' is-active' : ''}`} onClick={() => { setSubTab('compliance'); if (!compliancePlan) void runComplianceCheck(); }}>
          <ShieldCheck size={13} /> <span>Standards Compliance</span>
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'sdlc'} className={`folio-mode-tab${subTab === 'sdlc' ? ' is-active' : ''}`} onClick={() => setSubTab('sdlc')}>
          <GitBranch size={13} /> <span>SDLC Workflow</span>
        </button>
        <button type="button" role="tab" aria-selected={subTab === 'maintenance'} className={`folio-mode-tab${subTab === 'maintenance' ? ' is-active' : ''}`} onClick={() => setSubTab('maintenance')}>
          <Wrench size={13} /> <span>Maintenance &amp; Benchmark</span>
        </button>
      </div>

      {/* K2 + K9: PACKAGE BROWSER */}
      {subTab === 'packages' ? (
        <div className="kf-section">
          <div className="kf-toolbar">
            <div>
              <strong>Library Owner:</strong> {businessId || 'Open library'} · Canonical Markdown under <code>knowledge-foundations/</code>
            </div>
            <div className="kf-toolbar-actions">
              <button
                type="button"
                className="kf-icon-btn is-accent"
                title="Install shared foundations (registers Context Seeds and rebuilds indexes)"
                aria-label="Install shared foundations (registers Context Seeds and rebuilds indexes)"
                disabled={busy}
                onClick={() => void runAction(() => window.mmg.knowledgeFoundations.installDefaults(), async () => { await loadPackages(); await loadEntries(); })}
              >
                <Layers size={15} />
              </button>
              <button
                type="button"
                className="kf-icon-btn is-ok"
                title="Validate All Installed Manifests & Dependencies"
                aria-label="Validate All"
                disabled={busy}
                onClick={async () => {
                  const res = await runAction(() => window.mmg.knowledgeFoundations.validateAll());
                  if (res.ok) setValidationReport(res as never);
                }}
              >
                <CheckCircle2 size={15} />
              </button>
              <button
                type="button"
                className="kf-icon-btn is-info"
                title="Import Knowledge Package Folder…"
                aria-label="Import Folder"
                disabled={busy}
                onClick={() => void runAction(() => window.mmg.knowledgeFoundations.importPackage({}), loadPackages)}
              >
                <Upload size={15} />
              </button>
              <button
                type="button"
                className="kf-icon-btn"
                title="Refresh Packages"
                aria-label="Refresh"
                disabled={busy}
                onClick={() => void loadPackages()}
              >
                <RefreshCw size={15} />
              </button>
            </div>
          </div>

          {validationReport ? (
            <div className={`kf-banner ${validationReport.valid ? 'is-ok' : 'is-warn'}`}>
              <strong>Validation:</strong> {validationReport.valid ? 'All installed manifests & dependencies valid.' : 'Issues detected.'} ({validationReport.packageReports.length} checked)
            </div>
          ) : null}

          <div className="kf-package-grid">
            {packages.map((pkg) => (
              <div key={pkg.id} className="kf-card" data-testid={`kf-pkg-${pkg.slug}`}>
                <div className="kf-card-head">
                  <div>
                    <div className="kf-card-title">{pkg.name}</div>
                    <div className="kf-card-meta">
                      <code>{pkg.id}</code> · v{pkg.installedVersion ?? pkg.version} · {pkg.entryCount} entries
                    </div>
                  </div>
                  <div className="kf-badges">
                    <span
                      className={`kf-badge-icon ${pkg.installed ? (pkg.enabled ? 'is-ok' : 'is-muted') : ''}`}
                      title={pkg.installed ? (pkg.enabled ? 'Status: Installed & enabled' : 'Status: Installed (disabled)') : 'Status: Available to install'}
                      aria-label={pkg.installed ? (pkg.enabled ? 'Installed' : 'Disabled') : 'Available'}
                    >
                      {pkg.installed ? (pkg.enabled ? <CheckCircle2 size={13} /> : <PauseCircle size={13} />) : <CircleDashed size={13} />}
                    </span>
                    <span
                      className={`kf-badge-icon ${pkg.scope === 'business' ? 'is-warn' : 'is-info'}`}
                      title={
                        pkg.scope === 'business'
                          ? `Scope: business (isolated to ${pkg.owner})`
                          : `Scope: ${pkg.scope} (reusable across business libraries)`
                      }
                      aria-label={`Scope: ${pkg.scope}`}
                    >
                      {pkg.scope === 'business' ? <Building2 size={13} /> : <Globe size={13} />}
                    </span>
                    <span
                      className={`kf-badge-icon ${pkg.authority === 'mandatory' ? 'is-accent' : ''}`}
                      title={
                        pkg.authority === 'mandatory'
                          ? 'Authority: mandatory (enforced standards & compliance)'
                          : `Authority: ${pkg.authority} (advisory reference)`
                      }
                      aria-label={`Authority: ${pkg.authority}`}
                    >
                      {pkg.authority === 'mandatory' ? <ShieldCheck size={13} /> : <Info size={13} />}
                    </span>
                  </div>
                </div>
                <p className="kf-card-desc">{pkg.description}</p>
                <div className="kf-card-foot">
                  <div className="kf-deps">
                    <span>Owner: <strong>{pkg.owner}</strong></span>
                    {pkg.dependencies.length > 0 ? (
                      <span> · Deps: {pkg.dependencies.map((d) => d.packageId.replace('kpkg.', '')).join(', ')}</span>
                    ) : null}
                    {!pkg.installAllowed && pkg.installBlockedReason ? (
                      <div className="kf-warn-text"><AlertTriangle size={12} /> {pkg.installBlockedReason}</div>
                    ) : null}
                  </div>
                  <div className="kf-card-action-bar">
                    {!pkg.installed || pkg.updateAvailable ? (
                      <div className="kf-card-actions-left">
                        <button
                          type="button"
                          className="kf-icon-btn is-accent"
                          title={pkg.updateAvailable ? `Update ${pkg.name} to v${pkg.version} (Context Seed rebuild)` : `Install ${pkg.name} (registers Context Seed and rebuilds index)`}
                          aria-label={pkg.updateAvailable ? `Update ${pkg.name} to v${pkg.version}` : `Install ${pkg.name}`}
                          disabled={busy || !pkg.installAllowed}
                          onClick={() => void runAction(() => window.mmg.knowledgeFoundations.installPackage({ slugOrId: pkg.slug }), loadPackages)}
                        >
                          <PackagePlus size={15} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="kf-card-actions-left">
                          <button
                            type="button"
                            className="kf-icon-btn is-info"
                            title={`Browse entries in ${pkg.name}`}
                            aria-label={`Browse ${pkg.name}`}
                            disabled={busy}
                            onClick={() => {
                              setPkgFilter(pkg.slug);
                              setSubTab('browser');
                            }}
                          >
                            <BookOpen size={15} />
                          </button>
                          <button
                            type="button"
                            className="kf-icon-btn is-accent"
                            title={`Export ${pkg.name} to Markdown folder`}
                            aria-label={`Export ${pkg.name}`}
                            disabled={busy}
                            onClick={() => void runAction(() => window.mmg.knowledgeFoundations.exportPackage({ slug: pkg.slug }))}
                          >
                            <Download size={15} />
                          </button>
                        </div>
                        <div className="kf-card-actions-right">
                          <button
                            type="button"
                            className={`kf-icon-btn ${pkg.enabled ? 'is-warn' : 'is-ok'}`}
                            title={pkg.enabled ? `Disable ${pkg.name}` : `Enable ${pkg.name}`}
                            aria-label={pkg.enabled ? `Disable ${pkg.name}` : `Enable ${pkg.name}`}
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => window.mmg.knowledgeFoundations.setPackageEnabled({ packageId: pkg.id, enabled: !pkg.enabled }),
                                loadPackages,
                              )
                            }
                          >
                            <Power size={15} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* K3 + K4 + K6: KNOWLEDGE BROWSER & ENTRY VIEWER */}
      {subTab === 'browser' ? (
        <div className="kf-browser">
          <div className="kf-browser-filters">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search terms, standards, patterns, ADRs, lessons…"
              aria-label="Search Knowledge Foundations"
            />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by knowledge type">
              {ENTRY_TYPES.map((t) => (
                <option key={t} value={t}>{t === 'all' ? 'All types' : t}</option>
              ))}
            </select>
            <select value={pkgFilter} onChange={(e) => setPkgFilter(e.target.value)} aria-label="Filter by package">
              <option value="all">All packages</option>
              {packages.filter((p) => p.installed).map((p) => (
                <option key={p.slug} value={p.slug}>{p.name}</option>
              ))}
            </select>
            <select value={authorityFilter} onChange={(e) => setAuthorityFilter(e.target.value)} aria-label="Filter by authority">
              <option value="all">Any authority</option>
              <option value="mandatory">Mandatory</option>
              <option value="advisory">Advisory</option>
            </select>
            <span className="kf-count">{entries.length} / {totalInstalled} entries</span>
          </div>

          <div className="kf-browser-split">
            <div className="kf-entry-list">
              {entries.length === 0 ? (
                <div className="kf-empty">
                  {totalInstalled === 0
                    ? 'No knowledge packages installed yet. Open the Packages tab and click Install Default Packages.'
                    : 'No entries match your current filter.'}
                </div>
              ) : (
                entries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`kf-entry-row${selectedEntry?.id === entry.id ? ' is-selected' : ''}`}
                    onClick={() => void openEntry(entry.id)}
                  >
                    <div className="kf-entry-row-top">
                      <span className="kf-entry-title">{entry.title}</span>
                      <span className={`kf-badge ${entry.authority === 'mandatory' ? 'is-accent' : ''}`}>{entry.type}</span>
                    </div>
                    <div className="kf-entry-sub">
                      <code>{entry.id}</code> · {entry.packageSlug} {entry.isOverride ? '· Override' : ''}
                    </div>
                    <div className="kf-entry-excerpt">{entry.excerpt}</div>
                  </button>
                ))
              )}
            </div>

            <div className="kf-entry-viewer">
              {!selectedEntry ? (
                <div className="kf-empty">Select a knowledge entry to inspect its Markdown, authority, provenance, and typed relationships.</div>
              ) : (
                <>
                  <div className="kf-viewer-head">
                    <div>
                      <h3>{selectedEntry.title}</h3>
                      <div className="kf-card-meta">
                        <code>{selectedEntry.id}</code> · v{selectedEntry.version} · <code>{selectedEntry.relativePath}</code>
                      </div>
                    </div>
                    <div className="kf-badges">
                      <span className="kf-badge">{selectedEntry.type}</span>
                      <span className={`kf-badge ${selectedEntry.authority === 'mandatory' ? 'is-accent' : ''}`}>
                        {selectedEntry.authorityClass}
                      </span>
                      <span className="kf-badge is-ok">{selectedEntry.status}</span>
                      {selectedEntry.isOverride ? <span className="kf-badge is-accent">Local Override</span> : null}
                      <button
                        type="button"
                        className="btn"
                        onClick={async () => {
                          setImpactEntryId(selectedEntry.id);
                          setSubTab('maintenance');
                          const res = await runAction(() => window.mmg.knowledgeFoundations.analyzeMaintenance({ entryId: selectedEntry.id }));
                          if (res.ok) setMaintenance(res);
                        }}
                      >
                        Impact Analysis
                      </button>
                    </div>
                  </div>

                  {selectedEntry.provenance.length > 0 ? (
                    <div className="kf-meta-strip">
                      <strong>Provenance:</strong>{' '}
                      {selectedEntry.provenance.map((p, idx) => (
                        <span key={idx} className="kf-badge" title={p.note ?? p.kind}>
                          {p.kind}{p.note ? ` · ${p.note}` : ''} ({p.verified ? 'verified' : 'unverified'})
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {linkedEntities.length > 0 ? (
                    <div className="kf-relations">
                      <strong>Linked Library Records (IPs / Projects / Assets):</strong>
                      <div className="kf-rel-chips">
                        {linkedEntities.map((ent) => (
                          <button
                            key={ent.id}
                            type="button"
                            className="kf-rel-chip"
                            title={`Open ${ent.entityType}: ${ent.title}`}
                            onClick={() => navigate(ent.route)}
                          >
                            <span className="kf-rel-type">{ent.entityType}</span>
                            <span>{ent.title}{ent.code ? ` (${ent.code})` : ''}</span>
                            <ExternalLink size={12} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {resolvedRelations.length > 0 ? (
                    <div className="kf-relations">
                      <strong>Relationships:</strong>
                      <div className="kf-rel-chips">
                        {resolvedRelations.map((rel, i) => (
                          <button
                            key={`${rel.type}-${rel.id}-${i}`}
                            type="button"
                            className={`kf-rel-chip${rel.exists ? '' : ' is-missing'}`}
                            disabled={!rel.exists}
                            onClick={() => void openEntry(rel.id)}
                          >
                            <span className="kf-rel-type">{rel.type}</span>
                            <span>{rel.title ?? rel.id}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="kf-viewer-body">
                    <ProgressiveMarkdownView markdown={selectedEntry.body} />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* K8: STANDARDS COMPLIANCE UI */}
      {subTab === 'compliance' ? (
        <div className="kf-section">
          <div className="kf-form-row">
            <label>
              Languages (comma-separated)
              <input value={compLang} onChange={(e) => setCompLang(e.target.value)} placeholder="typescript, python" />
            </label>
            <label>
              Requested Waivers (tests precedence-1 conflict guard)
              <input value={compWaivers} onChange={(e) => setCompWaivers(e.target.value)} placeholder="eng.standard.least-privilege" />
            </label>
            <label>
              Approved Exception IDs
              <input value={compExceptions} onChange={(e) => setCompExceptions(e.target.value)} placeholder="eng.standard.accessible-interactive" />
            </label>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void runComplianceCheck()}>
              <ShieldCheck size={14} /> Resolve Standards
            </button>
          </div>

          {compliancePlan ? (
            <div className="kf-compliance-results">
              <div className="kf-stats-row">
                <div className="kf-stat"><strong>{(compliancePlan.applied as unknown[])?.length ?? 0}</strong><span>Applied</span></div>
                <div className="kf-stat"><strong>{(compliancePlan.automated as unknown[])?.length ?? 0}</strong><span>Automated</span></div>
                <div className="kf-stat"><strong>{(compliancePlan.agentReview as unknown[])?.length ?? 0}</strong><span>Agent Review</span></div>
                <div className="kf-stat"><strong>{(compliancePlan.humanReview as unknown[])?.length ?? 0}</strong><span>Human Review</span></div>
                <div className="kf-stat"><strong>{(compliancePlan.nonWaivable as unknown[])?.length ?? 0}</strong><span>Non-Waivable Security</span></div>
                <div className="kf-stat"><strong>{(compliancePlan.conflicts as unknown[])?.length ?? 0}</strong><span>Conflicts</span></div>
              </div>

              {((compliancePlan.conflicts as Array<{ message: string }>) ?? []).length > 0 ? (
                <div className="kf-banner is-warn">
                  <strong>Policy Conflicts:</strong>
                  <ul>
                    {((compliancePlan.conflicts as Array<{ message: string }>) ?? []).map((c, i) => (
                      <li key={i}>{c.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="kf-table-wrap">
                <table className="kf-table">
                  <thead>
                    <tr>
                      <th>Standard</th>
                      <th>Family</th>
                      <th>Severity</th>
                      <th>Precedence</th>
                      <th>Method</th>
                      <th>Evidence Required</th>
                    </tr>
                  </thead>
                  <tbody>
                    {((compliancePlan.applied as Array<{
                      standardId: string;
                      title: string;
                      family: string;
                      severity: string;
                      precedence: number;
                      complianceMethod: string;
                      evidenceRequired: string[];
                    }>) ?? []).map((s) => (
                      <tr key={s.standardId}>
                        <td>
                          <button type="button" className="kf-link-btn" onClick={() => void openEntry(s.standardId)}>
                            {s.title}
                          </button>
                          <div className="kf-card-meta"><code>{s.standardId}</code></div>
                        </td>
                        <td>{s.family}</td>
                        <td><span className={`kf-badge ${s.severity === 'mandatory' ? 'is-accent' : ''}`}>{s.severity}</span></td>
                        <td>P{s.precedence}</td>
                        <td>{s.complianceMethod}</td>
                        <td>{s.evidenceRequired.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* K7: GOVERNED SDLC WORKFLOW UI (BOUND TO WORK ENGINE) */}
      {subTab === 'sdlc' ? (
        <div className="kf-section">
          <div className="kf-sdlc-form">
            <div className="kf-card-head">
              <div>
                <div className="kf-card-title">Governed SDLC Workflow (Workforce PM &amp; Manual Runner)</div>
                <div className="kf-card-meta">
                  Workforce Project Managers &amp; Engineering Leads execute this 4-step governed pipeline via agent tools (interrogate → check standards/patterns/ADRs → gate spec → decompose tickets → submit to Work Engine) before assigning development tickets. You can also test or run it manually here.
                </div>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSdlcTitle('Add bounded timeout and retry to feed fetcher');
                  setSdlcIdea(
                    'External RSS feeds occasionally hang for 60+ seconds and stall the background news sync. Add a 10s per-request timeout, exponential backoff (max 2 retries on 5xx/network errors), and structured failure logging without blocking other feeds.',
                  );
                }}
              >
                Load Example
              </button>
            </div>
            <label>
              Proposal / Feature Title
              <input value={sdlcTitle} onChange={(e) => setSdlcTitle(e.target.value)} placeholder="e.g. Add bounded timeout and retry to feed fetcher" />
            </label>
            <label>
              Rough Idea, Bug Report, or Change Request
              <textarea
                rows={3}
                value={sdlcIdea}
                onChange={(e) => setSdlcIdea(e.target.value)}
                placeholder="Describe the problem, constraints, or proposed approach…"
              />
            </label>
            <div className="kf-toolbar-actions">
              <button
                type="button"
                className="btn"
                disabled={busy || !sdlcIdea.trim()}
                onClick={async () => {
                  const res = await runAction(() => window.mmg.knowledgeFoundations.interrogateIdea({ idea: sdlcIdea }));
                  if (res.ok) setSdlcInterrogation(res.report as Record<string, unknown>);
                }}
              >
                1. Interrogate Idea
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !sdlcIdea.trim()}
                onClick={async () => {
                  const res = await runAction(() =>
                    window.mmg.knowledgeFoundations.evaluateSpecification({
                      title: sdlcTitle.trim() || sdlcIdea.trim().slice(0, 60),
                      idea: sdlcIdea,
                      status: 'approved',
                    }),
                  );
                  if (res.ok) {
                    setSdlcInterrogation(res.interrogation as Record<string, unknown>);
                    setSdlcSpec(res.specification as Record<string, unknown>);
                    setSdlcGate(res.qualityGate as Record<string, unknown>);
                  }
                }}
              >
                2. Draft &amp; Gate Spec
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !sdlcIdea.trim()}
                onClick={async () => {
                  const res = await runAction(() =>
                    window.mmg.knowledgeFoundations.decomposeTickets({
                      title: sdlcTitle.trim() || sdlcIdea.trim().slice(0, 60),
                      idea: sdlcIdea,
                    }),
                  );
                  if (res.ok) {
                    setSdlcSpec(res.specification as Record<string, unknown>);
                    setSdlcGate(res.qualityGate as Record<string, unknown>);
                    setSdlcGraph(res.graph as Record<string, unknown>);
                  }
                }}
              >
                3. Decompose Tickets
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy || !sdlcIdea.trim()}
                onClick={async () => {
                  const res = await runAction(() =>
                    window.mmg.knowledgeFoundations.submitSdlcToWorkEngine({
                      title: sdlcTitle.trim() || sdlcIdea.trim().slice(0, 60),
                      idea: sdlcIdea,
                      start: false,
                    }),
                  );
                  if (res.ok) {
                    setSdlcSpec(res.specification as Record<string, unknown>);
                    setSdlcGraph(res.graph as Record<string, unknown>);
                    setSdlcWorkSpec(res.workSpec as Record<string, unknown>);
                  }
                }}
              >
                <Play size={13} /> 4. Submit to Work Engine
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !sdlcIdea.trim()}
                onClick={async () => {
                  const p = await runAction(() => window.mmg.knowledgeFoundations.recommendPatterns({ problem: sdlcIdea }));
                  const d = await runAction(() => window.mmg.knowledgeFoundations.checkDecisions({ proposalText: sdlcIdea }));
                  if (p.ok) setPatternResult(p.recommendation as Record<string, unknown>);
                  if (d.ok) setDecisionResult(d.analysis as Record<string, unknown>);
                }}
              >
                <Sparkles size={13} /> Pattern &amp; ADR Check
              </button>
            </div>
          </div>

          {sdlcWorkSpec ? (
            <div className="kf-banner is-ok">
              <strong>Work Engine Record Created:</strong> <code>{String(sdlcWorkSpec.id ?? '')}</code> — state:{' '}
              <strong>{String(sdlcWorkSpec.state ?? 'draft')}</strong> (inspect &amp; approve under Workforce → Work).
            </div>
          ) : null}

          {decisionResult && (decisionResult.requiresRevisionReview as boolean) ? (
            <div className="kf-banner is-warn">
              <strong>ADR Conflict Detected:</strong> {String(decisionResult.summary ?? '')}
            </div>
          ) : null}

          {sdlcInterrogation ? (
            <div className="kf-card">
              <div className="kf-card-head">
                <div className="kf-card-title">Interrogation Report ({String(sdlcInterrogation.id ?? '')})</div>
                <span className="kf-badge is-accent">Risk: {String(sdlcInterrogation.riskTier ?? '')}</span>
              </div>
              <p className="kf-card-desc">{String(sdlcInterrogation.riskRationale ?? '')}</p>
              <ul>
                {((sdlcInterrogation.answersFromContext as Array<{ question: string; assessment: string }>) ?? []).map((a, i) => (
                  <li key={i}><strong>{a.question}</strong> {a.assessment}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {patternResult ? (
            <div className="kf-card">
              <div className="kf-card-head">
                <div className="kf-card-title">Pattern Recommendation (Advisory · Simplicity-First)</div>
                <span className="kf-badge">
                  {(patternResult.simplestAdequateSolution as { recommended?: boolean })?.recommended ? 'Prefer Simple Solution' : 'Pattern Warranted'}
                </span>
              </div>
              <p className="kf-card-desc">{String((patternResult.simplestAdequateSolution as { summary?: string })?.summary ?? '')}</p>
              {((patternResult.candidates as Array<{ patternId: string; title: string; suitabilityScore: number }>) ?? []).length > 0 ? (
                <ul>
                  {((patternResult.candidates as Array<{ patternId: string; title: string; suitabilityScore: number }>) ?? []).map((c) => (
                    <li key={c.patternId}>
                      <button type="button" className="kf-link-btn" onClick={() => void openEntry(c.patternId)}>
                        {c.title}
                      </button>{' '}
                      (score {c.suitabilityScore})
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {sdlcGate && sdlcSpec ? (
            <div className="kf-card">
              <div className="kf-card-head">
                <div className="kf-card-title">Specification Gate — {String(sdlcSpec.id ?? '')}</div>
                <span className={`kf-badge ${(sdlcGate.passed as boolean) ? 'is-ok' : 'is-accent'}`}>
                  Score {String(sdlcGate.score ?? 0)} · {(sdlcGate.passed as boolean) ? 'Passed' : 'Blocked'}
                </span>
              </div>
              <p className="kf-card-desc">{String(sdlcSpec.proposedArchitecture ?? '')}</p>
            </div>
          ) : null}

          {sdlcGraph ? (
            <div className="kf-card">
              <div className="kf-card-head">
                <div className="kf-card-title">Decomposed Tickets ({((sdlcGraph.tickets as unknown[]) ?? []).length})</div>
                <span className={`kf-badge ${(sdlcGraph.hasCycle as boolean) ? 'is-accent' : 'is-ok'}`}>
                  {(sdlcGraph.hasCycle as boolean) ? 'Cycle Detected' : `${((sdlcGraph.executionLayers as unknown[]) ?? []).length} Acyclic Layers`}
                </span>
              </div>
              <ul>
                {((sdlcGraph.tickets as Array<{ id: string; title: string; assignedRole: string; dependsOn: string[] }>) ?? []).map((t) => (
                  <li key={t.id}>
                    <code>{t.id}</code> — <strong>{t.title}</strong> ({t.assignedRole}
                    {t.dependsOn.length ? `, depends on ${t.dependsOn.join(', ')}` : ', layer 1'})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* L1 + L2 + P11: MAINTENANCE & BENCHMARK */}
      {subTab === 'maintenance' ? (
        <div className="kf-section">
          <div className="kf-form-row">
            <label>
              Entry ID for Change Impact Analysis
              <input value={impactEntryId} onChange={(e) => setImpactEntryId(e.target.value)} placeholder="eng.glossary.idempotency" />
            </label>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={async () => {
                const res = await runAction(() =>
                  window.mmg.knowledgeFoundations.analyzeMaintenance({ entryId: impactEntryId.trim() || undefined }),
                );
                if (res.ok) setMaintenance(res);
              }}
            >
              <Wrench size={14} /> Run Staleness &amp; Impact Check
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={async () => {
                const res = await runAction(() => window.mmg.knowledgeFoundations.runBenchmark());
                if (res.ok) setBenchmark(res.report as Record<string, unknown>);
              }}
            >
              <Play size={14} /> Run 10-Dimension Benchmark
            </button>
          </div>

          {maintenance ? (
            <div className="kf-card">
              <div className="kf-card-title">Maintenance Report</div>
              <p className="kf-card-desc">
                {String((maintenance.staleness as { summary?: string })?.summary ?? '')}
              </p>
              {maintenance.impact ? (
                <p className="kf-card-desc">
                  <strong>Impact:</strong> {String((maintenance.impact as { summary?: string })?.summary ?? '')}
                </p>
              ) : null}
            </div>
          ) : null}

          {benchmark ? (
            <div className="kf-card" data-testid="kf-benchmark-report">
              <div className="kf-card-head">
                <div className="kf-card-title">
                  Knowledge Foundations Benchmark — {String(benchmark.passedCount ?? 0)}/{String(benchmark.totalCount ?? 0)} Passed
                </div>
                <span className={`kf-badge ${(benchmark.allPassed as boolean) ? 'is-ok' : 'is-accent'}`}>
                  Score {String(benchmark.overallScore ?? 0)}%
                </span>
              </div>
              <table className="kf-table">
                <thead>
                  <tr>
                    <th>Dimension</th>
                    <th>Status</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {((benchmark.cases as Array<{ id: string; dimension: string; passed: boolean; detail: string }>) ?? []).map((c) => (
                    <tr key={c.id}>
                      <td><code>{c.dimension}</code></td>
                      <td><span className={`kf-badge ${c.passed ? 'is-ok' : 'is-accent'}`}>{c.passed ? 'PASS' : 'FAIL'}</span></td>
                      <td>{c.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
