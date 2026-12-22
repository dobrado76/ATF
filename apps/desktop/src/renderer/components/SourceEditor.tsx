import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, RangeSetBuilder, type Extension } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { Decoration, EditorView, ViewPlugin, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { parseWikiLinks } from '@mmg/domain/wiki/preview';
import { isExternalHref, markdownLinkAt, sourceOffsetForHash, wikiLinkAt } from './editorLinks';
import { ModalBackdrop } from './ModalBackdrop';
import { obsidianSourceExtension, type WikiCatalog } from './obsidianSyntax';
import { saveBlocked, sourceExtensions, type SourceLanguage } from './sourceLanguage';
import {
  changedSpan,
  decideDiskEdit,
  editorSaveDelayMs,
  mergeDocuments,
  resolveMerge,
  subscribeEditorSaveDelay,
  type MergeChoice,
  type MergeConflict,
  type MergePiece,
} from './diskEdit';
import { flashStatus } from '../state/statusBar';

const DISK_STATUS = 'Not saved — the same lines were changed on disk and on screen.';

export type SaveResult = { ok: true } | { ok: false; message?: string };
export type SaveStatus = { label: string; tone: 'muted' | 'error' };

export type SourceEditorHandle = {
  view(): EditorView | null;
};

const drafts = new Map<string, string>();
const savedText = new Map<string, string>();
const diskText = new Map<string, string>();
const inFlight = new Map<string, string>();
/** Auto-save must not replace a file while overlapping lines are still unresolved. */
const explicitOnly = new Set<string>();
/** Disk text whose overlapping lines are still unresolved. */
const pendingChoice = new Map<string, string>();
/** Overlapping regions waiting for a choice. Both versions stay here until then. */
const pendingMerge = new Map<string, MergeConflict>();
/** Bumped when a merge supersedes a save that is already in flight. */
const saveEpoch = new Map<string, number>();

type SaveFile = (fileKey: string, text: string) => Promise<SaveResult>;

function adoptDisk(fileKey: string, text: string) {
  diskText.set(fileKey, text);
  savedText.set(fileKey, text);
  if (drafts.get(fileKey) === text) drafts.delete(fileKey);
  explicitOnly.delete(fileKey);
  pendingChoice.delete(fileKey);
  pendingMerge.delete(fileKey);
}

function bumpEpoch(fileKey: string) {
  saveEpoch.set(fileKey, (saveEpoch.get(fileKey) ?? 0) + 1);
}

/**
 * Keeps the editor draft and writes it after a short pause. A clean file
 * takes a disk change immediately. Edits to different lines combine on their
 * own. A question appears only when the same lines changed on screen and on
 * disk. Structured files stay unwritten while they still have syntax errors.
 */
export function useEditableDocument(
  fileKey: string,
  externalText: string,
  language: SourceLanguage,
  onSave?: SaveFile,
  onText?: (text: string) => void,
) {
  const [text, setText] = useState(() => {
    const draft = drafts.get(fileKey);
    if (draft == null) {
      savedText.set(fileKey, externalText);
      return externalText;
    }
    return draft;
  });
  const [status, setStatus] = useState<SaveStatus>({ label: '', tone: 'muted' });
  const [conflict, setConflict] = useState<MergeConflict | null>(() => pendingMerge.get(fileKey) ?? null);
  const [saveDelay, setSaveDelay] = useState(editorSaveDelayMs);
  const textRef = useRef(text);
  const onSaveRef = useRef(onSave);
  const onTextRef = useRef(onText);
  const languageRef = useRef(language);
  const mountedRef = useRef(true);
  textRef.current = text;
  onSaveRef.current = onSave;
  onTextRef.current = onText;
  languageRef.current = language;

  useEffect(() => subscribeEditorSaveDelay(() => setSaveDelay(editorSaveDelayMs())), []);

  const persistRef = useRef<(key: string, value: string, force?: boolean) => Promise<void>>(async () => {});
  persistRef.current = async (key, value, force = false) => {
    const save = onSaveRef.current;
    if (!save || value === savedText.get(key) || inFlight.get(key) === value) return;
    if (saveBlocked(languageRef.current, value)) {
      if (mountedRef.current && textRef.current === value) {
        setStatus({ label: 'Not saved — fix the syntax errors', tone: 'error' });
      }
      return;
    }
    if (!force && (explicitOnly.has(key) || pendingChoice.has(key))) {
      if (mountedRef.current && textRef.current === value) {
        setStatus({ label: DISK_STATUS, tone: 'error' });
      }
      return;
    }
    const epoch = saveEpoch.get(key) ?? 0;
    if (mountedRef.current && textRef.current === value) setStatus({ label: 'Saving…', tone: 'muted' });
    inFlight.set(key, value);
    try {
      const result = await save(key, value);
      if ((saveEpoch.get(key) ?? 0) !== epoch) return;
      if (result.ok) {
        adoptDisk(key, value);
        if (mountedRef.current && textRef.current === value) {
          setConflict(null);
          setStatus({ label: 'Saved', tone: 'muted' });
        }
      } else if (mountedRef.current && textRef.current === value) {
        setStatus({ label: result.message || 'Could not save', tone: 'error' });
      }
    } catch (error) {
      if (mountedRef.current && textRef.current === value) {
        setStatus({ label: error instanceof Error ? error.message : 'Could not save', tone: 'error' });
      }
    } finally {
      if (inFlight.get(key) === value) inFlight.delete(key);
      const superseded = (saveEpoch.get(key) ?? 0) !== epoch;
      if (superseded && !explicitOnly.has(key) && !pendingChoice.has(key)) {
        const latest = textRef.current;
        if (latest !== value) void persistRef.current(key, latest, true);
      }
    }
  };

  const applyText = (next: string) => {
    if (next === savedText.get(fileKey)) drafts.delete(fileKey);
    else drafts.set(fileKey, next);
    if (textRef.current === next) return;
    textRef.current = next;
    setText(next);
    onTextRef.current?.(next);
  };

  useEffect(() => {
    const known = diskText.get(fileKey) ?? null;
    const current = textRef.current;
    const saved = savedText.get(fileKey) ?? null;
    const writing = inFlight.get(fileKey) ?? null;
    // A first look has no previous disk copy. A sentinel keeps a restored draft
    // that no longer matches the file on the question path.
    const decision = decideDiskEdit({
      known: known ?? '\0unseen',
      external: externalText,
      current,
      saved,
      writing,
    });
    if (decision.action === 'unchanged') {
      const pending = pendingMerge.get(fileKey) ?? null;
      setConflict((previous) => (previous === pending ? previous : pending));
      return;
    }
    if (decision.action === 'ack') {
      diskText.set(fileKey, externalText);
      savedText.set(fileKey, externalText);
      if (drafts.get(fileKey) === externalText) drafts.delete(fileKey);
      explicitOnly.delete(fileKey);
      pendingChoice.delete(fileKey);
      pendingMerge.delete(fileKey);
      setConflict(null);
      setStatus((previous) => (previous.label === DISK_STATUS ? { label: '', tone: 'muted' } : previous));
      return;
    }
    if (decision.action === 'conflict') {
      bumpEpoch(fileKey);
      diskText.set(fileKey, externalText);
      pendingChoice.set(fileKey, externalText);
      pendingMerge.set(fileKey, decision.conflict);
      explicitOnly.add(fileKey);
      setConflict(decision.conflict);
      setStatus({ label: DISK_STATUS, tone: 'error' });
      return;
    }
    if (decision.action === 'merge') {
      bumpEpoch(fileKey);
      diskText.set(fileKey, externalText);
      savedText.set(fileKey, externalText);
      explicitOnly.delete(fileKey);
      pendingChoice.delete(fileKey);
      pendingMerge.delete(fileKey);
      setConflict(null);
      setStatus((previous) => (previous.label === DISK_STATUS ? { label: '', tone: 'muted' } : previous));
      applyText(decision.text);
      return;
    }
    if (decision.action === 'echo') {
      adoptDisk(fileKey, externalText);
      setConflict(null);
      setStatus((previous) => (previous.label === DISK_STATUS ? { label: '', tone: 'muted' } : previous));
      return;
    }
    adoptDisk(fileKey, externalText);
    drafts.delete(fileKey);
    setConflict(null);
    setStatus({ label: '', tone: 'muted' });
    textRef.current = externalText;
    setText(externalText);
    onTextRef.current?.(externalText);
  }, [externalText, fileKey]);

  useEffect(() => {
    if (!onSaveRef.current) return undefined;
    // A disk load updates the ref before the next render. Skip that pass so the
    // previous text is not written back over the file.
    if (text !== textRef.current) return undefined;
    if (explicitOnly.has(fileKey) || pendingChoice.has(fileKey)) {
      setStatus({ label: DISK_STATUS, tone: 'error' });
      return undefined;
    }
    if (text === savedText.get(fileKey)) {
      setStatus((current) => (current.label ? { label: '', tone: 'muted' } : current));
      return undefined;
    }
    if (saveBlocked(language, text)) {
      setStatus({ label: 'Not saved — fix the syntax errors', tone: 'error' });
      return undefined;
    }
    setStatus({ label: 'Saving…', tone: 'muted' });
    const key = fileKey;
    const current = text;
    const timer = window.setTimeout(() => {
      void persistRef.current(key, current);
    }, saveDelay);
    return () => window.clearTimeout(timer);
  }, [text, fileKey, language, conflict, saveDelay]);

  useEffect(() => {
    mountedRef.current = true;
    const key = fileKey;
    return () => {
      mountedRef.current = false;
      if (explicitOnly.has(key) || pendingChoice.has(key)) return;
      const pending = drafts.get(key);
      if (pending != null) void persistRef.current(key, pending);
    };
  }, [fileKey]);

  const onChange = (next: string) => {
    textRef.current = next;
    if (next === savedText.get(fileKey)) drafts.delete(fileKey);
    else drafts.set(fileKey, next);
    setText(next);
    onTextRef.current?.(next);
  };

  const resolveConflict = (choices: MergeChoice[]) => {
    bumpEpoch(fileKey);
    const external = pendingChoice.get(fileKey) ?? diskText.get(fileKey) ?? externalText;
    const base = savedText.get(fileKey);
    const pending = pendingMerge.get(fileKey);
    const merged = base == null || pending == null
      ? null
      : mergeDocuments(base, textRef.current, external);
    const resolved = merged == null
      ? (pending ? resolveMerge(pending, choices) : textRef.current)
      : (merged.clean ? merged.text : resolveMerge(merged.conflict, choices));
    diskText.set(fileKey, external);
    savedText.set(fileKey, external);
    explicitOnly.delete(fileKey);
    pendingChoice.delete(fileKey);
    pendingMerge.delete(fileKey);
    if (resolved === external) drafts.delete(fileKey);
    else drafts.set(fileKey, resolved);
    textRef.current = resolved;
    setText(resolved);
    setConflict(null);
    setStatus({ label: '', tone: 'muted' });
    onTextRef.current?.(resolved);
  };

  return {
    text,
    status,
    onChange,
    conflict,
    resolveConflict,
    flush: () => { void persistRef.current(fileKey, textRef.current, true); },
  };
}

export type EditorCursor = { line: number; column: number };
export type EditorReveal = { from: number; to?: number; token: number; keepFocus?: boolean };

type EditorProps = {
  value: string;
  language: SourceLanguage;
  wrap: boolean;
  extraExtensions?: Extension;
  onChange(value: string): void;
  onFlush(): void;
  onCursor?(cursor: EditorCursor): void;
  reveal?: EditorReveal | null;
  /** Wiki only. Colors Obsidian links, tags, highlights, comments, callouts, and block ids. */
  obsidian?: WikiCatalog;
  /** Ctrl-click or Cmd-click on a wiki link or a vault path. */
  onFollowWiki?: (target: string, heading?: string) => void;
  /** Scroll this Markdown document to a heading or element id. */
  scrollHeading?: string | null;
};

type FollowWiki = (target: string, heading?: string) => void;

function scrollSourceToHash(view: EditorView, id: string): void {
  const marker = id.indexOf('\u0000');
  const heading = marker >= 0 ? id.slice(marker + 1) : id;
  const at = sourceOffsetForHash(view.state.doc.toString(), heading);
  if (at < 0) return;
  view.dispatch({
    selection: { anchor: at },
    effects: EditorView.scrollIntoView(at, { y: 'center' }),
  });
  view.focus();
}

function followDecorations(text: string): DecorationSet {
  const ranges: Array<{ from: number; to: number }> = [];
  for (const link of parseWikiLinks(text)) ranges.push({ from: link.start, to: link.end });
  const re = /!?\[([^\]\n]*)\]\(([^)\s]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    ranges.push({ from: match.index, to: match.index + match[0].length });
    if (match[0].length === 0) re.lastIndex += 1;
  }
  ranges.sort((left, right) => left.from - right.from || left.to - right.to);
  const builder = new RangeSetBuilder<Decoration>();
  const mark = Decoration.mark({ class: 'cm-follow-link' });
  let cursor = 0;
  for (const range of ranges) {
    if (range.to <= range.from || range.from < cursor || range.to > text.length) continue;
    builder.add(range.from, range.to, mark);
    cursor = range.to;
  }
  return builder.finish();
}

