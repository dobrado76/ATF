import { Component, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { $getNearestNodeFromDOMNode, $getSelection, $isElementNode, $isRangeSelection, $isTextNode, getNearestEditorFromDOMNode, type LexicalEditor, type LexicalNode } from 'lexical';
import { createPortal } from 'react-dom';
import { useCellValues, usePublisher } from '@mdxeditor/gurx';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  ChangeCodeMirrorLanguage,
  CodeToggle,
  ConditionalContents,
  CreateLink,
  InsertCodeBlock,
  InsertImage,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  Separator,
  StrikeThroughSupSubToggles,
  UndoRedo,
  activeEditor$,
  addComposerChild$,
  codeBlockPlugin,
  codeMirrorPlugin,
  headingsPlugin,
  imagePlugin,
  linkDialogPlugin,
  linkDialogState$,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  realmPlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  type MDXEditorMethods,
} from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import { WikiCatalogContext, WikiLinkCommandContext, WikiLinkMenu, obsidianMarkdownPlugin, publishWikiCatalog } from './obsidianMarkdown';
import { parseWikiLinks, inspectWikiLink } from '@mmg/domain/wiki/preview';
import { headingSlug, isExternalHref } from './editorLinks';
import type { WikiCatalog } from './obsidianSyntax';
import type { EditorReveal } from './SourceEditor';

type Props = {
  value: string;
  onChange(value: string): void;
  onFlush(): void;
  /** Existing viewer toolbar slot. Formatting controls render here, not in a second bar. */
  toolbarSlot: HTMLElement;
  /** Wiki pages color Obsidian syntax. Documents leave this unset. */
  obsidian?: WikiCatalog;
  sourcePath?: string;
  onCreateWikiPage?: (relativePath: string) => void;
  onReplaceWikiLink?: (fromRaw: string, toRaw: string) => void;
  onAskCurator?: (request: { path: string; link: string }) => void;
  /** Move to this source offset without leaving the visual editor. */
  reveal?: EditorReveal | null;
  /** Ctrl-click or Cmd-click on a wiki link opens this page. */
  onFollowWiki?: (target: string, heading?: string) => void;
  /** Scroll the open page to this heading or element id. */
  scrollHeading?: string | null;
  /** While document find is open, keep its highlight and leave focus in the find field. */
  findOpen?: boolean;
};

const WikiFollowContext = createContext<((target: string, heading?: string) => void) | undefined>(undefined);

function moveCaretAfterLink(editor: LexicalEditor): void {
  editor.update(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;
    let current: LexicalNode | null = selection.anchor.getNode();
    while (current) {
      const type = current.getType();
      if (type === 'link' || type === 'autolink') {
        const next = current.getNextSibling();
        if (next) next.selectStart();
        else {
          const parent = current.getParent();
          if (parent && $isElementNode(parent)) parent.selectEnd();
        }
        return;
      }
      current = current.getParent();
    }
  }, { discrete: true });
}

function scrollToHash(root: HTMLElement | null, id: string): void {
  if (!root || !id) return;
  const marker = id.indexOf('\u0000');
  if (marker >= 0) id = id.slice(marker + 1);
  let decoded = id;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    decoded = id;
  }
  decoded = decoded.replace(/^#/, '');
  const wanted = decoded.toLowerCase();
  const byId = root.querySelector(`[id="${CSS.escape(decoded)}"]`);
  let target: Element | null = byId;
  if (!target) {
    for (const heading of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
      const text = heading.textContent ?? '';
      if (headingSlug(text) === wanted || text.trim().toLowerCase() === wanted) {
        target = heading;
        break;
      }
    }
  }
  target?.scrollIntoView({ block: 'center', inline: 'nearest' });
}

