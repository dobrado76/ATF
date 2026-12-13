import { redo as redoCommand, undo as undoCommand } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';

export type MarkdownBlockType = 'paragraph' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

const HEADING = /^(#{1,6})\s+/;
const LIST = /^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)/;

export function undoSource(view: EditorView): void {
  undoCommand(view);
  view.focus();
}

export function redoSource(view: EditorView): void {
  redoCommand(view);
  view.focus();
}

export function wrapSelection(view: EditorView, before: string, after = before): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  if (
    selected.length >= before.length + after.length
    && selected.startsWith(before)
    && selected.endsWith(after)
  ) {
    const inner = selected.slice(before.length, selected.length - after.length);
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: inner },
      selection: { anchor: selection.from, head: selection.from + inner.length },
    });
    view.focus();
    return;
  }
  const aroundFrom = Math.max(0, selection.from - before.length);
  const aroundTo = Math.min(view.state.doc.length, selection.to + after.length);
  const around = view.state.sliceDoc(aroundFrom, aroundTo);
  if (
    around.startsWith(before)
    && around.endsWith(after)
    && around.slice(before.length, around.length - after.length) === selected
  ) {
    view.dispatch({
      changes: { from: aroundFrom, to: aroundTo, insert: selected },
      selection: { anchor: aroundFrom, head: aroundFrom + selected.length },
    });
    view.focus();
    return;
  }
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: `${before}${selected}${after}` },
    selection: {
      anchor: selection.from + before.length,
      head: selection.from + before.length + selected.length,
    },
  });
  view.focus();
}

export function prefixSelectedLines(view: EditorView, prefix: string): void {
  const selection = view.state.selection.main;
  const fromLine = view.state.doc.lineAt(selection.from);
  const toLine = view.state.doc.lineAt(selection.to === selection.from ? selection.from : Math.max(selection.from, selection.to - 1));
  const changes = [];
  for (let number = fromLine.number; number <= toLine.number; number += 1) {
    const line = view.state.doc.line(number);
    if (line.text.startsWith(prefix)) continue;
    changes.push({ from: line.from, insert: prefix });
  }
  if (changes.length) view.dispatch({ changes });
  view.focus();
}

export function setBlockType(view: EditorView, type: MarkdownBlockType): void {
  const selection = view.state.selection.main;
  const fromLine = view.state.doc.lineAt(selection.from);
  const toLine = view.state.doc.lineAt(selection.to === selection.from ? selection.from : Math.max(selection.from, selection.to - 1));
  const heading = type === 'paragraph' ? '' : `${'#'.repeat(Number(type.slice(1)))} `;
  const changes = [];
  for (let number = fromLine.number; number <= toLine.number; number += 1) {
    const line = view.state.doc.line(number);
    const stripped = line.text.replace(HEADING, '');
    const next = heading ? `${heading}${stripped.replace(LIST, '')}` : stripped;
    if (next !== line.text) changes.push({ from: line.from, to: line.to, insert: next });
  }
  if (changes.length) view.dispatch({ changes });
  view.focus();
}

export function insertSnippet(view: EditorView, text: string, cursorOffset?: number): void {
  const selection = view.state.selection.main;
  const anchor = selection.from + (cursorOffset ?? text.length);
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: text },
    selection: { anchor },
  });
  view.focus();
}

export function insertLink(view: EditorView): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to) || 'text';
  const href = window.prompt('Link URL', 'https://');
  if (href == null) return;
  insertSnippet(view, `[${selected}](${href.trim() || 'https://'})`);
}

export function insertImage(view: EditorView): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to) || 'image';
  const href = window.prompt('Image URL or path', '');
  if (href == null) return;
  insertSnippet(view, `![${selected}](${href.trim() || 'image.png'})`);
}

export function insertTable(view: EditorView): void {
  insertSnippet(
    view,
    '\n| Column | Column |\n| --- | --- |\n|  |  |\n',
    3,
  );
}

export function insertRule(view: EditorView): void {
  insertSnippet(view, '\n\n---\n\n');
}

export function insertCodeBlock(view: EditorView): void {
  const selection = view.state.selection.main;
  const selected = view.state.sliceDoc(selection.from, selection.to);
  insertSnippet(view, `\n\`\`\`\n${selected}\n\`\`\`\n`, selected ? 5 : 5);
}

export function currentBlockType(view: EditorView | null): MarkdownBlockType {
  if (!view) return 'paragraph';
  const line = view.state.doc.lineAt(view.state.selection.main.head).text;
  const match = HEADING.exec(line);
  if (!match) return 'paragraph';
  return `h${match[1]!.length}` as MarkdownBlockType;
}
