import type { BrandTypography, LibraryProfile, ThemePreference } from './types.js';

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1]!, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((part) => Math.round(Math.max(0, Math.min(255, part))).toString(16).padStart(2, '0')).join('')}`;
}

function mix(a: Rgb, b: Rgb, weight: number): Rgb {
  return [a[0] + (b[0] - a[0]) * weight, a[1] + (b[1] - a[1]) * weight, a[2] + (b[2] - a[2]) * weight];
}

function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return 1;
  const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Nudge a colour toward white (dark mode) or black (light mode) until it meets the ratio. */
function ensureContrast(color: Rgb, against: Rgb, ratio: number, mode: ThemePreference): Rgb {
  const target: Rgb = mode === 'dark' ? [255, 255, 255] : [0, 0, 0];
  let current = color;
  for (let step = 0; step < 20; step += 1) {
    if (contrastRatio(toHex(current), toHex(against)) >= ratio) return current;
    current = mix(current, target, 0.08);
  }
  return current;
}

const TYPOGRAPHY: Record<BrandTypography, string | null> = {
  default: null,
  humanist: "'Segoe UI Variable Text', 'Segoe UI', 'Gill Sans', 'Trebuchet MS', system-ui, sans-serif",
  geometric: "'Bahnschrift', 'Century Gothic', 'Futura', 'Segoe UI', system-ui, sans-serif",
  serif: "'Georgia', 'Cambria', 'Times New Roman', serif",
  technical: "'Bahnschrift', 'DIN Alternate', 'Segoe UI', 'Roboto Condensed', system-ui, sans-serif",
};

/** Text tokens that match `mode`, so branded surfaces cannot outlive a stale data-theme. */
function textVarsForMode(mode: ThemePreference): Record<string, string> {
  if (mode === 'light') {
    return {
      '--color-text': '#0b0a12',
      '--color-text-muted': '#5d6067',
      '--color-text-faint': '#8a8d96',
    };
  }
  return {
    '--color-text': '#f6f7f7',
    '--color-text-muted': '#9a9ca3',
    '--color-text-faint': '#5d6067',
  };
}

/**
 * CSS custom properties for a library's brand. Overrides only the tokens MCC already
 * exposes; semantic status colours (danger, warning, success, info) are left as they are
 * so errors look like errors in every library.
 */
export function brandThemeVariables(profile: LibraryProfile | null, mode: ThemePreference): Record<string, string> {
  const identity = profile?.identity;
  if (!identity) return {};
  const vars: Record<string, string> = { ...textVarsForMode(mode) };
  const surfaceHex = mode === 'dark' ? identity.palette?.surfaceDark : identity.palette?.surfaceLight;
  const surfaceTint = surfaceHex ? parseHex(surfaceHex) : null;
  let surface: Rgb = mode === 'dark' ? [27, 26, 32] : [255, 255, 255];
  if (surfaceTint) {
    // Keep dark surfaces dark and light surfaces light whatever the brand picks.
    const base: Rgb = mode === 'dark' ? [11, 10, 18] : [250, 250, 252];
    const app = mix(base, surfaceTint, mode === 'dark' ? 0.55 : 0.5);
    surface = mix(app, mode === 'dark' ? [255, 255, 255] : [255, 255, 255], mode === 'dark' ? 0.05 : 0.6);
    vars['--color-bg-app'] = toHex(app);
    vars['--color-surface'] = toHex(surface);
    vars['--color-surface-raised'] = toHex(mix(surface, mode === 'dark' ? [255, 255, 255] : [0, 0, 0], 0.05));
    vars['--color-surface-sunken'] = toHex(mix(app, mode === 'dark' ? [0, 0, 0] : [255, 255, 255], 0.25));
  }
  const accentHex =
    (mode === 'dark' ? identity.accentColorDark : identity.accentColorLight) || identity.accentColor;
  const accentRaw = accentHex ? parseHex(accentHex) : null;
  if (accentRaw) {
    const accent = ensureContrast(accentRaw, surface, 3, mode);
    const hex = toHex(accent);
    vars['--color-accent'] = hex;
    vars['--color-accent-hover'] = toHex(mix(accent, mode === 'dark' ? [255, 255, 255] : [0, 0, 0], 0.15));
    vars['--color-accent-pressed'] = toHex(mix(accent, mode === 'dark' ? [0, 0, 0] : [0, 0, 0], 0.2));
    vars['--color-border-focus'] = hex;
    vars['--color-glow-accent'] = `rgba(${accent.map(Math.round).join(', ')}, 0.32)`;
    vars['--color-on-accent'] = contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#0b0a12') ? '#ffffff' : '#0b0a12';
  }
  const secondaryHex =
    (mode === 'dark' ? identity.secondaryColorDark : identity.secondaryColorLight) || identity.secondaryColor;
  const secondaryRaw = secondaryHex ? parseHex(secondaryHex) : null;
  if (secondaryRaw) vars['--color-brand-secondary'] = toHex(ensureContrast(secondaryRaw, surface, 3, mode));
  vars['--color-nav-accent'] = vars['--color-accent'] ?? 'var(--color-accent)';
  const chart = (identity.palette?.chart ?? []).map(parseHex).filter((item): item is Rgb => item !== null).slice(0, 6);
  const series = chart.length ? chart : [accentRaw, secondaryRaw].filter((item): item is Rgb => item !== null);
  series.forEach((color, index) => {
    vars[`--chart-${index + 1}`] = toHex(ensureContrast(color, surface, 2.2, mode));
  });
  const font = identity.typography ? TYPOGRAPHY[identity.typography] : null;
  if (font) vars['--font-sans'] = font;
  return vars;
}

/** Every variable name `brandThemeVariables` may set, so a library switch can clear them. */
export const BRAND_THEME_VARIABLES: readonly string[] = [
  '--color-bg-app',
  '--color-surface',
  '--color-surface-raised',
  '--color-surface-sunken',
  '--color-text',
  '--color-text-muted',
  '--color-text-faint',
  '--color-accent',
  '--color-accent-hover',
  '--color-accent-pressed',
  '--color-border-focus',
  '--color-glow-accent',
  '--color-on-accent',
  '--color-brand-secondary',
  '--color-nav-accent',
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5',
  '--chart-6',
  '--font-sans',
];
