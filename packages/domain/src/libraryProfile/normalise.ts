import { moduleById, moduleForRoute } from './modules.js';
import { DEFAULT_TERMS } from './terminology.js';
import {
  emptyLibraryProfile,
  LIBRARY_PROFILE_SCHEMA_ID,
  type DashboardWidgetConfig,
  type LibraryIdentity,
  type LibraryProfile,
} from './types.js';
import { DASHBOARD_WIDGETS } from './widgets.js';

export type ProfileIssue = { field: string; message: string };

const HEX = /^#[0-9a-f]{6}$/i;
const TEXT_LIMIT = 600;
const SHORT_LIMIT = 120;

function text(value: unknown, limit = SHORT_LIMIT): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, limit) : undefined;
}

function safeUrl(value: unknown): string | undefined {
  const raw = text(value, 400);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'mailto:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function libraryRelative(value: unknown): string | undefined {
  const raw = text(value, 240);
  if (!raw) return undefined;
  const clean = raw.replaceAll('\\', '/');
  if (clean.startsWith('/') || /^[a-z]:/i.test(clean) || clean.split('/').includes('..')) return undefined;
  return clean;
}

/**
 * Validate a raw profile. Unknown fields are dropped; invalid fields are dropped with an issue.
 * The result never contains a permission, credential or absolute path.
 */
