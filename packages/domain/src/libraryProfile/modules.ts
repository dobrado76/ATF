import type { LibraryProfile } from './types.js';

export type LibraryModule = {
  id: string;
  route: string;
  /** Term key whose label names this module in navigation. */
  termKey: string;
  /** Cannot be hidden. */
  required?: boolean;
  /** Only listed for demo libraries. */
  demoOnly?: boolean;
  /**
   * Human chrome only (e.g. Settings in the top bar).
   * Not shown in the sidebar. Sidebar modules are the agent-accessible operational surface;
   * chrome-only routes stay human configuration.
   */
  chromeOnly?: boolean;
};

/** Sidebar modules in default order. Routes match `App.tsx`. */
export const LIBRARY_MODULES: readonly LibraryModule[] = [
  { id: 'tests', route: '/tests', termKey: 'nav.tests', required: true },
  { id: 'flows', route: '/flows', termKey: 'nav.flows' },
  { id: 'workforce', route: '/workforce', termKey: 'nav.workforce', required: true },
  { id: 'jarvis', route: '/jarvis', termKey: 'nav.jarvis' },
  { id: 'wiki', route: '/wiki', termKey: 'nav.wiki' },
  { id: 'ai', route: '/ai', termKey: 'nav.ai' },
  { id: 'skills', route: '/skills', termKey: 'nav.skills' },
  /** Settings lives in the top bar — not the agent-facing sidebar. */
  { id: 'settings', route: '/settings', termKey: 'nav.settings', required: true, chromeOnly: true },
];

const BY_ID = new Map(LIBRARY_MODULES.map((item) => [item.id, item]));

export function moduleById(id: string): LibraryModule | undefined {
  return BY_ID.get(id);
}

export function moduleForRoute(route: string): LibraryModule | undefined {
  const clean = route.split('?')[0] ?? route;
  if (clean === '/' || clean === '') return BY_ID.get('workforce');
  return [...LIBRARY_MODULES]
    .filter((item) => item.route !== '/')
    .sort((a, b) => b.route.length - a.route.length)
    .find((item) => clean === item.route || clean.startsWith(`${item.route}/`));
}

/**
 * Sidebar modules for a library, in order. Navigation only: a hidden module is still
 * reachable by route, search and agents' operational tools.
 * Excludes `chromeOnly` modules (Settings) — those are top-bar human chrome.
 */
export function navigationModules(profile: LibraryProfile | null, options: { demo: boolean }): LibraryModule[] {
  const available = LIBRARY_MODULES.filter(
    (item) => !item.chromeOnly && (!item.demoOnly || options.demo),
  );
  const visible = profile?.navigation.visibleModules;
  const shown = visible
    ? available.filter((item) => item.required || visible.includes(item.id) || (item.demoOnly && options.demo))
    : available;
  const order = profile?.navigation.moduleOrder ?? [];
  const rank = (item: LibraryModule) => {
    const index = order.indexOf(item.id);
    return index >= 0 ? index : order.length + LIBRARY_MODULES.indexOf(item);
  };
  return [...shown].sort((a, b) => rank(a) - rank(b));
}

/** Settings and other human-only chrome modules (not agent sidebar). */
export function chromeModules(): LibraryModule[] {
  return LIBRARY_MODULES.filter((item) => item.chromeOnly);
}

/** Route to open when the library opens. Falls back to Workforce. */
export function landingRoute(profile: LibraryProfile | null): string {
  const route = profile?.navigation.landingRoute;
  if (route && moduleForRoute(route)) return route === '/' ? '/workforce' : route;
  return '/workforce';
}
