/**
 * Browser-safe BCC screen-awareness, read-only UI navigation validation,
 * automatic view-switching inference, and Phone route mapping for Jarvis.
 * No Node, Electron, or React imports.
 */

import { LIBRARY_MODULES } from '../libraryProfile/modules.js';
import { PHONE_MODULE_SURFACES } from '../libraryProfile/phoneModules.js';
import { validatePublicWebUrl } from '../webAccess/urlGuard.js';

export type JarvisScreenContext = {
  pathname: string;
  search?: string;
  label: string;
};

const EXACT_VIEW_LABELS: Readonly<Record<string, string>> = {
  '/': 'Dashboard',
  '/wiki': 'Wiki',
  '/tasks': 'Tasks',
  '/workforce': 'Workforce',
  '/projects': 'Projects',
  '/calendar': 'Calendar',
  '/boards': 'Board',
  '/gantt': 'Gantt',
  '/sprints': 'Sprints',
  '/ip': 'IP Explorer',
  '/documents': 'Documents',
  '/news': 'News',
  '/campaigns': 'Marketing',
  '/settings': 'Settings',
  '/skills': 'Skills',
  '/deliverables': 'Deliverables',
  '/mission-control': 'Mission Control',
  '/executive-command': 'Executive Command',
  '/application-studio': 'Application Studio',
  '/memory-explorer': 'Memory Explorer',
  '/email-intelligence': 'Email Intelligence',
  '/meeting-room': 'Meeting Room',
  '/creative': 'Creative Studio',
  '/media': 'Media Manager',
  '/video-studio': 'Video Studio',
  '/review-board': 'Review Board',
  '/reports': 'Reports',
  '/metrics': 'Metrics',
  '/search': 'Search',
  '/daily-checks': 'Daily Checks',
  '/tracker': 'Global Tracker',
  '/blogs': 'Blogs',
  '/soe': 'SOE',
  '/scenarios': 'Demo Scenarios',
  '/channels': 'Channels',
  '/coverage': 'Coverage',
  '/jobs': 'Jobs',
  '/scenario-lab': 'Scenario Lab',
  '/external-portal': 'External Portal',
  '/business-operations': 'Business Operations',
  '/advanced-operations': 'Advanced Operations',
  '/capability-discovery': 'Capability Discovery',
  '/screenshots': 'Screenshots',
  '/import': 'Import',
  '/ai': 'AI',
};

/**
 * Derived directly from LIBRARY_MODULES (+ /settings) so Jarvis navigation
 * can never drift out of sync with Business Control Centre's sidebar/chrome routes.
 */
export const ALLOWED_STATIC_PATHS: ReadonlySet<string> = new Set<string>([
  ...LIBRARY_MODULES.map((m) => m.route),
  ...Object.keys(EXACT_VIEW_LABELS),
  '/settings',
]);

/** Route aliases normalized to canonical React Router paths (including sub-tab shortcuts). */
export const PATH_ALIASES: Readonly<Record<string, string>> = {
  '/dashboard': '/',
  '/home': '/',
  '/jarvis': '/workforce',
  '/board': '/boards',
  '/kanban': '/boards',
  '/timeline': '/gantt',
  '/agenda': '/calendar',
  '/folio': '/news',
  '/news-folio': '/news',
  '/worklog': '/workforce?tab=work&sub=worklog',
  '/work-log': '/workforce?tab=work&sub=worklog',
  '/attention': '/workforce?tab=work&sub=attention',
  '/approvals': '/workforce?tab=work&sub=attention',
  '/org': '/workforce?tab=organization',
  '/org-chart': '/workforce?tab=organization',
  '/orgchart': '/workforce?tab=organization',
  '/organization': '/workforce?tab=organization',
  '/organisation': '/workforce?tab=organization',
  '/staff': '/workforce?tab=organization',
  '/team': '/workforce?tab=organization',
  '/desk': '/workforce?tab=workspace',
  '/workforce-desk': '/workforce?tab=workspace',
  '/institution': '/workforce?tab=institution',
  '/model-router': '/ai',
  '/model-intelligence': '/ai',
  '/models': '/ai',
  '/marketing': '/campaigns',
  '/global-tracker': '/tracker',
  '/ips': '/ip',
  '/ip-explorer': '/ip',
  '/assets': '/ip',
  '/memory': '/memory-explorer',
  '/email': '/email-intelligence',
  '/emails': '/email-intelligence',
  '/creative-studio': '/creative',
  '/media-manager': '/media',
  '/video': '/video-studio',
  '/apps': '/application-studio',
  '/app-studio': '/application-studio',
  '/meetings': '/meeting-room',
  '/ops': '/business-operations',
  '/business-ops': '/business-operations',
  '/advanced-ops': '/advanced-operations',
  '/capabilities': '/capability-discovery',
  '/portal': '/external-portal',
  '/checks': '/daily-checks',
  '/docs': '/documents',
  '/journal': '/blogs',
  '/demo-scenarios': '/scenarios',
  '/preferences': '/settings',
  '/config': '/settings',
};