function markdownFollowExtensions(followRef: { current: FollowWiki | undefined }): Extension[] {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = followDecorations(view.state.doc.toString());
    }
    update(update: ViewUpdate) {
      if (update.docChanged) this.decorations = followDecorations(update.state.doc.toString());
    }
  }, { decorations: (value: { decorations: DecorationSet }) => value.decorations });
  return [
    plugin,
    EditorView.theme({ '.cm-follow-link': { cursor: 'pointer' } }),
    EditorView.domEventHandlers({
      click(event: MouseEvent, view: EditorView) {
        if (!(event.ctrlKey || event.metaKey) || event.button !== 0 || event.altKey) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos == null) return false;
        const text = view.state.doc.toString();
        const wiki = wikiLinkAt(text, pos);
        const markdown = wiki ? null : markdownLinkAt(text, pos);
        if (!wiki && !markdown) return false;
        event.preventDefault();
        if (wiki) {
          if (!wiki.target && wiki.heading) scrollSourceToHash(view, wiki.heading);
          else followRef.current?.(wiki.target, wiki.heading);
          return true;
        }
        const href = markdown?.href ?? '';
        if (href.startsWith('#')) {
          scrollSourceToHash(view, href.slice(1));
          return true;
        }
        if (isExternalHref(href)) {
          void window.mmg.shell.openExternalUrl(href);
          return true;
        }
        const hash = href.indexOf('#');
        const path = (hash >= 0 ? href.slice(0, hash) : href).trim();
        const heading = hash >= 0 ? href.slice(hash + 1) : undefined;
        if (!path && heading) scrollSourceToHash(view, heading);
        else if (path) followRef.current?.(path, heading);
        return true;
      },
    }),
  ];
}

