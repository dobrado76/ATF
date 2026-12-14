import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './caseEditor.css';
import {
  Activity,
  CheckCircle2,
  ClipboardCopy,
  Crosshair,
  FileCode2,
  FlaskConical,
  FolderTree,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Square,
  Target,
  Trash2,
  X,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import type {
  HttpJsonAssertion,
  LocatorStrategy,
  TestAnalyticsSummary,
  TestCase,
  TestCaseKind,
  TestCasePriority,
  TestExecutionTier,
  TestRun,
  TestSuite,
  TestTarget,
  TestTargetKind,
  UiObject,
  VisualBaseline,
} from '@mmg/domain/testing';
import { hasMmg } from '../../mmg/api';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

type TabKey = 'targets' | 'cases' | 'suites' | 'runs' | 'objects';

const KIND_LABELS: Record<TestCaseKind, string> = {
  http_api: 'HTTP / API',
  playwright: 'Playwright',
  vitest: 'Vitest',
  cli: 'CLI / Script',
  flow: 'Visual Flow',
  nx_adapter: 'ENDUROCADD NX',
  computer_use: 'Computer Use',
  manual: 'Manual',
};

const TIER_LABELS: Record<TestExecutionTier, string> = {
  algorithmic: '80% Algorithmic ($0)',
  computer_use_local: '15% CU · LM Studio',
  computer_use_frontier: '5% CU · Frontier',
};

function parseDataTable(text: string): { columns: string[]; rows: Array<Record<string, string>> } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { columns: [], rows: [] };
  const split = (line: string) => line.split(/[,\t]/).map((c) => c.trim());
  const columns = split(lines[0]!);
  const rows = lines.slice(1).map((line) => {
    const cells = split(line);
    const rec: Record<string, string> = {};
    columns.forEach((col, i) => {
      rec[col] = cells[i] ?? '';
    });
    return rec;
  });
  return { columns, rows };
}

function formatDataTable(columns: string[] | undefined, rows: Array<Record<string, string>> | undefined): string {
  if (!columns?.length) return 'drawing,option';
  const header = columns.join(',');
  const body = (rows ?? []).map((row) => columns.map((c) => row[c] ?? '').join(',')).join('\n');
  return body ? `${header}\n${body}` : header;
}

function statusBadgeStyle(status: string): React.CSSProperties {
  if (status === 'passed') return { background: 'rgba(34,197,94,0.16)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.35)' };
  if (status === 'failed' || status === 'error') return { background: 'rgba(239,68,68,0.16)', color: '#f87171', border: '1px solid rgba(239,68,68,0.35)' };
  if (status === 'running') return { background: 'rgba(56,189,248,0.16)', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.35)' };
  if (status === 'blocked') return { background: 'rgba(250,204,21,0.16)', color: '#facc15', border: '1px solid rgba(250,204,21,0.35)' };
  return { background: 'rgba(148,163,184,0.16)', color: '#cbd5e1', border: '1px solid rgba(148,163,184,0.3)' };
}

