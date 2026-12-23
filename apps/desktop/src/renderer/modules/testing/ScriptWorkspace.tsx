import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { autocompletion } from '@codemirror/autocomplete';
import { linter, openLintPanel } from '@codemirror/lint';
import { openSearchPanel } from '@codemirror/search';
import { EditorView, hoverTooltip } from '@codemirror/view';
import { Bug, Play, RotateCcw, Save, Search, Square } from 'lucide-react';
import { isTestCompleteImportedScriptName } from '@mmg/domain/testing';
import { SourceEditor, type SourceEditorHandle } from '../../components/SourceEditor';
import { languageFromFileName } from '../../components/sourceLanguage';
import type { ScriptAnalysis, ScriptAnalysisRequest } from '../../../shared/scriptContracts';
import type { TestCompleteKeywordEdit, TestCompletePreview, TestCompleteProjectRecord, TestCompleteRun, TestCompleteSavedRun, TestCompleteSelection } from '../../../shared/testCompleteContracts';
import { scriptDebugConfig } from './scriptDebugConfig';
import { TestCompleteProjectTree } from './TestCompleteProjectTree';
import './scriptWorkspace.css';

type Draft = { text: string; base: string };
type TreeExpansion = { project: boolean; scripts: boolean; keywords: boolean; mapping: boolean; apps: boolean };
type Bookmark = { file: string; line: number };
type WorkspaceState = { expanded?: TreeExpansion; panel?: string; file?: string; bookmarks?: Bookmark[] };
const drafts = new Map<string, Draft>();
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
const workspaceKey = (root: string) => `atf.scriptWorkspace.state:${root}`;
function readWorkspaceState(root: string): WorkspaceState {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(workspaceKey(root)) ?? '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? data as WorkspaceState : {};
  } catch {
    return {};
  }
}
const defaultExpanded: TreeExpansion = { project: true, scripts: true, keywords: true, mapping: false, apps: false };