function cursorAt(state: EditorState): EditorCursor {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  return { line: line.number, column: head - line.from + 1 };
}

export const SourceEditor = forwardRef<SourceEditorHandle, EditorProps>(function SourceEditor({
  value,
  language,
  wrap,
  extraExtensions,
  onChange,
  onFlush,
  onCursor,
  reveal,
  obsidian,
  onFollowWiki,
  scrollHeading,
}, ref) {
  const host = useRef<HTMLDivElement>(null);
  const obsidianRef = useRef(obsidian);
  obsidianRef.current = obsidian;
  const viewRef = useRef<EditorView | null>(null);
  useImperativeHandle(ref, () => ({ view: () => viewRef.current }), []);
  const wrapCompartmentRef = useRef<Compartment | null>(null);
  const obsidianCompartmentRef = useRef<Compartment | null>(null);
  const extraCompartmentRef = useRef<Compartment | null>(null);
  const extraRef = useRef(extraExtensions);
  extraRef.current = extraExtensions;
  const onChangeRef = useRef(onChange);
  const onFlushRef = useRef(onFlush);
  const onCursorRef = useRef(onCursor);
  const wrapRef = useRef(wrap);
  const followRef = useRef(onFollowWiki);
  onChangeRef.current = onChange;
  onFlushRef.current = onFlush;
  onCursorRef.current = onCursor;
  wrapRef.current = wrap;
  followRef.current = onFollowWiki;

  useEffect(() => {
    if (!host.current) return undefined;
    const wrapCompartment = new Compartment();
    const obsidianCompartment = new Compartment();
    const extraCompartment = new Compartment();
    wrapCompartmentRef.current = wrapCompartment;
    obsidianCompartmentRef.current = obsidianCompartment;
    extraCompartmentRef.current = extraCompartment;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          foldGutter(),
          highlightActiveLineGutter(),
          history(),
          indentOnInput(),
          bracketMatching(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          ...sourceExtensions(language),
          extraCompartment.of(extraRef.current ?? []),
          ...(language === 'markdown' ? markdownFollowExtensions(followRef) : []),
          oneDark,
          obsidianCompartment.of(obsidianRef.current ? obsidianSourceExtension(obsidianRef.current) : []),
          wrapCompartment.of(wrapRef.current ? EditorView.lineWrapping : []),
          keymap.of([
            indentWithTab,
            { key: 'Mod-s', run: () => { onFlushRef.current(); return true; } },
            ...defaultKeymap,
            ...historyKeymap,
            ...searchKeymap,
            ...foldKeymap,
          ]),
          EditorView.updateListener.of((update: ViewUpdate) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
            if (update.docChanged || update.selectionSet) onCursorRef.current?.(cursorAt(update.state));
          }),
          EditorView.theme({
            '&': { height: '100%', background: 'var(--color-surface-sunken)', color: 'var(--color-text)' },
            '.cm-scroller': {
              overflow: 'auto',
              background: 'var(--color-surface-sunken)',
              fontFamily: 'ui-monospace, "Cascadia Code", Consolas, "Segoe UI Mono", monospace',
              fontSize: '12.5px',
              lineHeight: '1.45',
            },
            '.cm-content': { padding: '12px 0', color: 'var(--color-text)' },
            '.cm-gutters': {
              background: 'var(--color-surface-raised)',
              color: 'var(--color-text-muted)',
              borderRight: '1px solid var(--color-border)',
            },
            '.cm-lineNumbers .cm-gutterElement': { color: 'var(--color-text-muted)' },
            '.cm-activeLineGutter': { color: 'var(--color-text-muted)' },
          }),
          EditorView.contentAttributes.of({ 'aria-label': 'Source editor' }),
        ],
      }),
    });
    viewRef.current = view;
    onCursorRef.current?.(cursorAt(view.state));
    return () => {
      view.destroy();
      viewRef.current = null;
      wrapCompartmentRef.current = null;
      obsidianCompartmentRef.current = null;
      extraCompartmentRef.current = null;
    };
    // The document is kept current by the value effect. Recreate when the language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    const compartment = extraCompartmentRef.current;
    if (view && compartment) view.dispatch({ effects: compartment.reconfigure(extraExtensions ?? []) });
  }, [extraExtensions]);

  useEffect(() => {
    const view = viewRef.current;
    const compartment = wrapCompartmentRef.current;
    if (!view || !compartment) return;
    view.dispatch({ effects: compartment.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }, [wrap]);

  useEffect(() => {
    const view = viewRef.current;
    const compartment = obsidianCompartmentRef.current;
    if (!view || !compartment) return;
    view.dispatch({ effects: compartment.reconfigure(obsidian ? obsidianSourceExtension(obsidian) : []) });
  }, [obsidian]);

  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const change = changedSpan(view.state.doc.toString(), value);
    if (!change) return;
    const scroller = view.scrollDOM;
    const top = scroller.scrollTop;
    const left = scroller.scrollLeft;
    view.dispatch({ changes: change });
    scroller.scrollTop = top;
    scroller.scrollLeft = left;
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !reveal) return;
    const place = () => {
      const current = viewRef.current;
      if (!current) return;
      const from = Math.max(0, Math.min(reveal.from, current.state.doc.length));
      const to = Math.max(from, Math.min(reveal.to ?? from, current.state.doc.length));
      // Extra room so a line near the end can sit in the vertical center.
      const room = Math.max(0, Math.round(current.scrollDOM.clientHeight / 2));
      current.contentDOM.style.paddingBottom = `${room}px`;
      current.dispatch({
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: 'center', x: 'nearest' }),
      });
      if (!reveal.keepFocus) current.focus();
    };
    place();
    const frame = window.requestAnimationFrame(place);
    return () => window.cancelAnimationFrame(frame);
  }, [reveal]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !scrollHeading || language !== 'markdown') return;
    scrollSourceToHash(view, scrollHeading);
  }, [scrollHeading, language]);

  return <div ref={host} className="source-editor" />;
});

