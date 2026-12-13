import { useEffect, useMemo, useRef, useState } from 'react';
import { dataUrlToText } from '../lib/dataUrl';
import { EditorChrome } from './EditorChrome';
import type { MarkupViewMode } from './MarkdownPreviewFrame';
import {
  ExternalEditDialog,
  SourceEditor,
  useEditableDocument,
  WordWrapButton,
  type EditorCursor,
  type EditorReveal,
  type SaveResult,
} from './SourceEditor';

type Props = {
  dataUrl: string;
  fileName: string;
  viewMode: MarkupViewMode;
  onViewModeChange: (mode: MarkupViewMode) => void;
  className?: string;
  saveKey?: string;
  onSave?: (fileKey: string, text: string) => Promise<SaveResult>;
  wordWrap?: boolean;
  onWordWrapChange?(wrap: boolean): void;
};

/**
 * HTML: rendered preview, or a CodeMirror editor that saves after a short pause.
 */
export function HtmlPreviewFrame({
  dataUrl,
  fileName,
  viewMode,
  onViewModeChange,
  className = 'documents-html-frame',
  saveKey,
  onSave,
  wordWrap = true,
  onWordWrapChange,
}: Props) {
  const fromUrl = useMemo(() => dataUrlToText(dataUrl), [dataUrl]);
  const document = useEditableDocument(saveKey ?? fileName, fromUrl, 'html', onSave);
  const [cursor, setCursor] = useState<EditorCursor>({ line: 1, column: 1 });
  const [reveal, setReveal] = useState<EditorReveal | null>(null);
  const previewRef = useRef<HTMLIFrameElement>(null);
  const htmlScroll = useRef({ top: 0, left: 0 });
  const htmlText = useRef(document.text);
  if (htmlText.current !== document.text) {
    const scroller = previewRef.current?.contentDocument?.scrollingElement;
    if (scroller) htmlScroll.current = { top: scroller.scrollTop, left: scroller.scrollLeft };
    htmlText.current = document.text;
  }
  useEffect(() => {
    const frame = previewRef.current;
    if (!frame || viewMode !== 'preview') return undefined;
    const restore = () => {
      const scroller = frame.contentDocument?.scrollingElement;
      if (!scroller) return;
      scroller.scrollTop = htmlScroll.current.top;
      scroller.scrollLeft = htmlScroll.current.left;
    };
    frame.addEventListener('load', restore);
    return () => frame.removeEventListener('load', restore);
  }, [document.text, viewMode]);
  useEffect(() => {
    if (!reveal || viewMode !== 'preview') return;
    const frame = previewRef.current;
    if (!frame) return;
    const place = () => revealHtmlPreview(frame, document.text, reveal.from, reveal.to ?? reveal.from);
    place();
    const id = window.requestAnimationFrame(place);
    return () => window.cancelAnimationFrame(id);
    // The text is the document at the moment the error is chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal, viewMode]);

  return (
    <div className={className}>
      <div className="doc-viewer-toolbar" role="toolbar" aria-label="HTML preview">
        <div className="doc-viewer-toolbar-start" />
        <div className="doc-viewer-toolbar-center">
          <div className="documents-view-toggle" role="group" aria-label="HTML view mode">
            <button
              type="button"
              className={`documents-view-toggle-btn${viewMode === 'preview' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'preview'}
              onClick={() => onViewModeChange('preview')}
            >
              Preview
            </button>
            <button
              type="button"
              className={`documents-view-toggle-btn${viewMode === 'source' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'source'}
              onClick={() => onViewModeChange('source')}
            >
              HTML
            </button>
          </div>
        </div>
        <div className="doc-viewer-toolbar-end">
          {onWordWrapChange ? <WordWrapButton wrap={wordWrap} onChange={onWordWrapChange} /> : null}
        </div>
      </div>
      <EditorChrome
        status={document.status}
        language="html"
        text={document.text}
        cursor={viewMode === 'source' ? cursor : null}
        onReveal={setReveal}
      >
        {viewMode === 'preview' ? (
          <iframe
            ref={previewRef}
            className="documents-html-stage"
            title={fileName}
            sandbox="allow-scripts"
            srcDoc={document.text}
          />
        ) : (
          <SourceEditor
            value={document.text}
            language="html"
            wrap={wordWrap}
            onChange={document.onChange}
            onFlush={document.flush}
            onCursor={setCursor}
            reveal={reveal}
          />
        )}
      </EditorChrome>
      {document.conflict ? (
        <ExternalEditDialog key={document.conflict.token} conflict={document.conflict} onResolve={document.resolveConflict} />
      ) : null}
    </div>
  );
}

/** Scroll the rendered page toward the source line. The preview has no cursor. */
function revealHtmlPreview(frame: HTMLIFrameElement, text: string, from: number, to: number) {
  let doc: Document | null = null;
  try {
    doc = frame.contentDocument;
  } catch {
    doc = null;
  }
  const scroller = doc?.scrollingElement ?? doc?.documentElement;
  if (!doc?.body || !scroller) return;
  const start = text.lastIndexOf('\n', Math.max(0, from - 1)) + 1;
  const end = text.indexOf('\n', from);
  const line = text.slice(start, end < 0 ? text.length : end);
  const raw = text.slice(from, Math.max(to, from)).replace(/<[^>]*>/g, ' ');
  const needle = (raw.replace(/\s+/g, ' ').trim() || line.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 48);
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const value = node.nodeValue ?? '';
    const at = needle ? value.indexOf(needle) : -1;
    if (at >= 0 && node.parentElement) {
      const range = doc.createRange();
      range.setStart(node, at);
      range.collapse(true);
      const rect = range.getBoundingClientRect();
      const view = frame.getBoundingClientRect();
      const mid = rect.top + Math.max(rect.height, 1) / 2;
      scroller.scrollTop += mid - view.height / 2;
      return;
    }
    node = walker.nextNode();
  }
  const lines = text.split('\n').length || 1;
  const lineNo = text.slice(0, from).split('\n').length - 1;
  const span = scroller.scrollHeight - scroller.clientHeight;
  scroller.scrollTop = span * (lineNo / lines);
}
