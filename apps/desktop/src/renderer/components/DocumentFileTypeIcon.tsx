import {
  DOCUMENT_FILE_KIND_LABEL,
  documentFileKind,
  extensionFromPath,
  type DocumentFileKind,
} from '../lib/documentFileType';

type Props = {
  filePath: string;
  size?: number;
  className?: string;
};

type Theme = {
  page: string;
  fold: string;
  edge: string;
  badgeText: string;
  /** Prefer short marks so lettering stays large at list size. */
  badge: string;
};

/** Brand-like fills (Explorer / Office association cues). */
const THEMES: Record<DocumentFileKind, Theme> = {
  pdf: {
    page: '#e5252a',
    fold: '#c41e23',
    edge: '#9e181c',
    badgeText: '#ffffff',
    badge: 'PDF',
  },
  word: {
    page: '#2b579a',
    fold: '#1e3f70',
    edge: '#163157',
    badgeText: '#ffffff',
    badge: 'W',
  },
  text: {
    page: '#607d8b',
    fold: '#546e7a',
    edge: '#455a64',
    badgeText: '#ffffff',
    badge: 'TXT',
  },
  markdown: {
    page: '#083fa1',
    fold: '#063280',
    edge: '#042560',
    badgeText: '#ffffff',
    badge: 'MD',
  },
  image: {
    page: '#43a047',
    fold: '#2e7d32',
    edge: '#1b5e20',
    badgeText: '#ffffff',
    badge: 'IMG',
  },
  photoshop: {
    page: '#001e36',
    fold: '#001528',
    edge: '#000d18',
    badgeText: '#31a8ff',
    badge: 'Ps',
  },
  spreadsheet: {
    page: '#217346',
    fold: '#185c37',
    edge: '#0f4228',
    badgeText: '#ffffff',
    badge: 'X',
  },
  presentation: {
    page: '#c43e1c',
    fold: '#a33316',
    edge: '#7a2610',
    badgeText: '#ffffff',
    badge: 'P',
  },
  other: {
    page: '#78909c',
    fold: '#607d8b',
    edge: '#546e7a',
    badgeText: '#ffffff',
    badge: 'FILE',
  },
};

function badgeFor(kind: DocumentFileKind, filePath: string): string {
  if (kind !== 'other') return THEMES[kind].badge;
  const ext = extensionFromPath(filePath).toUpperCase();
  if (ext.length > 0 && ext.length <= 4) return ext;
  return THEMES.other.badge;
}

/**
 * Solid colored document (Explorer / Office style) with a large type mark.
 * Text is drawn large on a full-bleed colored page so it stays readable at list size.
 */
export function DocumentFileTypeIcon({
  filePath,
  size = 24,
  className = 'doc-file-type-icon',
}: Props) {
  const kind = documentFileKind(filePath);
  const theme = THEMES[kind];
  const label = DOCUMENT_FILE_KIND_LABEL[kind];
  const badge = badgeFor(kind, filePath);
  const n = badge.length;
  // Tuned for 24×24 viewBox so glyphs fill the sheet without clipping.
  const fontSize = n <= 1 ? 13 : n === 2 ? 10 : n === 3 ? 8.5 : 6.5;

  return (
    <svg
      className={`${className} doc-file-type-icon--${kind}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
      overflow="visible"
    >
      <title>{label}</title>
      <path
        d="M4.25 1.75h10.1L19.75 7.15V21.35c0 .55-.45 1-1 1H5.25c-.55 0-1-.45-1-1V2.75c0-.55.45-1 1-1h-.0Z"
        fill={theme.page}
        stroke={theme.edge}
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
      <path
        d="M14.35 1.75V6.65c0 .33.27.6.6.6h4.8"
        fill={theme.fold}
        stroke={theme.edge}
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
      <text
        x="12"
        y="14.35"
        textAnchor="middle"
        fill={theme.badgeText}
        fontSize={fontSize}
        fontWeight="800"
        fontFamily='Segoe UI, "Segoe UI Variable", Arial, sans-serif'
        letterSpacing={n >= 3 ? '-0.04em' : n === 2 ? '0.02em' : '0'}
        style={{ userSelect: 'none' }}
      >
        {badge}
      </text>
    </svg>
  );
}