export function TestsPage() {
  const libraryOpen = useAppStore((s) => Boolean(s.status?.open));
  const libraryRoot = useAppStore((s) => s.status?.root ?? '');
  const appReady = useAppStore((s) => s.ready);

  const [tab, setTab] = useState<TabKey>('cases');
  const [targets, setTargets] = useState<TestTarget[]>([]);
  const [cases, setCases] = useState<TestCase[]>([]);
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [objects, setObjects] = useState<UiObject[]>([]);
  const [analytics, setAnalytics] = useState<TestAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);

  // Object Repository + UIA Spy state
  const [oName, setOName] = useState('');
  const [oScreen, setOScreen] = useState('Main Window');
  const [oStrategy, setOStrategy] = useState<LocatorStrategy>('role');
  const [oValue, setOValue] = useState('');
  const [spyPattern, setSpyPattern] = useState('');
  const [spyResults, setSpyResults] = useState<{ windowTitle: string; controls: Array<{ name: string; automationId: string; controlType: string; uiaSelector: string }> } | null>(null);
  const [spying, setSpying] = useState(false);

  // Target form state
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [tName, setTName] = useState('');
  const [tKind, setTKind] = useState<TestTargetKind>('web');
  const [tBaseUrl, setTBaseUrl] = useState('http://127.0.0.1:3000');
  const [tExecPath, setTExecPath] = useState('');
  const [tWorkDir, setTWorkDir] = useState('');
  const [tWindowTitle, setTWindowTitle] = useState('');
  const [tHealthUrl, setTHealthUrl] = useState('');
  const [tProfileName, setTProfileName] = useState('');
  const [tTemplateName, setTTemplateName] = useState('');
  const [tAlternateExe, setTAlternateExe] = useState('');
  const [healthStatus, setHealthStatus] = useState<Record<string, { ok: boolean; message: string }>>({});

  // Case form state
  const caseDialog = useRef<HTMLDialogElement>(null);
  const caseTitle = useRef<HTMLInputElement>(null);
  const [savingCase, setSavingCase] = useState(false);
  const [caseError, setCaseError] = useState('');
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [cTitle, setCTitle] = useState('');
  const [cFolder, setCFolder] = useState('Smoke');
  const [cKind, setCKind] = useState<TestCaseKind>('http_api');
  const [cTier, setCTier] = useState<TestExecutionTier>('algorithmic');
  const [cPriority, setCPriority] = useState<TestCasePriority>('high');
  const [cRisk, setCRisk] = useState<TestCase['risk']>('medium');
  const [cJiraKey, setCJiraKey] = useState('');
  const [cTargetId, setCTargetId] = useState('');
  const [cCommand, setCCommand] = useState('');
  const [cWorkDir, setCWorkDir] = useState('');
  const [cHttpMethod, setCHttpMethod] = useState<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>('GET');
  const [cHttpPath, setCHttpPath] = useState('/health');
  const [cHttpStatus, setCHttpStatus] = useState('200');
  const [cHttpBody, setCHttpBody] = useState('');
  const [cHttpBodyContains, setCHttpBodyContains] = useState('');
  const [cJsonPath, setCJsonPath] = useState('');
  const [cJsonExpected, setCJsonExpected] = useState('');
  const [cCuGoal, setCCuGoal] = useState('');
  const [cCuBackend, setCCuBackend] = useState<'browser_playwright' | 'native_desktop'>('browser_playwright');
  const [cCuMaxSteps, setCCuMaxSteps] = useState('20');
  const [cNxMode, setCNxMode] = useState<'scr_batch' | 'http_rpc'>('scr_batch');
  const [cNxDrawing, setCNxDrawing] = useState('{{drawing}}');
  const [cNxCommand, setCNxCommand] = useState('');
  const [cDataTable, setCDataTable] = useState('drawing,option\nTwoStorey_OffsetGrid.dwg,Double joist');
  const [caseSearch, setCaseSearch] = useState('');
  const [caseKindFilter, setCaseKindFilter] = useState<string>('all');

  // Suite form state
  const [editingSuiteId, setEditingSuiteId] = useState<string | null>(null);
  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sTargetId, setSTargetId] = useState('');
  const [sCaseIds, setSCaseIds] = useState<string[]>([]);
  const [sStopOnFailure, setSStopOnFailure] = useState(false);
  const [sPurpose, setSPurpose] = useState<TestSuite['purpose']>('smoke');
  const [approvedBy, setApprovedBy] = useState('tester');
  const [goldenPath, setGoldenPath] = useState('golden/opening-cut-list.csv');

  // Selected run & active run
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [baselines, setBaselines] = useState<VisualBaseline[]>([]);

  const loadAll = useCallback(async () => {
    if (!hasMmg() || !libraryOpen) return;
    setLoading(true);
    try {
      const api = window.mmg.testing;
      const [tgts, tcs, sts, rns, an, objs, bsls] = await Promise.all([
        api.listTargets(),
        api.listCases(),
        api.listSuites(),
        api.listRuns(50),
        api.getAnalytics(),
        api.listObjects(),
        api.listBaselines(),
      ]);
      setTargets(tgts);
      setCases(tcs);
      setSuites(sts);
      setRuns(rns);
      setAnalytics(an);
      setObjects(objs);
      setBaselines(bsls);
      setSelectedRunId((prev) => prev ?? rns[0]?.id ?? null);
    } finally {
      setLoading(false);
    }
  }, [libraryOpen]);

  useEffect(() => {
    if (!appReady || !libraryOpen || !hasMmg()) return;
    void loadAll();
    const unsub = window.mmg.testing.onRunProgress((liveRun) => {
      setRuns((prev) => {
        const idx = prev.findIndex((r) => r.id === liveRun.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = liveRun;
          return next;
        }
        return [liveRun, ...prev];
      });
      setSelectedRunId(liveRun.id);
      if (liveRun.status !== 'running') {
        setRunningIds((ids) => ids.filter((id) => id !== liveRun.id));
        void window.mmg.testing.getAnalytics().then(setAnalytics).catch(() => undefined);
      }
    });
    return unsub;
  }, [appReady, libraryOpen, loadAll]);

  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    return cases.filter((tc) => {
      if (caseKindFilter !== 'all' && tc.kind !== caseKindFilter) return false;
      if (!q) return true;
      return (
        tc.title.toLowerCase().includes(q) ||
        tc.folder.toLowerCase().includes(q) ||
        tc.kind.toLowerCase().includes(q)
      );
    });
  }, [cases, caseSearch, caseKindFilter]);

  const groupedCases = useMemo(() => {
    const map = new Map<string, TestCase[]>();
    for (const tc of filteredCases) {
      const list = map.get(tc.folder) ?? [];
      list.push(tc);
      map.set(tc.folder, list);
    }
    return [...map.entries()];
  }, [filteredCases]);

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null,
    [runs, selectedRunId],
  );

  // ── Target Actions ────────────────────────────────────────────────────────
  const resetTargetForm = () => {
    setEditingTargetId(null);
    setTName('');
    setTKind('web');
    setTBaseUrl('http://127.0.0.1:3000');
    setTExecPath('');
    setTWorkDir('');
    setTWindowTitle('');
    setTHealthUrl('');
    setTProfileName('');
    setTTemplateName('');
    setTAlternateExe('');
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await window.mmg.testing.saveTarget({
      id: editingTargetId ?? undefined,
      name: tName,
      kind: tKind,
      baseUrl: tBaseUrl.trim() || undefined,
      executablePath: tExecPath.trim() || undefined,
      workingDirectory: tWorkDir.trim() || undefined,
      windowTitlePattern: tWindowTitle.trim() || undefined,
      healthCheckUrl: tHealthUrl.trim() || undefined,
      profileName: tProfileName.trim() || undefined,
      templateName: tTemplateName.trim() || undefined,
      alternateExecutablePath: tAlternateExe.trim() || undefined,
    });
    if (!res.ok) {
      flashStatus(res.errors.join(' '));
      return;
    }
    flashStatus(`Saved target "${res.target.name}".`);
    resetTargetForm();
    void loadAll();
  };

  const handleHealthCheck = async (id: string) => {
    const res = await window.mmg.testing.healthCheckTarget(id);
    setHealthStatus((prev) => ({ ...prev, [id]: { ok: res.ok, message: res.message } }));
    flashStatus(res.ok ? `Target healthy: ${res.message}` : `Target check failed: ${res.message}`);
  };

  // ── Case Actions ──────────────────────────────────────────────────────────
  const resetCaseForm = () => {
    setEditingCaseId(null);
    setCTitle('');
    setCFolder('Smoke');
    setCKind('http_api');
    setCTier('algorithmic');
    setCPriority('high');
    setCRisk('medium');
    setCJiraKey('');
    setCTargetId(targets[0]?.id ?? '');
    setCCommand('');
    setCWorkDir('');
    setCHttpMethod('GET');
    setCHttpPath('/health');
    setCHttpStatus('200');
    setCHttpBody('');
    setCHttpBodyContains('');
    setCJsonPath('');
    setCJsonExpected('');
    setCCuGoal('');
    setCCuBackend('browser_playwright');
    setCCuMaxSteps('20');
    setCNxMode('scr_batch');
    setCNxDrawing('{{drawing}}');
    setCNxCommand('');
    setCDataTable('drawing,option\nTwoStorey_OffsetGrid.dwg,Double joist');
  };

  const openCaseEditor = (tc?: TestCase) => {
    resetCaseForm();
    setCaseError('');
    caseDialog.current?.showModal();
    caseTitle.current?.focus();
    if (!tc) return;
    setEditingCaseId(tc.id);
    setCTitle(tc.title);
    setCFolder(tc.folder);
    setCKind(tc.kind);
    setCTier(tc.tier);
    setCPriority(tc.priority);
    setCRisk(tc.risk ?? 'medium');
    setCJiraKey(tc.requirementLinks?.find((link) => link.system === 'jira')?.key ?? '');
    setCTargetId(tc.targetId ?? '');
    setCCommand(tc.command ?? '');
    setCWorkDir(tc.workingDirectory ?? '');
    if (tc.httpRequest) {
      setCHttpMethod(tc.httpRequest.method === 'HEAD' ? 'GET' : tc.httpRequest.method);
      setCHttpPath(tc.httpRequest.path);
      setCHttpStatus(String(tc.httpRequest.expectedStatus ?? 200));
      setCHttpBody(tc.httpRequest.body ?? '');
      setCHttpBodyContains(tc.httpRequest.bodyContains ?? '');
      const firstJson = tc.httpRequest.jsonAssertions?.[0];
      setCJsonPath(firstJson?.path ?? '');
      setCJsonExpected(firstJson?.expected !== undefined ? String(firstJson.expected) : '');
    }
    if (tc.charter) {
      setCCuGoal(tc.charter.goal);
      setCCuBackend(tc.charter.backend);
      setCCuMaxSteps(String(tc.charter.maxSteps));
    }
    if (tc.nxSpec) {
      setCNxMode(tc.nxSpec.mode);
      setCNxDrawing(tc.nxSpec.drawingFile);
      setCNxCommand(tc.nxSpec.actions.find((a) => a.op === 'run_command')?.command ?? '');
    }
    setCDataTable(formatDataTable(tc.dataColumns, tc.dataRows));
  };

  const handleSaveCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCase) return;
    setSavingCase(true);
    setCaseError('');
    try {
      await saveCaseDraft();
    } catch (error) {
      setCaseError(error instanceof Error ? error.message : 'Could not save this test case.');
    } finally {
      setSavingCase(false);
    }
  };

  const saveCaseDraft = async () => {
    const table = parseDataTable(cDataTable);
    const jsonAssertions: HttpJsonAssertion[] = cJsonPath.trim()
      ? [{ path: cJsonPath.trim(), op: cJsonExpected.trim() ? 'equals' : 'exists', expected: cJsonExpected.trim() || undefined }]
      : [];
    const existing = editingCaseId ? cases.find((item) => item.id === editingCaseId) : undefined;
    const { id: _existingId, createdAt: _createdAt, updatedAt: _updatedAt, ...kept } = existing ?? {};
    const jira = cJiraKey.trim();
    const otherLinks = (existing?.requirementLinks ?? []).filter((link) => link.system !== 'jira');
    const res = await window.mmg.testing.saveCase({
      ...kept,
      id: editingCaseId ?? undefined,
      title: cTitle,
      folder: cFolder,
      kind: cKind,
      tier: cKind === 'computer_use' ? (cTier === 'algorithmic' ? 'computer_use_local' : cTier) : 'algorithmic',
      priority: cPriority,
      risk: cRisk,
      requirementLinks: jira ? [...otherLinks, { key: jira, system: 'jira' as const }] : otherLinks,
      targetId: cTargetId || undefined,
      command: cKind === 'cli' || cKind === 'vitest' || cKind === 'playwright' ? cCommand : undefined,
      workingDirectory: cWorkDir.trim() || undefined,
      httpRequest:
        cKind === 'http_api'
          ? {
              method: cHttpMethod,
              path: cHttpPath,
              expectedStatus: Number(cHttpStatus) || 200,
              body: cHttpBody.trim() || undefined,
              bodyContains: cHttpBodyContains.trim() || undefined,
              jsonAssertions: jsonAssertions.length > 0 ? jsonAssertions : undefined,
            }
          : undefined,
      charter:
        cKind === 'computer_use'
          ? {
              backend: cCuBackend,
              goal: cCuGoal,
              maxSteps: Math.max(1, Number(cCuMaxSteps) || 20),
              maxDurationMs: 180_000,
            }
          : undefined,
      nxSpec:
        cKind === 'nx_adapter'
          ? {
              mode: cNxMode,
              drawingFile: cNxDrawing.trim() || '{{drawing}}',
              actions: [
                { op: 'open_drawing', drawingFile: cNxDrawing.trim() || '{{drawing}}' },
                ...(cNxCommand.trim() ? [{ op: 'run_command' as const, command: cNxCommand.trim() }] : []),
              ],
            }
          : undefined,
      dataColumns: cKind === 'nx_adapter' && table.columns.length > 0 ? table.columns : undefined,
      dataRows: cKind === 'nx_adapter' && table.rows.length > 0 ? table.rows : undefined,
    });
    if (!res.ok) {
      setCaseError(res.errors.join(' '));
      return;
    }
    flashStatus(`Saved test case "${res.testCase.title}".`);
    caseDialog.current?.close();
    void loadAll();
  };

  const handleRunCase = async (tc: TestCase) => {
    setTab('runs');
    const promise = window.mmg.testing.runCases({
      suiteName: tc.title,
      targetId: tc.targetId,
      caseIds: [tc.id],
    });
    const run = await promise;
    setSelectedRunId(run.id);
    flashStatus(`Run ${run.id}: ${run.status.toUpperCase()} (${run.counts.passed}/${run.counts.total} passed).`);
  };

  // ── Suite Actions ─────────────────────────────────────────────────────────
  const resetSuiteForm = () => {
    setEditingSuiteId(null);
    setSName('');
    setSDesc('');
    setSTargetId('');
    setSCaseIds([]);
    setSStopOnFailure(false);
    setSPurpose('smoke');
  };

  const handleSaveSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await window.mmg.testing.saveSuite({
      id: editingSuiteId ?? undefined,
      name: sName,
      description: sDesc.trim() || undefined,
      targetId: sTargetId || undefined,
      caseIds: sCaseIds,
      stopOnFailure: sStopOnFailure,
      purpose: sPurpose,
    });
    if (!res.ok) {
      flashStatus(res.errors.join(' '));
      return;
    }
    flashStatus(`Saved suite "${res.suite.name}".`);
    resetSuiteForm();
    void loadAll();
  };

  const handleRunSuite = async (suite: TestSuite) => {
    setTab('runs');
    const run = await window.mmg.testing.runCases({
      suiteId: suite.id,
      caseIds: suite.caseIds,
    });
    setSelectedRunId(run.id);
    flashStatus(`Suite "${suite.name}": ${run.status.toUpperCase()} (${run.counts.passed}/${run.counts.total}).`);
  };

  const handleCopyExport = async (kind: 'junit' | 'markdown', runId: string) => {
    const text =
      kind === 'junit'
        ? await window.mmg.testing.exportRunJUnit(runId)
        : await window.mmg.testing.exportRunMarkdown(runId);
    await navigator.clipboard.writeText(text);
    flashStatus(`Copied ${kind === 'junit' ? 'JUnit XML' : 'Markdown report'} to clipboard.`);
  };

  if (!libraryOpen) {
    return (
      <div style={{ padding: 24 }}>
        <h2 style={{ marginTop: 0 }}>Tests</h2>
        <p style={{ color: 'var(--text-muted)' }}>Open or create a library in Settings to manage targets, test cases, suites, and runs.</p>
      </div>
    );
  }

  return (
    <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14, height: '100%', overflow: 'auto' }}>
      {/* Header & Analytics Strip */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <FlaskConical size={22} color="#34d399" />
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>Test Suite</h1>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Targets · Cases · Suites · 80/15/5 Execution &amp; Reports
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {analytics && (
            <div style={{ display: 'flex', gap: 12, fontSize: 12, padding: '6px 12px', borderRadius: 8, background: 'var(--surface-2, rgba(255,255,255,0.04))', border: '1px solid var(--border, rgba(255,255,255,0.08))' }}>
              <span>Pass rate: <strong>{analytics.recentPassRate}%</strong></span>
              <span>80/15/5 split: <strong>{analytics.tierShare.algorithmicPct}%</strong> / {analytics.tierShare.computerUseLocalPct}% / {analytics.tierShare.computerUseFrontierPct}%</span>
              {analytics.flakyCases.length > 0 && (
                <span style={{ color: '#facc15', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <AlertTriangle size={13} /> {analytics.flakyCases.length} flaky
                </span>
              )}
            </div>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--border, rgba(255,255,255,0.1))', paddingBottom: 8 }}>
        {(
          [
            { key: 'targets', label: `Targets (${targets.length})`, icon: Target },
            { key: 'cases', label: `Cases (${cases.length})`, icon: FolderTree },
            { key: 'suites', label: `Suites (${suites.length})`, icon: Layers },
            { key: 'runs', label: `Runs & Reports (${runs.length})`, icon: Activity },
            { key: 'objects', label: `Objects / UIA (${objects.length})`, icon: Crosshair },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 6,
              border: '1px solid',
              borderColor: tab === key ? 'rgba(52,211,153,0.45)' : 'transparent',
              background: tab === key ? 'rgba(52,211,153,0.14)' : 'transparent',
              color: tab === key ? '#6ee7b7' : 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: tab === key ? 600 : 500,
            }}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {/* ── TARGETS TAB ─────────────────────────────────────────────────────── */}
      {tab === 'targets' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 380px) 1fr', gap: 16, alignItems: 'start' }}>
          <form onSubmit={(e) => void handleSaveTarget(e)} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>{editingTargetId ? 'Edit Target' : 'New Test Target'}</h3>
            <label style={{ fontSize: 12 }}>
              Name
              <input value={tName} onChange={(e) => setTName(e.target.value)} placeholder="e.g. Local Web App" required style={{ width: '100%', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Kind
              <select value={tKind} onChange={(e) => setTKind(e.target.value as TestTargetKind)} style={{ width: '100%', marginTop: 4 }}>
                <option value="web">Web App (Playwright / HTTP)</option>
                <option value="api">HTTP API</option>
                <option value="windows_desktop">Windows Desktop (.exe)</option>
                <option value="electron">Electron App</option>
                <option value="cli">CLI / Library</option>
              </select>
            </label>
            {(tKind === 'web' || tKind === 'api') && (
              <>
                <label style={{ fontSize: 12 }}>
                  Base URL
                  <input value={tBaseUrl} onChange={(e) => setTBaseUrl(e.target.value)} placeholder="http://127.0.0.1:3000" required style={{ width: '100%', marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12 }}>
                  Health check URL (optional)
                  <input value={tHealthUrl} onChange={(e) => setTHealthUrl(e.target.value)} placeholder="http://127.0.0.1:3000/health" style={{ width: '100%', marginTop: 4 }} />
                </label>
              </>
            )}
            {(tKind === 'windows_desktop' || tKind === 'electron') && (
              <>
                <label style={{ fontSize: 12 }}>
                  Executable path
                  <input value={tExecPath} onChange={(e) => setTExecPath(e.target.value)} placeholder="C:\Path\To\App.exe" style={{ width: '100%', marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12 }}>
                  Window title pattern (for Computer Use lock)
                  <input value={tWindowTitle} onChange={(e) => setTWindowTitle(e.target.value)} placeholder="My App" style={{ width: '100%', marginTop: 4 }} />
                </label>
              </>
            )}
            <label style={{ fontSize: 12 }}>
              Profile name
              <input value={tProfileName} onChange={(e) => setTProfileName(e.target.value)} placeholder="NX production" style={{ width: '100%', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Template name
              <input value={tTemplateName} onChange={(e) => setTTemplateName(e.target.value)} placeholder="Floor template" style={{ width: '100%', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Second executable (two-build compare)
              <input value={tAlternateExe} onChange={(e) => setTAlternateExe(e.target.value)} placeholder="C:\Builds\previous\App.exe" style={{ width: '100%', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Working directory (optional)
              <input value={tWorkDir} onChange={(e) => setTWorkDir(e.target.value)} placeholder="F:\Sites\MyApp" style={{ width: '100%', marginTop: 4 }} />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary">
                <Plus size={14} /> {editingTargetId ? 'Update Target' : 'Add Target'}
              </button>
              {editingTargetId && (
                <button type="button" className="btn btn-secondary" onClick={resetTargetForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {targets.length === 0 ? (
              <div className="card" style={{ padding: 20, color: 'var(--text-muted)' }}>
                No test targets yet. Add the web app, API, or Windows desktop app you are testing.
              </div>
            ) : (
              targets.map((t) => (
                <div key={t.id} className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      {t.name} <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>{t.kind}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {t.baseUrl || t.executablePath || t.workingDirectory || 'No endpoint set'}
                    </div>
                    {healthStatus[t.id] && (
                      <div style={{ fontSize: 12, marginTop: 4, color: healthStatus[t.id]!.ok ? '#4ade80' : '#f87171' }}>
                        {healthStatus[t.id]!.message}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {(t.baseUrl || t.healthCheckUrl) && (
                      <button type="button" className="btn btn-secondary" onClick={() => void handleHealthCheck(t.id)}>
                        Probe
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setEditingTargetId(t.id);
                        setTName(t.name);
                        setTKind(t.kind);
                        setTBaseUrl(t.baseUrl ?? '');
                        setTExecPath(t.executablePath ?? '');
                        setTWorkDir(t.workingDirectory ?? '');
                        setTWindowTitle(t.windowTitlePattern ?? '');
                        setTHealthUrl(t.healthCheckUrl ?? '');
                        setTProfileName(t.profileName ?? '');
                        setTTemplateName(t.templateName ?? '');
                        setTAlternateExe(t.alternateExecutablePath ?? '');
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={async () => {
                        await window.mmg.testing.deleteTarget(t.id);
                        void loadAll();
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── CASES TAB ───────────────────────────────────────────────────────── */}
      {tab === 'cases' && (
        <div style={{ minWidth: 0 }}>
          <dialog ref={caseDialog} className="modal-dialog test-case-editor" aria-labelledby="case-editor-heading"
            onCancel={(event) => { if (savingCase) event.preventDefault(); }}>
          <form onSubmit={handleSaveCase}>
            <header>
              <FlaskConical size={18} aria-hidden />
              <h3 id="case-editor-heading">{editingCaseId ? 'Edit Test Case' : 'New Test Case'}</h3>
              <button type="button" className="btn icon" aria-label="Close" disabled={savingCase} onClick={() => caseDialog.current?.close()}>
                <X size={16} />
              </button>
            </header>
            <fieldset disabled={savingCase}>
            <label style={{ fontSize: 12 }}>
              Title
              <input ref={caseTitle} value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="e.g. Health endpoint returns 200 ok" required style={{ width: '100%', marginTop: 4 }} />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={{ fontSize: 12 }}>
                Folder / Section
                <input value={cFolder} onChange={(e) => setCFolder(e.target.value)} placeholder="API / Smoke" style={{ width: '100%', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Risk
                <select value={cRisk ?? 'medium'} onChange={(e) => setCRisk(e.target.value as TestCase['risk'])} style={{ width: '100%', marginTop: 4 }}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </label>
              <label style={{ fontSize: 12 }}>
                Jira key
                <input value={cJiraKey} onChange={(e) => setCJiraKey(e.target.value)} placeholder="NX-123" style={{ width: '100%', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Priority
                <select value={cPriority} onChange={(e) => setCPriority(e.target.value as TestCasePriority)} style={{ width: '100%', marginTop: 4 }}>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={{ fontSize: 12 }}>
                Kind
                <select
                  value={cKind}
                  onChange={(e) => {
                    const next = e.target.value as TestCaseKind;
                    setCKind(next);
                    setCTier(next === 'computer_use' ? 'computer_use_local' : 'algorithmic');
                  }}
                  style={{ width: '100%', marginTop: 4 }}
                >
                  <option value="http_api">HTTP / API (0 tokens)</option>
                  <option value="playwright">Playwright script (0 tokens)</option>
                  <option value="vitest">Vitest unit/integration (0 tokens)</option>
                  <option value="cli">CLI / Command (0 tokens)</option>
                  <option value="nx_adapter">ENDUROCADD NX (0 tokens)</option>
                  <option value="computer_use">Computer Use (HITL)</option>
                  <option value="manual">Manual checklist</option>
                </select>
              </label>
              <label style={{ fontSize: 12 }}>
                Target
                <select value={cTargetId} onChange={(e) => setCTargetId(e.target.value)} style={{ width: '100%', marginTop: 4 }}>
                  <option value="">None / standalone</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
            </div>

            {cKind === 'http_api' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 74px', gap: 6 }}>
                  <label style={{ fontSize: 12 }}>
                    Method
                    <select value={cHttpMethod} onChange={(e) => setCHttpMethod(e.target.value as typeof cHttpMethod)} style={{ width: '100%', marginTop: 4 }}>
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                      <option value="PATCH">PATCH</option>
                      <option value="DELETE">DELETE</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Path or URL
                    <input value={cHttpPath} onChange={(e) => setCHttpPath(e.target.value)} placeholder="/api/health" required style={{ width: '100%', marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Status
                    <input value={cHttpStatus} onChange={(e) => setCHttpStatus(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 12 }}>
                    JSON path (optional)
                    <input value={cJsonPath} onChange={(e) => setCJsonPath(e.target.value)} placeholder="data.status" style={{ width: '100%', marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Expected value
                    <input value={cJsonExpected} onChange={(e) => setCJsonExpected(e.target.value)} placeholder="ok" style={{ width: '100%', marginTop: 4 }} />
                  </label>
                </div>
                <label style={{ fontSize: 12 }}>
                  Body contains (optional)
                  <input value={cHttpBodyContains} onChange={(e) => setCHttpBodyContains(e.target.value)} placeholder="substring" style={{ width: '100%', marginTop: 4 }} />
                </label>
                {cHttpMethod !== 'GET' && (
                  <label style={{ fontSize: 12 }}>
                    Request body (JSON)
                    <textarea rows={2} value={cHttpBody} onChange={(e) => setCHttpBody(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                  </label>
                )}
              </>
            )}

            {(cKind === 'cli' || cKind === 'vitest' || cKind === 'playwright') && (
              <>
                <label style={{ fontSize: 12 }}>
                  Command
                  <input
                    value={cCommand}
                    onChange={(e) => setCCommand(e.target.value)}
                    placeholder={
                      cKind === 'playwright'
                        ? 'npx playwright test tests/login.spec.ts'
                        : cKind === 'vitest'
                          ? 'node ./node_modules/vitest/vitest.mjs run src/foo.test.ts'
                          : 'npm run verify'
                    }
                    required
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  Working directory override (optional)
                  <input value={cWorkDir} onChange={(e) => setCWorkDir(e.target.value)} placeholder="Inherits from Target" style={{ width: '100%', marginTop: 4 }} />
                </label>
              </>
            )}

            {cKind === 'nx_adapter' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 12 }}>
                    NX mode
                    <select value={cNxMode} onChange={(e) => setCNxMode(e.target.value as typeof cNxMode)} style={{ width: '100%', marginTop: 4 }}>
                      <option value="scr_batch">IntelliCAD .scr batch</option>
                      <option value="http_rpc">HTTP JSON-RPC</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Drawing (supports {'{{column}}'})
                    <input value={cNxDrawing} onChange={(e) => setCNxDrawing(e.target.value)} placeholder="{{drawing}} or TwoStorey.dwg" required style={{ width: '100%', marginTop: 4 }} />
                  </label>
                </div>
                <label style={{ fontSize: 12 }}>
                  Command (optional, supports {'{{column}}'})
                  <input value={cNxCommand} onChange={(e) => setCNxCommand(e.target.value)} placeholder="NX_FLOOR_FRAME" style={{ width: '100%', marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12 }}>
                  Data rows (CSV: header then one drawing/option per line)
                  <textarea
                    rows={4}
                    value={cDataTable}
                    onChange={(e) => setCDataTable(e.target.value)}
                    placeholder="drawing,option&#10;A.dwg,Double joist&#10;B.dwg,Single joist"
                    style={{ width: '100%', marginTop: 4, fontFamily: 'monospace', fontSize: 12 }}
                  />
                </label>
              </>
            )}

            {cKind === 'computer_use' && (
              <>
                <label style={{ fontSize: 12 }}>
                  Charter goal (always HITL-approved)
                  <textarea rows={3} value={cCuGoal} onChange={(e) => setCCuGoal(e.target.value)} placeholder="Open Save dialog, cancel, confirm unsaved edits remain." required style={{ width: '100%', marginTop: 4 }} />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px', gap: 6 }}>
                  <label style={{ fontSize: 12 }}>
                    Backend
                    <select value={cCuBackend} onChange={(e) => setCCuBackend(e.target.value as typeof cCuBackend)} style={{ width: '100%', marginTop: 4 }}>
                      <option value="browser_playwright">Browser</option>
                      <option value="native_desktop">Windows Desktop</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Model tier
                    <select value={cTier} onChange={(e) => setCTier(e.target.value as TestExecutionTier)} style={{ width: '100%', marginTop: 4 }}>
                      <option value="computer_use_local">15% LM Studio</option>
                      <option value="computer_use_frontier">5% Frontier</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    Max steps
                    <input value={cCuMaxSteps} onChange={(e) => setCCuMaxSteps(e.target.value)} style={{ width: '100%', marginTop: 4 }} />
                  </label>
                </div>
              </>
            )}

            </fieldset>
            {caseError && <div role="alert">{caseError}</div>}
            <footer>
              <button type="button" className="btn btn-secondary" disabled={savingCase} onClick={() => caseDialog.current?.close()}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={savingCase}>
                {savingCase ? 'Saving…' : editingCaseId ? 'Save Changes' : 'Create Case'}
              </button>
            </footer>
          </form>
          </dialog>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                value={caseSearch}
                onChange={(e) => setCaseSearch(e.target.value)}
                placeholder="Filter cases by title or folder…"
                style={{ flex: '1 1 240px', minWidth: 0 }}
              />
              <select aria-label="Filter by case kind" value={caseKindFilter} onChange={(e) => setCaseKindFilter(e.target.value)}>
                <option value="all">All kinds</option>
                {Object.entries(KIND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
              <button type="button" className="btn btn-primary" onClick={() => openCaseEditor()}>
                <Plus size={14} /> New Test Case
              </button>
            </div>

            {groupedCases.length === 0 ? (
              <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--color-text-muted)' }}>
                {cases.length ? 'No cases match these filters.' : 'No test cases yet. Select New Test Case to create your first case.'}
              </div>
            ) : (
              groupedCases.map(([folder, items]) => (
                <div key={folder} className="card" style={{ padding: 12 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: '#94a3b8', marginBottom: 8 }}>
                    {folder} ({items.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {items.map((tc) => (
                      <div
                        key={tc.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 6,
                          background: 'rgba(255,255,255,0.03)',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 500, fontSize: 14 }}>{tc.title}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', gap: 10, marginTop: 2 }}>
                            <span>{KIND_LABELS[tc.kind]}</span>
                            <span>{TIER_LABELS[tc.tier]}</span>
                            <span>Priority: {tc.priority}</span>
                            {(tc.tags ?? []).includes('quarantined') && (
                              <span style={{ color: '#fbbf24', fontWeight: 600 }}>Quarantined</span>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button type="button" className="btn btn-primary" onClick={() => void handleRunCase(tc)} title="Run this test case">
                            <Play size={13} /> Run
                          </button>
                          <button type="button" className="btn btn-secondary" onClick={() => openCaseEditor(tc)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              void (async () => {
                                const { id: _id, createdAt: _created, updatedAt: _updated, ...copy } = tc;
                                const saved = await window.mmg.testing.saveCase({
                                  ...copy,
                                  title: `${tc.title} (copy)`,
                                });
                                flashStatus(saved.ok ? `Cloned "${saved.testCase.title}".` : saved.errors.join(' '));
                                void loadAll();
                              })();
                            }}
                          >
                            Clone
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={async () => {
                              await window.mmg.testing.deleteCase(tc.id);
                              void loadAll();
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── SUITES TAB ──────────────────────────────────────────────────────── */}
      {tab === 'suites' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 400px) 1fr', gap: 16, alignItems: 'start' }}>
          <form onSubmit={(e) => void handleSaveSuite(e)} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>{editingSuiteId ? 'Edit Suite' : 'New Test Suite'}</h3>
            <label style={{ fontSize: 12 }}>
              Suite name
              <input value={sName} onChange={(e) => setSName(e.target.value)} placeholder="e.g. Pre-Release Regression" required style={{ width: '100%', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Description
              <input value={sDesc} onChange={(e) => setSDesc(e.target.value)} placeholder="Core API + Playwright checks" style={{ width: '100%', marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12 }}>
              Default target (optional)
              <select value={sTargetId} onChange={(e) => setSTargetId(e.target.value)} style={{ width: '100%', marginTop: 4 }}>
                <option value="">Use each case&apos;s target</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12 }}>
              Purpose
              <select value={sPurpose ?? 'smoke'} onChange={(e) => setSPurpose(e.target.value as TestSuite['purpose'])} style={{ width: '100%', marginTop: 4 }}>
                <option value="smoke">Smoke</option>
                <option value="sweep">Sweep (CI schedule)</option>
                <option value="release">Release</option>
              </select>
            </label>
            <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>
              Sweep is what CI runs on a schedule. There is no in-app scheduler. Release writes a note under testing/releases.
            </p>
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={sStopOnFailure} onChange={(e) => setSStopOnFailure(e.target.checked)} />
              Stop suite on first failure
            </label>
            <div style={{ fontSize: 12 }}>
              Cases ({sCaseIds.length} selected)
              <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4, padding: 6, borderRadius: 6, border: '1px solid var(--border, rgba(255,255,255,0.1))' }}>
                {cases.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)' }}>Create test cases first.</span>
                ) : (
                  cases.map((tc) => {
                    const checked = sCaseIds.includes(tc.id);
                    return (
                      <label key={tc.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSCaseIds((prev) =>
                              checked ? prev.filter((id) => id !== tc.id) : [...prev, tc.id],
                            )
                          }
                        />
                        <span>{tc.title}</span>
                        <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>{KIND_LABELS[tc.kind]}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary">
                <Plus size={14} /> {editingSuiteId ? 'Update Suite' : 'Create Suite'}
              </button>
              {editingSuiteId && (
                <button type="button" className="btn btn-secondary" onClick={resetSuiteForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {suites.length === 0 ? (
              <div className="card" style={{ padding: 20, color: 'var(--text-muted)' }}>
                No suites yet. Group test cases into a suite to run them together and export JUnit reports.
              </div>
            ) : (
              suites.map((s) => (
                <div key={s.id} className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{s.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {s.caseIds.length} case{s.caseIds.length === 1 ? '' : 's'}
                      {s.description ? ` · ${s.description}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-primary" onClick={() => void handleRunSuite(s)} disabled={s.caseIds.length === 0}>
                      <Play size={14} /> Run Suite
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setEditingSuiteId(s.id);
                        setSName(s.name);
                        setSDesc(s.description ?? '');
                        setSPurpose(s.purpose ?? 'smoke');
                        setSTargetId(s.targetId ?? '');
                        setSCaseIds(s.caseIds);
                        setSStopOnFailure(Boolean(s.stopOnFailure));
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={async () => {
                        await window.mmg.testing.deleteSuite(s.id);
                        void loadAll();
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── RUNS & REPORTS TAB ──────────────────────────────────────────────── */}
      {tab === 'runs' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) 1fr', gap: 16, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {runs.length === 0 ? (
              <div className="card" style={{ padding: 18, color: 'var(--text-muted)' }}>
                No runs yet. Trigger any case or suite to inspect results here.
              </div>
            ) : (
              runs.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRunId(r.id)}
                  className="card"
                  style={{
                    textAlign: 'left',
                    padding: 12,
                    cursor: 'pointer',
                    borderColor: selectedRun?.id === r.id ? 'rgba(52,211,153,0.55)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{r.suiteName}</span>
                    <span style={{ ...statusBadgeStyle(r.status), fontSize: 11, padding: '2px 7px', borderRadius: 999 }}>
                      {r.status}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    {r.counts.passed}/{r.counts.total} passed · {(r.durationMs / 1000).toFixed(2)}s
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {new Date(r.startedAt).toLocaleString()}
                  </div>
                </button>
              ))
            )}

            {analytics && analytics.flakyCases.length > 0 && (
              <div className="card" style={{ padding: 12, marginTop: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13, color: '#fbbf24', marginBottom: 6 }}>
                  Flake Intelligence ({analytics.flakyCases.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {analytics.flakyCases.map((fc) => {
                    const tc = cases.find((c) => c.id === fc.caseId);
                    const isQ = (tc?.tags ?? []).includes('quarantined');
                    const passPct = fc.runsConsidered > 0 ? Math.round((fc.passCount / fc.runsConsidered) * 100) : 0;
                    return (
                      <div key={fc.caseId} style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>{fc.caseTitle}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {fc.oscillations} flips · {passPct}% pass
                          </div>
                        </div>
                        {tc && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ fontSize: 11, padding: '2px 8px' }}
                            onClick={async () => {
                              await window.mmg.testing.quarantineCase(tc.id, !isQ);
                              flashStatus(isQ ? `Restored "${tc.title}"` : `Quarantined "${tc.title}"`);
                              void loadAll();
                            }}
                          >
                            {isQ ? 'Restore' : 'Quarantine'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {baselines.length > 0 && (
              <div className="card" style={{ padding: 12, marginTop: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                  Visual Baselines ({baselines.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {baselines.map((b) => (
                    <div key={b.id} style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 500 }}>{b.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {b.id} · {b.width}×{b.height}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '2px 6px' }}
                        onClick={async () => {
                          await window.mmg.testing.deleteBaseline(b.id);
                          void loadAll();
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {selectedRun ? (
            <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16 }}>{selectedRun.suiteName}</h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                    {selectedRun.id} · {selectedRun.counts.passed} passed · {selectedRun.counts.failed + selectedRun.counts.error} failed · {selectedRun.counts.blocked} blocked · {(selectedRun.durationMs / 1000).toFixed(2)}s
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {selectedRun.status === 'running' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void window.mmg.testing.stopRun(selectedRun.id)}
                      disabled={runningIds.includes(selectedRun.id)}
                    >
                      <Square size={13} /> Stop
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" onClick={() => void handleCopyExport('junit', selectedRun.id)}>
                    <FileCode2 size={14} /> Copy JUnit XML
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => void handleCopyExport('markdown', selectedRun.id)}>
                    <ClipboardCopy size={14} /> Copy Markdown
                  </button>
                  {selectedRun.rerunCommand && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        void navigator.clipboard.writeText(selectedRun.rerunCommand!);
                        flashStatus('Copied CLI rerun command');
                      }}
                    >
                      <ClipboardCopy size={14} /> Copy Rerun CLI
                    </button>
                  )}
                </div>
              </div>

              {selectedRun.diffFromLastPass && (
                <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 6, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.28)' }}>
                  Diff vs last pass (<code>{selectedRun.diffFromLastPass.comparedRunId}</code>):{' '}
                  <strong>{selectedRun.diffFromLastPass.newlyFailing.length}</strong> newly failing ·{' '}
                  <strong>{selectedRun.diffFromLastPass.newlyPassing.length}</strong> newly passing ·{' '}
                  <strong>{selectedRun.diffFromLastPass.stillFailing.length}</strong> still failing
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selectedRun.results.map((res) => (
                  <div
                    key={`${selectedRun.id}-${res.caseId}`}
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid var(--border, rgba(255,255,255,0.08))',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>
                        {res.caseTitle}
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 8 }}>
                          {KIND_LABELS[res.kind]} · {res.durationMs}ms
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {res.failureCategory && (
                          <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 999, background: 'rgba(251,191,36,0.15)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.35)' }}>
                            {res.failureCategory}
                          </span>
                        )}
                        <span style={{ ...statusBadgeStyle(res.status), fontSize: 11, padding: '2px 8px', borderRadius: 999 }}>
                          {res.status}
                        </span>
                      </div>
                    </div>

                    {res.summary && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{res.summary}</div>
                    )}
                    {res.errorMessage && (
                      <div style={{ fontSize: 12, color: '#f87171', marginTop: 4 }}>{res.errorMessage}</div>
                    )}
                    {res.rerunCommand && (
                      <div style={{ fontSize: 12, marginTop: 6, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <code style={{ fontSize: 11 }}>{res.rerunCommand}</code>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            void navigator.clipboard.writeText(res.rerunCommand!);
                            flashStatus('Copied case rerun command');
                          }}
                        >
                          Copy rerun
                        </button>
                      </div>
                    )}
                    {res.artifacts.length > 0 && (
                      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {res.artifacts.map((artifact) => (
                          <div key={artifact.relativePath} style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => {
                                const abs = `${libraryRoot.replace(/[\\/]+$/, '')}\\${artifact.relativePath.replace(/\//g, '\\')}`;
                                void window.mmg.shell.openPath(abs);
                              }}
                            >
                              Open {artifact.label}
                            </button>
                            <span style={{ color: 'var(--text-muted)' }}>{artifact.relativePath}</span>
                            {(artifact.kind === 'export' || artifact.relativePath.toLowerCase().endsWith('.csv')) && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => {
                                  void window.mmg.testing.approveGolden({
                                    runId: selectedRun.id,
                                    artifactRelativePath: artifact.relativePath,
                                    goldenRelativePath: goldenPath,
                                    approvedBy,
                                  }).then(() => {
                                    flashStatus(`Approved golden as ${approvedBy}.`);
                                    void loadAll();
                                  });
                                }}
                              >
                                Approve as golden
                              </button>
                            )}
                          </div>
                        ))}
                        <label style={{ fontSize: 11 }}>
                          Approved by
                          <input value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} style={{ marginLeft: 6 }} />
                        </label>
                        <label style={{ fontSize: 11 }}>
                          Golden path
                          <input value={goldenPath} onChange={(e) => setGoldenPath(e.target.value)} style={{ marginLeft: 6, width: 220 }} />
                        </label>
                      </div>
                    )}

                    {res.assertions.length > 0 && (
                      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {res.assertions.map((a, idx) => (
                          <div key={idx} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                            {a.passed ? <CheckCircle2 size={14} color="#4ade80" /> : <XCircle size={14} color="#f87171" />}
                            <span>{a.label}</span>
                            {!a.passed && a.actual !== undefined && (
                              <span style={{ color: 'var(--text-muted)' }}>(actual: {a.actual})</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {(res.kind === 'manual' || res.status === 'blocked') && (
                      <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={async () => {
                            await window.mmg.testing.recordManualResult({
                              runId: selectedRun.id,
                              caseId: res.caseId,
                              status: 'passed',
                            });
                          }}
                        >
                          Mark Passed
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={async () => {
                            await window.mmg.testing.recordManualResult({
                              runId: selectedRun.id,
                              caseId: res.caseId,
                              status: 'failed',
                            });
                          }}
                        >
                          Mark Failed
                        </button>
                      </div>
                    )}

                    {(res.stdout || res.stderr) && (
                      <details style={{ marginTop: 8 }}>
                        <summary style={{ fontSize: 12, cursor: 'pointer', color: 'var(--text-muted)' }}>
                          Output / Logs
                        </summary>
                        {res.stdout && (
                          <pre style={{ fontSize: 11, maxHeight: 180, overflow: 'auto', background: 'rgba(0,0,0,0.35)', padding: 8, borderRadius: 6 }}>
                            {res.stdout}
                          </pre>
                        )}
                        {res.stderr && (
                          <pre style={{ fontSize: 11, maxHeight: 180, overflow: 'auto', background: 'rgba(127,29,29,0.25)', padding: 8, borderRadius: 6, color: '#fca5a5' }}>
                            {res.stderr}
                          </pre>
                        )}
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="card" style={{ padding: 20, color: 'var(--text-muted)' }}>
              Select a run on the left to view per-case assertions, logs, and export options.
            </div>
          )}
        </div>
      )}

      {/* ── OBJECTS / UIA SPY TAB ───────────────────────────────────────────── */}
      {tab === 'objects' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 400px) 1fr', gap: 16, alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await window.mmg.testing.saveObject({
                  name: oName,
                  screen: oScreen,
                  locators: [{ strategy: oStrategy, value: oValue }],
                });
                if (!res.ok) {
                  flashStatus(res.errors.join(' '));
                  return;
                }
                flashStatus(`Saved UI object "${res.object.name}".`);
                setOName('');
                setOValue('');
                void loadAll();
              }}
              className="card"
              style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <h3 style={{ margin: 0, fontSize: 15 }}>Add UI Object</h3>
              <label style={{ fontSize: 12 }}>
                Control Name
                <input value={oName} onChange={(e) => setOName(e.target.value)} placeholder="e.g. Save Button" required style={{ width: '100%', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12 }}>
                Screen
                <input value={oScreen} onChange={(e) => setOScreen(e.target.value)} placeholder="Main Window" required style={{ width: '100%', marginTop: 4 }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8 }}>
                <label style={{ fontSize: 12 }}>
                  Strategy
                  <select value={oStrategy} onChange={(e) => setOStrategy(e.target.value as LocatorStrategy)} style={{ width: '100%', marginTop: 4 }}>
                    <option value="role">role</option>
                    <option value="label">label</option>
                    <option value="testId">testId</option>
                    <option value="uia">uia (Win32)</option>
                    <option value="text">text</option>
                    <option value="css">css</option>
                  </select>
                </label>
                <label style={{ fontSize: 12 }}>
                  Locator value
                  <input value={oValue} onChange={(e) => setOValue(e.target.value)} placeholder='button[name="Save"]' required style={{ width: '100%', marginTop: 4 }} />
                </label>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary"><Plus size={14} /> Save Object</button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={async () => {
                    const res = await window.mmg.testing.syncObjectsToUiMap();
                    flashStatus(res.message);
                  }}
                >
                  Sync to UI Map
                </button>
              </div>
            </form>

            {/* Windows UI Automation Element Spy */}
            <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>Windows UIA Element Spy</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Read-only inspection of any open Windows desktop application&apos;s UI Automation tree.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={spyPattern}
                  onChange={(e) => setSpyPattern(e.target.value)}
                  placeholder="Window title filter (e.g. Notepad, Explorer)"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={spying}
                  onClick={async () => {
                    setSpying(true);
                    try {
                      const res = await window.mmg.testing.spyWindowsUia({
                        windowTitlePattern: spyPattern.trim() || undefined,
                        maxElements: 40,
                      });
                      if (!res.ok) {
                        flashStatus(res.message);
                        return;
                      }
                      setSpyResults({ windowTitle: res.windowTitle, controls: res.controls });
                      flashStatus(`Inspected "${res.windowTitle}": ${res.controls.length} controls.`);
                    } finally {
                      setSpying(false);
                    }
                  }}
                >
                  <Crosshair size={14} /> {spying ? 'Inspecting…' : 'Spy'}
                </button>
              </div>
              {spyResults && (
                <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ fontSize: 11, color: '#38bdf8', fontWeight: 600 }}>Window: {spyResults.windowTitle}</div>
                  {spyResults.controls.map((c, idx) => (
                    <div
                      key={`${c.uiaSelector}-${idx}`}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11, padding: '5px 7px', borderRadius: 5, background: 'rgba(255,255,255,0.03)' }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{c.name || c.automationId} <span style={{ color: 'var(--text-muted)' }}>({c.controlType})</span></div>
                        <div style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>{c.uiaSelector}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={async () => {
                          await window.mmg.testing.saveObject({
                            name: c.name || c.automationId || c.controlType,
                            screen: spyResults.windowTitle,
                            locators: [{ strategy: 'uia', value: c.uiaSelector }],
                          });
                          flashStatus(`Added "${c.name || c.automationId}" to Object Repository.`);
                          void loadAll();
                        }}
                      >
                        + Add
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        title="Create a draft flow with a UIA checkpoint for this control"
                        onClick={async () => {
                          const kind = window.prompt(
                            'Checkpoint: exists | enabled | disabled | name_equals | name_contains | value_equals | selected',
                            'exists',
                          );
                          if (!kind) return;
                          const expected = ['name_equals', 'name_contains', 'value_equals'].includes(kind)
                            ? window.prompt('Expected value', c.name) ?? c.name
                            : undefined;
                          const res = await window.mmg.testing.compileUiaRecording({
                            name: `Assert ${c.name || c.automationId}`,
                            events: [
                              {
                                at: new Date().toISOString(),
                                kind: 'checkpoint',
                                windowTitle: spyResults.windowTitle,
                                name: c.name,
                                automationId: c.automationId,
                                controlType: c.controlType,
                                uiaSelector: c.uiaSelector,
                                value: expected,
                                checkpointKind: kind as import('@mmg/domain/testing').UiaRecordedEvent['checkpointKind'],
                              },
                            ],
                          });
                          if (res.ok && res.flow) {
                            flashStatus(`Draft checkpoint flow "${res.flow.name}" created. Open Flows to review.`);
                          } else {
                            flashStatus(res.errors?.join(' ') ?? 'Could not create checkpoint flow.');
                          }
                        }}
                      >
                        Assert
                      </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {objects.length === 0 ? (
              <div className="card" style={{ padding: 20, color: 'var(--text-muted)' }}>
                No UI objects yet. Add selectors manually or use Windows UIA Spy on the left, then click &ldquo;Sync to UI Map&rdquo; to publish them into <code>software/ui-map.md</code>.
              </div>
            ) : (
              objects.map((obj) => {
                const pendingHeals = (obj.healProposals ?? []).filter((p) => p.status === 'pending');
                return (
                  <div key={obj.id} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <strong>{obj.name}</strong>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>{obj.screen}</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={async () => {
                          await window.mmg.testing.deleteObject(obj.id);
                          void loadAll();
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {obj.locators.map((loc, idx) => (
                        <span
                          key={idx}
                          style={{ fontSize: 11, fontFamily: 'monospace', padding: '2px 7px', borderRadius: 5, background: 'rgba(56,189,248,0.12)', color: '#7dd3fc' }}
                        >
                          {loc.strategy}: {loc.value}
                        </span>
                      ))}
                    </div>
                    {pendingHeals.map((heal) => (
                      <div
                        key={heal.id}
                        style={{ marginTop: 4, padding: 8, borderRadius: 6, background: 'rgba(250,204,21,0.1)', border: '1px solid rgba(250,204,21,0.35)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                      >
                        <div>
                          <strong>Self-heal proposal:</strong> <code>{heal.proposedStrategy}: {heal.proposedValue}</code>
                          <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{heal.reason}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={async () => {
                              await window.mmg.testing.resolveObjectHeal({ objectId: obj.id, proposalId: heal.id, decision: 'accepted' });
                              flashStatus('Accepted self-healing locator.');
                              void loadAll();
                            }}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={async () => {
                              await window.mmg.testing.resolveObjectHeal({ objectId: obj.id, proposalId: heal.id, decision: 'rejected' });
                              void loadAll();
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
