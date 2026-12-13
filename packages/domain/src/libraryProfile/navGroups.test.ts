import { describe, expect, it } from 'vitest';
import { LIBRARY_MODULES, chromeModules, navigationModules } from './modules.js';
import { NAV_GROUPS, navGroupForModule } from './navGroups.js';

describe('navGroups', () => {
  it('covers every sidebar (non-chrome) module exactly once', () => {
    const sidebarIds = LIBRARY_MODULES.filter((m) => !m.chromeOnly).map((m) => m.id);
    const grouped = NAV_GROUPS.flatMap((g) => [...g.moduleIds]);
    expect([...grouped].sort()).toEqual([...sidebarIds].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it('keeps Settings chrome-only and out of sidebar navigation', () => {
    expect(chromeModules().some((m) => m.id === 'settings')).toBe(true);
    const nav = navigationModules(null, { demo: true });
    expect(nav.some((m) => m.id === 'settings')).toBe(false);
    expect(navGroupForModule('settings')).toBeUndefined();
    expect(navGroupForModule('workforce')).toBe('command');
    expect(navGroupForModule('wiki')).toBe('knowledge');
    expect(navGroupForModule('ai')).toBe('org');
  });
});
