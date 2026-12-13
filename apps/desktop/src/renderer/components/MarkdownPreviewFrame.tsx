import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Code2, Eye } from 'lucide-react';
import { dataUrlToText } from '../lib/dataUrl';
import { EditorChrome } from './EditorChrome';
import { MarkdownSourceToolbar } from './MarkdownSourceToolbar';
import {
  ExternalEditDialog,
  SourceEditor,
  useEditableDocument,
  WordWrapButton,
  type EditorCursor,
  type EditorReveal,
  type SaveResult,
  type SourceEditorHandle,
} from './SourceEditor';
import { wikiLinkWarnings, type WikiCatalog } from './obsidianSyntax';
import { findMatches, matchAfter, replaceAll } from './findReplace';
import { WysiwygMarkdownEditor } from './WysiwygMarkdownEditor';

export type MarkupViewMode = 'preview' | 'source';

type Props = {
  dataUrl: string;
  fileName: string;
  viewMode: MarkupViewMode;
  onViewModeChange: (mode: MarkupViewMode) => void;
  className?: string;
  /** Vault-relative or absolute path used to save this file. */
  saveKey?: string;
  /** Full file text when the preview data URL is a rendered view of something else. */
  sourceText?: string;
  onSourceChange?: (text: string) => void;
  onSave?: (fileKey: string, text: string) => Promise<SaveResult>;
  wordWrap?: boolean;
  onWordWrapChange?(wrap: boolean): void;
  /** Wiki vault. Colors Obsidian syntax and warns when a link has no page. */
  obsidian?: WikiCatalog;
  onCreateWikiPage?: (relativePath: string) => void;
  /** Record a curator assignment for a missing page. Nothing is sent from here. */
  onAskCurator?: (request: { path: string; link: string; excerpt: string }) => void;
  /** Ctrl-click or Cmd-click on a wiki link or a vault path. */
  onFollowWiki?: (target: string, heading?: string) => void;
  /** Scroll the open page to this heading or element id after a followed link. */
  scrollHeading?: string | null;
};

/**
 * Markdown file: a visual editor, or the CodeMirror source. Both save the same text.
 */