const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]{1,120}$/;
const SAFE_QUERY_KEY_SET = new Set<string>([
  'tab',
  'sub',
  'attention',
  'work',
  'worklog',
  'employee',
  'q',
  'view',
  'projectId',
  'sprintId',
  'date',
  'taskId',
]);
const SAFE_QUERY_VAL_RE = /^[A-Za-z0-9._:-]{1,120}$/;

const WORKFORCE_SUB_LABELS: Readonly<Record<string, string>> = {
  worklog: 'Work Log',
  attention: 'Attention',
  requests: 'Work Requests',
  overview: 'Work Overview',
};

const WORKFORCE_TAB_LABELS: Readonly<Record<string, string>> = {
  workspace: 'Desk',
  organization: 'Org Chart',
  institution: 'Institution',
  work: 'Work',
  dashboard: 'Dashboard',
};

/**
 * Produce a human-readable screen label and normalized location context
 * from React Router's `pathname` and `search`.
 */
export function describeBccScreen(pathname: string, search = ''): JarvisScreenContext {
  const cleanPath = (pathname || '/').trim() || '/';
  const normalizedPath =
    cleanPath === '/board' ? '/boards' : cleanPath === '/jarvis' ? '/workforce' : cleanPath;
  const cleanSearch = search.trim();
  const queryString = cleanSearch.startsWith('?') ? cleanSearch.slice(1) : cleanSearch;
  const params = new URLSearchParams(queryString);

  let label = EXACT_VIEW_LABELS[normalizedPath];

  if (normalizedPath === '/workforce') {
    const attention = params.get('attention')?.trim();
    const worklog = params.get('worklog')?.trim();
    const tab = params.get('tab')?.trim().toLowerCase();
    const sub = params.get('sub')?.trim().toLowerCase();
    if (attention) {
      label = 'Workforce → Attention';
    } else if (worklog || sub === 'worklog') {
      label = 'Workforce → Work Log';
    } else if (sub && WORKFORCE_SUB_LABELS[sub]) {
      label = `Workforce → ${WORKFORCE_SUB_LABELS[sub]}`;
    } else if (tab && WORKFORCE_TAB_LABELS[tab]) {
      label = `Workforce → ${WORKFORCE_TAB_LABELS[tab]}`;
    } else {
      label = 'Workforce';
    }
  } else if (normalizedPath === '/boards' && params.get('projectId')?.trim()) {
    label = 'Board → Project';
  } else if (!label) {
    if (normalizedPath.startsWith('/tasks/')) label = 'Tasks → Task Detail';
    else if (normalizedPath.startsWith('/projects/')) label = 'Projects → Project Detail';
    else if (normalizedPath.startsWith('/ip/')) label = 'IP Explorer → IP Detail';
    else if (normalizedPath.startsWith('/assets/')) label = 'IP Explorer → Asset Detail';
    else if (normalizedPath.startsWith('/settings/')) {
      const seg = normalizedPath.slice('/settings/'.length).split('/')[0] ?? '';
      label = seg ? `Settings → ${seg.charAt(0).toUpperCase()}${seg.slice(1)}` : 'Settings';
    } else if (normalizedPath.startsWith('/blogs/')) label = 'Blogs';
    else if (normalizedPath.startsWith('/soe/')) label = 'SOE';
    else if (normalizedPath.startsWith('/campaigns/')) label = 'Marketing → Campaign';
    else {
      const firstSeg = normalizedPath.replace(/^\/+/, '').split('/')[0] ?? '';
      label = firstSeg
        ? firstSeg
            .split('-')
            .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : ''))
            .join(' ')
        : 'Dashboard';
    }
  }

  return {
    pathname: normalizedPath,
    ...(cleanSearch ? { search: cleanSearch.startsWith('?') ? cleanSearch : `?${cleanSearch}` } : {}),
    label,
  };
}

