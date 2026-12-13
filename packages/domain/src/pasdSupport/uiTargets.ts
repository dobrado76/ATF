import { LIBRARY_MODULES, moduleForRoute } from '../libraryProfile/modules.js';

/** Stable support targets — map to routes and optional DOM `data-pasd-target` selectors. */
export type PasdUiTarget = {
  id: string;
  label: string;
  route?: string;
  /** CSS selector preferred for in-app highlighting. */
  selector?: string;
  moduleId?: string;
  notes?: string;
};

export const PASD_UI_TARGETS: readonly PasdUiTarget[] = [
  {
    id: 'pasd.support.open',
    label: 'Support Assistant (F1)',
    selector: '[data-testid="pasd-support-open"], [data-pasd-target="pasd.support.open"]',
    notes: 'Top-bar help control',
  },
  {
    id: 'settings.root',
    label: 'Settings',
    route: '/settings',
    moduleId: 'settings',
    selector: '[data-pasd-target="settings.root"], a[href="/settings"]',
  },
  {
    id: 'settings.ai.providers',
    label: 'AI providers / connections',
    route: '/settings',
    moduleId: 'settings',
    selector: '[data-pasd-target="settings.ai.providers"]',
    notes: 'Configure BYOK OpenAI for PASD Support',
  },
  {
    id: 'settings.help.docs',
    label: 'Help & documentation (About)',
    route: '/settings',
    moduleId: 'settings',
    selector: '[data-pasd-target="settings.help.docs"]',
  },
  {
    id: 'workforce.root',
    label: 'Workforce',
    route: '/workforce',
    moduleId: 'workforce',
    selector: '[data-pasd-target="workforce.root"], a[href="/workforce"]',
  },
  {
    id: 'mission-control.root',
    label: 'Mission Control',
    route: '/mission-control',
    moduleId: 'mission-control',
    selector: '[data-pasd-target="mission-control.root"], a[href="/mission-control"]',
  },
  {
    id: 'capability-discovery.root',
    label: 'Capability Discovery',
    route: '/capability-discovery',
    moduleId: 'capability-discovery',
    selector: '[data-pasd-target="capability-discovery.root"], a[href="/capability-discovery"]',
  },
  {
    id: 'screenshots.root',
    label: 'Screenshots',
    route: '/screenshots',
    moduleId: 'screenshots',
    selector: '[data-pasd-target="screenshots.root"], a[href="/screenshots"]',
  },
];

const BY_ID = new Map(PASD_UI_TARGETS.map((t) => [t.id, t]));

export function listPasdUiTargets(): PasdUiTarget[] {
  const out = [...PASD_UI_TARGETS];
  const seen = new Set(out.map((t) => t.id));
  for (const mod of LIBRARY_MODULES) {
    if (mod.chromeOnly) continue;
    const id = `${mod.id}.root`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: mod.id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      route: mod.route,
      moduleId: mod.id,
      selector: `[data-pasd-target="${id}"]`,
    });
  }
  return out;
}

/** Prefer static catalogue, then dynamic module roots from listPasdUiTargets. */
export function getPasdUiTarget(id: string): PasdUiTarget | undefined {
  const key = id.trim();
  return BY_ID.get(key) ?? listPasdUiTargets().find((t) => t.id === key);
}

export function buildUiContextSnapshot(input: {
  route: string;
  appVersion?: string;
  tab?: string;
  dialog?: string;
  focusedTargetId?: string;
  visibleErrors?: string[];
  clientServerMode?: string;
}): {
  route: string;
  moduleId?: string;
  moduleLabel?: string;
  appVersion?: string;
  tab?: string;
  dialog?: string;
  focusedTargetId?: string;
  visibleErrors: string[];
  clientServerMode?: string;
  knownTargetsOnRoute: PasdUiTarget[];
  honesty: string;
} {
  const mod = moduleForRoute(input.route);
  const knownTargetsOnRoute = listPasdUiTargets().filter((t) => {
    if (!t.route) return false;
    if (t.route === '/') return input.route === '/' || input.route === '';
    return input.route === t.route || input.route.startsWith(`${t.route}/`);
  });
  return {
    route: input.route,
    moduleId: mod?.id,
    moduleLabel: mod?.termKey,
    appVersion: input.appVersion,
    tab: input.tab,
    dialog: input.dialog,
    focusedTargetId: input.focusedTargetId,
    visibleErrors: (input.visibleErrors ?? []).slice(0, 8),
    clientServerMode: input.clientServerMode,
    knownTargetsOnRoute,
    honesty:
      'Read-only UI context for PASD Support. Excludes credentials, tokens, private field values and unrelated records.',
  };
}

export function suggestTargetsFromText(text: string, limit = 5): PasdUiTarget[] {
  const lower = text.toLowerCase();
  const scored = listPasdUiTargets().map((t) => {
    let score = 0;
    if (lower.includes(t.id.toLowerCase())) score += 10;
    for (const word of t.label.toLowerCase().split(/\s+/)) {
      if (word.length > 3 && lower.includes(word)) score += 2;
    }
    if (t.moduleId && lower.includes(t.moduleId.replace(/-/g, ' '))) score += 3;
    return { t, score };
  }).filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored.map((r) => r.t);
}

/** Modules list for diagnostics — not a second registry. */
export function listModuleRoutesForSupport(): Array<{ id: string; route: string }> {
  return LIBRARY_MODULES.map((m) => ({ id: m.id, route: m.route }));
}
