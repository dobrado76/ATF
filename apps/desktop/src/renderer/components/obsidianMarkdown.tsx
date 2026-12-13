import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { createContext, useContext, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  $applyNodeReplacement,
  $createTextNode,
  $getSelection,
  $isRangeSelection,
  $nodesOfType,
  TextNode,
  type EditorConfig,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedTextNode,
  type Spread,
} from 'lexical';
import {
  addExportVisitor$,
  addLexicalNode$,
  addTableCellEditorChild$,
  createRootEditorSubscription$,
  realmPlugin,
} from '@mdxeditor/editor';
import { inspectWikiLink, obsidianSpans, parseWikiLinks, renderWikiLink, wikiResolutions, type ObsidianSpanKind, type WikiLinkInspection, type WikiResolution } from '@mmg/domain/wiki/preview';
import { describeWikiResolution, linkProblem, type WikiCatalog } from './obsidianSyntax';

const EMPTY_CATALOG: WikiCatalog = { pages: [] };

export const WikiCatalogContext = createContext<WikiCatalog>(EMPTY_CATALOG);

export type WikiLinkCommands = {
  sourcePath: string;
  createPage?: (relativePath: string) => void;
  replaceLink?: (fromRaw: string, toRaw: string) => void;
  askCurator?: (request: { path: string; link: string }) => void;
};

export const WikiLinkCommandContext = createContext<WikiLinkCommands>({ sourcePath: '' });

type SerializedWikiTokenNode = Spread<{ kind: ObsidianSpanKind; raw: string }, SerializedTextNode>;

const TOKEN_CLASSES = ['wiki-token', 'is-wikilink', 'is-embed', 'is-tag', 'is-highlight', 'is-comment', 'is-callout', 'is-block-id', 'is-resolved', 'is-missing', 'is-ambiguous'];

let activeCatalog: WikiCatalog = EMPTY_CATALOG;
const liveEditors = new Set<LexicalEditor>();

/** The visual editor reads this when painting a link, including after the vault changes. */
export function publishWikiCatalog(catalog: WikiCatalog): void {
  activeCatalog = catalog;
  for (const editor of liveEditors) {
    editor.update(() => {
      for (const node of $nodesOfType(WikiTokenNode)) node.touch();
    });
  }
}

/** What Preview shows for a wiki link: the text after the `|`, or the target when there is none. */
function linkLabel(raw: string): string {
  const link = parseWikiLinks(raw)[0];
  if (!link) return raw;
  return link.alias ?? raw.replace(/^!?\[\[/, '').replace(/\]\]$/, '');
}

function paintToken(dom: HTMLElement, raw: string, kind: ObsidianSpanKind): void {
  for (const name of TOKEN_CLASSES) dom.classList.remove(name);
  dom.classList.add('wiki-token', `is-${kind}`);
  dom.dataset.wikiRaw = raw;
  if (kind !== 'wikilink' && kind !== 'embed') {
    dom.removeAttribute('title');
    return;
  }
  const link = parseWikiLinks(raw)[0];
  const inspection: WikiLinkInspection = link ? inspectWikiLink(link.target, activeCatalog.pages) : { status: 'missing' };
  const exact = inspection.status === 'exact';
  dom.classList.add(exact ? 'is-resolved' : 'is-missing');
  if (kind === 'wikilink' || kind === 'embed') {
    dom.spellcheck = false;
    dom.setAttribute('spellcheck', 'false');
  }
  dom.title = exact
    ? `${raw}\n${inspection.relativePath}`
    : `${raw}\nThis link ${linkProblem(inspection)} Right-click for ways to resolve it.`;
}

export function WikiLinkMenu({
  raw,
  point,
  onClose,
}: {
  raw: string;
  point: { top: number; left: number };
  onClose(): void;
}) {
  const catalog = useContext(WikiCatalogContext);
  const commands = useContext(WikiLinkCommandContext);
  const link = parseWikiLinks(raw)[0];
  const inspection: WikiLinkInspection = link ? inspectWikiLink(link.target, catalog.pages) : { status: 'missing' };
  if (!link || inspection.status === 'exact') return null;
  return (
    <LinkResolution
      raw={raw}
      inspection={inspection}
      sourcePath={commands.sourcePath}
      pages={catalog.pages}
      point={point}
      onClose={onClose}
      onPick={(item) => {
        if (item.kind === 'use') commands.replaceLink?.(raw, item.replacement);
        else if (item.kind === 'unlink') commands.replaceLink?.(raw, item.text);
        else if (item.kind === 'create') commands.createPage?.(item.relativePath);
        else commands.askCurator?.({ path: item.relativePath, link: raw });
        onClose();
      }}
    />
  );
}

