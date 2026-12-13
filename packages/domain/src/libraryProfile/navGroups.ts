/**
 * Sidebar navigation groups (icon tabs).
 * Everything listed here is an agent-operational surface.
 * Settings is chrome-only (top bar) — not a sidebar module.
 */

export type NavGroupId =
  | 'command'
  | 'knowledge'
  | 'org'
  | 'studio'
  | 'work'
  | 'market';

export type NavGroupDef = {
  id: NavGroupId;
  /** Short label for tooltips / aria. */
  label: string;
  /** One-line description for tooltip. */
  description: string;
  /** Module ids belonging to this group (order within the sidebar list). */
  moduleIds: readonly string[];
};

/**
 * ATF v1: Run (QA team + Jarvis) and Setup (models, skills).
 * Unused group ids remain for AppShell icon maps.
 */
export const NAV_GROUPS: readonly NavGroupDef[] = [
  {
    id: 'command',
    label: 'Run',
    description: 'Tests, QA workforce, and Jarvis',
    moduleIds: ['tests', 'flows', 'workforce', 'jarvis'],
  },
  {
    id: 'knowledge',
    label: 'Wiki',
    description: 'Software manuals and category knowledge',
    moduleIds: ['wiki'],
  },
  {
    id: 'org',
    label: 'Setup',
    description: 'Models, routing, skills',
    moduleIds: ['ai', 'skills'],
  },
];

const MODULE_TO_GROUP = new Map<string, NavGroupId>();
for (const group of NAV_GROUPS) {
  for (const moduleId of group.moduleIds) {
    MODULE_TO_GROUP.set(moduleId, group.id);
  }
}

export function navGroupById(id: string): NavGroupDef | undefined {
  return NAV_GROUPS.find((g) => g.id === id);
}

export function navGroupForModule(moduleId: string): NavGroupId | undefined {
  return MODULE_TO_GROUP.get(moduleId);
}

export function defaultNavGroupId(): NavGroupId {
  return 'command';
}