function followHref(root: HTMLElement | null, href: string, onFollow?: (target: string, heading?: string) => void): void {
  if (!href) return;
  if (href.startsWith('#')) {
    scrollToHash(root, href.slice(1));
    return;
  }
  if (isExternalHref(href)) {
    void window.mmg.shell.openExternalUrl(href);
    return;
  }
  const hash = href.indexOf('#');
  const path = (hash >= 0 ? href.slice(0, hash) : href).trim();
  const heading = hash >= 0 ? href.slice(hash + 1) : undefined;
  if (!path && heading) scrollToHash(root, heading);
  else if (path) onFollow?.(path, heading);
}

function followElement(element: Element, root: HTMLElement | null, onFollow?: (target: string, heading?: string) => void): void {
  const token = element.closest('.wiki-token');
  if (token instanceof HTMLElement) {
    const link = parseWikiLinks(token.dataset.wikiRaw ?? '')[0];
    if (!link) return;
    if (!link.target && link.heading) scrollToHash(root, link.heading);
    else if (link.target.startsWith('#')) scrollToHash(root, link.target.slice(1));
    else onFollow?.(link.target, link.heading);
    return;
  }
  const anchor = element.closest('a[href]');
  if (anchor instanceof HTMLAnchorElement) followHref(root, anchor.getAttribute('href') ?? '', onFollow);
}

/** Closes the link popup on any outside press, and follows a link on Ctrl-click or Cmd-click. */
function LinkPointer(): null {
  const [dialog, editor] = useCellValues(linkDialogState$, activeEditor$);
  const publish = usePublisher(linkDialogState$);
  const onFollow = useContext(WikiFollowContext);
  const dialogRef = useRef(dialog);
  const editorRef = useRef(editor);
  const followRef = useRef(onFollow);
  dialogRef.current = dialog;
  editorRef.current = editor;
  followRef.current = onFollow;
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('.mdxeditor-popup-container')) return;
      const following = (event.ctrlKey || event.metaKey) && !event.altKey && Boolean(target.closest('a[href], .wiki-token'));
      const open = (dialogRef.current?.type ?? 'inactive') !== 'inactive';
      if (!following && !open) return;
      if (open) {
        publish({ type: 'inactive' });
        const current = editorRef.current;
        if (current) moveCaretAfterLink(current);
      }
      if (!following) {
        if (target.closest('a, .wiki-token')) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      followElement(target, editorRef.current?.getRootElement() ?? null, followRef.current);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [publish]);
  return null;
}

const linkPointerPlugin = realmPlugin({
  init(realm) {
    realm.pubIn({
      [addComposerChild$]: LinkPointer,
    });
  },
});

const CODE_LANGUAGES: Record<string, string> = {
  txt: 'Plain text',
  md: 'Markdown',
  js: 'JavaScript',
  ts: 'TypeScript',
  jsx: 'JSX',
  tsx: 'TSX',
  json: 'JSON',
  html: 'HTML',
  css: 'CSS',
  py: 'Python',
  sh: 'Shell',
  yml: 'YAML',
  sql: 'SQL',
};

function MarkdownToolbar({ slot }: { slot: HTMLElement }) {
  return createPortal(
    <div className="doc-viewer-format" role="group" aria-label="Formatting">
      <ConditionalContents
        options={[
          {
            when: (editor) => editor?.editorType === 'codeblock',
            contents: () => <ChangeCodeMirrorLanguage />,
          },
          {
            fallback: () => (
              <>
                <UndoRedo />
                <Separator />
                <BlockTypeSelect />
                <Separator />
                <BoldItalicUnderlineToggles options={['Bold', 'Italic']} />
                <StrikeThroughSupSubToggles options={['Strikethrough']} />
                <CodeToggle />
                <Separator />
                <ListsToggle />
                <Separator />
                <CreateLink />
                <InsertImage />
                <InsertTable />
                <InsertThematicBreak />
                <InsertCodeBlock />
              </>
            ),
          },
        ]}
      />
    </div>,
    slot,
  );
}

/** YAML stays in the source view. The visual editor edits the page body and writes the header back unchanged. */
function splitMatter(markdown: string): { matter: string; body: string } {
  const match = markdown.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  if (!match || match.index !== 0) return { matter: '', body: markdown };
  const matter = match[0].endsWith('\n') ? match[0] : `${match[0]}\n`;
  return { matter, body: markdown.slice(match[0].length) };
}

