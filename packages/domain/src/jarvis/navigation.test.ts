import { describe, expect, it } from 'vitest';
import { LIBRARY_MODULES } from '../libraryProfile/modules.js';
import { PHONE_MODULE_SURFACES } from '../libraryProfile/phoneModules.js';
import {
  ALLOWED_STATIC_PATHS,
  PATH_ALIASES,
  describeBccScreen,
  inferAutoNavigationRoute,
  inferRouteFromJarvisTool,
  mapDesktopRouteToPhone,
  validateJarvisNavigationRoute,
} from './navigation.js';

describe('Jarvis universal navigation — LIBRARY_MODULES conformance', () => {
  it('allows EVERY route in LIBRARY_MODULES without drift', () => {
    expect(LIBRARY_MODULES.length).toBeGreaterThanOrEqual(4);
    for (const mod of LIBRARY_MODULES) {
      expect(ALLOWED_STATIC_PATHS.has(mod.route), `Missing from ALLOWED_STATIC_PATHS: ${mod.route}`).toBe(true);
      const result = validateJarvisNavigationRoute(mod.route);
      expect(result.ok, `LIBRARY_MODULES route rejected: ${mod.route}`).toBe(true);
      if (result.ok) {
        expect(result.route).toBe(mod.route);
        expect(result.label.length).toBeGreaterThan(0);
      }
    }
  });

  it('allows /settings and all entity detail routes', () => {
    const detailRoutes: Array<[string, string]> = [
      ['/settings', 'Settings'],
      ['/settings/ai', 'Settings → Ai'],
      ['/tasks/MMG-TASK-123', 'Tasks → Task Detail'],
      ['/ip/ip-emberforge', 'IP Explorer → IP Detail'],
      ['/assets/asset-hero-banner', 'IP Explorer → Asset Detail'],
      ['/projects/proj-launch', 'Projects → Project Detail'],
      ['/campaigns/camp-q4', 'Marketing → Campaign'],
      ['/blogs/meaningfulness', 'Blogs'],
      ['/blogs/meaningfulness/post-01', 'Blogs'],
    ];

    for (const [route, expectedLabel] of detailRoutes) {
      const result = validateJarvisNavigationRoute(route);
      expect(result.ok, `Detail route rejected: ${route}`).toBe(true);
      if (result.ok) {
        expect(result.route).toBe(route);
        expect(result.label).toBe(expectedLabel);
      }
    }
  });

  it('rejects external URLs, traversal, unknown routes, and unsafe query params', () => {
    const unsafe = [
      '',
      'https://evil.example/wiki',
      'javascript:alert(1)',
      '//evil.example/tasks',
      '/wiki/../settings',
      '/tasks\\evil',
      '/wiki#anchor',
      '/phone',
      '/unknown-screen',
      '/workforce?redirect=https://evil.example',
      '/tasks/bad id with spaces',
      'wiki',
    ];
    for (const bad of unsafe) {
      expect(validateJarvisNavigationRoute(bad).ok, `Should reject: ${bad}`).toBe(false);
    }
  });
});

