import fs from 'node:fs';
import path from 'node:path';
import { readLibraryProfile } from '../libraryProfile/io.js';
import { LIBRARY_MODULES } from '../libraryProfile/modules.js';

/**
 * What each section needs before it can be shown in a demo. The UI test opens every
 * enabled section and checks the same minimums against what is on screen.
 */
export type CoverageSource = {
  /** What is counted. */
  label: string;
  /** Library-relative glob-like description, for people. */
  location: string;
  minimum: number;
  count: (root: string) => number;
};

export type CoverageSection = {
  moduleId: string;
  route: string;
  /** Selector of the page root in the renderer. */
  pageSelector: string;
  /** Text that means the section is empty. Must not appear for an enabled section. */
  emptyStates: string[];
  sources: CoverageSource[];
  /** How the user interacts with the content. */
  interactions: string[];
  /** Profile settings that change this section. */
  configuration: string[];
};

export type CoverageResult = {
  moduleId: string;
  route: string;
  visible: boolean;
  ok: boolean;
  sources: Array<{ label: string; count: number; minimum: number; ok: boolean }>;
};

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

function listFiles(dir: string, predicate: (name: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, predicate));
    else if (predicate(entry.name)) out.push(full);
  }
  return out;
}

const isEntityFile = (name: string) => /^MMG-[A-Z]+-[0-9A-Z]{26}\.json$/.test(name);
const countEntities = (relative: string) => (root: string) => listFiles(path.join(root, relative), isEntityFile).length;
const countNamed = (relative: string, file: string) => (root: string) => listFiles(path.join(root, relative), (name) => name === file).length;
const countMarkdown = (relative: string) => (root: string) => listFiles(path.join(root, relative), (name) => name.endsWith('.md')).length;

function storeArray(relative: string, key: string) {
  return (root: string) => {
    const value = readJson(path.join(root, relative)) as Record<string, unknown> | undefined;
    const list = value?.[key];
    return Array.isArray(list) ? list.length : 0;
  };
}

function projectFiles(root: string): string[] {
  const ip = path.join(root, 'ip');
  if (!fs.existsSync(ip)) return [];
  return fs.readdirSync(ip).flatMap((slug) => listFiles(path.join(ip, slug, 'projects'), isEntityFile));
}

function tasks(root: string): Array<Record<string, unknown>> {
  return listFiles(path.join(root, 'tasks'), isEntityFile)
    .map((file) => readJson(file) as Record<string, unknown> | undefined)
    .filter((row): row is Record<string, unknown> => !!row);
}

