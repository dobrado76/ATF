import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Code,
  Heading1,
  ImagePlus,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Redo2,
  SquareCode,
  Strikethrough,
  Table,
  Undo2,
} from 'lucide-react';
import type { EditorView } from '@codemirror/view';
import {
  currentBlockType,
  insertCodeBlock,
  insertImage,
  insertLink,
  insertRule,
  insertTable,
  prefixSelectedLines,
  redoSource,
  setBlockType,
  type MarkdownBlockType,
  undoSource,
  wrapSelection,
} from './markdownSourceFormat';

/** Any CodeMirror source editor that can expose its view for formatting actions. */
export type MarkdownFormatEditor = {
  view(): EditorView | null;
};

type Props = {
  slot: HTMLElement;
  editorRef: RefObject<MarkdownFormatEditor | null>;
  /** When set, replaces the default markdown image snippet insert (e.g. open a media picker). */
  onImage?: () => void;
};

function FormatButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="doc-viewer-format-btn" title={title} aria-label={title} onClick={onClick}>
      {children}
    </button>
  );
}

function FormatSeparator() {
  return <span role="separator" aria-hidden />;
}

export function MarkdownSourceToolbar({ slot, editorRef, onImage }: Props) {
  const [block, setBlock] = useState<MarkdownBlockType>('paragraph');

  useEffect(() => {
    const sync = () => setBlock(currentBlockType(editorRef.current?.view() ?? null));
    sync();
    const timer = window.setInterval(sync, 400);
    return () => window.clearInterval(timer);
  }, [editorRef]);

  const run = (action: (view: EditorView) => void) => {
    const view = editorRef.current?.view();
    if (view) action(view);
  };

  return createPortal(
    <div className="doc-viewer-format" role="group" aria-label="Formatting">
      <FormatButton title="Undo" onClick={() => run(undoSource)}><Undo2 size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Redo" onClick={() => run(redoSource)}><Redo2 size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatSeparator />
      <label className="doc-viewer-format-select" title="Block type">
        <Heading1 size={15} strokeWidth={1.75} aria-hidden />
        <select
          aria-label="Block type"
          value={block}
          onChange={(event) => {
            const next = event.target.value as MarkdownBlockType;
            setBlock(next);
            run((view) => setBlockType(view, next));
          }}
        >
          <option value="paragraph">Paragraph</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="h4">Heading 4</option>
          <option value="h5">Heading 5</option>
          <option value="h6">Heading 6</option>
        </select>
      </label>
      <FormatSeparator />
      <FormatButton title="Bold" onClick={() => run((view) => wrapSelection(view, '**'))}><Bold size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Italic" onClick={() => run((view) => wrapSelection(view, '*'))}><Italic size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Strikethrough" onClick={() => run((view) => wrapSelection(view, '~~'))}><Strikethrough size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Inline code" onClick={() => run((view) => wrapSelection(view, '`'))}><Code size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatSeparator />
      <FormatButton title="Bulleted list" onClick={() => run((view) => prefixSelectedLines(view, '- '))}><List size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Numbered list" onClick={() => run((view) => prefixSelectedLines(view, '1. '))}><ListOrdered size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Checklist" onClick={() => run((view) => prefixSelectedLines(view, '- [ ] '))}><ListTodo size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatSeparator />
      <FormatButton title="Link" onClick={() => run(insertLink)}><Link size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Image" onClick={() => (onImage ? onImage() : run(insertImage))}><ImagePlus size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Table" onClick={() => run(insertTable)}><Table size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Horizontal rule" onClick={() => run(insertRule)}><Minus size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
      <FormatButton title="Code block" onClick={() => run(insertCodeBlock)}><SquareCode size={15} strokeWidth={1.75} aria-hidden /></FormatButton>
    </div>,
    slot,
  );
}