export function MarkdownPreviewFrame({
  dataUrl,
  fileName,
  viewMode,
  onViewModeChange,
  className = 'documents-markdown-frame',
  saveKey,
  sourceText,
  onSourceChange,
  onSave,
  wordWrap = true,
  onWordWrapChange,
  obsidian,
  onCreateWikiPage,
  onAskCurator,
  onFollowWiki,
  scrollHeading,
}: Props) {
  const fromUrl = useMemo(() => dataUrlToText(dataUrl), [dataUrl]);
  const external = sourceText ?? fromUrl;
  const document = useEditableDocument(saveKey ?? fileName, external, 'markdown', onSave, onSourceChange);
  const [cursor, setCursor] = useState<EditorCursor>({ line: 1, column: 1 });
  // An error click moves within the view the user already chose.
  const [reveal, setReveal] = useState<EditorReveal | null>(null);
  const [formatSlot, setFormatSlot] = useState<HTMLDivElement | null>(null);
  const sourceEditorRef = useRef<SourceEditorHandle | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findReplacement, setFindReplacement] = useState('');
  const [findMatchCase, setFindMatchCase] = useState(false);
  const [findFocus, setFindFocus] = useState<'find' | 'replace'>('find');
  const [findNonce, setFindNonce] = useState(0);
  const [findActive, setFindActive] = useState(0);
  const findInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const extraProblems = useCallback(
    (text: string) => (obsidian ? wikiLinkWarnings(text, obsidian) : []),
    [obsidian],
  );
  const replaceWikiLink = useCallback((fromRaw: string, toRaw: string) => {
    if (!fromRaw || fromRaw === toRaw || !document.text.includes(fromRaw)) return;
    document.onChange(document.text.replaceAll(fromRaw, toRaw));
  }, [document]);
  const askCurator = useCallback((request: { path: string; link: string }) => {
    const at = document.text.indexOf(request.link);
    const start = at < 0 ? 0 : document.text.lastIndexOf('\n', Math.max(0, at - 1)) + 1;
    const end = at < 0 ? 0 : document.text.indexOf('\n', at);
    const excerpt = at < 0 ? '' : document.text.slice(start, end < 0 ? document.text.length : end).trim().slice(0, 280);
    onAskCurator?.({ path: request.path, link: request.link, excerpt });
  }, [document.text, onAskCurator]);
  const matches = useMemo(
    () => (findOpen ? findMatches(document.text, findQuery, findMatchCase) : []),
    [findOpen, document.text, findQuery, findMatchCase],
  );
  const matchIndex = matches.length === 0 ? 0 : Math.min(findActive, matches.length - 1);

  useEffect(() => {
    if (!findOpen) return;
    const node = findFocus === 'replace' ? replaceInputRef.current : findInputRef.current;
    node?.focus();
    node?.select();
  }, [findOpen, findFocus, findNonce]);

  const revealMatch = (index: number, list = matches) => {
    const match = list[index];
    if (!match) return;
    setFindActive(index);
    setReveal({ from: match.from, to: match.to, token: Date.now(), keepFocus: true });
  };

  const showFind = (focus: 'find' | 'replace') => {
    setFindOpen(true);
    setFindFocus(focus);
    setFindNonce((nonce) => nonce + 1);
    if (!findQuery) return;
    const list = findMatches(document.text, findQuery, findMatchCase);
    const match = list[Math.min(findActive, Math.max(list.length - 1, 0))];
    if (match) setReveal({ from: match.from, to: match.to, token: Date.now(), keepFocus: true });
  };

  const onFrameKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && findOpen) {
      const target = event.target;
      if (target instanceof Element && target.closest('.mdxeditor-popup-container, .wiki-link-resolutions, .modal-dialog')) return;
      event.preventDefault();
      event.stopPropagation();
      setFindOpen(false);
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'f' && key !== 'h') return;
    event.preventDefault();
    event.stopPropagation();
    showFind(key === 'h' ? 'replace' : 'find');
  };

  const replaceCurrent = () => {
    const list = findMatches(document.text, findQuery, findMatchCase);
    const match = list[Math.min(findActive, list.length - 1)];
    if (!match || !findQuery) return;
    const nextText = document.text.slice(0, match.from) + findReplacement + document.text.slice(match.to);
    document.onChange(nextText);
    const upcoming = findMatches(nextText, findQuery, findMatchCase);
    const next = matchAfter(upcoming, match.from + findReplacement.length);
    if (next >= 0 && upcoming[next]) revealMatch(next, upcoming);
  };

  const replaceEvery = () => {
    const replaced = replaceAll(document.text, findQuery, findReplacement, findMatchCase);
    if (replaced.count === 0) return;
    document.onChange(replaced.text);
    setFindActive(0);
    const upcoming = findMatches(replaced.text, findQuery, findMatchCase);
    const match = upcoming[0];
    if (match) setReveal({ from: match.from, to: match.to, token: Date.now(), keepFocus: true });
  };

  return (
    <div className={className} onKeyDownCapture={onFrameKeyDown}>
      <div className="doc-viewer-toolbar" role="toolbar" aria-label="Markdown preview">
        <div className="doc-viewer-toolbar-start" ref={setFormatSlot} />
        <div className="doc-viewer-toolbar-end">
          <div className="documents-view-toggle" role="group" aria-label="Markdown view mode">
            <button
              type="button"
              className={`documents-view-toggle-btn${viewMode === 'preview' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'preview'}
              title="Preview"
              aria-label="Preview"
              onClick={() => onViewModeChange('preview')}
            >
              <Eye size={15} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              className={`documents-view-toggle-btn${viewMode === 'source' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'source'}
              title="Markdown"
              aria-label="Markdown"
              onClick={() => onViewModeChange('source')}
            >
              <Code2 size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
          {onWordWrapChange ? <WordWrapButton wrap={wordWrap} onChange={onWordWrapChange} /> : null}
        </div>
      </div>
      {viewMode === 'source' && formatSlot ? (
        <MarkdownSourceToolbar slot={formatSlot} editorRef={sourceEditorRef} />
      ) : null}
      {findOpen ? (
        <div className="md-find-bar" role="search" aria-label="Find in document">
          <label className="md-find-field">
            Find
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              aria-label="Find"
              onChange={(event) => {
                const query = event.target.value;
                setFindQuery(query);
                setFindActive(0);
                const list = findMatches(document.text, query, findMatchCase);
                const match = list[0];
                if (match) setReveal({ from: match.from, to: match.to, token: Date.now(), keepFocus: true });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  const next = event.shiftKey
                    ? (matchIndex - 1 + matches.length) % Math.max(matches.length, 1)
                    : (matchIndex + 1) % Math.max(matches.length, 1);
                  if (matches.length) revealMatch(matches.length === 1 ? 0 : next);
                }
              }}
            />
          </label>
          <label className="md-find-field">
            Replace
            <input
              ref={replaceInputRef}
              type="text"
              value={findReplacement}
              aria-label="Replace"
              onChange={(event) => setFindReplacement(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  replaceCurrent();
                }
              }}
            />
          </label>
          <button type="button" className={`btn md-find-case${findMatchCase ? ' is-active' : ''}`} aria-pressed={findMatchCase} onClick={() => {
            const next = !findMatchCase;
            setFindMatchCase(next);
            setFindActive(0);
            const list = findMatches(document.text, findQuery, next);
            const match = list[0];
            if (match) setReveal({ from: match.from, to: match.to, token: Date.now(), keepFocus: true });
          }}>
            Match case
          </button>
          <span className="md-find-count">{findQuery ? (matches.length ? `${matchIndex + 1} of ${matches.length}` : 'No matches') : ''}</span>
          <button type="button" className="btn" disabled={!matches.length} onClick={() => revealMatch((matchIndex - 1 + matches.length) % matches.length)}>Previous</button>
          <button type="button" className="btn" disabled={!matches.length} onClick={() => revealMatch((matchIndex + 1) % matches.length)}>Next</button>
          <button type="button" className="btn" disabled={!matches.length} onClick={replaceCurrent}>Replace</button>
          <button type="button" className="btn" disabled={!matches.length} onClick={replaceEvery}>Replace all</button>
        </div>
      ) : null}
      <EditorChrome
        status={document.status}
        language="markdown"
        text={document.text}
        cursor={viewMode === 'source' ? cursor : null}
        onReveal={setReveal}
        extraProblems={obsidian ? extraProblems : undefined}
      >
        {viewMode === 'preview' && formatSlot ? (
          <WysiwygMarkdownEditor
            value={document.text}
            onChange={document.onChange}
            onFlush={document.flush}
            toolbarSlot={formatSlot}
            obsidian={obsidian}
            sourcePath={saveKey}
            onCreateWikiPage={onCreateWikiPage}
            onReplaceWikiLink={replaceWikiLink}
            onAskCurator={onAskCurator ? askCurator : undefined}
            reveal={reveal}
            onFollowWiki={onFollowWiki}
            scrollHeading={scrollHeading}
            findOpen={findOpen}
          />
        ) : viewMode === 'source' ? (
          <SourceEditor
            ref={sourceEditorRef}
            value={document.text}
            language="markdown"
            wrap={wordWrap}
            onChange={document.onChange}
            onFlush={document.flush}
            onCursor={setCursor}
            reveal={reveal}
            obsidian={obsidian}
            onFollowWiki={onFollowWiki}
            scrollHeading={scrollHeading}
          />
        ) : null}
      </EditorChrome>
      {document.conflict ? (
        <ExternalEditDialog key={document.conflict.token} conflict={document.conflict} onResolve={document.resolveConflict} />
      ) : null}
    </div>
  );
}
