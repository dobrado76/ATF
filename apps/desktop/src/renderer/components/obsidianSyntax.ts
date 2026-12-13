import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { indexLinks, inspectWikiLink, obsidianSpans, parseWikiLinks, resolveIndexed, type LinkIndexEntry, type ObsidianSpan, type WikiLinkInspection, type WikiResolution } from '@mmg/domain/wiki/preview';
import type { SourceDiagnostic } from './sourceLanguage';

export type WikiCatalog = {
  pages: readonly LinkIndexEntry[];
  assets?: readonly string[];
};

function tokenClass(span: ObsidianSpan): string {
  return ['cm-obs', `cm-obs-${span.kind}`, span.status ? `cm-obs-${span.status}` : ''].filter(Boolean).join(' ');
}

function tokenTitle(span: ObsidianSpan): string | null {
  if (span.status === 'missing') return span.kind === 'embed' ? 'This embed is not in the vault' : 'This page is not in the vault';
  if (span.status === 'ambiguous') return 'More than one page has this name';
  return null;
}

function marks(text: string, catalog: WikiCatalog): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let cursor = 0;
  for (const span of obsidianSpans(text, catalog.pages, catalog.assets ?? [])) {
    if (span.end <= span.start || span.start < cursor || span.end > text.length) continue;
    cursor = span.end;
    const title = tokenTitle(span);
    builder.add(span.start, span.end, Decoration.mark({
      class: tokenClass(span),
      ...(title ? { attributes: { title } } : {}),
    }));
  }
  return builder.finish();
}

const obsidianTheme = EditorView.theme({
  '.cm-obs-wikilink, .cm-obs-embed': { cursor: 'pointer' },
  '.cm-obs-wikilink.cm-obs-resolved': { color: '#d46ad4' },
  '.cm-obs-embed.cm-obs-resolved': { color: '#7fd1c8' },
  '.cm-obs-missing': {
    color: '#f6c177',
    backgroundColor: 'rgba(246, 193, 119, 0.16)',
    textDecoration: 'underline dotted',
    textUnderlineOffset: '2px',
  },
  '.cm-obs-ambiguous': {
    color: '#f0a070',
    textDecoration: 'underline dotted',
    textUnderlineOffset: '2px',
  },
  '.cm-obs-tag': { color: '#8fd19e' },
  '.cm-obs-highlight': { color: '#1c1a12', backgroundColor: '#f3d35c', borderRadius: '2px' },
  '.cm-obs-comment': { color: '#8b8798', fontStyle: 'italic' },
  '.cm-obs-callout': { color: '#8ab4f8', fontWeight: '650' },
  '.cm-obs-block-id': { color: '#8b8798' },
});

/** Colors Obsidian tokens in the Markdown source view. Documents never receives this. */
export function obsidianSourceExtension(catalog: WikiCatalog): Extension {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = marks(view.state.doc.toString(), catalog);
    }
    update(update: ViewUpdate) {
      if (update.docChanged) this.decorations = marks(update.state.doc.toString(), catalog);
    }
  }, { decorations: (value: { decorations: DecorationSet }) => value.decorations });
  return [plugin, obsidianTheme];
}

export type WikiResolutionLabel = {
  id: string;
  label: string;
  title: string;
};

export function describeWikiResolution(item: WikiResolution): WikiResolutionLabel {
  if (item.kind === 'use') {
    return {
      id: `use|${item.relativePath}`,
      label: `Link to ${item.relativePath}`,
      title: `A page with the same file name exists at ${item.relativePath}. This points the link there and keeps the text shown after the |.`,
    };
  }
  if (item.kind === 'create') {
    return {
      id: `create|${item.relativePath}`,
      label: `Create ${item.relativePath}`,
      title: 'Create this page now, empty, so you can write it yourself.',
    };
  }
  if (item.kind === 'draft') {
    return {
      id: `draft|${item.relativePath}`,
      label: 'Ask the curator to draft it',
      title: 'Record an assignment to propose this page from the sentence around the link. Nothing is sent until you dispatch it. The vault changes when you approve.',
    };
  }
  return {
    id: 'unlink',
    label: 'Leave it as plain text',
    title: 'Remove the wiki link and keep the words.',
  };
}

/** One sentence on why a link does not match a file, naming files by path. */
export function linkProblem(inspection: Exclude<WikiLinkInspection, { status: 'exact' }>): string {
  if (inspection.status === 'missing') return 'points to a page that is not in the vault.';
  const paths = inspection.candidates.map((page) => page.relativePath).join(', ');
  return `points to a path with no file. A page with the same file name exists at ${paths}.`;
}

/** Errors for wiki links that are not an exact page path. */
export function wikiLinkWarnings(text: string, catalog: WikiCatalog): SourceDiagnostic[] {
  const warnings: SourceDiagnostic[] = [];
  const indexed = indexLinks(catalog.pages);
  for (const link of parseWikiLinks(text)) {
    if (link.kind === 'embed' && /\.(png|jpe?g|gif|webp|svg|pdf)$/i.test(link.target)) continue;
    if (resolveIndexed(link.target, indexed, catalog.assets ?? []).status === 'resolved') continue;
    const inspection = inspectWikiLink(link.target, catalog.pages);
    if (inspection.status === 'exact') continue;
    const shown = link.raw.length > 80 ? `${link.raw.slice(0, 77)}…` : link.raw;
    warnings.push({
      from: link.start,
      to: link.end,
      severity: 'error',
      message: `${shown} ${linkProblem(inspection)}`,
    });
  }
  return warnings;
}
