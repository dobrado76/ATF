import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { autocompletion } from '@codemirror/autocomplete';
import { linter, openLintPanel } from '@codemirror/lint';
import { openSearchPanel } from '@codemirror/search';
import { EditorView, hoverTooltip } from '@codemirror/view';
import { Bug, Play, RotateCcw, Save, Search, Square } from 'lucide-react';
import { SourceEditor, type SourceEditorHandle } from '../../components/SourceEditor';
import { languageFromFileName } from '../../components/sourceLanguage';
import type { ScriptAnalysis, ScriptAnalysisRequest } from '../../../shared/scriptContracts';
import type { TestCompleteInventory, TestCompletePreview } from '../../../shared/testCompleteContracts';
import { scriptDebugConfig } from './scriptDebugConfig';
import './scriptWorkspace.css';

type Draft = { text: string; base: string };
type SafetyCheck = {
  startedAt: string;
  endedAt?: string;
  status: 'checking' | 'blocked' | 'cancelled';
  total: number;
  entries: Array<{ time: string; status: 'blocked' | 'disabled'; message: string }>;
};
const drafts = new Map<string, Draft>();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

export function ScriptWorkspace({ root }: { root: string }) {
  const [files, setFiles] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discovered, setDiscovered] = useState<ScriptAnalysis['discoveries'] | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [importPreview, setImportPreview] = useState<TestCompletePreview | null>(null);
  const [importResult, setImportResult] = useState('');
  const [inventory, setInventory] = useState<TestCompleteInventory | null>(null);
  const [panel, setPanel] = useState('script');
  const [tabs, setTabs] = useState<string[]>([]);
  const [expanded, setExpanded] = useState({ scripts: true, keywords: true });
  const [safetyCheck, setSafetyCheck] = useState<SafetyCheck | null>(null);
  const checkControl = useRef<{ cancelled: boolean; disposed: boolean } | null>(null);
  const [explorerWidth, setExplorerWidth] = useState(() => {
    const stored = Number(localStorage.getItem('atf.scriptWorkspace.explorerWidth'));
    return Number.isFinite(stored) && stored >= 180 && stored <= 480 ? stored : 260;
  });
  const split = useRef<HTMLDivElement>(null);
  const editor = useRef<SourceEditorHandle>(null);
  const documentVersion = useRef(0);
  const draftKey = `${root}\0${name}`;
  const resizeExplorer = (width: number) => {
    const next = Math.max(180, Math.min(480, Math.round(width)));
    setExplorerWidth(next);
    localStorage.setItem('atf.scriptWorkspace.explorerWidth', String(next));
  };

  useEffect(() => () => {
    if (checkControl.current) {
      checkControl.current.cancelled = true;
      checkControl.current.disposed = true;
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      setFiles(await window.mmg.testing.listScripts(root));
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, [root]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    let active = true;
    const version = ++documentVersion.current;
    setInventory(null);
    setTabs([]);
    void window.mmg.testing.listTestCompleteInventories(root).then(async (projects) => {
      const project = projects.find((item) => item.projectName === 'BOMCompare') ?? projects[0];
      if (!active || !project) return;
      setInventory(project);
      const main = project.units.find((unit) => unit.original.toLowerCase() === 'main.js');
      if (!main) return;
      const disk = await window.mmg.testing.readScript(root, main.imported);
      if (!active || version !== documentVersion.current) return;
      const key = `${root}\0${main.imported}`;
      const next = drafts.get(key) ?? { text: disk, base: disk };
      drafts.set(key, next);
      setName(main.imported);
      setDraft(next);
      setTabs([main.imported]);
      if (next.base !== disk) setError('This script changed on disk. Your unsaved draft is preserved.');
    }).catch((reason: unknown) => { if (active) setError(errorMessage(reason)); });
    return () => { active = false; };
  }, [root]);

  const open = async (file: string, discard = false) => {
    const version = ++documentVersion.current;
    setBusy(true);
    setError('');
    try {
      const disk = await window.mmg.testing.readScript(root, file);
      if (version !== documentVersion.current) return;
      const key = `${root}\0${file}`;
      const cached = discard ? undefined : drafts.get(key);
      const next = cached ?? { text: disk, base: disk };
      drafts.set(key, next);
      setName(file);
      setDraft(next);
      setTabs((current) => current.includes(file) ? current : [...current, file]);
      setPanel('script');
      setDiscovered(null);
      setShowDebug(false);
      if (cached && cached.base !== disk) setError('This script changed on disk. Your unsaved draft is preserved.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      await window.mmg.testing.createScript(root, newName, '');
      await refresh();
      setNewName('');
      await open(newName);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const previewProject = async () => {
    setBusy(true);
    setError('');
    setImportResult('');
    try {
      setImportPreview(await window.mmg.testing.previewTestComplete(root));
    } catch (reason) {
      setError(`Project preview failed: ${errorMessage(reason)}`);
    } finally {
      setBusy(false);
    }
  };

  const importProject = async () => {
    if (!importPreview) return;
    setBusy(true);
    setError('');
    try {
      const imported = await window.mmg.testing.importTestComplete(root, importPreview.token);
      setImportResult(`Imported ${imported.scripts.length} script(s). Metadata: ${imported.manifest}`);
      setImportPreview(null);
      await refresh();
      try {
        const projects = await window.mmg.testing.listTestCompleteInventories(root);
        const project = projects.find((entry) => entry.id === imported.manifest.split(/[\\/]/).at(-1));
        if (!project) throw new Error('The imported inventory could not be opened.');
        setInventory(project);
        const main = project.units.find((unit) => unit.original.toLowerCase() === 'main.js') ?? project.units[0];
        if (main) await open(main.imported);
      } catch (reason) {
        setError(`Project imported, but its workspace could not be opened: ${errorMessage(reason)}`);
      }
    } catch (reason) {
      setError(`Project import failed: ${errorMessage(reason)}`);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft || busy || draft.text === draft.base) return;
    const snapshot = draft.text;
    setBusy(true);
    setError('');
    try {
      await window.mmg.testing.saveScript(root, name, snapshot, draft.base);
      setDraft((current) => {
        if (!current) return current;
        const next = { ...current, base: snapshot };
        drafts.set(draftKey, next);
        return next;
      });
      if (inventory) {
        try {
          const projects = await window.mmg.testing.listTestCompleteInventories(root);
          const updated = projects.find((project) => project.id === inventory.id);
          if (!updated) throw new Error('The project inventory is no longer available.');
          setInventory(updated);
        } catch (reason) {
          setError(`Script saved, but project diagnostics could not be refreshed: ${errorMessage(reason)}`);
        }
      }
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const checkPlan = async () => {
    if (!inventory || !inventory.executionPlan.length || checkControl.current) return;
    const control = { cancelled: false, disposed: false };
    checkControl.current = control;
    const plan = inventory.executionPlan;
    let state: SafetyCheck = { startedAt: new Date().toISOString(), status: 'checking', total: plan.length, entries: [] };
    setSafetyCheck(state);
    setPanel('Logs / Results');
    for (const item of plan) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 150));
      if (control.cancelled) break;
      state = { ...state, entries: [...state.entries, {
        time: new Date().toISOString(),
        status: item.enabled ? 'blocked' : 'disabled',
        message: item.enabled
          ? item.routineLine
            ? `${item.routineSourceFile}:${item.routineLine}: ${item.unit}.${item.routine} was not executed: TestComplete runtime is unsupported.`
            : `${item.sourceFile}${item.line ? `:${item.line}` : ''}: ${item.unit}.${item.routine} was not found and was not executed.`
          : `${item.name} is disabled in the project plan.`,
      }] };
      setSafetyCheck(state);
    }
    if (control.disposed) return;
    state = { ...state, status: control.cancelled ? 'cancelled' : 'blocked', endedAt: new Date().toISOString() };
    checkControl.current = null;
    setSafetyCheck({ ...state });
  };

  useEffect(() => {
    if (!name || !draft) return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      void window.mmg.testing.analyzeScript({ fileName: name, text: draft.text, position: 0, kind: 'discovery' })
        .then((result) => { if (active) setDiscovered(result.discoveries); })
        .catch((reason: unknown) => { if (active) setError(`Outline unavailable: ${errorMessage(reason)}`); });
    }, 500);
    return () => { active = false; window.clearTimeout(timer); };
  }, [name, draft]);

  const goToLine = (line: number) => {
    const view = editor.current?.view();
    if (!view) return;
    const target = view.state.doc.line(Math.min(line, view.state.doc.lines)).from;
    view.dispatch({ selection: { anchor: target }, effects: EditorView.scrollIntoView(target, { y: 'center' }) });
    view.focus();
  };

  const extensions = useMemo(() => {
    if (!name) return [];
    const analyze = (text: string, position: number, kind: ScriptAnalysisRequest['kind']) =>
      window.mmg.testing.analyzeScript({ fileName: name, text, position, kind });
    return [
      autocompletion({
        override: [async (context) => {
          const word = context.matchBefore(/[\w$]*/);
          if (!word || (word.from === word.to && !context.explicit)) return null;
          try {
            const result = await analyze(context.state.doc.toString(), context.pos, 'completions');
            return { from: word.from, options: result.completions.map((item) => ({
              label: item.label, detail: item.detail,
            })) };
          } catch (reason) {
            setError(`Completion unavailable: ${errorMessage(reason)}`);
            return null;
          }
        }],
      }),
      hoverTooltip(async (view, position) => {
        try {
          const result = await analyze(view.state.doc.toString(), position, 'hover');
          if (!result.hover) return null;
          const hover = result.hover;
          return {
            pos: hover.from, end: hover.to,
            create: () => {
              const dom = document.createElement('div');
              dom.textContent = hover.text;
              dom.style.whiteSpace = 'pre-wrap';
              dom.style.padding = '6px';
              return { dom };
            },
          };
        } catch (reason) {
          setError(`Hover unavailable: ${errorMessage(reason)}`);
          return null;
        }
      }),
      linter(async (view) => {
        try {
          const result = await analyze(view.state.doc.toString(), 0, 'diagnostics');
          return result.diagnostics;
        } catch (reason) {
          setError(`Diagnostics unavailable: ${errorMessage(reason)}`);
          return [];
        }
      }, { delay: 800 }),
    ];
  }, [name]);

  return (
    <div className="tc-workspace">
      <div className="tc-menu" aria-label="Workspace menu">
        <details><summary>File</summary><div className="tc-menu-popup">
          <button type="button" disabled={busy} onClick={() => void previewProject()}>Import TestComplete project…</button>
          <input aria-label="New script file name" placeholder="example.test.mjs" value={newName} onChange={(event) => setNewName(event.target.value)} />
          <button type="button" disabled={busy || !newName} onClick={() => void create()}>Create script</button>
          <button type="button" disabled={busy || !draft || draft.text !== draft.base} onClick={() => setShowDebug((current) => !current)}>VS Code debug configuration</button>
        </div></details>
        <button type="button" onClick={() => { const view = editor.current?.view(); if (view) openSearchPanel(view); }}>Edit</button>
        <button type="button" onClick={() => { const view = editor.current?.view(); if (view) openLintPanel(view); }}>View</button>
        <button type="button" onClick={() => setPanel('plan')}>Test</button>
        <span>Debug</span><span>Tools</span><span>Help</span>
      </div>
      <div className="tc-toolbar" aria-label="Workspace commands">
        <button type="button" disabled={busy || !draft || draft.text === draft.base} onClick={() => void save()}><Save size={14} /> Save</button>
        <button type="button" disabled={busy || !draft || draft.text === draft.base} onClick={() => void open(name, true)}><RotateCcw size={14} /> Discard</button>
        <span className="tc-toolbar-separator" />
        <button type="button" disabled={!inventory?.executionPlan.length || safetyCheck?.status === 'checking'} title="Run a safety check only; no TestComplete source executes" onClick={() => void checkPlan()}><Play size={14} /> Run</button>
        <span className="tc-run-mode">Safety check only</span>
        <button type="button" disabled title="TestComplete debugging is not supported"><Bug size={14} /> Debug</button>
        <button type="button" disabled={safetyCheck?.status !== 'checking'} onClick={() => { if (checkControl.current) checkControl.current.cancelled = true; }}><Square size={14} /> Stop</button>
        <span className="tc-toolbar-separator" />
        <button type="button" onClick={() => { const view = editor.current?.view(); if (view) openSearchPanel(view); }}><Search size={14} /> Find / replace</button>
        <button type="button" onClick={() => { const view = editor.current?.view(); if (view) openLintPanel(view); }}>Diagnostics</button>
        <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh</button>
      </div>
      <div className="tc-dock-tabs"><strong>Workspace</strong><span>Object Browser</span></div>
      <div className="tc-split" ref={split}>
      <nav aria-label="Project Explorer" className="tc-explorer" style={{ width: explorerWidth }}>
        <div className="tc-pane-title">Project Explorer</div>
        <div className="tc-explorer-toolbar">
          <button type="button" onClick={() => setExpanded({ scripts: true, keywords: true })}>Expand all</button>
          <button type="button" onClick={() => setExpanded({ scripts: false, keywords: false })}>Collapse all</button>
        </div>
        {inventory ? <>
        <div className="tc-tree-root">{inventory.projectName}</div>
        <div className="tc-tree-children">
        <button className="tc-tree-item" type="button" aria-pressed={panel === 'plan'} onClick={() => setPanel('plan')}>Execution Plan</button>
        <details open={expanded.scripts} onToggle={(event) => { const open = event.currentTarget.open; setExpanded((current) => ({ ...current, scripts: open })); }}><summary>Scripts ({inventory.units.length})</summary>
          {inventory.units.map((unit) => <div key={unit.imported}>
            <button className="tc-tree-item tc-tree-leaf" type="button" aria-pressed={panel === 'script' && name === unit.imported} disabled={busy} onClick={() => void open(unit.imported)}>{unit.original}</button>
          </div>)}
        </details>
        <details open={expanded.keywords} onToggle={(event) => { const open = event.currentTarget.open; setExpanded((current) => ({ ...current, keywords: open })); }}><summary>Keyword Tests ({inventory.keywords.length})</summary>
          {inventory.keywords.map((keyword, index) => <div key={index}>
            <button className="tc-tree-item tc-tree-leaf" type="button" aria-pressed={panel === `keyword:${index}`} onClick={() => setPanel(`keyword:${index}`)}>{keyword.name}</button>
          </div>)}
        </details>
        <button className="tc-tree-item" type="button" aria-pressed={panel === 'mapping'} onClick={() => setPanel('mapping')}>Name Mapping ({inventory.mappedObjects.length})</button>
        <button className="tc-tree-item" type="button" aria-pressed={panel === 'apps'} onClick={() => setPanel('apps')}>Tested Applications ({inventory.testedApps.length})</button>
        {['Stores', 'Events', 'Logs / Results'].map((item) => <button className="tc-tree-item" key={item} type="button" aria-pressed={panel === item} onClick={() => setPanel(item)}>{item}</button>)}
        </div></> : <p>No detailed project inventory is available. Use File to import a project.</p>}
        {files.length > 0 && <details><summary>Library scripts</summary>{files.map((file) =>
          <button className="tc-tree-item tc-tree-leaf" key={file} type="button" disabled={busy} onClick={() => void open(file)}>{file}</button>)}</details>}
      </nav>
      <div className="tc-resizer" role="separator" aria-label="Resize Project Explorer" aria-orientation="vertical"
        aria-valuemin={180} aria-valuemax={480} aria-valuenow={explorerWidth} tabIndex={0}
        onPointerDown={(event) => { if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId) && split.current) {
            resizeExplorer(event.clientX - split.current.getBoundingClientRect().left);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            resizeExplorer(explorerWidth + (event.key === 'ArrowLeft' ? -10 : 10));
          }
        }} />
    <div className="tc-editor-pane">
      {error && <div role="alert" style={{ color: 'var(--color-danger, #ef4444)', marginBottom: 8 }}>{error}</div>}
      {importResult && <p role="status">{importResult}</p>}
      {importPreview && (
        <section aria-label="TestComplete import preview">
          <h3>Import {importPreview.projectName}</h3>
          <p>Imports source for review only. No script, keyword, mapped object, executable, or project action runs. TestComplete APIs and keyword execution are not implemented.</p>
          <p>Script units: {importPreview.units.join(', ') || 'none'}. Mapped objects: {importPreview.mappedObjectCount}.</p>
          <ul>{importPreview.keywords.map((keyword, index) => (
            <li key={`${keyword.name}-${index}`}>{keyword.name}: {keyword.operations.map((operation) =>
              `${operation.kind}${operation.routine ? ` ${operation.unit}.${operation.routine}` : ''}`).join(', ') || 'no operations'}</li>
          ))}</ul>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setImportPreview(null)}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void importProject()}>Import for review</button>
        </section>
      )}
      {inventory && panel === 'plan' && <section aria-label="Execution Plan">
        <h3>Execution Plan</h3>
        {inventory.executionPlan.length ? inventory.executionPlan.map((item, index) =>
          <p key={index}>{item.enabled ? 'Enabled' : 'Disabled'}: {item.name} — {item.unit}.{item.routine}</p>) : <p>No execution plan in this inventory.</p>}
        <p>Run performs a safety check only. TestComplete execution is not supported; imported source is never executed here.</p>
      </section>}
      {panel === 'Stores' && <section><h3>Stores</h3><p>No stores are recorded in this inventory.</p></section>}
      {inventory && panel === 'Events' && <section><h3>Events</h3>
        {inventory.events.length ? <table><thead><tr><th>Event</th><th>Handler</th></tr></thead>
          <tbody>{inventory.events.map((event, index) => <tr key={index}><td>{event.name}</td><td>{event.handler}</td></tr>)}</tbody></table>
          : <p>No events are recorded in this inventory.</p>}
      </section>}
      {inventory && panel === 'Logs / Results' && <section aria-label="Logs and Results"><h3>Logs / Results</h3>
        {safetyCheck && <section aria-label="Safety check">
          <strong>Safety check only — no TestComplete or NX execution</strong>
          <p>Started {safetyCheck.startedAt} · {safetyCheck.status}{safetyCheck.endedAt ? ` · Finished ${safetyCheck.endedAt}` : ''}</p>
          <progress aria-label="Safety check progress" max={safetyCheck.total} value={safetyCheck.entries.length} />
          <span> {safetyCheck.entries.length} / {safetyCheck.total}</span>
          <ul>{safetyCheck.entries.map((entry, index) => <li key={index}>{entry.time} [{entry.status}] {entry.message}</li>)}</ul>
          <button type="button" disabled={safetyCheck.status === 'checking'} onClick={() => void checkPlan()}>Rerun safety check</button>
        </section>}
        <h4>Imported results</h4>
        {inventory.results.length === 0 ? <p>No imported results are available.</p> : inventory.results.map((result) =>
          <details key={result.id}><summary>{result.mock ? 'MOCK — ' : 'Imported result (environment unverified) — '}{result.status} · file modified {result.updatedAt}</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result.logs.join('\n')}</pre>
          </details>)}
      </section>}
      {inventory && panel === 'mapping' && <section aria-label="Name Mapping">
        <h3>Name Mapping</h3>
        {inventory.mappedObjects.map((mapped) => <details key={mapped.path}>
          <summary>{mapped.path}</summary>
          <dl>{Object.entries(mapped.properties).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        </details>)}
      </section>}
      {inventory && panel === 'apps' && <section aria-label="Tested Applications">
        <h3>Tested Applications</h3>
        {inventory.testedApps.length === 0 && <p>No tested applications found.</p>}
        {inventory.testedApps.map((app, index) => <details key={index} open><summary>{app.name} ({app.enabled ? 'enabled' : 'disabled'})</summary>
          <dl><dt>Executable</dt><dd>{app.filePath}{app.fileName}</dd><dt>Parameters</dt><dd>{app.parameters || 'None'}</dd>
            <dt>Working folder</dt><dd>{app.workFolder || 'Not specified'}</dd></dl>
        </details>)}
      </section>}
      {inventory && panel.startsWith('keyword:') && (() => {
        const keyword = inventory.keywords[Number(panel.slice(8))];
        return keyword && <section aria-label="Keyword Test"><h3>{keyword.name}</h3>
          <table><thead><tr><th>Enabled</th><th>Operation</th><th>Target</th><th>Parameters</th><th>Diagnostics</th></tr></thead>
            <tbody>{keyword.operations.map((operation, index) => <tr key={index}>
              <td>{operation.enabled ? 'Yes' : 'No'}</td><td>{operation.kind}</td><td>{operation.unit}.{operation.routine}</td>
              <td>{operation.parameters.map((parameter) => `${parameter.name}: ${parameter.value}`).join(', ') || 'None'}</td>
              <td>{operation.diagnostic && `${operation.sourceFile}${operation.line ? `:${operation.line}` : ''}: ${operation.diagnostic}`}</td>
            </tr>)}</tbody></table>
          <p>TestComplete keyword execution is not supported.</p>
        </section>;
      })()}
      {panel === 'script' && (name && draft ? (
        <>
          <div role="tablist" aria-label="Open scripts" className="tc-editor-tabs">
            {tabs.map((tab) => <div key={tab} style={{ display: 'flex' }}>
              <button type="button" role="tab" aria-selected={tab === name} disabled={busy} onClick={() => void open(tab)}>
                {inventory?.units.find((unit) => unit.imported === tab)?.original ?? tab}
                {drafts.get(`${root}\0${tab}`)?.text !== drafts.get(`${root}\0${tab}`)?.base ? ' *' : ''}
              </button>
              <button type="button" aria-label={`Close ${tab}`} disabled={busy} onClick={() => {
                const remaining = tabs.filter((item) => item !== tab);
                setTabs(remaining);
                if (tab === name) {
                  if (remaining.length) void open(remaining[remaining.length - 1]!);
                  else { setName(''); setDraft(null); }
                }
              }}>×</button>
            </div>)}
          </div>
          <div className="tc-breadcrumb">{inventory?.projectName ?? 'Library'} / Scripts / {inventory?.units.find((unit) => unit.imported === name)?.original ?? name}{draft.text !== draft.base ? ' — unsaved' : ' — saved'}</div>
          <div className="tc-editor-command">Routine:
            <select aria-label="Go to routine" value="" onChange={(event) => { if (event.target.value) goToLine(Number(event.target.value)); }}>
              <option value="">Select a declaration</option>
              {discovered?.filter((item) => item.kind === 'function' || item.kind === 'export').map((item, index) =>
                <option key={`${item.line}-${index}`} value={item.line}>{item.name}</option>)}
            </select>
          </div>
          <div className="tc-editor-body">
          <div className="tc-code-editor">
            <SourceEditor ref={editor} key={name} value={draft.text} language={languageFromFileName(name)} wrap={false}
              extraExtensions={extensions}
              onChange={(text) => {
                documentVersion.current += 1;
                setDiscovered(null);
                setShowDebug(false);
                setDraft((current) => {
                  if (!current) return current;
                  const next = { ...current, text };
                  drafts.set(draftKey, next);
                  return next;
                });
              }}
              onFlush={() => void save()} />
          </div>
          <aside aria-label="Outline" style={{ width: 190, overflow: 'auto', maxHeight: 520 }}>
            <strong>Outline</strong>
            {discovered?.map((item, index) => <div key={`${item.line}-${index}`}><button type="button" onClick={() => goToLine(item.line)}>{item.name} : {item.line}</button></div>)}
          </aside>
          </div>
          {discovered && showDebug && (
            <section aria-label="Discovered declarations">
              <p>Static declarations only; discovery does not execute or verify tests.</p>
              {discovered.length === 0 ? <p>No declarations found.</p> : (
                <ul>{discovered.map((item, index) => (
                  <li key={`${item.line}-${index}`}>{item.kind}: {item.name} (line {item.line}{item.modifier ? `, ${item.modifier}` : ''})</li>
                ))}</ul>
              )}
              {showDebug && (
                <section aria-label="VS Code debug configuration">
                  <p>Copy this into a VS Code launch.json. Debugging runs the saved original file outside ATF's review and snapshot controls. Review the script and dependencies first. VS Code integration has not been trialled.</p>
                  <pre style={{ overflow: 'auto', whiteSpace: 'pre-wrap' }}>{scriptDebugConfig(root, name)}</pre>
                </section>
              )}
            </section>
          )}
        </>
      ) : <p>Select or create a JavaScript or TypeScript script.</p>)}
    </div>
      </div>
      <div className="tc-status">Ready · Opening source does not execute it · TestComplete runtime unavailable</div>
    </div>
  );
}