export function normaliseLibraryProfile(raw: unknown): { profile: LibraryProfile; issues: ProfileIssue[] } {
  const issues: ProfileIssue[] = [];
  const profile = emptyLibraryProfile();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    if (raw != null) issues.push({ field: '', message: 'Library profile must be a JSON object.' });
    return { profile, issues };
  }
  const row = raw as Record<string, unknown>;
  const identity = (row.identity && typeof row.identity === 'object' ? row.identity : {}) as Record<string, unknown>;
  const out: LibraryIdentity = {};
  for (const key of ['displayName', 'organisationName', 'industry', 'tagline', 'currency', 'locale', 'timeZone'] as const) {
    const value = text(identity[key]);
    if (value) out[key] = value;
  }
  for (const key of ['description', 'mission'] as const) {
    const value = text(identity[key], TEXT_LIMIT);
    if (value) out[key] = value;
  }
  for (const key of [
    'accentColor',
    'accentColorDark',
    'accentColorLight',
    'secondaryColor',
    'secondaryColorDark',
    'secondaryColorLight',
  ] as const) {
    const value = text(identity[key]);
    if (!value) continue;
    if (HEX.test(value)) out[key] = value.toLowerCase();
    else issues.push({ field: `identity.${key}`, message: 'Colours must be #rrggbb.' });
  }
  const palette = (identity.palette && typeof identity.palette === 'object' ? identity.palette : {}) as Record<string, unknown>;
  const outPalette: NonNullable<LibraryIdentity['palette']> = {};
  for (const key of ['surfaceDark', 'surfaceLight'] as const) {
    const value = text(palette[key]);
    if (!value) continue;
    if (HEX.test(value)) outPalette[key] = value.toLowerCase();
    else issues.push({ field: `identity.palette.${key}`, message: 'Colours must be #rrggbb.' });
  }
  if (Array.isArray(palette.chart)) {
    const chart = palette.chart.map(String).filter((item) => HEX.test(item)).map((item) => item.toLowerCase()).slice(0, 6);
    if (chart.length) outPalette.chart = chart;
  }
  if (Object.keys(outPalette).length) out.palette = outPalette;
  if (['default', 'humanist', 'geometric', 'serif', 'technical'].includes(String(identity.typography))) {
    out.typography = identity.typography as NonNullable<LibraryIdentity['typography']>;
  }
  if (['none', 'grain', 'grid', 'contour'].includes(String(identity.texture))) {
    out.texture = identity.texture as NonNullable<LibraryIdentity['texture']>;
  }
  for (const key of ['logo', 'logoLight', 'icon', 'banner', 'heroImage'] as const) {
    if (identity[key] == null || identity[key] === '') continue;
    const value = libraryRelative(identity[key]);
    if (value) out[key] = value;
    else issues.push({ field: `identity.${key}`, message: 'Images must be a path inside the library.' });
  }
  if (identity.themePreference === 'dark' || identity.themePreference === 'light') {
    out.themePreference = identity.themePreference;
  }
  if (identity.dateFormat === 'iso' || identity.dateFormat === 'day_month_year' || identity.dateFormat === 'month_day_year') {
    out.dateFormat = identity.dateFormat;
  }
  const email = text(identity.contactEmail);
  if (email) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.contactEmail = email;
    else issues.push({ field: 'identity.contactEmail', message: 'Contact email is not an email address.' });
  }
  if (Array.isArray(identity.links)) {
    const links = identity.links
      .map((item) => {
        const link = (item ?? {}) as Record<string, unknown>;
        const label = text(link.label);
        const url = safeUrl(link.url);
        if (!label || !url) {
          issues.push({ field: 'identity.links', message: 'Links need a label and an https address.' });
          return null;
        }
        return { label, url };
      })
      .filter((item): item is { label: string; url: string } => item !== null)
      .slice(0, 12);
    if (links.length) out.links = links;
  }
  profile.identity = out;

  const nav = (row.navigation && typeof row.navigation === 'object' ? row.navigation : {}) as Record<string, unknown>;
  const landing = text(nav.landingRoute);
  if (landing) {
    if (moduleForRoute(landing)) profile.navigation.landingRoute = landing;
    else issues.push({ field: 'navigation.landingRoute', message: `No module opens at ${landing}.` });
  }
  const moduleList = (value: unknown, field: string): string[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const ids: string[] = [];
    for (const item of value) {
      const id = String(item);
      if (!moduleById(id)) {
        issues.push({ field, message: `Unknown module ${id}.` });
        continue;
      }
      if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  };
  const visible = moduleList(nav.visibleModules, 'navigation.visibleModules');
  if (visible) profile.navigation.visibleModules = visible.includes('settings') ? visible : [...visible, 'settings'];
  const order = moduleList(nav.moduleOrder, 'navigation.moduleOrder');
  if (order?.length) profile.navigation.moduleOrder = order;
  if (Array.isArray(nav.shortcuts)) {
    const shortcuts = nav.shortcuts
      .map((item) => {
        const row_ = (item ?? {}) as Record<string, unknown>;
        const label = text(row_.label);
        const route = text(row_.route);
        if (!label || !route || !moduleForRoute(route)) {
          issues.push({ field: 'navigation.shortcuts', message: 'Shortcuts need a label and an MCC route.' });
          return null;
        }
        return { label, route };
      })
      .filter((item): item is { label: string; route: string } => item !== null)
      .slice(0, 12);
    if (shortcuts.length) profile.navigation.shortcuts = shortcuts;
  }
  if (nav.defaultProjectFilter === 'all' || nav.defaultProjectFilter === 'active' || nav.defaultProjectFilter === 'at_risk') {
    profile.navigation.defaultProjectFilter = nav.defaultProjectFilter;
  }
  if (nav.defaultWorkforceView === 'organization' || nav.defaultWorkforceView === 'people' || nav.defaultWorkforceView === 'work') {
    profile.navigation.defaultWorkforceView = nav.defaultWorkforceView;
  }

  const terms = (row.terminology && typeof row.terminology === 'object' ? row.terminology : {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(terms)) {
    if (!(key in DEFAULT_TERMS)) {
      issues.push({ field: `terminology.${key}`, message: `Unknown term ${key}.` });
      continue;
    }
    const label = text(value, 48);
    if (label) profile.terminology[key] = label;
  }

  const dashboard = (row.dashboard && typeof row.dashboard === 'object' ? row.dashboard : {}) as Record<string, unknown>;
  if (Array.isArray(dashboard.widgets)) {
    const known = new Set(DASHBOARD_WIDGETS.map((item) => item.id));
    const widgets: DashboardWidgetConfig[] = [];
    for (const item of dashboard.widgets) {
      const widget = (typeof item === 'string' ? { id: item } : (item ?? {})) as Record<string, unknown>;
      const id = text(widget.id);
      if (!id || !known.has(id)) {
        issues.push({ field: 'dashboard.widgets', message: `Unknown widget ${String(widget.id)}.` });
        continue;
      }
      if (widgets.some((existing) => existing.id === id)) continue;
      const title = text(widget.title, 60);
      widgets.push({ id, ...(title ? { title } : {}) });
    }
    profile.dashboard.widgets = widgets;
  }

  profile.$schema = LIBRARY_PROFILE_SCHEMA_ID;
  return { profile, issues };
}
