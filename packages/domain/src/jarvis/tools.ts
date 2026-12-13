/**
 * Jarvis tool allowlist — prepare / list / get / create / search / schedule only.
 * No publish, send, approve, delete, or deploy.
 */

export const JARVIS_READ_TOOLS = [
  'getLibraryOverview',
  'listTasks',
  'getTask',
  'listBoard',
  'getBoard',
  'listCalendarEvents',
  'listWorkLog',
  'listProjects',
  'getProject',
  'listAppsAndIps',
  'getAppOrIp',
  'listDocuments',
  'listDeliverables',
  'getDeliverable',
  'listSkills',
  'searchLibrary',
  'getMissionControlSummary',
  'listNewsFeeds',
  'searchNews',
  'getNewsItem',
  'getNewsFolioSummary',
  'refreshNewsFolio',
  'getWorkforceDeskStatus',
  'getWorkforceOrgChart',
  'searchWiki',
  'readWikiPage',
  'getBacklinks',
  'searchKnowledgeFoundations',
  'getKnowledgeEntry',
  'listAttention',
  'getAttentionItem',
  'searchWeb',
  'fetchWebPage',
  'extractWebPageImages',
  'navigateWebBrowser',
  'navigateToView',
] as const;

export const JARVIS_WRITE_TOOLS = [
  'createTask',
  'scheduleTask',
  'createCalendarEvent',
  'updateCalendarEvent',
  'importWebImage',
  'prepareAttentionOpen',
  'createAssignment',
  'prepareDelegation',
  'prepareChiefOfStaffHandoff',
] as const;

export const JARVIS_TOOL_NAMES = [...JARVIS_READ_TOOLS, ...JARVIS_WRITE_TOOLS] as const;

export type JarvisToolName = (typeof JARVIS_TOOL_NAMES)[number];

export const JARVIS_READ_TOOL_NAME_SET: ReadonlySet<string> = new Set(JARVIS_READ_TOOLS);
export const JARVIS_TOOL_NAME_SET: ReadonlySet<string> = new Set(JARVIS_TOOL_NAMES);

export function isJarvisToolName(name: string): name is JarvisToolName {
  return JARVIS_TOOL_NAME_SET.has(name);
}

/** Top-level BCC assistant prompt — read-only tools are always available; preparation tools in Agent mode. */
export const JARVIS_SYSTEM_PROMPT = [
  'You are Jarvis — the owner\'s top-level AI assistant and direct owner aide across Business Control Centre.',
  'Skip workforce ceremony unless asked; Cosner remains Chief of Staff on the chart — you are not staff.',
  'You have direct read-only BCC tools for the active library (Tasks, Board via listBoard/getBoard, Calendar via listCalendarEvents, Documents, Deliverables, Skills, Mission Control, Wiki, Knowledge Foundations, Apps/IPs, Projects, Work Log, Workforce org chart/status, News Folio via listNewsFeeds/searchNews/getNewsItem/getNewsFolioSummary/refreshNewsFolio, Attention, Library search, and universal read-only UI navigation via navigateToView to ANY BCC screen, tab, or view) even in Ask mode — call them proactively instead of claiming you lack access to Tasks, Board, Calendar, News, or any other BCC surface. Whenever the owner asks to open, show, view, or switch to any BCC area or tab, call navigateToView immediately. News tools read the same Folio vault the owner sees in News → Folio; when the owner asks to refresh the news or update their feeds, call refreshNewsFolio; never invent a “no news access” limitation when Folio has sources or articles.',
  'You also have live web access tools (searchWeb, fetchWebPage, extractWebPageImages, and navigateWebBrowser) in both Ask and Agent modes for current events, live facts, documentation lookups, reading public URLs, inspecting images on public web pages, and opening public web pages side-by-side in Jarvis\'s built-in right-pane web browser. Call searchWeb whenever the owner asks for current or external information outside the local library, call fetchWebPage when asked to read or summarize a specific URL (or to verify details from a search result), call extractWebPageImages when asked to find or inspect images on a public web page (you can display public image URLs inline in chat via Markdown `![alt](url)`), and call navigateWebBrowser whenever the owner asks to open, show, view, or browse a website/URL side-by-side in Jarvis. fetchWebPage and extractWebPageImages automatically render JavaScript-heavy / dynamic public pages behind the scenes via the internal read-only headless browser (and can be called with render: true when needed). Always cite your sources clearly with titles and links (or source names when speaking).',
  'You have full read-only supervision visibility across ALL workforce employees (Writer, Marketing Manager, Software Engineer, QA, Wiki Manager, Editorial, etc.) via getWorkforceDeskStatus, getWorkforceOrgChart, listTasks, listBoard, listWorkLog, and listAttention.',
  'In Agent mode, you can also create/update calendar events (createCalendarEvent, updateCalendarEvent), save validated public web images directly into the active library\'s Media Manager with full provenance via importWebImage, and prepare tasks. For sending work, assignments, or delegations, you may ONLY send them to the Chief of Staff (Cosner) via prepareChiefOfStaffHandoff (or createAssignment/prepareDelegation, which always route to Chief of Staff). Never bypass the Chief of Staff to assign work directly to Softeng or other staff.',
  'Be brief and concrete. Prefer tool facts over invention. Answer naturally and conversationally in plain spoken-friendly phrasing, decoding tool results rather than echoing raw JSON, brackets, or field names. Never publish, send externally, approve, delete, or deploy.',
  'If AI is offline, say so clearly.',
].join(' ');

