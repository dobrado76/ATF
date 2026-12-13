import type { DashboardWidgetConfig, LibraryProfile } from './types.js';

export type DashboardWidgetDefinition = {
  id: string;
  title: string;
  /** What the widget reads. Every widget reads live library data. */
  source: string;
  demoOnly?: boolean;
};

export const DASHBOARD_WIDGETS: readonly DashboardWidgetDefinition[] = [
  { id: 'identity', title: 'About this organisation', source: 'Library profile' },
  { id: 'scenarios', title: 'Demo scenarios', source: 'Demo scenarios in this library', demoOnly: true },
  { id: 'shortcuts', title: 'Shortcuts', source: 'Library profile shortcuts' },
  { id: 'library', title: 'Library', source: 'IP, assets, projects and campaigns' },
  { id: 'tasks', title: 'Tasks', source: 'Tasks and task analytics' },
  { id: 'board', title: 'Board', source: 'Board tasks' },
  { id: 'calendar', title: 'Calendar', source: 'Scheduled tasks' },
  { id: 'projects', title: 'Projects', source: 'Projects' },
  { id: 'records', title: 'Records', source: 'Contacts, organisations and decisions' },
  { id: 'coverage', title: 'Coverage', source: 'Coverage analysis' },
  { id: 'campaigns', title: 'Campaigns', source: 'Campaigns, publications and promotions' },
  { id: 'jobs', title: 'Jobs', source: 'Job requests and engagements' },
  { id: 'validation', title: 'Validation', source: 'Library validation findings' },
  { id: 'metrics', title: 'Metrics', source: 'Metric observations' },
  { id: 'attention', title: 'Needs attention', source: 'Attention queue' },
];

/** The dashboard MCC shows when a library has not configured one. */
export const DEFAULT_DASHBOARD_WIDGETS: readonly string[] = [
  'library',
  'tasks',
  'board',
  'calendar',
  'coverage',
  'projects',
  'campaigns',
  'jobs',
  'validation',
  'metrics',
  'attention',
];

const KNOWN = new Set(DASHBOARD_WIDGETS.map((item) => item.id));

export function dashboardWidgets(profile: LibraryProfile | null, options: { demo: boolean }): DashboardWidgetConfig[] {
  const configured = profile?.dashboard.widgets;
  const rows = configured?.length ? configured : DEFAULT_DASHBOARD_WIDGETS.map((id) => ({ id }));
  return rows.filter((row) => {
    if (!KNOWN.has(row.id)) return false;
    const definition = DASHBOARD_WIDGETS.find((item) => item.id === row.id);
    return !definition?.demoOnly || options.demo;
  });
}
