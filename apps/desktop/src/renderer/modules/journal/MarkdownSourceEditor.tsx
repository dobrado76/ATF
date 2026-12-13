import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { bracketMatching, defaultHighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view';

export type MarkdownSelection = { from: number; to: number; text: string };

export type MarkdownEditorHandle = {
  view(): EditorView | null;
  wrap(before: string, after?: string): void;
  prefixLines(prefix: string): void;
  insert(text: string): void;
  selection(): MarkdownSelection | null;
};

type Props = {
  value: string;
  dark: boolean;
  onChange(value: string): void;
  onSave(): void;
  onSelectionChange?(selection: MarkdownSelection | null): void;
};

function readSelection(state: EditorState): MarkdownSelection | null {
  const range = state.selection.main;
  if (range.empty) return null;
  const text = state.sliceDoc(range.from, range.to);
  if (!text.trim()) return null;
  return { from: range.from, to: range.to, text };
}

export const MarkdownSourceEditor = forwardRef<MarkdownEditorHandle, Props>(function MarkdownSourceEditor(
  { value, dark, onChange, onSave, onSelectionChange },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onSelectionRef = useRef(onSelectionChange);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onSelectionRef.current = onSelectionChange;

  useImperativeHandle(ref, () => ({
    view() {
      return viewRef.current;
    },
    wrap(before, after = before) {
      const view = viewRef.current;
      if (!view) return;
      const selection = view.state.selection.main;
      const selected = view.state.sliceDoc(selection.from, selection.to);
      view.dispatch(view.state.update({
        changes: { from: selection.from, to: selection.to, insert: `${before}${selected}${after}` },
        selection: { anchor: selection.from + before.length, head: selection.from + before.length + selected.length },
      }));
      view.focus();
    },
    prefixLines(prefix) {
      const view = viewRef.current;
      if (!view) return;
      const selection = view.state.selection.main;
      const fromLine = view.state.doc.lineAt(selection.from);
      const toLine = view.state.doc.lineAt(selection.to);
      const changes = [];
      for (let line = fromLine.number; line <= toLine.number; line += 1) {
        const current = view.state.doc.line(line);
        changes.push({ from: current.from, insert: prefix });
      }
      view.dispatch({ changes });
      view.focus();
    },
    insert(text) {
      const view = viewRef.current;
      if (!view) return;
      const selection = view.state.selection.main;
      view.dispatch({ changes: { from: selection.from, to: selection.to, insert: text }, selection: { anchor: selection.from + text.length } });
      view.focus();
    },
    selection() {
      const view = viewRef.current;
      return view ? readSelection(view.state) : null;
    },
  }));

  useEffect(() => {
    if (!host.current) return undefined;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          indentOnInput(),
          bracketMatching(),
          drawSelection(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          markdown(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          keymap.of([
            indentWithTab,
            { key: 'Mod-s', run: () => { onSaveRef.current(); return true; } },
            ...defaultKeymap,
            ...historyKeymap,
            ...searchKeymap,
          ]),
          ...(dark ? [oneDark] : []),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update: { docChanged: boolean; selectionSet: boolean; state: import('@codemirror/state').EditorState }) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) onSelectionRef.current?.(readSelection(update.state));
          }),
          EditorView.theme({
            '&': { height: '100%', background: dark ? '#000' : 'transparent', color: 'inherit' },
            '.cm-scroller': {
              overflowX: 'hidden',
              overflowY: 'auto',
              fontFamily: 'var(--font-mono, ui-monospace, monospace)',
              background: dark ? '#000' : 'transparent',
            },
            '.cm-content': { padding: '12px 0 12px 14px' },
            ...(dark ? { '.cm-gutters': { backgroundColor: '#282c34', border: 'none' } } : {}),
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate only when the theme changes. Document updates flow through the value effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  return <div ref={host} className="journal-codemirror" />;
});