function LinkResolution({
  raw,
  inspection,
  sourcePath,
  pages,
  point,
  onClose,
  onPick,
}: {
  raw: string;
  inspection: Exclude<WikiLinkInspection, { status: 'exact' }>;
  sourcePath: string;
  pages: WikiCatalog['pages'];
  point: { top: number; left: number };
  onClose(): void;
  onPick(item: WikiResolution): void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const link = parseWikiLinks(raw)[0];
  const target = link?.target ?? raw;
  const resolutions = wikiResolutions(raw, sourcePath, pages);
  const heading = inspection.status === 'missing' ? 'This page is not in the vault.' : 'No file at this path.';

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      const targetNode = event.target;
      if (!(targetNode instanceof Node)) return;
      if (panelRef.current?.contains(targetNode)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={panelRef}
      className="wiki-link-resolutions"
      role="dialog"
      aria-label="Resolve wiki link"
      style={{ top: point.top, left: Math.max(8, Math.min(point.left, window.innerWidth - 340)) }}
    >
      <p className="wiki-link-resolutions-title">{heading}</p>
      <p className="wiki-link-resolutions-target">Link: {target}</p>
      <ul className="wiki-link-resolutions-list">
        {resolutions.map((item) => {
          const action = describeWikiResolution(item);
          return (
            <li key={action.id}>
              <button type="button" className="wiki-link-resolution" title={action.title} onClick={() => onPick(item)}>
                <span>{action.label}</span>
                <span>{action.title}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn wiki-link-close" onClick={onClose}>Close</button>
    </div>,
    document.body,
  );
}

/**
 * Obsidian syntax in the visual editor. A wiki link holds its display text, so the caret moves through
 * what the reader sees, and keeps the full link in `__raw` for the saved Markdown.
 */
class WikiTokenNode extends TextNode {
  __kind: ObsidianSpanKind;
  __raw: string;
  __tick: number;

  static getType(): string {
    return 'wiki-token';
  }

  static clone(node: WikiTokenNode): WikiTokenNode {
    const next = new WikiTokenNode(node.__text, node.__kind, node.__raw, node.__key);
    next.__tick = node.__tick;
    return next;
  }

  static importJSON(serialized: SerializedWikiTokenNode): WikiTokenNode {
    const node = $applyNodeReplacement(new WikiTokenNode(serialized.text, serialized.kind, serialized.raw));
    node.setFormat(serialized.format);
    node.setDetail(serialized.detail);
    node.setMode(serialized.mode);
    node.setStyle(serialized.style);
    return node;
  }

  constructor(text: string, kind: ObsidianSpanKind, raw = '', key?: NodeKey) {
    super(text, key);
    this.__kind = kind;
    this.__raw = raw;
    this.__tick = 0;
  }

  exportJSON(): SerializedWikiTokenNode {
    return { ...super.exportJSON(), type: 'wiki-token', kind: this.__kind, raw: this.__raw };
  }

  isLabelledLink(): boolean {
    return this.__kind === 'wikilink' && this.__raw !== '';
  }

  createDOM(config: EditorConfig): HTMLElement {
    const dom = super.createDOM(config);
    paintToken(dom, this.getRaw(), this.__kind);
    return dom;
  }

  updateDOM(prev: this, dom: HTMLElement, config: EditorConfig): boolean {
    const replaced = super.updateDOM(prev, dom, config);
    if (!replaced) paintToken(dom, this.getRaw(), this.__kind);
    return replaced;
  }

  canInsertTextBefore(): boolean {
    return !this.isLabelledLink();
  }

  canInsertTextAfter(): boolean {
    return !this.isLabelledLink();
  }

  /** The Markdown for this node. Editing the display text rewrites the part after the `|`. */
  getRaw(): string {
    const self = this.getLatest();
    if (!self.isLabelledLink()) return self.__text;
    const link = parseWikiLinks(self.__raw)[0];
    if (!link || self.__text === linkLabel(self.__raw)) return self.__raw;
    return renderWikiLink(link.target, { ...link, alias: self.__text });
  }

  touch(): void {
    const writable = this.getWritable();
    writable.__tick += 1;
  }
}

function $createWikiTokenNode(raw: string, kind: ObsidianSpanKind): WikiTokenNode {
  if (kind === 'wikilink') return $applyNodeReplacement(new WikiTokenNode(linkLabel(raw), kind, raw));
  return $applyNodeReplacement(new WikiTokenNode(raw, kind));
}

function $isWikiTokenNode(node: LexicalNode | null | undefined): node is WikiTokenNode {
  return node instanceof WikiTokenNode;
}

function singleToken(text: string): { kind: ObsidianSpanKind } | null {
  const spans = obsidianSpans(text);
  const span = spans[0];
  if (!span || spans.length !== 1 || span.start !== 0 || span.end !== text.length) return null;
  return { kind: span.kind };
}

function replaceObsidianTokens(editor: LexicalEditor, node: TextNode): void {
  if (node.hasFormat('code') || node.getMode() !== 'normal') return;
  if (editor.isComposing()) return;
  if ($isWikiTokenNode(node)) {
    const text = node.getTextContent();
    if (!text) {
      node.remove();
      return;
    }
    if (node.isLabelledLink()) return;
    const token = singleToken(text);
    if (token) {
      if (node.__kind !== token.kind) node.getWritable().__kind = token.kind;
      return;
    }
    const plain = $createTextNode(text);
    plain.setFormat(node.getFormat());
    node.replace(plain);
    return;
  }
  let parent = node.getParent();
  while (parent) {
    const type = parent.getType();
    if (type === 'code' || type === 'codeblock') return;
    parent = parent.getParent();
  }
  const text = node.getTextContent();
  const span = obsidianSpans(text)[0];
  if (!span || span.end <= span.start) return;
  let target = node;
  if (span.start > 0) {
    const pieces = node.splitText(span.start);
    const next = pieces[1];
    if (!next) return;
    target = next;
  }
  const length = span.end - span.start;
  if (target.getTextContentSize() > length) {
    const pieces = target.splitText(length);
    const head = pieces[0];
    if (!head) return;
    target = head;
  }
  const raw = target.getTextContent();
  if (raw !== text.slice(span.start, span.end)) return;
  const selection = $getSelection();
  const hadCaret = $isRangeSelection(selection) && selection.anchor.key === target.getKey();
  const token = target.replace($createWikiTokenNode(raw, span.kind));
  if (hadCaret) token.selectEnd();
}

const WikiTokenExportVisitor = {
  // Runs ahead of the built-in text visitor, which also accepts TextNode subclasses and would write only the label.
  // The raw still contains `|`. A table cell encodes that as `\|` on the way back to Markdown, so the column does not split.
  priority: 100,
  testLexicalNode: $isWikiTokenNode,
  visitLexicalNode({ lexicalNode, mdastParent, actions }: {
    lexicalNode: WikiTokenNode;
    mdastParent: unknown;
    actions: { appendToParent: (parent: unknown, node: { type: 'text'; value: string }) => void };
  }) {
    actions.appendToParent(mdastParent, { type: 'text', value: lexicalNode.getRaw() });
  },
};

/** Table cells are their own editors, so the root transform never sees the text inside them. */
function TableCellWikiTokens(): null {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    liveEditors.add(editor);
    const unregister = editor.registerNodeTransform(TextNode, (node) => replaceObsidianTokens(editor, node));
    return () => {
      unregister();
      liveEditors.delete(editor);
    };
  }, [editor]);
  return null;
}

/** Colors Obsidian syntax in the visual editor. Pass it only for Wiki pages. */
export const obsidianMarkdownPlugin = realmPlugin({
  init(realm) {
    realm.pubIn({
      [addLexicalNode$]: WikiTokenNode,
      [addExportVisitor$]: WikiTokenExportVisitor,
      [addTableCellEditorChild$]: TableCellWikiTokens,
      [createRootEditorSubscription$]: (editor: LexicalEditor) => {
        liveEditors.add(editor);
        const unregister = editor.registerNodeTransform(TextNode, (node) => replaceObsidianTokens(editor, node));
        return () => {
          unregister();
          liveEditors.delete(editor);
        };
      },
    });
  },
});
