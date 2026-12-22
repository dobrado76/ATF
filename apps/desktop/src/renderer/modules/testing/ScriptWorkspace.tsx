import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { autocompletion } from '@codemirror/autocomplete';
import { linter } from '@codemirror/lint';
import { hoverTooltip } from '@codemirror/view';
import { SourceEditor } from '../../components/SourceEditor';
import { languageFromFileName } from '../../components/sourceLanguage';
import type { ScriptAnalysis, ScriptAnalysisRequest } from '../../../shared/scriptContracts';

type Draft = { text: string; base: string };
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
  const documentVersion = useRef(0);
  const draftKey = `${root}\0${name}`;

  const refresh = useCallback(async () => {
    try {
      setFiles(await window.mmg.testing.listScripts(root));
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, [root]);

  useEffect(() => { void refresh(); }, [refresh]);

  const open = async (file: string, discard = false) => {
    setBusy(true);
    setError('');
    try {
      const disk = await window.mmg.testing.readScript(root, file);
      const key = `${root}\0${file}`;
      const cached = discard ? undefined : drafts.get(key);
      const next = cached ?? { text: disk, base: disk };
      drafts.set(key, next);
      setName(file);
      setDraft(next);
      documentVersion.current += 1;
      setDiscovered(null);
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
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const discover = async () => {
    if (!draft || !name) return;
    setError('');
    const version = documentVersion.current;
    try {
      const result = await window.mmg.testing.analyzeScript({
        fileName: name, text: draft.text, position: 0, kind: 'discovery',
      });
      if (version === documentVersion.current) setDiscovered(result.discoveries);
      else setError('The script changed during discovery; discover again.');
    } catch (reason) {
      setError(`Discovery failed: ${errorMessage(reason)}`);
    }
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
    <div className="card" style={{ padding: 14 }}>
      <p>Library scripts are stored under testing\scripts. Opening a script does not execute it.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input aria-label="New script file name" placeholder="example.test.mjs" value={newName}
          onChange={(event) => setNewName(event.target.value)} />
        <button type="button" className="btn btn-secondary" disabled={busy || !newName} onClick={() => void create()}>
          Create script
        </button>
        <select aria-label="Open script" value={name} disabled={busy}
          onChange={(event) => { if (event.target.value) void open(event.target.value); }}>
          <option value="">Select a script</option>
          {files.map((file) => <option key={file} value={file}>{file}</option>)}
        </select>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void refresh()}>Refresh list</button>
        <button type="button" className="btn btn-primary" disabled={busy || !draft || draft.text === draft.base}
          onClick={() => void save()}>Save</button>
        <button type="button" className="btn btn-secondary" disabled={busy || !draft} onClick={() => void discover()}>
          Discover
        </button>
        {name && draft && draft.text !== draft.base &&
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void open(name, true)}>
            Discard edits &amp; reload
          </button>}
      </div>
      {error && <div role="alert" style={{ color: 'var(--color-danger, #ef4444)', marginBottom: 8 }}>{error}</div>}
      {name && draft ? (
        <>
          <div style={{ marginBottom: 8 }}>{name}{draft.text !== draft.base ? ' — unsaved' : ' — saved'}</div>
          <div style={{ height: 520, border: '1px solid var(--color-border)' }}>
            <SourceEditor key={name} value={draft.text} language={languageFromFileName(name)} wrap={false}
              extraExtensions={extensions}
              onChange={(text) => {
                documentVersion.current += 1;
                setDiscovered(null);
                setDraft((current) => {
                  if (!current) return current;
                  const next = { ...current, text };
                  drafts.set(draftKey, next);
                  return next;
                });
              }}
              onFlush={() => void save()} />
          </div>
          {discovered && (
            <section aria-label="Discovered declarations">
              <p>Static declarations only; discovery does not execute or verify tests.</p>
              {discovered.length === 0 ? <p>No declarations found.</p> : (
                <ul>{discovered.map((item, index) => (
                  <li key={`${item.line}-${index}`}>{item.kind}: {item.name} (line {item.line}{item.modifier ? `, ${item.modifier}` : ''})</li>
                ))}</ul>
              )}
            </section>
          )}
        </>
      ) : <p>Select or create a JavaScript or TypeScript script.</p>}
    </div>
  );
}