export function SaveStatusLabel({ status }: { status: SaveStatus }) {
  if (!status.label) return null;
  return (
    <span className={status.tone === 'error' ? 'doc-viewer-save-status is-error' : 'doc-viewer-save-status'} aria-live="polite">
      {status.label}
    </span>
  );
}

export function WordWrapButton({ wrap, onChange }: { wrap: boolean; onChange(wrap: boolean): void }) {
  return (
    <button
      type="button"
      className={`doc-viewer-wrap-btn${wrap ? ' is-active' : ''}`}
      aria-pressed={wrap}
      title={wrap ? 'Turn word wrap off' : 'Turn word wrap on'}
      onClick={() => onChange(!wrap)}
    >
      Wrap
    </button>
  );
}

export function ExternalEditDialog({ conflict, onResolve }: { conflict: MergeConflict; onResolve(choices: MergeChoice[]): void }) {
  const conflicts = conflict.pieces.filter((piece): piece is Extract<MergePiece, { kind: 'conflict' }> => piece.kind === 'conflict');
  const [choices, setChoices] = useState<MergeChoice[]>(() => conflicts.map(() => 'both'));
  const count = conflicts.length;
  return (
    <ModalBackdrop
      onClose={() => {}}
      allowBackdropDismiss={false}
      onBlockedDismiss={() => flashStatus('Choose what to keep for the overlapping lines.', 'warning')}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Overlapping edits"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>{count === 1 ? 'The same lines were edited in both places' : `${count} places were edited in both versions`}</h2>
        <p>Every other edit from both sides is already combined. These overlapping lines keep both versions unless you pick one.</p>
        <div className="merge-conflict-list">
          {conflicts.map((piece, index) => (
            <section key={index} className="merge-conflict" aria-label={`Overlap ${index + 1}`}>
              <div className="merge-conflict-columns">
                <div>
                  <h3>On screen</h3>
                  <pre className="merge-conflict-text">{piece.ours.length === 0 ? 'Removed' : piece.ours.join('\n')}</pre>
                </div>
                <div>
                  <h3>On disk</h3>
                  <pre className="merge-conflict-text">{piece.theirs.length === 0 ? 'Removed' : piece.theirs.join('\n')}</pre>
                </div>
              </div>
              <div className="toolbar" role="group" aria-label={`What to keep for overlap ${index + 1}`}>
                {(['ours', 'theirs', 'both'] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    className={choices[index] === choice ? 'btn primary' : 'btn'}
                    aria-pressed={choices[index] === choice}
                    onClick={() => setChoices((current) => current.map((item, itemIndex) => (itemIndex === index ? choice : item)))}
                  >
                    {choice === 'ours' ? 'On screen' : choice === 'theirs' ? 'On disk' : 'Both'}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="toolbar">
          <button type="button" className="btn primary" onClick={() => onResolve(choices)}>Combine</button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