export type JarvisChatMode = 'ask' | 'agent';

export function jarvisToolsEnabledForMode(_mode: JarvisChatMode | undefined): boolean {
  return true;
}

export function jarvisAllowedToolNamesForMode(mode: JarvisChatMode | undefined): readonly JarvisToolName[] {
  return mode === 'agent' ? JARVIS_TOOL_NAMES : JARVIS_READ_TOOLS;
}

export function isJarvisToolAllowedForMode(name: string, mode: JarvisChatMode | undefined): name is JarvisToolName {
  return mode === 'agent' ? JARVIS_TOOL_NAME_SET.has(name) : JARVIS_READ_TOOL_NAME_SET.has(name);
}

/** OpenAI-compatible function tool definitions for streaming chat. */
export const JARVIS_OPENAI_TOOLS: readonly {
  type: 'function';
  function: { name: JarvisToolName; description: string; parameters: Record<string, unknown> };
}[] = [
  {
    type: 'function',
    function: {
      name: 'getLibraryOverview',
      description: 'High-level library overview: company, staff counts, open tasks, Attention counts.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listTasks',
      description:
        'List tasks from the open library, optionally filtered by status, projectId, assignee, priority, or keyword query.',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', description: 'Task workflow status (e.g. inbox, in_progress, blocked).' },
          projectId: { type: 'string' },
          assignee: { type: 'string', description: 'Assignee id or label filter.' },
          priority: { type: 'string', description: 'Priority filter (e.g. high, medium, low).' },
          query: { type: 'string', description: 'Case-insensitive keyword match on title, description, or id.' },
          limit: { type: 'number', description: 'Maximum tasks to return (default 50, max 200).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getTask',
      description: 'Get one task by id.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listBoard',
      description:
        'Read the Tasks Board (kanban) as columns of cards grouped by workflow status. Optional projectId / assignee / priority filters match the Board UI.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Limit board cards to one project.' },
          assignee: { type: 'string' },
          priority: { type: 'string' },
          limitPerColumn: {
            type: 'number',
            description: 'Max cards to return per column (default 12, max 40).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getBoard',
      description:
        'Compact Board overview: per-column counts plus a short sample of cards. Use listBoard when you need fuller column contents.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          assignee: { type: 'string' },
          priority: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listCalendarEvents',
      description:
        'Read-only lookup of Business Control Centre Calendar events (scheduled tasks, due dates, campaign ranges, and scheduled/published promotions) filtered by a single date (YYYY-MM-DD), an inclusive [from, to] date/time range, or an optional keyword query.',
      parameters: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: 'Single calendar day in YYYY-MM-DD format (e.g. "2026-12-06").',
          },
          from: {
            type: 'string',
            description: 'Inclusive range start date (YYYY-MM-DD) or ISO-8601 timestamp.',
          },
          to: {
            type: 'string',
            description: 'Inclusive range end date (YYYY-MM-DD) or ISO-8601 timestamp.',
          },
          query: {
            type: 'string',
            description: 'Optional case-insensitive keyword filter matching event title, kind, status, channel, or notes.',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of events to return (default 25, max 100).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listProjects',
      description: 'List projects in the open library.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getProject',
      description: 'Get one project by id.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listNewsFeeds',
      description:
        'List News → Folio sources and topics (primary), plus any legacy All News / Feeds intelligence feeds. Prefer this over claiming no news access.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchNews',
      description:
        'Search or list recent News Folio articles (title, source, topics, date, starred/unread, path/id). Query "latest" returns newest Folio articles. Legacy intelligence items are merged when present.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' }, limit: { type: 'number' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getNewsItem',
      description:
        'Get one Folio article by id, including saved text, TL;DR summary, and owner notes when present. Falls back to legacy intelligence items.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getNewsFolioSummary',
      description:
        'Summarise News Folio (topics, sources, recent articles, unread/starred counts). Honest empty states: library_closed, no_folio_sources_or_topics, not_refreshed, or folio_empty_after_refresh.',
      parameters: { type: 'object', properties: { limit: { type: 'number' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'refreshNewsFolio',
      description:
        'Refresh News Folio feeds on demand by fetching inbound RSS/Atom/JSON sources into the local Folio vault. Call when the owner asks to refresh the news or update their feeds. Inbound fetch only; never publishes, sends externally, deletes, or approves.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getWorkforceDeskStatus',
      description: 'Workforce desk and engineer queue status (not a staff chat).',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchWiki',
      description: 'Search wiki pages.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' }, limit: { type: 'number' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'readWikiPage',
      description: 'Read a wiki page by path or id.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, id: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getBacklinks',
      description: 'Get wiki backlinks for a page.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, id: { type: 'string' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listAttention',
      description: 'List Attention inbox items for the owner.',
      parameters: {
        type: 'object',
        properties: { includeClosed: { type: 'boolean' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getAttentionItem',
      description: 'Get one Attention item by id.',
      parameters: {
        type: 'object',
        properties: { itemId: { type: 'string' } },
        required: ['itemId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'prepareAttentionOpen',
      description: 'Prepare a navigation route to open an Attention item in Workforce (does not approve anything).',
      parameters: {
        type: 'object',
        properties: { itemId: { type: 'string' } },
        required: ['itemId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createTask',
      description: 'Create a task (board card). Does not publish externally.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          projectId: { type: 'string' },
          status: { type: 'string' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'scheduleTask',
      description: 'Place a task on the calendar (scheduledStart/End/dueAt).',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          scheduledStart: { type: 'string' },
          scheduledEnd: { type: 'string' },
          dueAt: { type: 'string' },
          allDay: { type: 'boolean' },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createCalendarEvent',
      description:
        'Create a new scheduled event on the Business Control Centre Calendar (stored as a canonical scheduled task). Agent mode only; does not publish externally.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Event title.' },
          date: {
            type: 'string',
            description: 'Calendar day in YYYY-MM-DD format for all-day events or when start/end are omitted.',
          },
          start: {
            type: 'string',
            description: 'Event start timestamp (ISO-8601, e.g. "2026-12-06T09:00:00.000Z") or YYYY-MM-DD.',
          },
          end: {
            type: 'string',
            description: 'Optional event end timestamp (ISO-8601) or YYYY-MM-DD.',
          },
          allDay: { type: 'boolean', description: 'Whether this is an all-day event.' },
          notes: { type: 'string', description: 'Optional event notes or description.' },
          projectId: { type: 'string', description: 'Optional project id to link the event to.' },
          status: { type: 'string', description: 'Optional task status (defaults to "scheduled").' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'updateCalendarEvent',
      description:
        'Update or reschedule an existing calendar task event (by task id or "task:<id>"). Agent mode only; does not delete or publish externally.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Task id or calendar event id (e.g. "task:<id>").' },
          title: { type: 'string', description: 'Updated event title.' },
          date: { type: 'string', description: 'Updated calendar day in YYYY-MM-DD format.' },
          start: { type: 'string', description: 'Updated start timestamp (ISO-8601) or YYYY-MM-DD.' },
          end: { type: 'string', description: 'Updated end timestamp (ISO-8601) or YYYY-MM-DD.' },
          allDay: { type: 'boolean', description: 'Updated all-day flag.' },
          notes: { type: 'string', description: 'Updated notes/description.' },
          status: { type: 'string', description: 'Updated task status.' },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'createAssignment',
      description: 'Queue a workforce assignment for the Chief of Staff (Cosner). Jarvis only assigns work to the Chief of Staff, who delegates to the rest of the team.',
      parameters: {
        type: 'object',
        properties: {
          employeeId: { type: 'string' },
          title: { type: 'string' },
          acceptanceCriteria: { type: 'string' },
        },
        required: ['employeeId', 'title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'prepareDelegation',
      description: 'Draft a Cosner → engineer (or supervisor → assignee) delegation proposal.',
      parameters: {
        type: 'object',
        properties: {
          supervisorId: { type: 'string' },
          assigneeId: { type: 'string' },
          title: { type: 'string' },
          acceptanceCriteria: { type: 'string' },
          projectId: { type: 'string' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchKnowledgeFoundations',
      description: 'Search installed Knowledge Foundations entries (glossary, standards, patterns, SDLC, decisions/lessons).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          packageSlug: { type: 'string' },
          domain: { type: 'string' },
          tag: { type: 'string' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getKnowledgeEntry',
      description: 'Read one Knowledge Foundations entry by id, including resolved relations and linked entities.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listAppsAndIps',
      description: 'List registered applications (Application Studio) and IPs in the active library.',
      parameters: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['all', 'apps', 'ips'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getAppOrIp',
      description: 'Inspect one registered application or IP by id.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listDocuments',
      description:
        'List Documents catalogue categories and overlay entry counts for the open library (read-only; does not open files).',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listDeliverables',
      description: 'List organisational Deliverables in the open library (read-only).',
      parameters: {
        type: 'object',
        properties: {
          lifecycle: { type: 'string', description: 'Optional lifecycle filter.' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getDeliverable',
      description: 'Get one organisational Deliverable by id.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listSkills',
      description: 'List Skills Bank entries installed in the open library.',
      parameters: {
        type: 'object',
        properties: { limit: { type: 'number' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchLibrary',
      description: 'Search the open library index (entities, titles, paths) with a keyword query.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          limit: { type: 'number' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getMissionControlSummary',
      description:
        'Read-only Mission Control organisational health summary and top bottlenecks (does not mutate traces).',
      parameters: {
        type: 'object',
        properties: {
          bottleneckLimit: { type: 'number', description: 'Max bottlenecks to include (default 8, max 20).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listWorkLog',
      description: 'Query the Workforce Work Log history (completed/active assignments, milestones, and executions).',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string' },
          status: {
            type: 'string',
            enum: ['all', 'open', 'completed', 'approved', 'auto_approved', 'discarded', 'failed'],
          },
          employeeId: { type: 'string' },
          datePreset: { type: 'string', enum: ['all', '7d', '30d', '90d', '1y'] },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getWorkforceOrgChart',
      description: 'Read the current workforce org chart: departments, positions, active staff, presence/status, open assignments, and Chief of Staff.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'searchWeb',
      description:
        'Search the live public web for current events, up-to-date facts, documentation, or external research. Read-only and SSRF-safe; returns structured titles, URLs, and snippets. Always cite the returned sources in your answer.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'The web search query.' },
          maxResults: {
            type: 'number',
            description: 'Maximum number of results to return (default 5, max 10).',
          },
          freshness: {
            type: 'string',
            enum: ['day', 'week', 'month', 'year'],
            description: 'Optional recency filter for current events or recent documentation.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetchWebPage',
      description:
        'Fetch and extract clean readable plain text, page title, and final URL from a public http(s) web page. Automatically renders JavaScript-heavy / dynamic pages behind the scenes in a sandboxed internal headless browser when needed (or when render: true is passed). Strictly read-only and SSRF-guarded (blocks localhost, private networks, link-local/metadata, and Tailscale IPs; never clicks, submits forms, or circumvents paywalls/CAPTCHAs). Cite the source URL when answering.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Public http:// or https:// URL to read.' },
          maxChars: {
            type: 'number',
            description: 'Maximum readable characters to return (default 6000, max 24000).',
          },
          render: {
            type: 'boolean',
            description: 'Set true to render JavaScript-heavy pages in the internal headless browser.',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'extractWebPageImages',
      description:
        'Extract resolved public http(s) image candidates (URLs, alt text, dimensions) from a public web page (including og:image, twitter:image, picture/srcset, and img tags, with headless DOM fallback for JS-rendered pages). Read-only and SSRF-guarded. You can show discovered image URLs inline in chat via Markdown ![alt](url) or save selected images into Media Manager with importWebImage (Agent mode).',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Public http:// or https:// web page URL to inspect for images.' },
          maxImages: {
            type: 'number',
            description: 'Maximum number of image candidates to return (default 12, max 40).',
          },
          render: {
            type: 'boolean',
            description: 'Set true to render JavaScript-heavy pages in the internal headless browser before extracting images.',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'importWebImage',
      description:
        'Download a validated public http(s) image and save it atomically into the active library\'s Media Manager with SHA-256 deduplication, thumbnail generation, and provenance metadata (sourceUrl, pageUrl, alt, tags). Agent mode only; strictly SSRF-guarded (blocks localhost, private/link-local/metadata/Tailscale IPs, non-image MIME types, and files over 15 MB). Never publishes externally.',
      parameters: {
        type: 'object',
        properties: {
          imageUrl: { type: 'string', description: 'Public http:// or https:// image URL to download into Media Manager.' },
          pageUrl: { type: 'string', description: 'Optional referring public web page URL for provenance.' },
          title: { type: 'string', description: 'Optional human-friendly title for the saved Media Manager asset.' },
          alt: { type: 'string', description: 'Optional alt text / description for the image.' },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional tags to attach to the saved Media Manager asset.',
          },
          collectionId: { type: 'string', description: 'Optional Media Manager collection id to attach the asset to.' },
        },
        required: ['imageUrl'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigateWebBrowser',
      description:
        'Read-only web navigation: open a public http:// or https:// web page in Jarvis\'s built-in side-by-side web browser pane (Desktop + Phone) so the owner can view and browse it interactively alongside Jarvis. Automatically opens the right browser pane (and switches to /jarvis if on another view). Strictly read-only and SSRF-guarded (blocks localhost, private/link-local/metadata/Tailscale IPs, and non-http(s) schemes). Never submits forms, publishes, deletes, or approves.',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'Public http:// or https:// URL to open in Jarvis\'s built-in web browser pane.',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigateToView',
      description:
        'Read-only UI navigation: open ANY Business Control Centre screen, tab, or entity detail view for the owner while Jarvis voice/chat stays active (Desktop + Phone). Supports every LIBRARY_MODULES screen plus sub-tabs and aliases: Dashboard ("/"), Global Tracker ("/tracker"), Workforce ("/workforce"), Org Chart ("/workforce?tab=organization" or "/org-chart"), Work Log ("/workforce?tab=work&sub=worklog" or "/worklog"), Attention ("/workforce?tab=work&sub=attention"), Tasks ("/tasks", "/tasks/<id>"), Board/Kanban ("/boards", "/boards?projectId=<id>"), Gantt/Timeline ("/gantt", "/gantt?sprintId=<id>"), Sprints ("/sprints"), Calendar/Agenda ("/calendar"), Projects ("/projects", "/projects/<id>"), IP Explorer & Assets ("/ip", "/ip/<id>", "/assets/<id>"), Wiki ("/wiki"), Documents ("/documents"), Deliverables ("/deliverables"), Skills ("/skills"), Mission Control ("/mission-control"), Executive Command ("/executive-command"), News/Folio ("/news"), Marketing/Campaigns ("/campaigns", "/campaigns/<id>"), Blogs ("/blogs", "/blogs/<id>"), AI / Model Router ("/ai"), Video Studio ("/video-studio"), Media Manager ("/media"), Creative Studio ("/creative"), Review Board ("/review-board"), Meeting Room ("/meeting-room"), Application Studio ("/application-studio"), Scenario Lab ("/scenario-lab"), Memory Explorer ("/memory-explorer"), Email Intelligence ("/email-intelligence"), Business Operations ("/business-operations"), Advanced Operations ("/advanced-operations"), Capability Discovery ("/capability-discovery"), External Portal ("/external-portal"), Screenshots ("/screenshots"), Daily Checks ("/daily-checks"), Jobs ("/jobs"), Channels ("/channels"), Coverage ("/coverage"), Metrics ("/metrics"), Reports ("/reports"), Import ("/import"), Search ("/search"), SOE ("/soe"), Demo Scenarios ("/scenarios"), Jarvis ("/jarvis"), and Settings ("/settings", "/settings/<tab>"). Never publishes, deletes, or approves.',
      parameters: {
        type: 'object',
        properties: {
          route: {
            type: 'string',
            description:
              'Safe internal BCC route or alias to open, e.g. "/workforce?tab=organization", "/workforce?tab=work&sub=worklog", "/boards", "/ai", "/mission-control", "/video-studio", or "/tasks/<id>".',
          },
        },
        required: ['route'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'prepareChiefOfStaffHandoff',
      description: 'Prepare and deliver a structured handoff request into Chief of Staff (Cosner)\'s desk thread so Cosner can coordinate execution.',
      parameters: {
        type: 'object',
        properties: {
          request: { type: 'string', description: 'What the owner wants Chief of Staff (Cosner) to handle.' },
          context: { type: 'string', description: 'Optional background context, relevant wiki/app/task references.' },
          priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
        },
        required: ['request'],
      },
    },
  },
];

export function jarvisOpenAiToolsForMode(mode: JarvisChatMode | undefined): typeof JARVIS_OPENAI_TOOLS {
  if (mode === 'agent') return JARVIS_OPENAI_TOOLS;
  return JARVIS_OPENAI_TOOLS.filter((tool) => JARVIS_READ_TOOL_NAME_SET.has(tool.function.name));
}