/**
 * Format lightweight active-screen context for injection into Jarvis's turn system prompt.
 */
export function formatJarvisScreenContext(
  screen: Partial<JarvisScreenContext> | null | undefined,
): string {
  if (!screen || typeof screen !== 'object') return '';
  const pathname = typeof screen.pathname === 'string' ? screen.pathname.replace(/[\r\n]/g, '').trim() : '';
  if (!pathname || !pathname.startsWith('/')) return '';
  const search = typeof screen.search === 'string' ? screen.search.replace(/[\r\n]/g, '').trim() : '';
  const computed = describeBccScreen(pathname, search);
  const label =
    typeof screen.label === 'string' && screen.label.trim()
      ? screen.label.replace(/[\r\n]/g, ' ').trim().slice(0, 120)
      : computed.label;
  const fullRoute = `${computed.pathname}${computed.search ?? ''}`.slice(0, 200);
  return `Active BCC screen: ${label} (route: ${fullRoute}).`;
}

export type ValidatedJarvisRoute =
  | { ok: true; route: string; label: string }
  | { ok: false; message: string };

/**
 * Strictly validate and normalize an internal BCC route for `navigateToView`.
 * Allows only safe read-only internal BCC views (no external URLs, scripts, traversal, or unknown routes).
 */
export function validateJarvisNavigationRoute(rawRoute: string): ValidatedJarvisRoute {
  const trimmed = String(rawRoute ?? '').trim();
  if (!trimmed) {
    return { ok: false, message: 'navigateToView requires a non-empty internal BCC route.' };
  }
  if (/[\r\n\t\s]/.test(trimmed)) {
    return { ok: false, message: `Route "${trimmed}" contains disallowed whitespace or control characters.` };
  }
  if (
    trimmed.includes('://') ||
    trimmed.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('#')
  ) {
    return { ok: false, message: `Route "${trimmed}" is not a safe internal BCC route.` };
  }
  if (!trimmed.startsWith('/')) {
    return { ok: false, message: `Route "${trimmed}" must start with "/".` };
  }

  const qIndex = trimmed.indexOf('?');
  const rawPathPart = qIndex === -1 ? trimmed : trimmed.slice(0, qIndex);
  const incomingQuery = qIndex === -1 ? '' : trimmed.slice(qIndex + 1);

  const strippedPath =
    rawPathPart.length > 1 ? rawPathPart.replace(/\/+$/, '') : rawPathPart;
  const aliasTarget = PATH_ALIASES[strippedPath.toLowerCase()];

  let canonicalPath = strippedPath;
  let mergedQuery = incomingQuery;

  if (aliasTarget) {
    const aliasQIndex = aliasTarget.indexOf('?');
    if (aliasQIndex === -1) {
      canonicalPath = aliasTarget;
    } else {
      canonicalPath = aliasTarget.slice(0, aliasQIndex);
      const aliasQuery = aliasTarget.slice(aliasQIndex + 1);
      mergedQuery = incomingQuery ? `${aliasQuery}&${incomingQuery}` : aliasQuery;
    }
  }

  let pathAllowed = false;
  if (ALLOWED_STATIC_PATHS.has(canonicalPath)) {
    pathAllowed = true;
  } else if (ALLOWED_STATIC_PATHS.has(canonicalPath.toLowerCase())) {
    canonicalPath = canonicalPath.toLowerCase();
    pathAllowed = true;
  } else {
    // Allow parameterized read-only detail routes used by AppShell.
    const singleMatch = /^\/(tasks|projects|ip|assets|settings|blogs|soe|campaigns)\/([^/]+)$/.exec(
      canonicalPath,
    );
    if (singleMatch && SAFE_SEGMENT_RE.test(singleMatch[2]!)) {
      pathAllowed = true;
    } else {
      const blogArticleMatch = /^\/blogs\/([^/]+)\/([^/]+)$/.exec(canonicalPath);
      if (
        blogArticleMatch &&
        SAFE_SEGMENT_RE.test(blogArticleMatch[1]!) &&
        SAFE_SEGMENT_RE.test(blogArticleMatch[2]!)
      ) {
        pathAllowed = true;
      }
    }
  }

  if (!pathAllowed) {
    return {
      ok: false,
      message: `Route "${trimmed}" is not on the allowed BCC navigation list.`,
    };
  }

  let canonicalSearch = '';
  if (mergedQuery) {
    const incoming = new URLSearchParams(mergedQuery);
    const out = new URLSearchParams();
    for (const [key, val] of incoming.entries()) {
      if (!SAFE_QUERY_KEY_SET.has(key)) {
        return {
          ok: false,
          message: `Query parameter "${key}" is not allowed for Jarvis navigation.`,
        };
      }
      if (!SAFE_QUERY_VAL_RE.test(val)) {
        return {
          ok: false,
          message: `Query value for "${key}" contains disallowed characters.`,
        };
      }
      out.set(key, val);
    }
    const serialized = out.toString();
    if (serialized) canonicalSearch = `?${serialized}`;
  }

  const finalRoute = `${canonicalPath}${canonicalSearch}`;
  const screen = describeBccScreen(canonicalPath, canonicalSearch);
  return { ok: true, route: finalRoute, label: screen.label };
}