export const DEMO_COVERAGE_MATRIX: readonly CoverageSection[] = [
  {
    moduleId: 'dashboard',
    route: '/',
    pageSelector: 'main',
    emptyStates: ['Nothing needs attention.'],
    sources: [
      { label: 'Projects', location: 'ip/*/projects', minimum: 6, count: (root) => projectFiles(root).length },
      { label: 'Open tasks', location: 'tasks', minimum: 10, count: (root) => tasks(root).filter((row) => row.status !== 'completed' && row.status !== 'cancelled').length },
    ],
    interactions: ['Open a widget’s records', 'Start a scenario'],
    configuration: ['dashboard.widgets', 'identity'],
  },
  {
    moduleId: 'scenarios',
    route: '/scenarios',
    pageSelector: 'main',
    emptyStates: ['No scenarios'],
    sources: [{ label: 'Scenarios', location: 'demo/scenarios.json', minimum: 6, count: storeArray(path.join('demo', 'scenarios.json'), 'scenarios') }],
    interactions: ['Start in guided, manual, deterministic or live AI mode', 'Verify', 'Reset'],
    configuration: [],
  },
  {
    moduleId: 'workforce',
    route: '/workforce',
    pageSelector: '[data-testid="workforce-page"]',
    emptyStates: ['No employees yet'],
    sources: [
      { label: 'Employees', location: 'workforce/employees', minimum: 6, count: countEntities(path.join('workforce', 'employees')) },
      { label: 'Positions', location: 'workforce/positions', minimum: 6, count: countEntities(path.join('workforce', 'positions')) },
      { label: 'Units', location: 'workforce/units', minimum: 3, count: countEntities(path.join('workforce', 'units')) },
      { label: 'Activity', location: 'workforce/events', minimum: 15, count: countEntities(path.join('workforce', 'events')) },
      { label: 'Decision Journal', location: 'workforce/decisions', minimum: 5, count: (root) => listFiles(path.join(root, 'workforce', 'decisions'), (name) => name.endsWith('.json')).length },
      { label: 'Assumptions', location: 'workforce/assumptions/registry.json', minimum: 5, count: storeArray(path.join('workforce', 'assumptions', 'registry.json'), 'assumptions') },
      { label: 'Opportunities', location: 'workforce/strategic-opportunities/registry.json', minimum: 4, count: storeArray(path.join('workforce', 'strategic-opportunities', 'registry.json'), 'opportunities') },
      { label: 'Approvals', location: 'workforce/hitl/authorisations.json', minimum: 5, count: storeArray(path.join('workforce', 'hitl', 'authorisations.json'), 'actions') },
      { label: 'Model evaluations', location: 'workforce/model-evaluations', minimum: 4, count: (root) => listFiles(path.join(root, 'workforce', 'model-evaluations'), (name) => name.endsWith('.json')).length },
    ],
    interactions: ['Open an employee', 'Review an approval', 'Delegate work'],
    configuration: ['navigation.defaultWorkforceView', 'terminology.employees'],
  },
  {
    moduleId: 'skills',
    route: '/skills',
    pageSelector: 'main',
    emptyStates: ['No skills yet'],
    sources: [{ label: 'Skills', location: 'workforce/skills/*/record.json', minimum: 6, count: countNamed(path.join('workforce', 'skills'), 'record.json') }],
    interactions: ['Assign a skill', 'Check compatibility'],
    configuration: [],
  },
  {
    moduleId: 'ip',
    route: '/ip',
    pageSelector: 'main',
    emptyStates: ['No IP yet'],
    sources: [
      { label: 'IP records', location: 'ip/*/ip.json', minimum: 1, count: countNamed('ip', 'ip.json') },
      { label: 'Assets', location: 'ip/*/assets/*/asset.json', minimum: 1, count: countNamed('ip', 'asset.json') },
    ],
    interactions: ['Open an asset'],
    configuration: ['terminology.ip'],
  },
  {
    moduleId: 'wiki',
    route: '/wiki',
    pageSelector: 'main',
    emptyStates: ['No pages yet'],
    sources: [
      { label: 'Wiki pages', location: 'knowledge-vault/**/*.md', minimum: 30, count: countMarkdown('knowledge-vault') },
      { label: 'Source documents', location: 'documents/**/*.md', minimum: 12, count: countMarkdown('documents') },
    ],
    interactions: ['Read a page', 'Follow a cross-reference'],
    configuration: [],
  },
  {
    moduleId: 'projects',
    route: '/projects',
    pageSelector: 'main',
    emptyStates: ['No projects yet'],
    sources: [{ label: 'Projects', location: 'ip/*/projects', minimum: 8, count: (root) => projectFiles(root).length }],
    interactions: ['Open a project', 'Filter by status'],
    configuration: ['navigation.defaultProjectFilter', 'terminology.projects'],
  },
  {
    moduleId: 'tasks',
    route: '/tasks',
    pageSelector: 'main',
    emptyStates: ['No tasks yet'],
    sources: [{ label: 'Tasks', location: 'tasks', minimum: 60, count: (root) => tasks(root).length }],
    interactions: ['Open a task', 'Change status', 'Follow a dependency'],
    configuration: ['terminology.tasks'],
  },
  {
    moduleId: 'boards',
    route: '/boards',
    pageSelector: 'main',
    emptyStates: ['No tasks'],
    sources: [{ label: 'Tasks in progress or blocked', location: 'tasks', minimum: 5, count: (root) => tasks(root).filter((row) => row.status === 'in_progress' || row.status === 'blocked').length }],
    interactions: ['Move a card'],
    configuration: [],
  },
  {
    moduleId: 'gantt',
    route: '/gantt',
    pageSelector: 'main',
    emptyStates: ['No tasks match these filters'],
    sources: [
      {
        label: 'Dated tasks with start/due or schedule',
        location: 'tasks',
        minimum: 10,
        count: (root) =>
          tasks(root).filter(
            (row) =>
              typeof row.startAt === 'string' ||
              typeof row.dueAt === 'string' ||
              typeof row.scheduledStart === 'string',
          ).length,
      },
    ],
    interactions: ['Filter by sprint', 'Edit bar dates', 'Follow a dependency marker'],
    configuration: [],
  },
  {
    moduleId: 'calendar',
    route: '/calendar',
    pageSelector: 'main',
    emptyStates: ['Nothing scheduled'],
    sources: [{ label: 'Dated tasks', location: 'tasks', minimum: 20, count: (root) => tasks(root).filter((row) => typeof row.dueAt === 'string' || typeof row.scheduledStart === 'string').length }],
    interactions: ['Open a dated item'],
    configuration: ['identity.timeZone', 'identity.dateFormat'],
  },
  {
    moduleId: 'campaigns',
    route: '/campaigns',
    pageSelector: 'main',
    emptyStates: ['No campaigns yet'],
    sources: [
      { label: 'Campaigns', location: 'ip/*/campaigns/*/campaign.json', minimum: 1, count: countNamed('ip', 'campaign.json') },
      { label: 'Posts', location: 'ip/*/assets/*/promotions', minimum: 3, count: (root) => listFiles(path.join(root, 'ip'), isEntityFile).filter((file) => file.includes(`${path.sep}promotions${path.sep}`)).length },
    ],
    interactions: ['Open a campaign', 'Send a draft for approval'],
    configuration: ['terminology.campaigns'],
  },
  {
    moduleId: 'news',
    route: '/news',
    pageSelector: '[data-testid="news-intelligence-page"]',
    emptyStates: ['No news yet'],
    sources: [
      { label: 'Feeds', location: 'workforce/news-intelligence/registry.json', minimum: 3, count: storeArray(path.join('workforce', 'news-intelligence', 'registry.json'), 'feeds') },
      { label: 'Stories', location: 'workforce/news-intelligence/registry.json', minimum: 12, count: storeArray(path.join('workforce', 'news-intelligence', 'registry.json'), 'items') },
      { label: 'Digests', location: 'workforce/news-intelligence/registry.json', minimum: 1, count: storeArray(path.join('workforce', 'news-intelligence', 'registry.json'), 'digests') },
    ],
    interactions: ['Save a story', 'Read a digest'],
    configuration: [],
  },
  {
    moduleId: 'channels',
    route: '/channels',
    pageSelector: '[data-testid="channel-intelligence-page"]',
    emptyStates: [],
    sources: [],
    interactions: ['Compare channels'],
    configuration: [],
  },
  {
    moduleId: 'metrics',
    route: '/metrics',
    pageSelector: 'main',
    emptyStates: ['No metrics yet'],
    sources: [
      { label: 'Metric definitions', location: 'metrics/definitions', minimum: 5, count: countEntities(path.join('metrics', 'definitions')) },
      { label: 'Observations', location: 'metrics/observations', minimum: 30, count: countEntities(path.join('metrics', 'observations')) },
    ],
    interactions: ['Open a metric'],
    configuration: ['identity.palette.chart'],
  },
  {
    moduleId: 'reports',
    route: '/reports',
    pageSelector: 'main',
    emptyStates: [],
    sources: [{ label: 'Tasks to report on', location: 'tasks', minimum: 20, count: (root) => tasks(root).length }],
    interactions: ['Generate a report'],
    configuration: [],
  },
  {
    moduleId: 'search',
    route: '/search',
    pageSelector: 'main',
    emptyStates: [],
    sources: [
      { label: 'Contacts and organisations', location: 'contacts', minimum: 15, count: countEntities('contacts') },
      { label: 'Decisions', location: 'operations/decisions', minimum: 15, count: countEntities(path.join('operations', 'decisions')) },
    ],
    interactions: ['Search records'],
    configuration: [],
  },
  {
    moduleId: 'ai',
    route: '/ai',
    pageSelector: 'main',
    emptyStates: [],
    sources: [],
    interactions: ['Ask the Chief of Staff'],
    configuration: [],
  },
  {
    moduleId: 'media',
    route: '/media',
    pageSelector: 'main',
    emptyStates: ['No media yet'],
    sources: [{
      label: 'Media Manager registry',
      location: 'media/manager/',
      minimum: 0,
      count: (root) => (fs.existsSync(path.join(root, 'media', 'manager')) ? 1 : 0),
    }],
    interactions: ['Import', 'Search', 'Run generator action', 'Open collection'],
    configuration: [],
  },
  {
    moduleId: 'screenshots',
    route: '/screenshots',
    pageSelector: 'main',
    emptyStates: ['No screenshots yet'],
    sources: [{
      label: 'Screenshots store',
      location: 'media/screenshots/',
      minimum: 0,
      count: (root) => (fs.existsSync(path.join(root, 'media', 'screenshots')) ? 1 : 0),
    }],
    interactions: ['Capture', 'Open draft', 'Send to Cosner'],
    configuration: ['screenshotShortcut', 'screenshotCaptureMode'],
  },
  {
    moduleId: 'settings',
    route: '/settings',
    pageSelector: 'main',
    emptyStates: [],
    sources: [{ label: 'Library profile', location: 'library-profile.json', minimum: 1, count: (root) => (fs.existsSync(path.join(root, 'library-profile.json')) ? 1 : 0) }],
    interactions: ['Edit library identity'],
    configuration: ['identity', 'navigation', 'terminology', 'dashboard'],
  },
];

/** Sections with no coverage entry. Every demo must hide these; `tests/demo-libraries.test.ts` checks it. */
export function uncoveredModules(): string[] {
  const covered = new Set(DEMO_COVERAGE_MATRIX.map((item) => item.moduleId));
  return LIBRARY_MODULES.filter((item) => !covered.has(item.id)).map((item) => item.id);
}

/** Hidden sections are skipped: an organisation that does not use a section hides it instead of filling it. */
export function demoCoverageAudit(root: string): CoverageResult[] {
  const { profile } = readLibraryProfile(root);
  const visible = profile.navigation.visibleModules;
  return DEMO_COVERAGE_MATRIX.map((section) => {
    const module = LIBRARY_MODULES.find((item) => item.id === section.moduleId);
    const shown = !visible || !!module?.required || !!module?.demoOnly || visible.includes(section.moduleId);
    const sources = section.sources.map((source) => {
      const count = source.count(root);
      return { label: source.label, count, minimum: source.minimum, ok: count >= source.minimum };
    });
    return { moduleId: section.moduleId, route: section.route, visible: shown, ok: !shown || sources.every((item) => item.ok), sources };
  });
}
