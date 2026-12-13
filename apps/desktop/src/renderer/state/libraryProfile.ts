import { create } from 'zustand';
import {
  BRAND_THEME_VARIABLES,
  brandThemeVariables,
  dashboardWidgets,
  navigationModules,
  term,
  type LibraryProfile,
} from '@mmg/domain/libraryProfile';
import type { DemoStatusDto, LibraryProfileDto } from '../../shared/contracts';
import { hasMmg } from '../mmg/api';

type LibraryProfileState = {
  /** Library the loaded profile belongs to. */
  libraryId: string | null;
  dto: LibraryProfileDto | null;
  load: (libraryId: string | null) => Promise<void>;
  /** Replace the profile after a save without another round trip. */
  replace: (dto: LibraryProfileDto) => void;
  setDemo: (demo: DemoStatusDto) => void;
};

/**
 * Applies a library's brand to the document. Every variable is cleared first, so switching
 * libraries never leaves the previous organisation's colours, fonts or texture behind.
 * Active mode is always Settings Dark/Light (`userTheme`). Library `themePreference` is only
 * a default applied when the library opens — it does not lock Appearance.
 */
export function applyLibraryBrand(dto: LibraryProfileDto | null, userTheme: 'dark' | 'light'): void {
  const root = document.documentElement;
  for (const name of BRAND_THEME_VARIABLES) root.style.removeProperty(name);
  const profile = dto?.profile ?? null;
  const mode = userTheme;
  root.setAttribute('data-theme', mode);
  for (const [name, value] of Object.entries(brandThemeVariables(profile, mode))) root.style.setProperty(name, value);
  const texture = profile?.identity.texture;
  if (texture && texture !== 'none') root.setAttribute('data-brand-texture', texture);
  else root.removeAttribute('data-brand-texture');
  if (dto?.demo) root.setAttribute('data-demo', dto.demo.packageId);
  else root.removeAttribute('data-demo');
  if (dto?.demo?.settings.presentationMode) root.setAttribute('data-presentation', 'on');
  else root.removeAttribute('data-presentation');
}

/** Ignores out-of-order profile fetches when the user switches libraries quickly. */
let profileLoadGeneration = 0;

export const useLibraryProfile = create<LibraryProfileState>((set, get) => ({
  libraryId: null,
  dto: null,
  load: async (libraryId) => {
    const generation = ++profileLoadGeneration;
    if (!libraryId || !hasMmg() || !window.mmg.libraryProfile) {
      set({ libraryId: null, dto: null });
      return;
    }
    const previousId = get().libraryId;
    // Drop the previous library's brand immediately so B never paints with A's tokens.
    // Same-library refresh keeps the current dto until the new fetch arrives.
    if (previousId !== libraryId) set({ libraryId, dto: null });
    else set({ libraryId });
    const dto = await window.mmg.libraryProfile.get().catch(() => null);
    if (generation !== profileLoadGeneration) return;
    set({ libraryId, dto });
  },
  replace: (dto) => set({ dto }),
  setDemo: (demo) => {
    const dto = get().dto;
    if (dto) set({ dto: { ...dto, demo } });
  },
}));

export function useProfile(): LibraryProfile | null {
  return useLibraryProfile((s) => s.dto?.profile ?? null);
}

/** Label for a term key in the open library. Presentation only. */
export function useTerm(key: string): string {
  const profile = useProfile();
  return term(profile, key);
}

export function useNavigationModules() {
  const dto = useLibraryProfile((s) => s.dto);
  return navigationModules(dto?.profile ?? null, { demo: !!dto?.demo });
}

export function useDashboardWidgets() {
  const dto = useLibraryProfile((s) => s.dto);
  return dashboardWidgets(dto?.profile ?? null, { demo: !!dto?.demo });
}
