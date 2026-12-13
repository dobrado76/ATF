import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { flashStatus } from '../../state/statusBar';

type SeedConfig = {
  id: string;
  title: string;
  enabled: boolean;
  sourceType: 'library_dir' | 'external_dir' | 'library_zip' | 'external_zip';
  sourcePath: string;
  scope: 'organization' | 'project' | 'restricted';
  rerankerMode?: 'none' | 'term_overlap' | 'local_cross';
  authorityPriority?: number;
  dependencies?: Array<{ seedId: string; versionConstraint?: string; optional?: boolean }>;
};

type IntegrityReport = {
  checkedAt: string;
  totalFindings: number;
  staleCount: number;
  contradictionCount: number;
  brokenLinkCount: number;
  findings: Array<{ id: string; kind: string; severity: string; sourceRef: string; summary: string; remediationHint: string }>;
};

type SeedRow = {
  config: SeedConfig;
  indexed: boolean;
  indexedAt?: string;
  packageName?: string;
  packageVersion?: string;
  diagnosticsCount: number;
  storageBytes: number;
  stats?: {
    documentCount: number;
    sectionCount: number;
    passageCount: number;
    entityCount: number;
    relationshipCount: number;
    evidenceCount: number;
    unsupportedCount: number;
    buildDurationMs: number;
  };
};

type DeliveredEvidence = {
  passageId: string;
  seedId: string;
  seedTitle: string;
  relativePath: string;
  domain: string;
  heading: string;
  text: string;
  page?: number;
  startLine?: number;
  endLine?: number;
  authority?: string;
  freshness: string;
  score: number;
  scores: { lexical: number; semantic: number; graph: number; rrf: number; rerank?: number };
  selectionReason: string;
  tokenEstimate: number;
};

type RouteResult = {
  outcome: string;
  mode: string;
  reason: string;
  searchedDomains: string[];
  expandedDomains: string[];
  usedGraphExpansion: boolean;
  usedReranker: string;
  delivered: DeliveredEvidence[];
  liveMccFacts: Array<{ id: string; title: string; summary: string; sourceKind: string; status?: string; sourceRef: string }>;
  relatedEntities: Array<{ id: string; label: string; domain: string; entityType: string; summary: string }>;
  relatedRelationships: Array<{ id: string; fromId: string; toId: string; relationType: string; supportStatus?: string }>;
  conflicts: Array<{ topic: string; items: Array<{ label: string; statement: string }> }>;
  coverage?: { examinedPassages: number; totalScopedPassages: number; coverageRatio: number };
  metrics: {
    retrievedCandidates: number;
    deliveredCount: number;
    deliveredTokensEstimate: number;
    tokenBudget: number;
    latencyMs: number;
    cacheHit: boolean;
  };
};

