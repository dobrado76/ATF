/** Default + preset accents for task colour (calendar, board, lists). */
export const TASK_COLOR_DEFAULT = '#2a9d8f';

export const TASK_COLOR_PRESETS = [
  '#2a9d8f',
  '#4cc9f0',
  '#7b68ee',
  '#90be6d',
  '#e9c46a',
  '#f4a261',
  '#e76f51',
  '#f72585',
] as const;

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** Title greys chosen for max contrast on task fills (never tinted). */
const TITLE_ON_DARK = '#f5f5f5';
const TITLE_ON_LIGHT = '#111111';

export function normalizeTaskColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return HEX.test(trimmed) ? trimmed : null;
}

export function taskColor(record: Record<string, unknown> | null | undefined): string {
  return normalizeTaskColor(record?.color) ?? TASK_COLOR_DEFAULT;
}

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance for a `#RRGGBB` colour. */
export function relativeLuminance(hex: string): number {
  const normalized = normalizeTaskColor(hex) ?? TASK_COLOR_DEFAULT;
  const r = srgbChannelToLinear(parseInt(normalized.slice(1, 3), 16));
  const g = srgbChannelToLinear(parseInt(normalized.slice(3, 5), 16));
  const b = srgbChannelToLinear(parseInt(normalized.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Grayscale title colour with the higher WCAG contrast against the task fill.
 * Returns near-white or near-black only (no hue).
 */
export function taskTitleColor(background: string): string {
  const bg = relativeLuminance(background);
  const white = relativeLuminance(TITLE_ON_DARK);
  const black = relativeLuminance(TITLE_ON_LIGHT);
  return contrastRatio(bg, white) >= contrastRatio(bg, black) ? TITLE_ON_DARK : TITLE_ON_LIGHT;
}
