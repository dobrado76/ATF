/**
 * Maps MCC UI surfaces to whether workforce agents may use matching tools.
 * Sidebar screens are human navigation; agents never click routes — they call tools.
 * Configuration / secrets screens stay human-only.
 */

export type AiSurfaceAccess = 'agent_tools' | 'human_only';

export type AiSurface = {
  /** Stable id used in docs and UI. */
  id: string;
  /** Match pathname (hash route without #). Longest prefix wins. */
  routePrefix: string;
  label: string;
  access: AiSurfaceAccess;
  /** Short note for tooltips. */
  note: string;
};

/**
 * Order matters: more specific prefixes must appear before broader ones
 * (e.g. `/soe/.../configure` before `/soe`).
 */
export const AI_SURFACES: readonly AiSurface[] = [
  {
    id: 'settings',
    routePrefix: '/settings',
    label: 'Settings',
    access: 'human_only',
    note: 'Credentials, library path, integrations, and recovery stay human-only.',
  },
  {
    id: 'soe-configure',
    routePrefix: '/soe/*/configure',
    label: 'SOE configure',
    access: 'human_only',
    note: 'Bucket credentials and SOE connection settings are human-only.',
  },
  {
    id: 'blog-configure',
    routePrefix: '/blogs/*/configure',
    label: 'Blog configure',
    access: 'human_only',
    note: 'Blog transport credentials and configure screens are human-only.',
  },
  {
    id: 'blog-new',
    routePrefix: '/blogs/new',
    label: 'New blog',
    access: 'human_only',
    note: 'Creating a blog connection is configuration.',
  },
  { id: 'tracker', routePrefix: '/tracker', label: 'Global Tracker', access: 'agent_tools', note: 'Agents may read cross-library operational state in scope.' },
  { id: 'dashboard', routePrefix: '/', label: 'Dashboard', access: 'agent_tools', note: 'Operational summary is in agent scope.' },
  { id: 'ip', routePrefix: '/ip', label: 'IP Explorer', access: 'agent_tools', note: 'IP and works are operational library entities.' },
  { id: 'assets', routePrefix: '/assets', label: 'Assets', access: 'agent_tools', note: 'Assets are operational library entities.' },
  { id: 'documents', routePrefix: '/documents', label: 'Documents', access: 'agent_tools', note: 'Document browsing is operational (not Settings Dropbox config).' },
  { id: 'wiki', routePrefix: '/wiki', label: 'Wiki', access: 'agent_tools', note: 'Agents may search, read, and propose wiki changes in scope.' },
  { id: 'blogs', routePrefix: '/blogs', label: 'Blogs', access: 'agent_tools', note: 'Draft and publish on allowlisted blogs; configure stays human-only.' },
  { id: 'soe', routePrefix: '/soe', label: 'SOE', access: 'agent_tools', note: 'Agents may read and edit SOE working-copy records; configure is human-only.' },
  { id: 'workforce', routePrefix: '/workforce', label: 'Workforce', access: 'agent_tools', note: 'Assignments and proposals are operational; credential secrets stay human-only.' },
  { id: 'skills', routePrefix: '/skills', label: 'Skills', access: 'agent_tools', note: 'Skills content may be used; bank administration is still human-gated.' },
  { id: 'creative', routePrefix: '/creative', label: 'Creative Studio', access: 'agent_tools', note: 'Universal Media Services; Design specialists coordinate complex productions. Publishing still needs HITL.' },
  { id: 'media', routePrefix: '/media', label: 'Media Manager', access: 'agent_tools', note: 'Canonical multimedia catalog; generators register outputs here. Agents use asset ids, not provider temp paths.' },
  { id: 'screenshots', routePrefix: '/screenshots', label: 'Screenshots', access: 'agent_tools', note: 'Specialised capture workflow; assets are the same Media Manager screenshot collection.' },
  { id: 'projects', routePrefix: '/projects', label: 'Projects', access: 'agent_tools', note: 'Agents may list, create, and update projects.' },
  { id: 'tasks', routePrefix: '/tasks', label: 'Tasks', access: 'agent_tools', note: 'Agents may create and update tasks.' },
  { id: 'boards', routePrefix: '/boards', label: 'Board', access: 'agent_tools', note: 'Agents may move cards via status transitions.' },
  { id: 'gantt', routePrefix: '/gantt', label: 'Gantt', access: 'agent_tools', note: 'Agents may read the Gantt; date edits go through the same task fields as Calendar.' },
  { id: 'sprints', routePrefix: '/sprints', label: 'Sprints', access: 'agent_tools', note: 'Agents may inspect sprint windows and backlog membership.' },
  { id: 'calendar', routePrefix: '/calendar', label: 'Calendar', access: 'agent_tools', note: 'Agents may schedule tasks on the calendar.' },
  { id: 'daily-checks', routePrefix: '/daily-checks', label: 'Daily Checks', access: 'agent_tools', note: 'Operational done-tracking; domain setup in Settings stays human-only.' },
  { id: 'jobs', routePrefix: '/jobs', label: 'Jobs', access: 'agent_tools', note: 'Job requests and proposals are operational.' },
  { id: 'marketing', routePrefix: '/campaigns', label: 'Marketing', access: 'agent_tools', note: 'Campaigns and promotions are operational; provider keys stay in Settings.' },
  { id: 'news', routePrefix: '/news', label: 'News', access: 'agent_tools', note: 'Agents may read and curate news; publishing still requires HITL approval.' },
  { id: 'channels', routePrefix: '/channels', label: 'Channels', access: 'agent_tools', note: 'Agents may explore channel coverage and opportunities; public engagement still requires HITL.' },
  { id: 'coverage', routePrefix: '/coverage', label: 'Coverage', access: 'agent_tools', note: 'Coverage is operational library state.' },
  { id: 'metrics', routePrefix: '/metrics', label: 'Metrics', access: 'agent_tools', note: 'Metrics are operational.' },
  { id: 'reports', routePrefix: '/reports', label: 'Reports', access: 'agent_tools', note: 'Reports are operational.' },
  { id: 'import', routePrefix: '/import', label: 'Import', access: 'agent_tools', note: 'Agents produce proposals; humans approve apply.' },
  { id: 'search', routePrefix: '/search', label: 'Search', access: 'agent_tools', note: 'Library search is operational.' },
  { id: 'ai', routePrefix: '/ai', label: 'AI', access: 'agent_tools', note: 'Proposal review is human; Model Intelligence (catalog, router, usage budgets) lives on AI — not Live-only and not Settings-only.' },
];