export type InferredNavigationRoute = {
  route: string;
  label: string;
};

function parseToolArgs(args: Record<string, unknown> | string | undefined): Record<string, unknown> {
  if (!args) return {};
  if (typeof args === 'string') {
    try {
      const parsed = JSON.parse(args || '{}') as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return args;
}

function safeIdArg(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s && SAFE_SEGMENT_RE.test(s) ? s : '';
}

/**
 * Infer the canonical BCC route associated with a Jarvis tool call so
 * automatic view-switching can follow what Jarvis is inspecting on the owner's behalf.
 */
export function inferRouteFromJarvisTool(
  toolName: string,
  args?: Record<string, unknown> | string,
): InferredNavigationRoute | null {
  const parsed = parseToolArgs(args);
  let candidate: string | null = null;

  switch (toolName) {
    case 'listBoard':
    case 'getBoard': {
      const projectId = safeIdArg(parsed.projectId);
      candidate = projectId ? `/boards?projectId=${projectId}` : '/boards';
      break;
    }
    case 'listCalendarEvents':
    case 'createCalendarEvent':
    case 'updateCalendarEvent':
    case 'scheduleTask': {
      const date = typeof parsed.date === 'string' ? parsed.date.trim() : '';
      candidate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `/calendar?date=${date}` : '/calendar';
      break;
    }
    case 'listTasks':
    case 'createTask':
      candidate = '/tasks';
      break;
    case 'getTask': {
      const id = safeIdArg(parsed.id);
      candidate = id ? `/tasks/${id}` : '/tasks';
      break;
    }
    case 'listWorkLog':
      candidate = '/workforce?tab=work&sub=worklog';
      break;
    case 'getWorkforceOrgChart':
      candidate = '/workforce?tab=organization';
      break;
    case 'getWorkforceDeskStatus':
      candidate = '/workforce';
      break;
    case 'listAttention':
    case 'getAttentionItem':
      candidate = '/workforce?tab=work&sub=attention';
      break;
    case 'prepareAttentionOpen': {
      const itemId = safeIdArg(parsed.itemId);
      candidate = itemId ? `/workforce?attention=${itemId}` : '/workforce?tab=work&sub=attention';
      break;
    }
    case 'listProjects':
      candidate = '/projects';
      break;
    case 'getProject': {
      const id = safeIdArg(parsed.id);
      candidate = id ? `/projects/${id}` : '/projects';
      break;
    }
    case 'listAppsAndIps':
    case 'getAppOrIp':
      candidate = parsed.kind === 'apps' ? '/application-studio' : '/ip';
      break;
    case 'listDocuments':
      candidate = '/documents';
      break;
    case 'listDeliverables':
    case 'getDeliverable':
      candidate = '/deliverables';
      break;
    case 'listSkills':
      candidate = '/skills';
      break;
    case 'searchLibrary':
      candidate = '/search';
      break;
    case 'getMissionControlSummary':
      candidate = '/mission-control';
      break;
    case 'listNewsFeeds':
    case 'searchNews':
    case 'getNewsItem':
    case 'getNewsFolioSummary':
    case 'refreshNewsFolio':
      candidate = '/news';
      break;
    case 'searchWiki':
    case 'readWikiPage':
    case 'getBacklinks':
    case 'searchKnowledgeFoundations':
    case 'getKnowledgeEntry':
      candidate = '/wiki';
      break;
    default:
      candidate = null;
  }

  if (!candidate) return null;
  const checked = validateJarvisNavigationRoute(candidate);
  return checked.ok ? { route: checked.route, label: checked.label } : null;
}

const NO_NAVIGATE_RE =
  /\b(?:don'?t|do\s+not|never|without)\s+(?:navigate|switch|open|leave|change\s+(?:the\s+)?(?:screen|view|tab|page))\b|\bstay\s+(?:here|on\s+this)\b/i;

const NAVIGATE_INTENT_RE =
  /\b(?:open|show(?:\s+me)?|go\s+to|switch(?:\s+to|\s+over\s+to)?|take\s+me\s+to|navigate(?:\s+to)?|bring\s+up|pull\s+up|view|head\s+to|jump\s+to|move\s+to|display|launch|visit|let'?s\s+(?:look\s+at|see|check|open|go\s+to))\b/i;

/**
 * Ordered from most specific multi-word destinations to shorter single-word names
 * so sub-views (e.g. "work log", "org chart", "review board", "video studio")
 * always win over broader parent terms ("workforce", "board", "media").
 */
const SPOKEN_DESTINATION_RULES: ReadonlyArray<{ pattern: RegExp; route: string }> = [
  // Workforce sub-tabs
  { pattern: /\b(?:work\s*log|worklog)\b/i, route: '/workforce?tab=work&sub=worklog' },
  { pattern: /\b(?:org\s*chart|orgchart|organi[sz]ation(?:\s+chart)?)\b/i, route: '/workforce?tab=organization' },
  { pattern: /\b(?:attention\s+inbox|attention|approvals?)\b/i, route: '/workforce?tab=work&sub=attention' },
  { pattern: /\b(?:workforce\s+desk)\b/i, route: '/workforce?tab=workspace' },

  // Multi-word BCC modules
  { pattern: /\b(?:model\s+router|model\s+intelligence|ai\s+models?|ai\s+page)\b/i, route: '/ai' },
  { pattern: /\b(?:executive\s+command)\b/i, route: '/executive-command' },
  { pattern: /\b(?:mission\s+control)\b/i, route: '/mission-control' },
  { pattern: /\b(?:global\s+tracker)\b/i, route: '/tracker' },
  { pattern: /\b(?:video\s+studio)\b/i, route: '/video-studio' },
  { pattern: /\b(?:media\s+manager|media\s+library)\b/i, route: '/media' },
  { pattern: /\b(?:creative\s+studio)\b/i, route: '/creative' },
  { pattern: /\b(?:review\s+board)\b/i, route: '/review-board' },
  { pattern: /\b(?:meeting\s+room)\b/i, route: '/meeting-room' },
  { pattern: /\b(?:application\s+studio|app\s+studio)\b/i, route: '/application-studio' },
  { pattern: /\b(?:scenario\s+lab)\b/i, route: '/scenario-lab' },
  { pattern: /\b(?:demo\s+scenarios?)\b/i, route: '/scenarios' },
  { pattern: /\b(?:memory\s+explorer)\b/i, route: '/memory-explorer' },
  { pattern: /\b(?:email\s+intelligence)\b/i, route: '/email-intelligence' },
  { pattern: /\b(?:business\s+operations|business\s+ops)\b/i, route: '/business-operations' },
  { pattern: /\b(?:advanced\s+operations|advanced\s+ops)\b/i, route: '/advanced-operations' },
  { pattern: /\b(?:capability\s+discovery|capabilities)\b/i, route: '/capability-discovery' },
  { pattern: /\b(?:external\s+portal)\b/i, route: '/external-portal' },
  { pattern: /\b(?:daily\s+checks?)\b/i, route: '/daily-checks' },
  { pattern: /\b(?:ip\s+explorer)\b/i, route: '/ip' },
  { pattern: /\b(?:news\s+folio)\b/i, route: '/news' },
  { pattern: /\b(?:skills?\s+bank)\b/i, route: '/skills' },
  { pattern: /\b(?:knowledge\s+foundations?)\b/i, route: '/wiki' },

  // Single-word / alias BCC modules
  { pattern: /\b(?:kanban|boards?)\b/i, route: '/boards' },
  { pattern: /\b(?:gantt|timeline)\b/i, route: '/gantt' },
  { pattern: /\b(?:calendar|agenda)\b/i, route: '/calendar' },
  { pattern: /\b(?:news|folio)\b/i, route: '/news' },
  { pattern: /\b(?:screenshots?)\b/i, route: '/screenshots' },
  { pattern: /\b(?:tracker)\b/i, route: '/tracker' },
  { pattern: /\b(?:creative)\b/i, route: '/creative' },
  { pattern: /\b(?:media)\b/i, route: '/media' },
  { pattern: /\b(?:memory)\b/i, route: '/memory-explorer' },
  { pattern: /\b(?:email|emails)\b/i, route: '/email-intelligence' },
  { pattern: /\b(?:jobs?)\b/i, route: '/jobs' },
  { pattern: /\b(?:channels?)\b/i, route: '/channels' },
  { pattern: /\b(?:coverage)\b/i, route: '/coverage' },
  { pattern: /\b(?:metrics?)\b/i, route: '/metrics' },
  { pattern: /\b(?:reports?)\b/i, route: '/reports' },
  { pattern: /\b(?:skills?)\b/i, route: '/skills' },
  { pattern: /\b(?:deliverables?)\b/i, route: '/deliverables' },
  { pattern: /\b(?:documents?|docs)\b/i, route: '/documents' },
  { pattern: /\b(?:search)\b/i, route: '/search' },
  { pattern: /\b(?:settings?|preferences)\b/i, route: '/settings' },
  { pattern: /\b(?:workforce|staff|team)\b/i, route: '/workforce' },
  { pattern: /\b(?:wiki)\b/i, route: '/wiki' },
  { pattern: /\b(?:sprints?)\b/i, route: '/sprints' },
  { pattern: /\b(?:tasks?)\b/i, route: '/tasks' },
  { pattern: /\b(?:projects?)\b/i, route: '/projects' },
  { pattern: /\b(?:campaigns?|marketing)\b/i, route: '/campaigns' },
  { pattern: /\b(?:blogs?|journal)\b/i, route: '/blogs' },
  { pattern: /\b(?:soe)\b/i, route: '/soe' },
  { pattern: /\b(?:import)\b/i, route: '/import' },
  { pattern: /\b(?:jarvis)\b/i, route: '/workforce' },
  { pattern: /\b(?:dashboard|home)\b/i, route: '/' },
  { pattern: /\b(?:ai)\b/i, route: '/ai' },
];

/**
 * Infer a canonical BCC navigation target from a spoken or typed owner utterance.
 * Respects opt-out phrases ("stay here", "don't switch") and by default requires
 * an explicit navigation/view verb so casual mentions do not unexpectedly jump screens.
 */
export function inferAutoNavigationRoute(
  userText: string,
  options?: { requireExplicitVerb?: boolean },
): InferredNavigationRoute | null {
  const text = String(userText ?? '').trim();
  if (!text) return null;
  if (NO_NAVIGATE_RE.test(text)) return null;
  if (options?.requireExplicitVerb !== false && !NAVIGATE_INTENT_RE.test(text)) {
    return null;
  }

  // Direct slash-route mention (e.g. "open /workforce?tab=organization" or "go to /mission-control")
  const slashMatch = /(?:^|\s)(\/[A-Za-z0-9._/?=&-]{1,160})(?=$|\s|[.,!?;])/.exec(text);
  if (slashMatch?.[1]) {
    const validated = validateJarvisNavigationRoute(slashMatch[1]);
    if (validated.ok) return { route: validated.route, label: validated.label };
  }

  for (const rule of SPOKEN_DESTINATION_RULES) {
    if (rule.pattern.test(text)) {
      const validated = validateJarvisNavigationRoute(rule.route);
      if (validated.ok) return { route: validated.route, label: validated.label };
    }
  }

  return null;
}

export type PhoneNavigationResolution =
  | { supported: true; desktopRoute: string; phoneRoute: string; label: string }
  | { supported: false; desktopRoute: string; label: string; notice: string };

const PHONE_ROUTE_BY_DESKTOP_BASE: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  const moduleRouteById = new Map(LIBRARY_MODULES.map((m) => [m.id, m.route]));
  for (const surface of PHONE_MODULE_SURFACES) {
    const desktopBase = moduleRouteById.get(surface.moduleId);
    if (desktopBase) {
      map.set(desktopBase, surface.phoneRoute);
    }
  }
  // Core Phone routes outside LIBRARY_MODULES / mapped to composite Phone screens:
  map.set('/', '/phone/dashboard');
  map.set('/workforce', '/phone');
  map.set('/ip', '/phone/projects');
  return map;
})();

/**
 * Map a canonical Desktop BCC route onto its Phone `/phone/*` equivalent.
 * Preserves supported query params / detail IDs (e.g. `/tasks/:id` → `/phone/tasks?taskId=:id`,
 * `/workforce?attention=:id` → `/phone/approvals?attention=:id`, `/boards?projectId=:id` → `/phone/boards?projectId=:id`).
 * Returns `{ supported: false, notice }` for Desktop-only screens that have no Phone view.
 */
export function mapDesktopRouteToPhone(rawDesktopRoute: string): PhoneNavigationResolution {
  const checked = validateJarvisNavigationRoute(rawDesktopRoute);
  if (!checked.ok) {
    return {
      supported: false,
      desktopRoute: String(rawDesktopRoute ?? '').trim(),
      label: 'Unknown view',
      notice: checked.message,
    };
  }

  const desktopRoute = checked.route;
  const qIndex = desktopRoute.indexOf('?');
  const pathname = qIndex === -1 ? desktopRoute : desktopRoute.slice(0, qIndex);
  const query = qIndex === -1 ? '' : desktopRoute.slice(qIndex + 1);
  const params = new URLSearchParams(query);

  // Workforce sub-tabs: Attention/Approvals maps to /phone/approvals; other Workforce views map to Phone Chat (/phone)
  if (pathname === '/workforce') {
    const attention = params.get('attention')?.trim();
    const sub = params.get('sub')?.trim().toLowerCase();
    if (attention) {
      return {
        supported: true,
        desktopRoute,
        phoneRoute: `/phone/approvals?attention=${encodeURIComponent(attention)}`,
        label: 'Approvals',
      };
    }
    if (sub === 'attention') {
      return {
        supported: true,
        desktopRoute,
        phoneRoute: '/phone/approvals',
        label: 'Approvals',
      };
    }
    return {
      supported: true,
      desktopRoute,
      phoneRoute: '/phone',
      label: checked.label,
    };
  }

  // Task detail route → /phone/tasks?taskId=<id>
  const taskMatch = /^\/tasks\/([^/]+)$/.exec(pathname);
  if (taskMatch?.[1]) {
    return {
      supported: true,
      desktopRoute,
      phoneRoute: `/phone/tasks?taskId=${encodeURIComponent(taskMatch[1])}`,
      label: checked.label,
    };
  }

  // Detail routes whose Phone views live at the parent collection screen
  if (/^\/(projects|ip|assets)\/[^/]+$/.test(pathname)) {
    return {
      supported: true,
      desktopRoute,
      phoneRoute: '/phone/projects',
      label: checked.label,
    };
  }
  if (/^\/blogs\/[^/]+(?:\/[^/]+)?$/.test(pathname)) {
    return {
      supported: true,
      desktopRoute,
      phoneRoute: '/phone/blogs',
      label: checked.label,
    };
  }
  if (/^\/campaigns\/[^/]+$/.test(pathname)) {
    return {
      supported: true,
      desktopRoute,
      phoneRoute: '/phone/campaigns',
      label: checked.label,
    };
  }

  const phoneBase = PHONE_ROUTE_BY_DESKTOP_BASE.get(pathname);
  if (!phoneBase) {
    return {
      supported: false,
      desktopRoute,
      label: checked.label,
      notice: `${checked.label} is only available on Desktop BCC.`,
    };
  }

  // Preserve safe query filters on Phone views that support them
  const passthroughParams = new URLSearchParams();
  if (pathname === '/boards' || pathname === '/gantt' || pathname === '/sprints') {
    const projectId = params.get('projectId')?.trim();
    const sprintId = params.get('sprintId')?.trim();
    if (projectId) passthroughParams.set('projectId', projectId);
    if (sprintId) passthroughParams.set('sprintId', sprintId);
  } else if (pathname === '/calendar') {
    const date = params.get('date')?.trim();
    const projectId = params.get('projectId')?.trim();
    const sprintId = params.get('sprintId')?.trim();
    if (date) passthroughParams.set('date', date);
    if (projectId) passthroughParams.set('projectId', projectId);
    if (sprintId) passthroughParams.set('sprintId', sprintId);
  } else if (pathname === '/search') {
    const q = params.get('q')?.trim();
    if (q) passthroughParams.set('q', q);
  }

  const qs = passthroughParams.toString();
  return {
    supported: true,
    desktopRoute,
    phoneRoute: qs ? `${phoneBase}?${qs}` : phoneBase,
    label: checked.label,
  };
}

export type NormalisedJarvisBrowserUrl =
  | { ok: true; url: string }
  | { ok: false; code: string; message: string };

const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/**
 * Normalise and validate a public http(s) URL for Jarvis's interactive web browser pane.
 * Auto-prefixes `https://` when the user omits the scheme, while enforcing strict SSRF
 * and scheme validation via `validatePublicWebUrl` (blocking file://, javascript:, data:,
 * localhost, private/link-local/metadata/Tailscale IPs, and embedded credentials).
 */
export function normaliseJarvisBrowserUrl(raw: string): NormalisedJarvisBrowserUrl {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      code: 'invalid_url',
      message: 'Enter a public web address (e.g. https://example.com).',
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      code: 'invalid_url',
      message: 'Web addresses cannot contain spaces.',
    };
  }

  const hasScheme = EXPLICIT_SCHEME_RE.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  const checked = validatePublicWebUrl(candidate);
  if (!checked.ok) {
    return { ok: false, code: checked.code, message: checked.message };
  }

  // When the user omitted a scheme, require a dot in the hostname so bare words don't load as hosts.
  if (!hasScheme && !checked.url.hostname.includes('.')) {
    return {
      ok: false,
      code: 'invalid_url',
      message: 'Enter a valid public domain (e.g. example.com).',
    };
  }

  return { ok: true, url: checked.url.toString() };
}