function cleanExport(markdown: string): string {
  return markdown
    .replace(/^(?:&#x20;\s*)+/, '')
    .replace(/\\\[\\\[/g, '[[')
    .replace(/\\\]\\\]/g, ']]');
}

function editorScroller(host: HTMLElement | null): HTMLElement | null {
  if (!host) return null;
  const marked = host.querySelector('.mdxeditor-root-contenteditable');
  return marked instanceof HTMLElement ? marked : host;
}

function caretFingerprint(root: HTMLElement): { before: string; after: string } | null {
  const selection = root.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;
  const beforeRange = range.cloneRange();
  beforeRange.selectNodeContents(root);
  beforeRange.setEnd(range.startContainer, range.startOffset);
  const before = beforeRange.toString().slice(-40);
  const afterRange = range.cloneRange();
  afterRange.selectNodeContents(root);
  afterRange.setStart(range.startContainer, range.startOffset);
  const after = afterRange.toString().slice(0, 40);
  if (!before && !after) return null;
  return { before, after };
}

function restoreTextCaret(root: HTMLElement, anchor: { before: string; after: string }) {
  const text = root.textContent ?? '';
  const needle = anchor.before + anchor.after;
  let at = needle ? text.indexOf(needle) : -1;
  if (at < 0 && anchor.before) at = text.lastIndexOf(anchor.before);
  if (at < 0) return;
  const offset = at + anchor.before.length;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let node = walker.nextNode();
  while (node) {
    const value = node.nodeValue ?? '';
    if (seen + value.length >= offset) {
      const range = root.ownerDocument.createRange();
      range.setStart(node, Math.max(0, Math.min(value.length, offset - seen)));
      range.collapse(true);
      const selection = root.ownerDocument.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    seen += value.length;
    node = walker.nextNode();
  }
}

function joinMatter(matter: string, body: string): string {
  if (!matter) return body;
  const header = matter.endsWith('\n') ? matter : `${matter}\n`;
  return `${header}\n${body.replace(/^\n+/, '')}`;
}

function useWysiwygPlugins(toolbarSlot: HTMLElement, obsidian: boolean) {
  return useMemo(() => [
    headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4, 5, 6] }),
    listsPlugin(),
    quotePlugin(),
    thematicBreakPlugin(),
    markdownShortcutPlugin(),
    linkPlugin(),
    linkDialogPlugin(),
    linkPointerPlugin(),
    imagePlugin(),
    tablePlugin(),
    codeBlockPlugin({ defaultCodeBlockLanguage: 'txt' }),
    codeMirrorPlugin({ codeBlockLanguages: CODE_LANGUAGES, autoLoadLanguageSupport: false }),
    toolbarPlugin({ toolbarContents: () => <MarkdownToolbar slot={toolbarSlot} /> }),
    ...(obsidian ? [obsidianMarkdownPlugin()] : []),
  ], [toolbarSlot, obsidian]);
}

/**
 * Visual editor for a Markdown document. The toolbar writes headings, emphasis,
 * links, images, lists, tables, and code back into the same Markdown text.
 */
export function WysiwygMarkdownEditor({ value, onChange, onFlush, toolbarSlot, obsidian, sourcePath, onCreateWikiPage, onReplaceWikiLink, onAskCurator, reveal, onFollowWiki, scrollHeading, findOpen }: Props) {
  return (
    <WysiwygBoundary>
      <WysiwygSurface
        value={value}
        onChange={onChange}
        onFlush={onFlush}
        toolbarSlot={toolbarSlot}
        obsidian={obsidian}
        sourcePath={sourcePath}
        onCreateWikiPage={onCreateWikiPage}
        onReplaceWikiLink={onReplaceWikiLink}
        onAskCurator={onAskCurator}
        reveal={reveal}
        onFollowWiki={onFollowWiki}
        scrollHeading={scrollHeading}
        findOpen={findOpen}
      />
    </WysiwygBoundary>
  );
}

