/**
 * Per-library identity and presentation. Stored in `<library>/library-profile.json`.
 *
 * Presentation only. Hiding a module removes it from navigation; it does not disable the
 * module, revoke an agent tool, or change any permission. Nothing here grants access.
 */

export const LIBRARY_PROFILE_SCHEMA_ID = 'mmg://schemas/library-profile/1.0.0';
export const LIBRARY_PROFILE_FILE = 'library-profile.json';

export type ThemePreference = 'dark' | 'light';

export type LibraryLink = { label: string; url: string };

export type BrandTypography = 'default' | 'humanist' | 'geometric' | 'serif' | 'technical';
export type BrandTexture = 'none' | 'grain' | 'grid' | 'contour';

/** Brand palette. MCC derives every theme token from these and keeps contrast readable. */
export type BrandPalette = {
  /** Base surface tint for dark mode, e.g. a deep violet or navy. */
  surfaceDark?: string;
  /** Base surface tint for light mode, e.g. a warm ivory or cream. */
  surfaceLight?: string;
  /** Up to six chart series colours. */
  chart?: string[];
};

export type LibraryIdentity = {
  /** Name shown in the header. Falls back to the library manifest name. */
  displayName?: string;
  organisationName?: string;
  description?: string;
  industry?: string;
  mission?: string;
  tagline?: string;
  /** Library-relative path to an image, or one to three letters shown as a monogram. */
  logo?: string;
  /** Logo for light surfaces. Falls back to the logo. */
  logoLight?: string;
  /** Square mark for compact places (library list, tabs). Falls back to the logo. */
  icon?: string;
  /** Wide banner for the dashboard header. */
  banner?: string;
  heroImage?: string;
  /** Shared accent when mode-specific accents are absent. */
  accentColor?: string;
  /** Accent for dark mode (falls back to accentColor). */
  accentColorDark?: string;
  /** Accent for light mode (falls back to accentColor). */
  accentColorLight?: string;
  secondaryColor?: string;
  secondaryColorDark?: string;
  secondaryColorLight?: string;
  palette?: BrandPalette;
  typography?: BrandTypography;
  texture?: BrandTexture;
  /**
   * Default appearance when this library opens.
   * Does not lock Settings Dark/Light while the library stays open.
   */
  themePreference?: ThemePreference;
  links?: LibraryLink[];
  currency?: string;
  locale?: string;
  dateFormat?: 'iso' | 'day_month_year' | 'month_day_year';
  timeZone?: string;
  contactEmail?: string;
};

export type LibraryShortcut = { label: string; route: string };

export type LibraryNavigation = {
  landingRoute?: string;
  /** Module ids shown in the sidebar. Absent means every module. Settings is always shown. */
  visibleModules?: string[];
  /** Module ids in sidebar order. Modules not listed keep their default order after these. */
  moduleOrder?: string[];
  shortcuts?: LibraryShortcut[];
  defaultProjectFilter?: 'all' | 'active' | 'at_risk';
  defaultWorkforceView?: 'organization' | 'people' | 'work';
};

export type DashboardWidgetConfig = {
  id: string;
  /** Optional heading override. */
  title?: string;
};

export type LibraryDashboard = {
  /** Widgets in display order. Absent means the default dashboard. */
  widgets?: DashboardWidgetConfig[];
};

export type LibraryProfile = {
  $schema: typeof LIBRARY_PROFILE_SCHEMA_ID;
  schemaVersion: '1.0.0';
  identity: LibraryIdentity;
  navigation: LibraryNavigation;
  /** Term key → display label. See TERM_KEYS. */
  terminology: Record<string, string>;
  dashboard: LibraryDashboard;
};

export function emptyLibraryProfile(): LibraryProfile {
  return {
    $schema: LIBRARY_PROFILE_SCHEMA_ID,
    schemaVersion: '1.0.0',
    identity: {},
    navigation: {},
    terminology: {},
    dashboard: {},
  };
}