describe('Jarvis navigation — rich aliases & sub-tab shortcuts', () => {
  it('normalizes every PATH_ALIASES entry to a valid canonical BCC route', () => {
    for (const [alias, expectedTarget] of Object.entries(PATH_ALIASES)) {
      const res = validateJarvisNavigationRoute(alias);
      expect(res.ok, `Alias failed validation: ${alias} -> ${expectedTarget}`).toBe(true);
      if (res.ok) {
        expect(res.route).toBe(expectedTarget);
      }
    }
  });

  it('maps key sub-tab and module aliases accurately', () => {
    const cases: Array<[string, string, string]> = [
      ['/organization', '/workforce?tab=organization', 'Workforce → Org Chart'],
      ['/org-chart', '/workforce?tab=organization', 'Workforce → Org Chart'],
      ['/worklog', '/workforce?tab=work&sub=worklog', 'Workforce → Work Log'],
      ['/work-log', '/workforce?tab=work&sub=worklog', 'Workforce → Work Log'],
      ['/attention', '/workforce?tab=work&sub=attention', 'Workforce → Attention'],
      ['/model-router', '/ai', 'AI'],
      ['/model-intelligence', '/ai', 'AI'],
      ['/kanban', '/boards', 'Board'],
      ['/board?projectId=proj-9', '/boards?projectId=proj-9', 'Board → Project'],
      ['/timeline', '/gantt', 'Gantt'],
      ['/folio', '/news', 'News'],
      ['/agenda', '/calendar', 'Calendar'],
      ['/global-tracker', '/tracker', 'Global Tracker'],
    ];

    for (const [input, expectedRoute, expectedLabel] of cases) {
      const res = validateJarvisNavigationRoute(input);
      expect(res.ok, `Failed: ${input}`).toBe(true);
      if (res.ok) {
        expect(res.route).toBe(expectedRoute);
        expect(res.label).toBe(expectedLabel);
      }
    }
  });

  it('infers auto-navigation routes from natural spoken/typed owner phrases', () => {
    const utterances: Array<[string, string]> = [
      ['Open the org chart', '/workforce?tab=organization'],
      ['Show me the organization view', '/workforce?tab=organization'],
      ['Go to Work Log', '/workforce?tab=work&sub=worklog'],
      ['Switch to Model Router', '/ai'],
      ['Open Model Intelligence', '/ai'],
      ['Show the kanban board', '/boards'],
      ['Pull up the Gantt timeline', '/gantt'],
      ['Open News Folio', '/news'],
      ['Show my agenda', '/calendar'],
      ['Open screenshots', '/screenshots'],
      ['Take me to Global Tracker', '/tracker'],
      ['Open Executive Command', '/executive-command'],
      ['Switch to Mission Control', '/mission-control'],
      ['Open Video Studio', '/video-studio'],
      ['Open Media Manager', '/media'],
      ['Open Creative Studio', '/creative'],
      ['Show Review Board', '/review-board'],
      ['Open Meeting Room', '/meeting-room'],
      ['Open Application Studio', '/application-studio'],
      ['Switch to Scenario Lab', '/scenario-lab'],
      ['Open Memory Explorer', '/memory-explorer'],
      ['Show Email Intelligence', '/email-intelligence'],
      ['Open Business Operations', '/business-operations'],
      ['Open Capability Discovery', '/capability-discovery'],
      ['Show Daily Checks', '/daily-checks'],
      ['Open Jobs', '/jobs'],
      ['Open Channels', '/channels'],
      ['Show Coverage', '/coverage'],
      ['Open Metrics', '/metrics'],
      ['Open Reports', '/reports'],
      ['Show Skills', '/skills'],
      ['Open Deliverables', '/deliverables'],
      ['Open Documents', '/documents'],
      ['Open Search', '/search'],
      ['Go to Settings', '/settings'],
    ];

    for (const [phrase, expectedRoute] of utterances) {
      const inferred = inferAutoNavigationRoute(phrase);
      expect(inferred, `Expected route for "${phrase}"`).not.toBeNull();
      expect(inferred?.route).toBe(expectedRoute);
    }
  });

  it('does not auto-navigate on opt-out phrases or casual non-navigation mentions', () => {
    expect(inferAutoNavigationRoute("Don't navigate away, just tell me about the board")).toBeNull();
    expect(inferAutoNavigationRoute('Stay here and summarize the wiki')).toBeNull();
    expect(inferAutoNavigationRoute('What is the weather like today?')).toBeNull();
    expect(inferAutoNavigationRoute('The calendar looks busy next month')).toBeNull();
  });

  it('infers canonical routes from Jarvis BCC tool calls', () => {
    expect(inferRouteFromJarvisTool('listBoard', { projectId: 'proj-1' })?.route).toBe('/boards?projectId=proj-1');
    expect(inferRouteFromJarvisTool('listCalendarEvents', { date: '2026-12-09' })?.route).toBe('/calendar?date=2026-12-09');
    expect(inferRouteFromJarvisTool('listWorkLog')?.route).toBe('/workforce?tab=work&sub=worklog');
    expect(inferRouteFromJarvisTool('getWorkforceOrgChart')?.route).toBe('/workforce?tab=organization');
    expect(inferRouteFromJarvisTool('getTask', { id: 'TASK-7' })?.route).toBe('/tasks/TASK-7');
    expect(inferRouteFromJarvisTool('getMissionControlSummary')?.route).toBe('/mission-control');
    expect(inferRouteFromJarvisTool('searchWiki', { query: 'deploy' })?.route).toBe('/wiki');
    expect(inferRouteFromJarvisTool('getNewsFolioSummary')?.route).toBe('/news');
    expect(inferRouteFromJarvisTool('refreshNewsFolio')?.route).toBe('/news');
    expect(inferRouteFromJarvisTool('getLibraryOverview')).toBeNull();
  });
});

