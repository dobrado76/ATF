export const THEME_IDS = ['dark', 'light'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
