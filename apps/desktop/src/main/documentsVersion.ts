/**
 * Detect and bump "...V12" / "...v3" suffixes on a file basename (before extension).
 * The stem must *end* with V + one or more digits (case-insensitive V).
 */

const VERSION_SUFFIX_RE = /V(\d+)$/i;

export type ParsedFileVersion = {
  /** Filename including extension. */
  fileName: string;
  /** Stem without the V## suffix. */
  stemPrefix: string;
  /** Current version number. */
  version: number;
  /** Digit width to preserve (V02 → width 2). */
  width: number;
  /** Exact V/v letter from the filename. */
  vLetter: string;
  ext: string;
};

export function parseFileVersion(fileName: string): ParsedFileVersion | null {
  const base = fileName.trim().split(/[/\\]/).pop() ?? '';
  if (!base) return null;
  const ext = (() => {
    const dot = base.lastIndexOf('.');
    if (dot <= 0 || dot === base.length - 1) return '';
    return base.slice(dot);
  })();
  const stem = ext ? base.slice(0, -ext.length) : base;
  const match = VERSION_SUFFIX_RE.exec(stem);
  if (!match) return null;
  const digits = match[1]!;
  const version = Number.parseInt(digits, 10);
  if (!Number.isFinite(version) || version < 0) return null;
  return {
    fileName: base,
    stemPrefix: stem.slice(0, match.index),
    version,
    width: digits.length,
    vLetter: match[0]![0]!,
    ext,
  };
}

export function nextVersionFileName(parsed: ParsedFileVersion): string {
  const next = parsed.version + 1;
  const width = Math.max(parsed.width, String(next).length);
  const suffix = `${parsed.vLetter}${String(next).padStart(width, '0')}`;
  return `${parsed.stemPrefix}${suffix}${parsed.ext}`;
}

export function canIncreaseFileVersion(fileName: string): boolean {
  return parseFileVersion(fileName) != null;
}
