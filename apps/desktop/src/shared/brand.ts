/** Canonical MMG logo filenames under `resources/brand/`. */
export const MMG_LOGO_FILES = {
  16: 'mmg-logo-16.png',
  24: 'mmg-logo-24.png',
  32: 'mmg-logo-32.png',
  64: 'mmg-logo-64.png',
  128: 'mmg-logo-128.png',
  256: 'mmg-logo-256.png',
  1024: 'mmg-logo-1024.png',
  4096: 'mmg-logo-4096.png',
} as const;

/** Logo shown in the app header beside the title and library name. */
export const MMG_HEADER_LOGO = MMG_LOGO_FILES[32];

/** Source PNG for electron-builder and BrowserWindow icon. */
export const MMG_APP_ICON = MMG_LOGO_FILES[256];