export function ContextSeedsPanel({ disabled }: { disabled?: boolean }) {
  const navigate = useNavigate();
  const [seeds, setSeeds] = useState<SeedRow[]>([]);
  const [busy, setBusy] = useState(false);

  // Add/update seed form
  const [seedId, setSeedId] = useState('context-seed');
  const [title, setTitle] = useState('Context Seed');
  const [sourceType, setSourceType] = useState<SeedConfig['sourceType']>('external_dir');
  const [sourcePath, setSourcePath] = useState('');
  const [scope, setScope] = useState<SeedConfig['scope']>('organization');
  const [rerankerMode, setRerankerMode] = useState<'none' | 'term_overlap' | 'local_cross'>('term_overlap');
  const [dependenciesText, setDependenciesText] = useState('');

  // Compiler & Integrity state
  const [compileProfile, setCompileProfile] = useState<'compact_orientation' | 'full' | 'scoped' | 'historical_snapshot'>('scoped');
  const [compileStrategy, setCompileStrategy] = useState<'referenced' | 'self_contained'>('self_contained');
  const [compileFormat, setCompileFormat] = useState<'folder' | 'zip'>('zip');
  const [compileOutPath, setCompileOutPath] = useState('');
  const [compilePreviewText, setCompilePreviewText] = useState('');
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);

  // Retrieval Explorer / Tester
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'focused_lookup' | 'contextual_research' | 'graph_exploration' | 'broad_synthesis' | 'coverage_verification'>('contextual_research');
  const [allowedDomain, setAllowedDomain] = useState('');
  const [prohibitedDomain, setProhibitedDomain] = useState('');
  const [tokenBudget, setTokenBudget] = useState('1600');
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [expandedText, setExpandedText] = useState<{ passageId: string; text: string; evidence: number } | null>(null);
  const [benchmarkSummary, setBenchmarkSummary] = useState<string>('');
  const [validationText, setValidationText] = useState<string>('');

  const refresh = async () => {
    const [res, intelRes] = await Promise.all([
      window.mmg.contextSeeds.list() as Promise<{ ok: boolean; seeds?: SeedRow[] }>,
      window.mmg.contextIntel.getState().catch(() => ({ ok: false })) as Promise<{ ok: boolean; integrity?: IntegrityReport }>,
    ]);
    if (res.ok && res.seeds) setSeeds(res.seeds);
    if (intelRes.ok && intelRes.integrity) setIntegrityReport(intelRes.integrity);
  };

  useEffect(() => {
    if (!disabled) void refresh();
  }, [disabled]);

  const pickSource = async () => {
    if (sourceType === 'external_dir' || sourceType === 'library_dir') {
      const picked = await window.mmg.shell.pickDirectory();
      if (picked) setSourcePath(picked);
    } else {
      const picked = await window.mmg.shell.pickFiles({
        title: 'Select Context Seed ZIP',
        filters: [{ name: 'ZIP archives', extensions: ['zip'] }],
      });
      if (picked[0]) setSourcePath(picked[0]);
    }
  };

  const saveSeed = async () => {
    if (!seedId.trim() || !sourcePath.trim()) {
      flashStatus('Enter a Context Seed ID and source path.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const dependencies = dependenciesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((id) => ({ seedId: id }));
      const res = await window.mmg.contextSeeds.upsert({
        id: seedId.trim(),
        title: title.trim() || seedId.trim(),
        enabled: true,
        sourceType,
        sourcePath: sourcePath.trim(),
        scope,
        rerankerMode,
        ...(dependencies.length ? { dependencies } : {}),
      }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const validate = async (id: string) => {
    setBusy(true);
    try {
      const res = await window.mmg.contextSeeds.validate(id) as {
        ok: boolean;
        message?: string;
        validation?: { ok: boolean; supportedFiles: number; unsupportedFiles: string[]; packageName?: string; packageVersion?: string; diagnostics: Array<{ message: string }> };
      };
      if (!res.ok || !res.validation) {
        flashStatus(res.message ?? 'Validation failed.', 'warning');
        return;
      }
      const v = res.validation;
      const summary = `${v.ok ? 'Valid' : 'Invalid'}: ${v.supportedFiles} supported, ${v.unsupportedFiles.length} unsupported${v.packageName ? ` (${v.packageName} ${v.packageVersion ?? ''})` : ''}.`;
      setValidationText(summary);
      flashStatus(summary, v.ok ? 'success' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  const rebuild = async (id: string, full = false) => {
    setBusy(true);
    try {
      const res = await window.mmg.contextSeeds.rebuild({ seedId: id, full }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const runQuery = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setExpandedText(null);
    try {
      const res = await window.mmg.contextSeeds.query({
        query: query.trim(),
        mode,
        tokenBudget: Number(tokenBudget) || 1600,
        ...(allowedDomain.trim() ? { allowedDomains: allowedDomain.split(',').map((s) => s.trim()).filter(Boolean) } : {}),
        ...(prohibitedDomain.trim() ? { prohibitedDomains: prohibitedDomain.split(',').map((s) => s.trim()).filter(Boolean) } : {}),
      }) as { ok: boolean; message?: string; result?: RouteResult };
      if (!res.ok || !res.result) {
        flashStatus(res.message ?? 'Retrieval failed.', 'warning');
        return;
      }
      setRouteResult(res.result);
    } finally {
      setBusy(false);
    }
  };

  const expand = async (passageId: string) => {
    const res = await window.mmg.contextSeeds.expand({ passageId }) as {
      ok: boolean;
      message?: string;
      section?: { heading: string; text: string };
      evidence?: unknown[];
    };
    if (!res.ok || !res.section) {
      flashStatus(res.message ?? 'Could not expand passage.', 'warning');
      return;
    }
    setExpandedText({
      passageId,
      text: `${res.section.heading}\n\n${res.section.text}`,
      evidence: res.evidence?.length ?? 0,
    });
  };

  const openRetrievedSource = async (item: DeliveredEvidence) => {
    const res = await window.mmg.contextSeeds.resolveSource({
      seedId: item.seedId,
      relativePath: item.relativePath,
    }) as { ok: boolean; wikiRoute?: string; soeRoute?: string; absolutePath?: string; message?: string };
    if (!res.ok) {
      flashStatus(res.message ?? 'Could not resolve source.', 'warning');
      return;
    }
    if (res.soeRoute) {
      navigate(res.soeRoute);
      return;
    }
    if (res.wikiRoute) {
      navigate(res.wikiRoute);
      return;
    }
    if (res.absolutePath) {
      await window.mmg.shell.openAbsolute(res.absolutePath);
      return;
    }
    flashStatus(`Source packaged inside archive: ${item.relativePath}`, 'info');
  };

  const runBenchmark = async (id: string) => {
    setBusy(true);
    try {
      const res = await window.mmg.contextSeeds.benchmark({ seedId: id, k: 5 }) as {
        ok: boolean;
        message?: string;
        report?: { summary: { totalCases: number; outcomeAccuracy: number; meanRecallAtK: number; mrr: number; medianLatencyMs: number; p95LatencyMs: number; forbiddenLeaks: number } };
      };
      if (!res.ok || !res.report) {
        flashStatus(res.message ?? 'Benchmark failed.', 'warning');
        return;
      }
      const s = res.report.summary;
      const line = `Benchmark (${s.totalCases} cases): accuracy ${(s.outcomeAccuracy * 100).toFixed(0)}%, Recall@5 ${(s.meanRecallAtK * 100).toFixed(0)}%, MRR ${s.mrr.toFixed(2)}, P50 ${s.medianLatencyMs}ms, P95 ${s.p95LatencyMs}ms, leaks ${s.forbiddenLeaks}.`;
      setBenchmarkSummary(line);
      flashStatus(line, 'success');
    } finally {
      setBusy(false);
    }
  };

  const exportLibrarySeed = async () => {
    const dir = await window.mmg.shell.pickDirectory();
    if (!dir) return;
    setBusy(true);
    try {
      const res = await window.mmg.contextSeeds.exportSeed({ targetDir: dir }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  const runIntegrity = async () => {
    setBusy(true);
    try {
      const res = await window.mmg.contextIntel.runIntegrity() as { ok: boolean; message?: string; report?: IntegrityReport };
      if (res.ok && res.report) setIntegrityReport(res.report);
      flashStatus(res.message ?? '', res.ok ? 'info' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  const previewCompile = async () => {
    if (!compileOutPath.trim()) {
      flashStatus('Choose an output path for compilation.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await window.mmg.contextIntel.previewCompile({
        packageId: seedId.trim() || 'compiled-seed',
        title: title.trim() || 'Compiled Context Seed',
        profile: compileProfile,
        dependencyStrategy: compileStrategy,
        outputFormat: compileFormat,
        outputPath: compileOutPath.trim(),
      }) as { ok: boolean; message?: string; preview?: { includedFiles: unknown[]; excludedCount: number; totalBytes: number; unresolvedDependencies: string[] } };
      if (!res.ok || !res.preview) {
        flashStatus(res.message ?? 'Preview failed.', 'warning');
        return;
      }
      const p = res.preview;
      setCompilePreviewText(
        `Preview: ${p.includedFiles.length} files (${(p.totalBytes / 1024).toFixed(1)} KB), ${p.excludedCount} excluded, ${p.unresolvedDependencies.length} unresolved deps.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const compileNow = async () => {
    if (!compileOutPath.trim()) {
      flashStatus('Choose an output path for compilation.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await window.mmg.contextIntel.compileSeed({
        packageId: seedId.trim() || 'compiled-seed',
        title: title.trim() || 'Compiled Context Seed',
        profile: compileProfile,
        dependencyStrategy: compileStrategy,
        outputFormat: compileFormat,
        outputPath: compileOutPath.trim(),
      }) as { ok: boolean; message?: string };
      flashStatus(res.message ?? '', res.ok ? 'success' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }} data-testid="context-seeds-panel">
      <div className="panel-titlebar">
        <h3>Context Seeds &amp; RAG</h3>
        <span className="topbar-meta">Folder / ZIP · local hybrid</span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Attach portable Context Seed folders or ZIP archives to this library. Derived indexes live under <code>.generated/context-seeds/</code> and never auto-load entire packages into employee prompts.
        </p>

        <div className="workforce-org-editor" style={{ marginBottom: 12 }}>
          <label className="form-field">
            <span className="form-field-label">Seed ID</span>
            <span className="form-field-control">
              <input value={seedId} disabled={disabled || busy} onChange={(e) => setSeedId(e.target.value)} data-testid="context-seed-id" />
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Title</span>
            <span className="form-field-control">
              <input value={title} disabled={disabled || busy} onChange={(e) => setTitle(e.target.value)} data-testid="context-seed-title" />
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Source type</span>
            <span className="form-field-control">
              <select value={sourceType} disabled={disabled || busy} onChange={(e) => setSourceType(e.target.value as SeedConfig['sourceType'])} data-testid="context-seed-type">
                <option value="external_dir">External directory</option>
                <option value="library_dir">Directory inside library</option>
                <option value="external_zip">External ZIP archive</option>
                <option value="library_zip">ZIP inside library</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Source path</span>
            <span className="form-field-inline">
              <input
                value={sourcePath}
                disabled={disabled || busy}
                placeholder="F:\Sites-MMG\MMG-Context-Seed\workspace\MMG-Context-Seed-v1.0"
                onChange={(e) => setSourcePath(e.target.value)}
                data-testid="context-seed-path"
              />
              <button type="button" className="btn" disabled={disabled || busy} onClick={() => void pickSource()}>Browse…</button>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Scope</span>
            <span className="form-field-control">
              <select value={scope} disabled={disabled || busy} onChange={(e) => setScope(e.target.value as SeedConfig['scope'])}>
                <option value="organization">Organization</option>
                <option value="project">Project</option>
                <option value="restricted">Restricted</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Reranker</span>
            <span className="form-field-control">
              <select value={rerankerMode} disabled={disabled || busy} onChange={(e) => setRerankerMode(e.target.value as 'none' | 'term_overlap' | 'local_cross')}>
                <option value="term_overlap">Term overlap (fast)</option>
                <option value="local_cross">Local cross-score</option>
                <option value="none">None (RRF only)</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Dependencies</span>
            <span className="form-field-control">
              <input value={dependenciesText} disabled={disabled || busy} placeholder="optional comma-separated seed IDs" onChange={(e) => setDependenciesText(e.target.value)} data-testid="context-seed-deps" />
            </span>
          </label>
          <div className="button-row">
            <button type="button" className="btn primary" disabled={disabled || busy} onClick={() => void saveSeed()} data-testid="context-seed-save">
              Save Context Seed
            </button>
            <button type="button" className="btn" disabled={disabled || busy} onClick={() => void runIntegrity()} data-testid="context-seed-integrity-btn">
              Check knowledge integrity
            </button>
            <button type="button" className="btn" disabled={disabled || busy} onClick={() => void exportLibrarySeed()}>
              Export library seed…
            </button>
          </div>
        </div>

        {integrityReport ? (
          <div style={{ marginBottom: 10 }} data-testid="context-seed-integrity-summary">
            <p className="page-sub">
              Integrity ({integrityReport.checkedAt.slice(0, 19).replace('T', ' ')}): <strong>{integrityReport.totalFindings}</strong> finding(s) · {integrityReport.staleCount} stale · {integrityReport.contradictionCount} contradictions · {integrityReport.brokenLinkCount} broken links
            </p>
            {integrityReport.findings.length ? (
              <ul className="workforce-assignment-list">
                {integrityReport.findings.slice(0, 5).map((f) => (
                  <li key={f.id} className="workforce-assignment-row">
                    <span><strong>[{f.kind}]</strong> {f.summary} <small>({f.remediationHint})</small></span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="page-sub" data-testid="context-seed-assumption-hint">
              Findings that invalidate assumptions update the Assumptions &amp; Uncertainty registry (Workforce → Organization). Dependent work is flagged for review; approved decisions are not rewritten.
            </p>
          </div>
        ) : null}

        {validationText ? <p className="page-sub" role="status">{validationText}</p> : null}
        {benchmarkSummary ? <p className="page-sub" role="status">{benchmarkSummary}</p> : null}

        {seeds.length === 0 ? <p className="page-sub">No Context Seeds configured for this library.</p> : (
          <ul className="workforce-assignment-list" data-testid="context-seed-list">
            {seeds.map((row) => (
              <li key={row.config.id} className="workforce-assignment-row">
                <div>
                  <strong>{row.config.title}</strong>
                  <small> · <code>{row.config.id}</code> · {row.config.sourceType} · {row.config.scope} · {row.config.enabled ? 'enabled' : 'disabled'}</small>
                  <p className="page-sub">{row.config.sourcePath}</p>
                  {row.stats ? (
                    <p className="page-sub">
                      {row.stats.documentCount} docs · {row.stats.passageCount} passages · {row.stats.entityCount} entities · {row.stats.relationshipCount} rels · {row.stats.evidenceCount} evidence · {(row.storageBytes / 1024).toFixed(1)} KB · built in {row.stats.buildDurationMs} ms
                      {row.stats.unsupportedCount ? ` · ${row.stats.unsupportedCount} unsupported` : ''}
                    </p>
                  ) : <p className="page-sub">Not indexed yet.</p>}
                </div>
                <div className="button-row">
                  <button type="button" className="btn" disabled={busy} onClick={() => void validate(row.config.id)}>Validate</button>
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void rebuild(row.config.id, false)} data-testid={`context-seed-rebuild-${row.config.id}`}>
                    {row.indexed ? 'Incremental rebuild' : 'Build index'}
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void runBenchmark(row.config.id)}>Benchmark</button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void window.mmg.contextSeeds.upsert({ ...row.config, enabled: !row.config.enabled }).then(() => refresh())}>
                    {row.config.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void window.mmg.contextSeeds.remove(row.config.id).then(() => refresh())}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <hr style={{ margin: '14px 0', borderColor: 'var(--color-border)' }} />
        <h4>Context Seed Explorer &amp; Retrieval Tester</h4>
        <div className="workforce-org-editor" style={{ marginBottom: 8 }}>
          <label className="form-field">
            <span className="form-field-label">Query</span>
            <span className="form-field-inline">
              <input
                value={query}
                disabled={disabled || busy}
                placeholder="Ask a scoped question, entity ID, or term…"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void runQuery(); }}
                data-testid="context-seed-query"
              />
              <button type="button" className="btn primary" disabled={disabled || busy} onClick={() => void runQuery()} data-testid="context-seed-search-btn">
                Retrieve
              </button>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Mode</span>
            <span className="form-field-control">
              <select value={mode} disabled={disabled || busy} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="focused_lookup">Focused lookup</option>
                <option value="contextual_research">Contextual research</option>
                <option value="graph_exploration">Graph exploration</option>
                <option value="broad_synthesis">Broad synthesis</option>
                <option value="coverage_verification">Coverage verification</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Allowed domains</span>
            <span className="form-field-control">
              <input value={allowedDomain} placeholder="optional comma-separated domains" onChange={(e) => setAllowedDomain(e.target.value)} />
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Prohibited</span>
            <span className="form-field-control">
              <input value={prohibitedDomain} placeholder="optional domains to block (e.g. TOA)" onChange={(e) => setProhibitedDomain(e.target.value)} />
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Token budget</span>
            <span className="form-field-control">
              <input value={tokenBudget} inputMode="numeric" onChange={(e) => setTokenBudget(e.target.value)} />
            </span>
          </label>
        </div>

        {routeResult ? (
          <div data-testid="context-seed-results">
            <p className="page-sub">
              Outcome: <strong>{routeResult.outcome}</strong> · {routeResult.reason} · {routeResult.metrics.deliveredTokensEstimate}/{routeResult.metrics.tokenBudget} tokens · {routeResult.metrics.latencyMs} ms{routeResult.metrics.cacheHit ? ' (cache hit)' : ''} · reranker: {routeResult.usedReranker}
            </p>
            {routeResult.coverage ? (
              <p className="page-sub">
                Coverage: {routeResult.coverage.examinedPassages}/{routeResult.coverage.totalScopedPassages} passages ({Math.round(routeResult.coverage.coverageRatio * 100)}%)
              </p>
            ) : null}
            {routeResult.conflicts.length ? (
              <div className="page-sub" style={{ color: 'var(--color-warning)' }}>
                {routeResult.conflicts.map((c) => (
                  <p key={c.topic}>Conflict ({c.topic}): {c.items.map((i) => `${i.label}: ${i.statement}`).join(' vs ')}</p>
                ))}
              </div>
            ) : null}
            {routeResult.liveMccFacts.length ? (
              <ul className="workforce-assignment-list">
                {routeResult.liveMccFacts.map((fact) => (
                  <li key={fact.id} className="workforce-assignment-row">
                    <div>
                      <strong>[LIVE {fact.sourceKind}] {fact.title}</strong>
                      <small> · {fact.status ?? 'active'} · {fact.sourceRef}</small>
                      <p className="page-sub">{fact.summary}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            <ul className="workforce-assignment-list">
              {routeResult.delivered.map((item) => (
                <li key={item.passageId} className="workforce-assignment-row">
                  <div>
                    <strong>{item.heading}</strong>
                    <small> · {item.seedId}:{item.relativePath}{item.page ? ` p.${item.page}` : item.startLine ? ` L${item.startLine}` : ''} · {item.authority ?? 'unspecified'} · {item.selectionReason}</small>
                    <p className="page-sub">{item.text}</p>
                  </div>
                  <div className="button-row">
                    <button type="button" className="btn" onClick={() => void expand(item.passageId)}>Expand</button>
                    <button type="button" className="btn" onClick={() => void openRetrievedSource(item)}>Open</button>
                  </div>
                </li>
              ))}
            </ul>
            {expandedText ? (
              <pre className="page-sub" style={{ whiteSpace: 'pre-wrap', padding: 8, border: '1px solid var(--color-border)', borderRadius: 6 }}>
                {expandedText.text}{`\n\n(Linked evidence records: ${expandedText.evidence})`}
              </pre>
            ) : null}
            {routeResult.relatedRelationships.length ? (
              <p className="page-sub">
                Graph links: {routeResult.relatedRelationships.slice(0, 6).map((r) => `${r.fromId} -[${r.relationType}]-> ${r.toId}`).join(' · ')}
              </p>
            ) : null}
          </div>
        ) : null}

        <hr style={{ margin: '14px 0', borderColor: 'var(--color-border)' }} />
        <h4>Context Seed Compiler</h4>
        <div className="workforce-org-editor" data-testid="context-seed-compiler">
          <label className="form-field">
            <span className="form-field-label">Profile</span>
            <span className="form-field-control">
              <select value={compileProfile} onChange={(e) => setCompileProfile(e.target.value as typeof compileProfile)} data-testid="compiler-profile">
                <option value="compact_orientation">Compact Orientation Seed</option>
                <option value="scoped">Scoped Context Seed</option>
                <option value="full">Full Context Seed</option>
                <option value="historical_snapshot">Historical Snapshot</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Dependencies</span>
            <span className="form-field-control">
              <select value={compileStrategy} onChange={(e) => setCompileStrategy(e.target.value as typeof compileStrategy)}>
                <option value="self_contained">Self-contained (bundle dependencies)</option>
                <option value="referenced">Referenced (preserve links)</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Format</span>
            <span className="form-field-control">
              <select value={compileFormat} onChange={(e) => setCompileFormat(e.target.value as typeof compileFormat)} data-testid="compiler-format">
                <option value="zip">Deterministic ZIP archive</option>
                <option value="folder">Portable directory</option>
              </select>
            </span>
          </label>
          <label className="form-field">
            <span className="form-field-label">Output path</span>
            <span className="form-field-inline">
              <input value={compileOutPath} placeholder="C:\Exports\MySeed.zip" onChange={(e) => setCompileOutPath(e.target.value)} data-testid="compiler-output-path" />
              <button
                type="button"
                className="btn"
                disabled={disabled || busy}
                onClick={() => void window.mmg.shell.pickDirectory().then((d) => { if (d) setCompileOutPath(d); })}
              >
                Folder…
              </button>
            </span>
          </label>
          <div className="button-row">
            <button type="button" className="btn" disabled={disabled || busy} onClick={() => void previewCompile()} data-testid="compiler-preview-btn">
              Preview compile
            </button>
            <button type="button" className="btn primary" disabled={disabled || busy} onClick={() => void compileNow()} data-testid="compiler-build-btn">
              Compile seed
            </button>
          </div>
          {compilePreviewText ? <p className="page-sub" data-testid="compiler-preview-text">{compilePreviewText}</p> : null}
        </div>
      </div>
    </section>
  );
}