function WysiwygSurface({ value, onChange, onFlush, toolbarSlot, obsidian, sourcePath, onCreateWikiPage, onReplaceWikiLink, onAskCurator, reveal, onFollowWiki, scrollHeading, findOpen }: Props) {
  const editorRef = useRef<MDXEditorMethods>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const onFlushRef = useRef(onFlush);
  const valueRef = useRef(value);
  const emittedRef = useRef(value);
  const applyingRef = useRef(false);
  onChangeRef.current = onChange;
  onFlushRef.current = onFlush;
  valueRef.current = value;
  const initialBody = useRef(splitMatter(value).body);
  const plugins = useWysiwygPlugins(toolbarSlot, obsidian != null);
  const [linkMenu, setLinkMenu] = useState<{ raw: string; top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    publishWikiCatalog(obsidian ?? { pages: [] });
  }, [obsidian]);

  useLayoutEffect(() => {
    if (!reveal) return;
    const host = hostRef.current;
    if (!host) return;
    const run = () => revealInPreview(host, valueRef.current, reveal.from, reveal.to ?? reveal.from, reveal.keepFocus === true);
    run();
    const frame = window.requestAnimationFrame(run);
    return () => window.cancelAnimationFrame(frame);
  }, [reveal]);

  useEffect(() => {
    if (!scrollHeading) return;
    scrollToHash(hostRef.current, scrollHeading);
  }, [scrollHeading]);

  useEffect(() => {
    if (findOpen) return;
    paintFindHighlight(null);
  }, [findOpen]);

  useLayoutEffect(() => {
    if (value === emittedRef.current) return;
    const editor = editorRef.current;
    if (!editor) return;
    const nextBody = splitMatter(value).body;
    const previousBody = splitMatter(emittedRef.current).body;
    emittedRef.current = value;
    if (nextBody === previousBody) return;
    const host = hostRef.current;
    const before = editorScroller(host);
    const top = before?.scrollTop ?? 0;
    const left = before?.scrollLeft ?? 0;
    const anchor = before ? caretFingerprint(before) : null;
    applyingRef.current = true;
    editor.setMarkdown(nextBody);
    applyingRef.current = false;
    const after = editorScroller(host);
    if (!after) return;
    if (anchor) restoreTextCaret(after, anchor);
    after.scrollTop = top;
    after.scrollLeft = left;
    const frame = window.requestAnimationFrame(() => {
      const scroller = editorScroller(host);
      if (!scroller) return;
      scroller.scrollTop = top;
      scroller.scrollLeft = left;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [value]);

  return (
    <WikiCatalogContext.Provider value={obsidian ?? { pages: [] }}>
    <WikiFollowContext.Provider value={onFollowWiki}>
    <WikiLinkCommandContext.Provider value={{ sourcePath: sourcePath ?? '', createPage: onCreateWikiPage, replaceLink: onReplaceWikiLink, askCurator: onAskCurator }}>
    <div
      ref={hostRef}
      className="mmg-wysiwyg"
      role="region"
      aria-label="Visual markdown editor"
      onKeyDownCapture={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          onFlushRef.current();
        }
      }}
      onContextMenu={(event) => {
        const element = event.target instanceof Element ? event.target.closest('.wiki-token') : null;
        if (!(element instanceof HTMLElement)) return;
        const raw = element.dataset.wikiRaw ?? element.textContent ?? '';
        const link = parseWikiLinks(raw)[0];
        if (!link) return;
        const inspection = inspectWikiLink(link.target, obsidian?.pages ?? []);
        if (inspection.status === 'exact') return;
        event.preventDefault();
        setLinkMenu({ raw, top: event.clientY + 6, left: event.clientX });
      }}
    >
      {linkMenu ? <WikiLinkMenu raw={linkMenu.raw} point={{ top: linkMenu.top, left: linkMenu.left }} onClose={() => setLinkMenu(null)} /> : null}
      <MDXEditor
        ref={editorRef}
        className="dark-theme mdxeditor-full-height"
        markdown={initialBody.current}
        plugins={plugins}
        contentEditableClassName="markdown"
        placeholder="Start writing…"
        trim={false}
        autoFocus
        spellCheck
        toMarkdownOptions={{ bullet: '-', emphasis: '*', strong: '*', rule: '-' }}
        onChange={(markdown, initialMarkdownNormalize) => {
          if (initialMarkdownNormalize || applyingRef.current) return;
          const next = joinMatter(splitMatter(valueRef.current).matter, cleanExport(markdown));
          if (next === emittedRef.current) return;
          emittedRef.current = next;
          onChangeRef.current(next);
        }}
        onError={() => {
          /* The source view remains available when a construct cannot be imported. */
        }}
      />
    </div>
    </WikiLinkCommandContext.Provider>
    </WikiFollowContext.Provider>
    </WikiCatalogContext.Provider>
  );
}

