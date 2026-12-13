import { describe, expect, it } from 'vitest';
import { normaliseLibraryProfile } from './normalise.js';
import { brandThemeVariables, BRAND_THEME_VARIABLES } from './theme.js';
import { emptyLibraryProfile, type LibraryProfile } from './types.js';

function withIdentity(partial: LibraryProfile['identity']): LibraryProfile {
  return { ...emptyLibraryProfile(), identity: partial };
}

describe('brandThemeVariables', () => {
  it('sets light text with light surfaces so a stale dark data-theme cannot wash out copy', () => {
    const vars = brandThemeVariables(
      withIdentity({
        accentColor: '#3f7a55',
        palette: { surfaceLight: '#f4efe1', surfaceDark: '#1f3b2d' },
        themePreference: 'light',
      }),
      'light',
    );
    expect(vars['--color-text']).toBe('#0b0a12');
    expect(vars['--color-text-muted']).toBe('#5d6067');
    expect(vars['--color-bg-app']).toMatch(/^#[0-9a-f]{6}$/);
    expect(vars['--color-surface-sunken']).toMatch(/^#[0-9a-f]{6}$/);
    for (const name of Object.keys(vars)) {
      expect(BRAND_THEME_VARIABLES).toContain(name);
    }
  });

  it('sets dark text when branding a dark library', () => {
    const vars = brandThemeVariables(
      withIdentity({
        accentColor: '#dd36fb',
        palette: { surfaceDark: '#1b1528', surfaceLight: '#f6efe4' },
        themePreference: 'dark',
      }),
      'dark',
    );
    expect(vars['--color-text']).toBe('#f6f7f7');
    expect(vars['--color-bg-app']).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('picks mode-specific accents and falls back to the shared accent', () => {
    const dual = brandThemeVariables(
      withIdentity({
        accentColor: '#0f8b98',
        accentColorDark: '#2eb8c7',
        accentColorLight: '#0c7380',
        palette: { surfaceDark: '#13213a', surfaceLight: '#eef2f5' },
      }),
      'dark',
    );
    const light = brandThemeVariables(
      withIdentity({
        accentColor: '#0f8b98',
        accentColorDark: '#2eb8c7',
        accentColorLight: '#0c7380',
        palette: { surfaceDark: '#13213a', surfaceLight: '#eef2f5' },
      }),
      'light',
    );
    const fallback = brandThemeVariables(
      withIdentity({
        accentColor: '#0f8b98',
        palette: { surfaceDark: '#13213a', surfaceLight: '#eef2f5' },
      }),
      'dark',
    );
    expect(dual['--color-accent']).toMatch(/^#[0-9a-f]{6}$/);
    expect(light['--color-accent']).toMatch(/^#[0-9a-f]{6}$/);
    expect(dual['--color-accent']).not.toBe(light['--color-accent']);
    expect(fallback['--color-accent']).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('normaliseLibraryProfile dual accents', () => {
  it('keeps mode-specific accent and secondary colours', () => {
    const { profile, issues } = normaliseLibraryProfile({
      identity: {
        accentColor: '#0f8b98',
        accentColorDark: '#2EB8C7',
        accentColorLight: '#0c7380',
        secondaryColorDark: '#b7c6d2',
        palette: { surfaceDark: '#13213a', surfaceLight: '#eef2f5' },
      },
      navigation: {},
      terminology: {},
      dashboard: {},
    });
    expect(issues).toEqual([]);
    expect(profile.identity.accentColor).toBe('#0f8b98');
    expect(profile.identity.accentColorDark).toBe('#2eb8c7');
    expect(profile.identity.accentColorLight).toBe('#0c7380');
    expect(profile.identity.secondaryColorDark).toBe('#b7c6d2');
  });
});