/** Configure routes that share a prefix with an agent_tools parent. */
const CONFIGURE_SUFFIX = /\/configure(?:\/|$)/;

function normalizePath(pathname: string): string {
  const raw = pathname.trim() || '/';
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  if (withSlash.length > 1 && withSlash.endsWith('/')) return withSlash.slice(0, -1);
  return withSlash;
}

export function resolveAiSurface(pathname: string): AiSurface {
  const path = normalizePath(pathname);

  if (path === '/blogs/new') {
    return AI_SURFACES.find((s) => s.id === 'blog-new')!;
  }
  if (CONFIGURE_SUFFIX.test(path)) {
    if (path.startsWith('/soe')) {
      return AI_SURFACES.find((s) => s.id === 'soe-configure')!;
    }
    if (path.startsWith('/blogs')) {
      return AI_SURFACES.find((s) => s.id === 'blog-configure')!;
    }
  }

  let best: AiSurface | undefined;
  for (const surface of AI_SURFACES) {
    if (surface.id === 'soe-configure' || surface.id === 'blog-configure' || surface.id === 'blog-new') continue;
    if (surface.routePrefix === '/') {
      if (path === '/') best = surface;
      continue;
    }
    if (path === surface.routePrefix || path.startsWith(`${surface.routePrefix}/`)) {
      if (!best || surface.routePrefix.length > best.routePrefix.length) best = surface;
    }
  }
  return best ?? AI_SURFACES.find((s) => s.id === 'dashboard')!;
}

export function aiSurfaceAccess(pathname: string): AiSurfaceAccess {
  return resolveAiSurface(pathname).access;
}

export function isAgentToolSurface(pathname: string): boolean {
  return aiSurfaceAccess(pathname) === 'agent_tools';
}