function revealInPreview(root: HTMLElement, text: string, from: number, to: number, keepFocus = false) {
  const hit = findPreviewHit(root, text, from, to);
  if (!hit) return;
  centerInEditor(hit.node, hit.offset);
  placeCaret(hit.node, hit.offset, hit.end, keepFocus);
}

function findTextOccurrence(root: HTMLElement, needle: string, occurrence: number): { node: Node; offset: number; end: number } | null {
  if (!needle) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let current = walker.nextNode();
  while (current) {
    const value = current.nodeValue ?? '';
    let at = value.indexOf(needle);
    while (at >= 0) {
      if (seen === occurrence) return { node: current, offset: at, end: at + needle.length };
      seen += 1;
      at = value.indexOf(needle, at + needle.length);
    }
    current = walker.nextNode();
  }
  return null;
}

function findPreviewHit(root: HTMLElement, text: string, from: number, to: number): { node: Node; offset: number; end: number } | null {
  const header = splitMatter(text).matter.length;
  if (from < header && to <= header) {
    const top = root.querySelector('.markdown');
    return top instanceof HTMLElement ? { node: top, offset: 0, end: 0 } : null;
  }
  const slice = to > from ? text.slice(Math.max(from, header), to) : '';
  if (slice && !slice.includes('\n')) {
    const body = text.slice(header);
    const fromBody = Math.max(0, from - header);
    const exact = findTextOccurrence(root, slice, occurrenceBefore(body, slice, fromBody));
    if (exact) return exact;
    const visible = slice
      .replace(/!?\[\[([^\]|]+)\\?\|([^\]]+)\]\]/g, '$2')
      .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`~]/g, '');
    if (visible && visible !== slice) {
      const shown = findTextOccurrence(root, visible, occurrenceBefore(body, visible, fromBody));
      if (shown) return shown;
    }
  }
  const tokens = [...root.querySelectorAll('.wiki-token')];
  const raw = linkRawAt(text, from, to);
  if (raw.startsWith('[[') || raw.startsWith('![[')) {
    const matches = tokens.filter((element) => element instanceof HTMLElement && element.dataset.wikiRaw === raw);
    const token = matches[occurrenceBefore(text, raw, from)] ?? matches[0];
    if (token) return { node: token, offset: 0, end: token.textContent?.length ?? 0 };
  }
  const missing = tokens.filter((element) => element.classList.contains('is-missing'));
  const only = missing.length === 1 ? missing[0] : undefined;
  if (only) return { node: only, offset: 0, end: only.textContent?.length ?? 0 };
  const lineStart = text.lastIndexOf('\n', Math.max(0, from - 1)) + 1;
  const lineEnd = text.indexOf('\n', from);
  const line = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd);
  const needle = line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/^(\s*[-*+]|\s*\d+\.)\s+/, '')
    .replace(/`+/g, '')
    .replace(/!?\[\[|\]\]/g, '')
    .trim()
    .slice(0, 60);
  if (!needle) {
    const block = root.querySelector('pre');
    return block ? { node: block, offset: 0, end: 0 } : null;
  }
  const prior = occurrenceBefore(text.slice(header), needle, from - header);
  const found = findTextOccurrence(root, needle, prior);
  if (found) return found;
  const block = root.querySelector('pre, .markdown');
  return block ? { node: block, offset: 0, end: 0 } : null;
}