export function ScriptWorkspace({ root }: { root: string }) {
  const [files, setFiles] = useState<string[]>([]);
  const [projects, setProjects] = useState<TestCompleteProjectRecord[]>([]);
  const [projectsAvailable, setProjectsAvailable] = useState(false);
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discovered, setDiscovered] = useState<ScriptAnalysis['discoveries'] | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [importPreview, setImportPreview] = useState<TestCompletePreview | null>(null);
  const [importResult, setImportResult] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const inventory = projects.find((project) => project.id === selectedProjectId) ?? projects[0] ?? null;
  const [run, setRun] = useState<TestCompleteRun | null>(null);
  const [history, setHistory] = useState<TestCompleteSavedRun[]>([]);
  const [tab, setTab] = useState<'editor' | 'plan' | 'results'>('editor');
  const runId = run?.id;
  const runStatus = run?.status;
  const [panel, setPanel] = useState('script');
  const [tabs, setTabs] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<TreeExpansion>(() => {
    const saved = readWorkspaceState(root).expanded;
    return Object.fromEntries(Object.entries(defaultExpanded).map(([key, value]) =>
      [key, typeof saved?.[key as keyof TreeExpansion] === 'boolean' ? saved[key as keyof TreeExpansion] : value])) as TreeExpansion;
  });
  const expansionRef = useRef(expanded);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => {
    const saved = readWorkspaceState(root).bookmarks;
    return Array.isArray(saved) ? saved.filter((item) => item && typeof item.file === 'string' &&
      Number.isInteger(item.line) && item.line > 0) : [];
  });
  const [dock, setDock] = useState<'search' | 'bookmarks' | 'todo'>('search');
  const [searchText, setSearchText] = useState('');
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [explorerWidth, setExplorerWidth] = useState(() => {
    const stored = Number(localStorage.getItem('atf.scriptWorkspace.explorerWidth'));
    return Number.isFinite(stored) && stored >= 180 && stored <= 480 ? stored : 260;
  });
  const split = useRef<HTMLDivElement>(null);
  const editor = useRef<SourceEditorHandle>(null);
  const documentVersion = useRef(0);
  const draftKey = `${root}\0${name}`;
  const persist = (patch: Partial<WorkspaceState>) => {
    localStorage.setItem(workspaceKey(root), JSON.stringify({ ...readWorkspaceState(root), ...patch }));
  };
  const selectPanel = (next: string) => {
    setPanel(next);
    setTab('editor');
    persist({ panel: next });
  };
  const updateExpanded = (next: TreeExpansion) => {
    expansionRef.current = next;
    setExpanded(next);
    persist({ expanded: next });
  };
  const toggleExpansion = (key: keyof TreeExpansion, value: boolean) => {
    if (expansionRef.current[key] !== value) updateExpanded({ ...expansionRef.current, [key]: value });
  };
  const resizeExplorer = (width: number) => {
    const next = Math.max(180, Math.min(480, Math.round(width)));
    setExplorerWidth(next);
    localStorage.setItem('atf.scriptWorkspace.explorerWidth', String(next));
  };

  const refresh = useCallback(async () => {
    try {
      const [nextFiles, nextProjects] = await Promise.all([
        window.mmg.testing.listScripts(root), window.mmg.testing.listTestCompleteProjects(root),
      ]);
      setFiles(nextFiles);
      setProjects(nextProjects);
      setProjectsAvailable(true);
    } catch (reason) {
      setProjectsAvailable(false);
      setError(errorMessage(reason));
    }
  }, [root]);

  const importedScript = isTestCompleteImportedScriptName(name) ||
    projects.some((project) => project.units.some((unit) => unit.imported === name));

  useEffect(() => { setProjectsAvailable(false); void refresh(); }, [refresh]);

  useEffect(() => { setRun(null); setHistory([]); }, [root]);
  useEffect(() => {
    let cancelled = false;
    void window.mmg.testing.listSavedTestCompleteRuns(root).then((saved) => {
      if (!cancelled) setHistory(saved);
    }).catch((reason) => {
      if (!cancelled) setError(`Could not load TestComplete run history: ${errorMessage(reason)}`);
    });
    return () => { cancelled = true; };
  }, [root, runId, runStatus]);

  useEffect(() => {
    if (!runId || runStatus !== 'running') return;
    const timer = window.setInterval(() => {
      void window.mmg.testing.getTestCompleteRun(root, runId).then(setRun).catch((reason) => setError(errorMessage(reason)));
    }, 200);
    return () => window.clearInterval(timer);
  }, [root, runId, runStatus]);

  const runProject = async (id: string, selection: TestCompleteSelection) => {
    setError('');
    try {
      setRun(await window.mmg.testing.startTestCompleteRun(root, id, selection));
      setTab('results');
    }
    catch (reason) { setError(`Mock run failed: ${errorMessage(reason)}`); }
  };

  const editKeyword = async (edit: TestCompleteKeywordEdit) => {
    setBusy(true);
    setError('');
    try {
      await window.mmg.testing.saveTestCompleteKeywordEdit(root, edit);
      await refresh();
    } catch (reason) {
      setError(`Keyword edit failed: ${errorMessage(reason)}`);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    const version = ++documentVersion.current;
    setSelectedProjectId('');
    setTabs([]);
    void window.mmg.testing.listTestCompleteProjects(root).then(async (projects) => {
      const project = projects[0];
      if (!active || !project) return;
      setSelectedProjectId(project.id);
      const saved = readWorkspaceState(root);
      const main = project.units.find((unit) => unit.imported === saved.file && unit.state !== 'missing') ??
        project.units.find((unit) => unit.original.toLowerCase() === 'main.js' && unit.state !== 'missing');
      if (!main) return;
      const disk = await window.mmg.testing.readScript(root, main.imported);
      if (!active || version !== documentVersion.current) return;
      const key = `${root}\0${main.imported}`;
      const next = drafts.get(key) ?? { text: disk, base: disk };
      drafts.set(key, next);
      setName(main.imported);
      setDraft(next);
      setTabs([main.imported]);
      const savedPanel = saved.panel;
      if (typeof savedPanel === 'string' && (['script', 'plan', 'mapping', 'apps', 'Stores', 'Events', 'Logs / Results'].includes(savedPanel) ||
        (savedPanel.startsWith('keyword:') && !!project.keywords[Number(savedPanel.slice(8))]) ||
        (savedPanel.startsWith('mapped:') && project.mappedObjects.some((item) => item.path === savedPanel.slice(7))) ||
        (savedPanel.startsWith('app:') && !!project.testedApps[Number(savedPanel.slice(4))]))) setPanel(savedPanel);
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
      if (version !== documentVersion.current) return false;
      const key = `${root}\0${file}`;
      const cached = discard ? undefined : drafts.get(key);
      const next = cached ?? { text: disk, base: disk };
      drafts.set(key, next);
      setName(file);
      setDraft(next);
      setTab('editor');
      documentVersion.current += 1;
      setTabs((current) => current.includes(file) ? current : [...current, file]);
      setPanel('script');
      persist({ panel: 'script', file });
      setDiscovered(null);
      setShowDebug(false);
      if (cached && cached.base !== disk) setError('This script changed on disk. Your unsaved draft is preserved.');
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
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
        const projects = await window.mmg.testing.listTestCompleteProjects(root);
        const project = projects.find((entry) => `${entry.id}.project.json` === imported.manifest.split(/[\\/]/).at(-1));
        if (!project) throw new Error('The imported inventory could not be opened.');
        setSelectedProjectId(project.id);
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
      await refresh();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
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

  const toggleBookmark = () => {
    if (!name || panel !== 'script') return;
    const exists = bookmarks.some((item) => item.file === name && item.line === cursor.line);
    const next = exists ? bookmarks.filter((item) => item.file !== name || item.line !== cursor.line)
      : [...bookmarks, { file: name, line: cursor.line }];
    setBookmarks(next);
    persist({ bookmarks: next });
    setDock('bookmarks');
  };
  const [pendingLine, setPendingLine] = useState<number | null>(null);
  useEffect(() => {
    if (pendingLine === null || panel !== 'script' || !name) return undefined;
    const timer = window.setTimeout(() => { goToLine(pendingLine); setPendingLine(null); }, 0);
    return () => window.clearTimeout(timer);
  }, [pendingLine, name, panel]);
  const openLocation = (file: string, line: number) => {
    if (file === name && panel === 'script') goToLine(line);
    else void open(file).then((opened) => { if (opened) setPendingLine(line); });
  };
  const searchResults = useMemo(() => {
    if (!draft || !searchText.trim()) return [];
    const needle = searchText.toLocaleLowerCase();
    return draft.text.split(/\r\n|\n|\r/).flatMap((text, index) =>
      text.toLocaleLowerCase().includes(needle) ? [{ line: index + 1, text }] : []).slice(0, 500);
  }, [draft, searchText]);
  const todoResults = useMemo(() => draft ? draft.text.split(/\r\n|\n|\r/).flatMap((text, index) =>
    /(?:\/\/|\/\*|\*)\s*(?:TODO|FIXME)\b/i.test(text) ? [{ line: index + 1, text }] : []) : [], [draft]);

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
          <button type="button" disabled={busy || panel !== 'script' || !draft || draft.text !== draft.base || !projectsAvailable || importedScript} onClick={() => setShowDebug((current) => !current)}>VS Code debug configuration</button>
        </div></details>
        <details><summary>Edit</summary><div className="tc-menu-popup">
          <button type="button" disabled={panel !== 'script' || !draft} onClick={() => { const view = editor.current?.view(); if (view) openSearchPanel(view); }}>Find / replace</button>
          <button type="button" disabled={panel !== 'script' || !draft} onClick={toggleBookmark}>Toggle bookmark</button>
        </div></details>
        <details><summary>View</summary><div className="tc-menu-popup">
          <button type="button" disabled={panel !== 'script' || !draft} onClick={() => { const view = editor.current?.view(); if (view) openLintPanel(view); }}>Diagnostics</button>
          <button type="button" onClick={() => setDock('todo')}>To Do</button>
        </div></details>
        <button type="button" onClick={() => selectPanel('plan')}>Test</button>
        <details><summary>Debug</summary><div className="tc-menu-popup">
          <button type="button" disabled title="TestComplete debugging is not supported">TestComplete debugger unavailable</button>
          <button type="button" disabled={busy || panel !== 'script' || !draft || draft.text !== draft.base || !projectsAvailable || importedScript} onClick={() => setShowDebug((current) => !current)}>VS Code debug configuration</button>
        </div></details>
        <details><summary>Tools</summary><div className="tc-menu-popup">
          <button type="button" disabled={!inventory} onClick={() => selectPanel('mapping')}>Inspect name mappings</button>
          <button type="button" disabled={!inventory} onClick={() => selectPanel('apps')}>Inspect tested applications</button>
        </div></details>
        <details><summary>Help</summary><div className="tc-menu-popup">
          <strong>Workspace help</strong>
          <p>Mock runs use a restricted interpreter and never execute imported JavaScript or NX. Find / replace edits the current script. Bookmarks use line numbers and may need updating after edits.</p>
        </div></details>
      </div>
      <div className="tc-toolbar" aria-label="Workspace commands">
        <button type="button" disabled={busy || panel !== 'script' || !draft || draft.text === draft.base} onClick={() => void save()}><Save size={14} /> Save</button>
        <button type="button" disabled={busy || panel !== 'script' || !draft || draft.text === draft.base} onClick={() => void open(name, true)}><RotateCcw size={14} /> Discard</button>
        <span className="tc-toolbar-separator" />
        <button type="button" disabled={!inventory || busy || run?.status === 'running'} title="Run the restricted mock; no TestComplete source executes" onClick={() => { if (inventory) void runProject(inventory.id, { kind: 'project' }); }}><Play size={14} /> Run mock</button>
        <span className="tc-run-mode">Mock only</span>
        <button type="button" disabled title="TestComplete debugging is not supported"><Bug size={14} /> Debug</button>
        <button type="button" disabled={run?.status !== 'running'} onClick={() => { if (run) void window.mmg.testing.cancelTestCompleteRun(root, run.id).catch((reason) => setError(errorMessage(reason))); }}><Square size={14} /> Stop</button>
        <span className="tc-toolbar-separator" />
        <button type="button" disabled={panel !== 'script' || !draft} onClick={() => { const view = editor.current?.view(); if (view) openSearchPanel(view); }}><Search size={14} /> Find / replace</button>
        <button type="button" disabled={panel !== 'script' || !draft} onClick={() => { const view = editor.current?.view(); if (view) openLintPanel(view); }}>Diagnostics</button>
        <button type="button" disabled={panel !== 'script' || !draft} onClick={toggleBookmark}>Bookmark line</button>
        <button type="button" disabled={busy || panel !== 'script' || !draft || draft.text !== draft.base || !projectsAvailable || importedScript}
          onClick={() => setShowDebug((current) => !current)}>VS Code debug configuration</button>
        <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh</button>
      </div>
      <div className="tc-dock-tabs"><strong>Workspace</strong><button type="button" disabled title="Live Object Browser is not supported">Object Browser (unavailable)</button></div>
      <div className="tc-split" ref={split}>
      <nav aria-label="Project Explorer" className="tc-explorer" style={{ width: explorerWidth }}>
        <div className="tc-pane-title">Project Explorer</div>
        {projects.length > 1 && <label>Project <select aria-label="Select project" value={inventory?.id ?? ''}
          onChange={(event) => setSelectedProjectId(event.target.value)}>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.projectName}</option>)}
        </select></label>}
        <div className="tc-explorer-toolbar">
          <button type="button" onClick={() => updateExpanded({ project: true, scripts: true, keywords: true, mapping: true, apps: true })}>Expand all</button>
          <button type="button" onClick={() => updateExpanded({ project: false, scripts: false, keywords: false, mapping: false, apps: false })}>Collapse all</button>
        </div>
        {inventory ? <>
        <details open={expanded.project} onToggle={(event) => { if (event.target === event.currentTarget) toggleExpansion('project', event.currentTarget.open); }}><summary className="tc-tree-root">{inventory.projectName}</summary>
        <div className="tc-tree-children">
        <button className="tc-tree-item" type="button" aria-pressed={panel === 'plan'} onClick={() => selectPanel('plan')}>Execution Plan</button>
        <details open={expanded.scripts} onToggle={(event) => toggleExpansion('scripts', event.currentTarget.open)}><summary>Scripts ({inventory.units.length})</summary>
          {inventory.units.map((unit) => <div key={unit.imported}>
            <button className="tc-tree-item tc-tree-leaf" type="button" aria-pressed={panel === 'script' && name === unit.imported} disabled={busy || unit.state === 'missing'} onClick={() => void open(unit.imported)}>{unit.original}</button>
          </div>)}
        </details>
        <details open={expanded.keywords} onToggle={(event) => toggleExpansion('keywords', event.currentTarget.open)}><summary>Keyword Tests ({inventory.keywords.length})</summary>
          {inventory.keywords.map((keyword, index) => <div key={index}>
            <button className="tc-tree-item tc-tree-leaf" type="button" aria-pressed={panel === `keyword:${index}`} onClick={() => selectPanel(`keyword:${index}`)}>{keyword.name}</button>
          </div>)}
        </details>
        <details open={expanded.mapping} onToggle={(event) => toggleExpansion('mapping', event.currentTarget.open)}><summary>Name Mapping ({inventory.mappedObjects.length})</summary>
          <button className="tc-tree-item tc-tree-leaf" type="button" onClick={() => selectPanel('mapping')}>All mapped objects</button>
          {inventory.mappedObjects.map((mapped) => <button className="tc-tree-item tc-tree-leaf" key={mapped.path} type="button" aria-pressed={panel === `mapped:${mapped.path}`} onClick={() => selectPanel(`mapped:${mapped.path}`)}>{mapped.path}</button>)}
        </details>
        <details open={expanded.apps} onToggle={(event) => toggleExpansion('apps', event.currentTarget.open)}><summary>Tested Applications ({inventory.testedApps.length})</summary>
          <button className="tc-tree-item tc-tree-leaf" type="button" onClick={() => selectPanel('apps')}>All applications</button>
          {inventory.testedApps.map((app, index) => <button className="tc-tree-item tc-tree-leaf" type="button" key={index} aria-pressed={panel === `app:${index}`} onClick={() => selectPanel(`app:${index}`)}>{app.name}</button>)}
        </details>
        {['Stores', 'Events', 'Logs / Results'].map((item) => <button className="tc-tree-item" key={item} type="button" aria-pressed={panel === item} onClick={() => selectPanel(item)}>{item}</button>)}
        </div></details></> : <p>No detailed project inventory is available. Use File to import a project.</p>}
        {files.length > 0 && <details><summary>Library scripts</summary>{files.map((file) =>
          <button className="tc-tree-item tc-tree-leaf" key={file} type="button" disabled={busy} onClick={() => void open(file)}>{file}</button>)}</details>}
        <select aria-label="Open script" value={name} disabled={busy}
          onChange={(event) => { if (event.target.value) void open(event.target.value); }}>
          <option value="">Select a script</option>
          {files.map((file) => <option key={file} value={file}>{file}</option>)}
        </select>
        <TestCompleteProjectTree projects={projects} busy={busy || run?.status === 'running'} onOpen={(file) => void open(file)}
          onRun={(id, selection) => void runProject(id, selection)} onEditKeyword={(edit) => void editKeyword(edit)} />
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
      {importedScript && <p>Imported TestComplete scripts are review-only; VS Code launch configurations are unavailable.</p>}
      <div role="tablist" aria-label="TestComplete workspace views">
        {([['editor', 'Editor'], ['plan', 'Execution Plan'], ['results', 'Results']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => {
            setTab(id);
            if (id === 'editor') setPanel('script');
          }}>{label}</button>
        ))}
      </div>
      {tab === 'plan' && <section aria-label="TestComplete execution plan">
        {projects.map((project) => <div key={project.id}>
          <h3>{project.projectName}</h3>
          <ul>{project.executionPlan.map((item, index) => <li key={`${item.name}-${index}`}>
            {item.name}: {item.unit}.{item.routine}{item.missing ? ' — missing routine' : ''}{!item.enabled ? ' — disabled' : ''}
          </li>)}</ul>
        </div>)}
      </section>}
      {tab === 'results' && <section aria-label="TestComplete results">
        <label>Saved mock runs{' '}
          <select aria-label="Saved TestComplete runs" value="" disabled={run?.status === 'running'}
            onChange={(event) => {
              const id = event.target.value;
              if (!id) return;
              void window.mmg.testing.getTestCompleteRun(root, id).then(setRun)
                .catch((reason) => setError(`Could not open TestComplete run: ${errorMessage(reason)}`));
            }}>
            <option value="">Select a saved run</option>
            {history.map((item) => <option key={item.id} value={item.id} disabled={item.status === 'incomplete'}>
              {item.status === 'incomplete'
                ? `Incomplete run ${item.id}: ${item.issue}`
                : `${projects.find((project) => project.id === item.projectId)?.projectName ?? item.projectId} — ${item.status} — ${item.modifiedAt}`}
            </option>)}
          </select>
        </label>
        {run ? <>
          <h3>Mock run results: {run.status}</h3>
          <button type="button" disabled={run.status !== 'running'} onClick={() => {
            void window.mmg.testing.cancelTestCompleteRun(root, run.id).catch((reason) => setError(errorMessage(reason)));
          }}>Stop</button>{' '}
          <button type="button" disabled={run.status === 'running'} onClick={() => void runProject(run.projectId, run.selection)}>Rerun</button>
          <p>Rerun uses the current project and keyword overrides.</p>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{run.logs.join('\n')}</pre>
          {run.artifacts.length > 0 && <p>Library reports: {run.artifacts.join(', ')}</p>}
        </> : <p>No mock run has been selected.</p>}
      </section>}
      {importPreview && (
        <section aria-label="TestComplete import preview">
          <h3>Import {importPreview.projectName}</h3>
          <p>Imports source for review. Mock runs support only a restricted subset; imported JavaScript and executables are never executed.</p>
          <p>Script units: {importPreview.units.join(', ') || 'none'}. Mapped objects: {importPreview.mappedObjectCount}.</p>
          <p>Tested applications: {importPreview.testedApps.map((app) => app.name).join(', ') || 'none'}; executable paths are metadata only.</p>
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
        <p>Mock runs use a restricted interpreter. Imported source is never executed here.</p>
      </section>}
      {panel === 'Stores' && <section><h3>Stores</h3><p>No stores are recorded in this inventory.</p></section>}
      {inventory && panel === 'Events' && <section><h3>Events</h3>
        {inventory.events.length ? <table><thead><tr><th>Event</th><th>Handler</th></tr></thead>
          <tbody>{inventory.events.map((event, index) => <tr key={index}><td>{event.name}</td><td>{event.handler}</td></tr>)}</tbody></table>
          : <p>No events are recorded in this inventory.</p>}
      </section>}
      {inventory && panel === 'Logs / Results' && <button type="button" onClick={() => setTab('results')}>Open saved mock results</button>}
      {inventory && (panel === 'mapping' || panel.startsWith('mapped:')) && <section aria-label="Name Mapping">
        <h3>Name Mapping</h3>
        {inventory.mappedObjects.filter((mapped) => panel === 'mapping' || panel === `mapped:${mapped.path}`).map((mapped) => <details key={mapped.path} open={panel.startsWith('mapped:') || undefined}>
          <summary>{mapped.path}</summary>
          <dl>{Object.entries(mapped.properties).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        </details>)}
      </section>}
      {inventory && (panel === 'apps' || panel.startsWith('app:')) && <section aria-label="Tested Applications">
        <h3>Tested Applications</h3>
        {inventory.testedApps.length === 0 && <p>No tested applications found.</p>}
        {inventory.testedApps.map((app, index) => (panel === 'apps' || panel === `app:${index}`) && <details key={index} open><summary>{app.name} ({app.enabled ? 'enabled' : 'disabled'})</summary>
          <dl><dt>Executable</dt><dd>{app.executableName || 'Not specified'}</dd>
            <dt>Directory</dt><dd>{app.executableDirectory || 'Not specified'}</dd><dt>Run mode</dt><dd>{app.runMode || 'Not specified'}</dd></dl>
        </details>)}
      </section>}
      {inventory && panel.startsWith('keyword:') && (() => {
        const keyword = inventory.keywords[Number(panel.slice(8))];
        return keyword && <section aria-label="Keyword Test"><h3>{keyword.name}</h3>
          <table><thead><tr><th>Operation</th><th>Target</th><th>Diagnostics</th></tr></thead>
            <tbody>{keyword.operations.map((operation, index) => <tr key={index}>
              <td>{operation.kind}</td><td>{operation.unit}.{operation.routine}</td>
              <td>{operation.missing ? 'Missing routine' : operation.kind === 'unsupported' ? 'Unsupported operation' : ''}</td>
            </tr>)}</tbody></table>
          <p>Use the project explorer to edit targets or run a restricted keyword mock.</p>
        </section>;
      })()}
      {tab === 'editor' && panel === 'script' && (name && draft ? (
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
              onCursor={setCursor}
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
              {showDebug && projectsAvailable && !importedScript && (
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
      <section className="tc-lower-dock" aria-label="Workspace results">
        <div role="tablist" aria-label="Workspace result panels" className="tc-lower-tabs">
          {([['search', 'Search / Replace Results'], ['bookmarks', 'Bookmarks'], ['todo', 'To Do']] as const).map(([id, label]) =>
            <button type="button" role="tab" aria-selected={dock === id} key={id} onClick={() => setDock(id)}>{label}</button>)}
        </div>
        <div className="tc-lower-content">
          {dock === 'search' && <>
            <label>Find in {name ? (inventory?.units.find((unit) => unit.imported === name)?.original ?? name) : 'current script'}:
              <input aria-label="Search current script" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
            </label>
            <button type="button" disabled={panel !== 'script' || !draft} onClick={() => { const view = editor.current?.view(); if (view) openSearchPanel(view); }}>Replace in editor</button>
            {searchText.trim() && <span> {searchResults.length}{searchResults.length === 500 ? '+' : ''} matching lines</span>}
            {searchResults.map((item) => <div key={item.line}><button type="button" onClick={() => openLocation(name, item.line)}>Line {item.line}: {item.text.trim()}</button></div>)}
          </>}
          {dock === 'bookmarks' && <>
            <span>Line bookmarks are not adjusted after edits.</span>
            {bookmarks.length === 0 && <p>No bookmarks. Place the cursor and choose Bookmark line.</p>}
            {bookmarks.map((item) => <div key={`${item.file}:${item.line}`}>
              <button type="button" onClick={() => openLocation(item.file, item.line)}>{inventory?.units.find((unit) => unit.imported === item.file)?.original ?? item.file}:{item.line}</button>
              <button type="button" aria-label={`Remove bookmark ${item.file}:${item.line}`} onClick={() => {
                const next = bookmarks.filter((bookmark) => bookmark.file !== item.file || bookmark.line !== item.line);
                setBookmarks(next); persist({ bookmarks: next });
              }}>×</button>
            </div>)}
          </>}
          {dock === 'todo' && <>
            <span>TODO and FIXME comments in the current script.</span>
            {todoResults.length === 0 && <p>No matching comments.</p>}
            {todoResults.map((item) => <div key={item.line}><button type="button" onClick={() => openLocation(name, item.line)}>Line {item.line}: {item.text.trim()}</button></div>)}
          </>}
        </div>
      </section>
      <div className="tc-status" role="status">
        <span>{busy ? 'Working' : error ? 'Error' : 'Ready'}</span>
        <span>{name ? (draft?.text === draft?.base ? 'Saved' : 'Unsaved') : 'No script'}</span>
        {panel === 'script' && name && <span>Ln {cursor.line}, Col {cursor.column}</span>}
        <span>{run ? `Mock run: ${run.status}` : 'TestComplete execution unavailable'}</span>
      </div>
    </div>
  );
}
