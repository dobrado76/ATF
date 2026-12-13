import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { indexLinks, resolveIndexed, type LinkIndex } from '@mmg/domain/wiki/preview';
import { isPhoneLocation, isPhoneSurfaceDocument } from '../phone/phoneLocation';
import { headingSlug, isExternalHref } from './editorLinks';
import type { WikiCatalog } from './obsidianSyntax';
import {
  isSeparatorRow,
  markdownBody,
  prosePieces,
  splitReadableBlocks,
  splitTableRow,
  tokenizeInline,
  type InlineToken,
  type ProsePiece,
} from './progressiveMarkdown';

type Props = {
  markdown: string;
  catalog?: WikiCatalog;
  onFollowWiki?: (target: string, heading?: string) => void;
  scrollHeading?: string | null;
  /** Source offsets for the find bar. The reader scrolls the match into view. */
  reveal?: { from: number; to?: number; token: number } | null;
};

function scrollToId(root: HTMLElement | null, id: string): void {
  if (!root || !id) return;
  const marker = id.indexOf('\u0000');
  const cleaned = (marker >= 0 ? id.slice(marker + 1) : id).replace(/^#/, '');
  const byId = root.querySelector(`[id="${CSS.escape(cleaned)}"]`);
  if (byId) {
    byId.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  const wanted = cleaned.toLowerCase();
  for (const heading of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const text = heading.textContent ?? '';
    if (headingSlug(text) === wanted || text.trim().toLowerCase() === wanted) {
      heading.scrollIntoView({ block: 'center', inline: 'nearest' });
      return;
    }
  }
}

function Inline({ tokens, indexed, assets }: { tokens: InlineToken[]; indexed: LinkIndex; assets: readonly string[] }) {
  return (
    <>
      {tokens.map((token, index) => {
        if (token.kind === 'text') return <span key={index}>{token.text}</span>;
        if (token.kind === 'bold') return <strong key={index}>{token.text}</strong>;
        if (token.kind === 'code') return <code key={index}>{token.text}</code>;
        if (token.kind === 'anchor') return <span key={index} id={token.id} />;
        if (token.kind === 'span') return <span key={index} title={token.title}>{token.text}</span>;
        if (token.kind === 'link') {
          const external = isExternalHref(token.href);
          return (
            <a
              key={index}
              href={token.href}
              data-href={token.href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              className={external ? 'mmg-external-link' : undefined}
            >
              <span>{token.label}</span>
              {external ? <ExternalLink size={12} aria-hidden="true" className="mmg-external-link-icon" /> : null}
            </a>
          );
        }
        const resolved = resolveIndexed(token.target, indexed, assets).status === 'resolved';
        return (
          <span
            key={index}
            className={`wiki-token is-wikilink ${resolved ? 'is-resolved' : 'is-missing'}`}
            data-wiki-target={token.target}
            data-wiki-heading={token.heading ?? ''}
            title={resolved ? 'Ctrl-click to open' : 'This page is not in the vault'}
          >
            {token.alias || token.target}
          </span>
        );
      })}
    </>
  );
}

function Piece({ piece, indexed, assets }: { piece: ProsePiece; indexed: LinkIndex; assets: readonly string[] }) {
  if (piece.kind === 'anchor') return <span id={piece.id} />;
  if (piece.kind === 'heading') {
    const text = piece.text;
    const id = headingSlug(text);
    const content = <Inline tokens={tokenizeInline(text)} indexed={indexed} assets={assets} />;
    if (piece.level === 1) return <h1 id={id}>{content}</h1>;
    if (piece.level === 2) return <h2 id={id}>{content}</h2>;
    if (piece.level === 3) return <h3 id={id}>{content}</h3>;
    if (piece.level === 4) return <h4 id={id}>{content}</h4>;
    if (piece.level === 5) return <h5 id={id}>{content}</h5>;
    return <h6 id={id}>{content}</h6>;
  }
  if (piece.kind === 'list') {
    return (
      <ul>
        {piece.items.map((item, index) => (
          <li key={index}><Inline tokens={tokenizeInline(item)} indexed={indexed} assets={assets} /></li>
        ))}
      </ul>
    );
  }
  return <p><Inline tokens={tokenizeInline(piece.text)} indexed={indexed} assets={assets} /></p>;
}

const TableBlock = memo(function TableBlock({ text, indexed, assets }: { text: string; indexed: LinkIndex; assets: readonly string[] }) {
  const rows = text.split('\n').filter((line) => line.trim()).map(splitTableRow);
  const header = rows[0] ?? [];
  const body = rows.slice(1).filter((row) => !isSeparatorRow(row));
  const cells = (row: string[]) => row.map((cell, index) => (
    <td key={index}><Inline tokens={tokenizeInline(cell)} indexed={indexed} assets={assets} /></td>
  ));
  return (
    <table>
      <thead>
        <tr>{header.map((cell, index) => <th key={index}><Inline tokens={tokenizeInline(cell)} indexed={indexed} assets={assets} /></th>)}</tr>
      </thead>
      <tbody>
        {body.map((row, index) => <tr key={index}>{cells(row)}</tr>)}
      </tbody>
    </table>
  );
});

const ProseBlock = memo(function ProseBlock({ text, indexed, assets }: { text: string; indexed: LinkIndex; assets: readonly string[] }) {
  return (
    <>
      {prosePieces(text).map((piece, pieceIndex) => (
        <Piece key={pieceIndex} piece={piece} indexed={indexed} assets={assets} />
      ))}
    </>
  );
});

const NO_ASSETS: readonly string[] = [];

/**
 * Reader for a large markdown page. The writing paints immediately.
 * Each table follows on a later turn, and earlier tables are left as they are,
 * so a click on the rest of the window is not waiting behind the page.
 * The visual editor stays out of this path: one cell per nested editor is what locked the UI.
 */
export function ProgressiveMarkdownView({ markdown, catalog, onFollowWiki, scrollHeading, reveal }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const body = useMemo(() => markdownBody(markdown), [markdown]);
  const blocks = useMemo(() => splitReadableBlocks(body), [body]);
  const tableCount = useMemo(() => blocks.reduce((count, block) => count + (block.kind === 'table' ? 1 : 0), 0), [blocks]);
  const indexed = useMemo(() => indexLinks(catalog?.pages ?? []), [catalog]);
  const assets = catalog?.assets ?? NO_ASSETS;
  const [readyTables, setReadyTables] = useState(0);
  const markdownRef = useRef(markdown);
  const scrollHold = useRef<{ top: number; left: number } | null>(null);
  if (markdownRef.current !== markdown) {
    const host = hostRef.current;
    if (host) scrollHold.current = { top: host.scrollTop, left: host.scrollLeft };
    markdownRef.current = markdown;
  }

  useLayoutEffect(() => {
    const hold = scrollHold.current;
    const host = hostRef.current;
    if (!hold || !host) return;
    host.scrollTop = hold.top;
    host.scrollLeft = hold.left;
    scrollHold.current = null;
  });

  useEffect(() => {
    setReadyTables((current) => (current > tableCount ? tableCount : current));
  }, [tableCount]);

  useEffect(() => {
    if (readyTables >= tableCount) return;
    // A timeout, not an animation frame: input is dispatched between turns.
    const timer = window.setTimeout(() => {
      setReadyTables((current) => Math.min(tableCount, current + 1));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [readyTables, tableCount]);

  useEffect(() => {
    if (!scrollHeading) return;
    scrollToId(hostRef.current, scrollHeading);
  }, [scrollHeading, readyTables]);

  useEffect(() => {
    if (!reveal || !hostRef.current) return;
    const from = Math.max(0, reveal.from);
    const to = Math.max(from, reveal.to ?? from);
    const needle = markdown.slice(from, to).replace(/\s+/g, ' ').trim();
    if (needle.length < 2) return;
    const sample = needle.slice(0, 48);
    const walker = document.createTreeWalker(hostRef.current, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const value = (node.nodeValue ?? '').replace(/\s+/g, ' ');
      if (value.includes(sample)) {
        node.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' });
        return;
      }
      node = walker.nextNode();
    }
  }, [reveal, readyTables, markdown]);

  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    const wiki = target?.closest('[data-wiki-target]');
    if (wiki instanceof HTMLElement && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const path = wiki.dataset.wikiTarget ?? '';
      const heading = wiki.dataset.wikiHeading || undefined;
      if (path) onFollowWiki?.(path, heading);
      return;
    }
    const anchor = target?.closest('a[href]');
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const href = anchor.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
      event.preventDefault();
      scrollToId(hostRef.current, href);
      return;
    }
    if (isExternalHref(href)) {
      if (!isPhoneLocation() && !isPhoneSurfaceDocument() && window.mmg?.shell?.openExternalUrl) {
        event.preventDefault();
        void window.mmg.shell.openExternalUrl(href);
      }
    }
  };

  let shownTables = 0;
  const content: ReactNode[] = [];
  for (const [index, block] of blocks.entries()) {
    if (block.kind === 'prose') {
      content.push(
        <div key={`p-${index}`}>
          <ProseBlock text={block.text} indexed={indexed} assets={assets} />
        </div>,
      );
      continue;
    }
    if (shownTables >= readyTables) continue;
    shownTables += 1;
    content.push(<TableBlock key={`t-${index}`} text={block.text} indexed={indexed} assets={assets} />);
  }

  return (
    <div ref={hostRef} className="mmg-wysiwyg md-progressive" spellCheck={false} onClick={onClick}>
      <div className="markdown" aria-busy={readyTables < tableCount}>
        {content}
        {readyTables < tableCount ? <p className="md-progressive-status">Loading tables…</p> : null}
      </div>
    </div>
  );
}