function linkRawAt(text: string, from: number, to: number): string {
  const exact = to > from ? text.slice(from, to) : '';
  if (exact.startsWith('[[') || exact.startsWith('![[')) return exact;
  const start = Math.max(text.lastIndexOf('![[', from), text.lastIndexOf('[[', from));
  if (start < 0 || from - start > 2) return exact;
  const end = text.indexOf(']]', start);
  if (end < 0 || text.slice(start, end).includes('\n')) return exact;
  return text.slice(start, end + 2);
}

function occurrenceBefore(text: string, raw: string, from: number): number {
  if (!raw) return 0;
  let count = 0;
  let index = 0;
  while (index < from) {
    const found = text.indexOf(raw, index);
    if (found < 0 || found >= from) break;
    count += 1;
    index = found + Math.max(raw.length, 1);
  }
  return count;
}

function centerInEditor(node: Node, offset: number) {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  if (!element) return;
  const scroller = element.closest('.mdxeditor-root-contenteditable');
  const range = node.ownerDocument?.createRange();
  if (!(scroller instanceof HTMLElement) || !range) {
    element.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  if (node instanceof Text) {
    range.setStart(node, Math.max(0, Math.min(offset, node.length)));
    range.collapse(true);
  } else {
    range.selectNode(element);
  }
  // Drop padding added by an earlier reveal, then measure the real shortfall.
  scroller.style.paddingBottom = '0px';
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    element.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  const box = scroller.getBoundingClientRect();
  const delta = rect.top + rect.height / 2 - (box.top + box.height / 2);
  const room = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
  if (delta > room + 0.5) scroller.style.paddingBottom = `${Math.ceil(delta - room)}px`;
  const next = range.getBoundingClientRect();
  const nextBox = scroller.getBoundingClientRect();
  scroller.scrollTop += next.top + next.height / 2 - (nextBox.top + nextBox.height / 2);
}

function paintFindHighlight(range: Range | null): void {
  const highlights = (CSS as unknown as { highlights?: { set(name: string, value: unknown): void; delete(name: string): void } }).highlights;
  const HighlightCtor = (globalThis as { Highlight?: new (range: Range) => unknown }).Highlight;
  if (!highlights || !HighlightCtor) return;
  if (!range) {
    highlights.delete('md-find');
    return;
  }
  highlights.set('md-find', new HighlightCtor(range));
}

function placeCaret(dom: Node, offset: number, end = offset, keepFocus = false) {
  const editor = getNearestEditorFromDOMNode(dom);
  const previous = keepFocus && document.activeElement instanceof HTMLElement ? document.activeElement : null;
  editor?.getRootElement()?.focus({ preventScroll: true });
  if (editor) {
    editor.update(() => {
      const target = dom instanceof HTMLElement ? dom : dom.parentElement ?? dom;
      const node = $getNearestNodeFromDOMNode(target);
      if (!node) return;
      if ($isTextNode(node)) {
        const size = node.getTextContentSize();
        const at = Math.max(0, Math.min(offset, size));
        const until = Math.max(at, Math.min(end, size));
        node.select(at, until);
        return;
      }
      node.selectStart();
    }, { discrete: true });
  }
  if (keepFocus) {
    const selected = window.getSelection();
    const range = selected && selected.rangeCount > 0 ? selected.getRangeAt(0).cloneRange() : null;
    paintFindHighlight(range);
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  } else {
    paintFindHighlight(null);
  }
  // Lexical scrolls the new caret after this update. Put the spot back in the center.
  window.requestAnimationFrame(() => {
    centerInEditor(dom, offset);
    window.requestAnimationFrame(() => centerInEditor(dom, offset));
  });
}

class WysiwygBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="empty mmg-wysiwyg-fallback">
          This page could not be opened in the visual editor. Switch to Markdown to edit the source.
        </div>
      );
    }
    return this.props.children;
  }
}