describe.skip('Jarvis Phone route mapping (ATF is desktop-only)', () => {
  it('maps every Phone-supported LIBRARY_MODULES surface to its /phone/* route', () => {
    const libraryRouteById = new Map(LIBRARY_MODULES.map((m) => [m.id, m.route]));
    for (const surface of PHONE_MODULE_SURFACES) {
      const desktopRoute = libraryRouteById.get(surface.moduleId);
      if (!desktopRoute) continue; // phone-only surface like approvals
      const mapped = mapDesktopRouteToPhone(desktopRoute);
      expect(mapped.supported, `Expected Phone support for ${desktopRoute}`).toBe(true);
      if (mapped.supported) {
        expect(mapped.phoneRoute).toBe(surface.phoneRoute);
      }
    }
  });

  it('maps composite routes, sub-tabs, and entity detail routes onto Phone', () => {
    expect(mapDesktopRouteToPhone('/')).toMatchObject({ supported: true, phoneRoute: '/phone/dashboard' });
    expect(mapDesktopRouteToPhone('/workforce')).toMatchObject({ supported: true, phoneRoute: '/phone' });
    expect(mapDesktopRouteToPhone('/workforce?tab=organization')).toMatchObject({
      supported: true,
      phoneRoute: '/phone',
    });
    expect(mapDesktopRouteToPhone('/workforce?tab=work&sub=attention')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/approvals',
    });
    expect(mapDesktopRouteToPhone('/workforce?attention=att-42')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/approvals?attention=att-42',
    });
    expect(mapDesktopRouteToPhone('/tasks/TASK-99')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/tasks?taskId=TASK-99',
    });
    expect(mapDesktopRouteToPhone('/boards?projectId=proj-1')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/boards?projectId=proj-1',
    });
    expect(mapDesktopRouteToPhone('/calendar?date=2026-12-09')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/calendar?date=2026-12-09',
    });
    expect(mapDesktopRouteToPhone('/gantt?sprintId=sp-2')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/gantt?sprintId=sp-2',
    });
    expect(mapDesktopRouteToPhone('/search?q=roadmap')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/search?q=roadmap',
    });
    expect(mapDesktopRouteToPhone('/memory-explorer')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/memory',
    });
    expect(mapDesktopRouteToPhone('/ip/ip-1')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/projects',
    });
    expect(mapDesktopRouteToPhone('/assets/asset-1')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/projects',
    });
    expect(mapDesktopRouteToPhone('/media')).toMatchObject({
      supported: true,
      phoneRoute: '/phone/media',
    });
  });

  it('returns a clear non-fatal notice for Desktop-only screens with no Phone view', () => {
    const desktopOnly = [
      '/settings',
      '/ai',
      '/tracker',
      '/executive-command',
      '/mission-control',
      '/application-studio',
      '/creative',
      '/meeting-room',
      '/scenario-lab',
      '/email-intelligence',
      '/business-operations',
      '/capability-discovery',
      '/screenshots',
      '/documents',
      '/skills',
    ];

    for (const route of desktopOnly) {
      const mapped = mapDesktopRouteToPhone(route);
      expect(mapped.supported, `Expected desktop-only notice for ${route}`).toBe(false);
      if (!mapped.supported) {
        expect(mapped.desktopRoute).toBe(route);
        expect(mapped.notice).toMatch(/Desktop BCC/i);
      }
    }
  });

  it('describes asset detail screens accurately', () => {
    expect(describeBccScreen('/assets/asset-1')).toEqual({
      pathname: '/assets/asset-1',
      label: 'IP Explorer → Asset Detail',
    });
  });
});
