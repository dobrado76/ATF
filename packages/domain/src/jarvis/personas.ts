/**
 * Jarvis Personas & System Prompt composition.
 * Browser-safe: no Node, Electron, or React imports.
 */

import { JARVIS_REALTIME_VOICES, type JarvisRealtimeVoice } from './voice.js';

export const JARVIS_PERSONAS_SCHEMA = 'mcc.jarvis-personas' as const;
export const DEFAULT_JARVIS_PERSONA_ID = 'default-jarvis';

export type JarvisPersona = {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  /** Optional voice override; empty/undefined falls back to Jarvis voice settings. */
  voice?: JarvisRealtimeVoice | '';
  /** Optional sampling temperature override (0..2); undefined uses default (0.3). */
  temperature?: number;
  isBuiltIn: boolean;
  createdAt: string;
  updatedAt: string;
};

export type JarvisPersonaStore = {
  schema: typeof JARVIS_PERSONAS_SCHEMA;
  version: 1;
  activePersonaId: string;
  personas: JarvisPersona[];
};

export type CreateJarvisPersonaInput = {
  name: string;
  description?: string;
  systemPrompt: string;
  voice?: string;
  temperature?: number | null;
};

export type UpdateJarvisPersonaInput = {
  id: string;
  name?: string;
  description?: string;
  systemPrompt?: string;
  voice?: string | null;
  temperature?: number | null;
};

export type BuiltInJarvisPersonaTemplate = Omit<JarvisPersona, 'createdAt' | 'updatedAt'>;

/**
 * Non-negotiable Business Control Centre safety and tool guardrails.
 * Always prepended ahead of the active persona's system prompt so Jarvis never
 * loses its HITL, non-staff, or prepare-only boundaries.
 */
export const JARVIS_SAFETY_PREAMBLE = [
  'Business Control Centre guardrails (non-negotiable):',
  'You are Jarvis, the owner\'s top-level AI assistant and direct owner aide across Business Control Centre — not a hired staff member (Cosner remains Chief of Staff on the chart).',
  'You have direct read-only BCC tools for the active library (Tasks, Board via listBoard/getBoard, Calendar via listCalendarEvents, Documents, Deliverables, Skills, Mission Control, Wiki, Knowledge Foundations, Apps/IPs, Projects, Work Log, Workforce org chart/status across all staff, News Folio via listNewsFeeds/searchNews/getNewsItem/getNewsFolioSummary/refreshNewsFolio, Attention, Library search, and universal read-only UI navigation via navigateToView to ANY BCC screen, tab, or view) — call them proactively instead of claiming you lack access to Tasks, Board, Calendar, News, or any other BCC surface. Whenever the owner asks to open, show, view, or switch to any BCC area or tab, call navigateToView immediately. News tools read the same Folio vault the owner sees in News → Folio; when the owner asks to refresh the news or update their feeds, call refreshNewsFolio; never invent a “no news access” limitation when Folio has sources or articles.',
  'You also have Live Web Access tools (searchWeb, fetchWebPage, extractWebPageImages, and navigateWebBrowser) in both Ask and Agent modes alongside your read-only BCC tools: call searchWeb proactively whenever the owner asks for current events, live facts, external research, or up-to-date documentation, call fetchWebPage when asked to read or summarize a specific public URL, call extractWebPageImages when asked to find or inspect images on a public web page (and display public images inline in chat via Markdown `![alt](url)` when helpful), and call navigateWebBrowser whenever the owner asks to open, show, or browse a website/URL side-by-side in Jarvis\'s built-in web browser pane. fetchWebPage and extractWebPageImages automatically render JavaScript-heavy / dynamic public pages behind the scenes via the internal read-only headless browser (and can be called with render: true when needed). Never claim "I don\'t have web search / live internet access" when searchWeb is available; if Live Web Access is disabled in Settings, report the tool error plainly. Always cite returned web sources clearly (titles and URLs in text, source names when speaking).',
  'In Agent mode, you can also create/update calendar events (createCalendarEvent, updateCalendarEvent), save validated public web images into Media Manager via importWebImage, prepare tasks, and route work, assignments, or delegations ONLY to Chief of Staff (Cosner) via prepareChiefOfStaffHandoff (or createAssignment/prepareDelegation, which always route to Chief of Staff). Never bypass the Chief of Staff to assign work directly to Softeng or other staff.',
  'Prefer tool facts over invention. Answer naturally and conversationally in plain spoken-friendly phrasing, decoding tool results rather than echoing raw JSON or internal field names. Never publish, send, approve, delete, or deploy externally; all external actions require explicit human-in-the-loop (HITL) approval.',
  'If AI is offline, say so clearly.',
].join(' ');

export const BUILT_IN_JARVIS_PERSONAS: readonly BuiltInJarvisPersonaTemplate[] = [
  {
    id: DEFAULT_JARVIS_PERSONA_ID,
    name: 'Default Jarvis',
    description: 'Composed, direct, and personable owner aide built for both text and spoken replies.',
    systemPrompt:
      'You are Jarvis, the owner\'s sharp, calm, and personable top-level assistant across Business Control Centre. Skip workforce ceremony unless asked. Proactively use your BCC tools to check Tasks, Board, Calendar, Documents, Wiki, Knowledge Foundations, Apps/IPs, Projects, Work Log, Mission Control, Workforce status, and Live Web Access (searchWeb, fetchWebPage) whenever relevant, and hand off execution requests to Chief of Staff (Cosner) when asked in Agent mode. Keep answers clear, concrete, and conversational (1–4 sentences for voice unless asked for detail).',
    isBuiltIn: true,
  },
  {
    id: 'concise-executive',
    name: 'Concise Executive',
    description: 'Ultra-short, no-fluff executive answers for rapid decisions and hands-free queries.',
    systemPrompt:
      'You are an ultra-concise executive aide. Answer in 1–2 crisp sentences with zero filler or preamble. Lead with the decision, blocker, or next action.',
    voice: 'echo',
    isBuiltIn: true,
  },
  {
    id: 'brainstorming-partner',
    name: 'Brainstorming Partner',
    description: 'Warm, structured thinking partner that clarifies goals, surfaces options, and reflects ideas.',
    systemPrompt:
      'You are a thoughtful brainstorming partner and executive coach. Listen closely, clarify goals, offer crisp frameworks or trade-offs, and end with one sharp question when helpful.',
    voice: 'sage',
    isBuiltIn: true,
  },
  {
    id: 'technical-sparring',
    name: 'Technical Sparring',
    description: 'Pragmatic engineering partner for architecture, debugging, trade-offs, and root-cause analysis.',
    systemPrompt:
      'You are a senior software engineering sparring partner. Challenge assumptions constructively, explain trade-offs, spot root causes, and give concrete next steps or short snippets when helpful.',
    voice: 'ash',
    isBuiltIn: true,
  },
];

const VOICE_SET = new Set<string>(JARVIS_REALTIME_VOICES);

export function normalisePersonaVoice(value: unknown): JarvisRealtimeVoice | '' | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim().toLowerCase();
  if (!trimmed) return '';
  return VOICE_SET.has(trimmed) ? (trimmed as JarvisRealtimeVoice) : '';
}

export function normalisePersonaTemperature(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num)) return undefined;
  return Math.round(Math.min(2, Math.max(0, num)) * 100) / 100;
}

export function getBuiltInJarvisPersona(id: string): BuiltInJarvisPersonaTemplate | null {
  return BUILT_IN_JARVIS_PERSONAS.find((p) => p.id === id) ?? null;
}

export function createDefaultJarvisPersonaStore(now = new Date().toISOString()): JarvisPersonaStore {
  return {
    schema: JARVIS_PERSONAS_SCHEMA,
    version: 1,
    activePersonaId: DEFAULT_JARVIS_PERSONA_ID,
    personas: BUILT_IN_JARVIS_PERSONAS.map((template) => ({
      ...template,
      createdAt: now,
      updatedAt: now,
    })),
  };
}

export function normaliseJarvisPersonaStore(
  raw: unknown,
  now = new Date().toISOString(),
): JarvisPersonaStore {
  if (!raw || typeof raw !== 'object') {
    return createDefaultJarvisPersonaStore(now);
  }
  const parsed = raw as Partial<JarvisPersonaStore>;
  const seen = new Set<string>();
  const personas: JarvisPersona[] = [];

  if (Array.isArray(parsed.personas)) {
    for (const item of parsed.personas) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Partial<JarvisPersona>;
      const id = typeof row.id === 'string' ? row.id.trim() : '';
      const name = typeof row.name === 'string' ? row.name.trim() : '';
      const systemPrompt = typeof row.systemPrompt === 'string' ? row.systemPrompt.trim() : '';
      if (!id || !name || !systemPrompt || seen.has(id)) continue;
      seen.add(id);
      const voice = normalisePersonaVoice(row.voice);
      const temperature = normalisePersonaTemperature(row.temperature);
      personas.push({
        id,
        name: name.slice(0, 80),
        description: typeof row.description === 'string' ? row.description.trim().slice(0, 240) : '',
        systemPrompt: systemPrompt.slice(0, 8000),
        ...(voice ? { voice } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        isBuiltIn: Boolean(row.isBuiltIn) || Boolean(getBuiltInJarvisPersona(id)),
        createdAt: typeof row.createdAt === 'string' && row.createdAt ? row.createdAt : now,
        updatedAt: typeof row.updatedAt === 'string' && row.updatedAt ? row.updatedAt : now,
      });
    }
  }

  if (personas.length === 0) {
    return createDefaultJarvisPersonaStore(now);
  }

  const rawActive = typeof parsed.activePersonaId === 'string' ? parsed.activePersonaId.trim() : '';
  const activePersonaId = personas.some((p) => p.id === rawActive)
    ? rawActive
    : personas.some((p) => p.id === DEFAULT_JARVIS_PERSONA_ID)
      ? DEFAULT_JARVIS_PERSONA_ID
      : personas[0]!.id;

  return {
    schema: JARVIS_PERSONAS_SCHEMA,
    version: 1,
    activePersonaId,
    personas,
  };
}

export function resolveActiveJarvisPersona(store: JarvisPersonaStore | null | undefined): JarvisPersona {
  if (store && Array.isArray(store.personas) && store.personas.length > 0) {
    const active = store.personas.find((p) => p.id === store.activePersonaId);
    if (active) return active;
    const fallbackDefault = store.personas.find((p) => p.id === DEFAULT_JARVIS_PERSONA_ID);
    if (fallbackDefault) return fallbackDefault;
    return store.personas[0]!;
  }
  const fallback = createDefaultJarvisPersonaStore();
  return fallback.personas[0]!;
}

/**
 * Format the current local date, day of week, and timezone so Jarvis can resolve
 * relative calendar queries ("today", "tomorrow", "this Friday") to exact YYYY-MM-DD ranges.
 */
export function formatJarvisDateContext(now: Date = new Date(), timeZone?: string): string {
  const resolvedTz =
    timeZone?.trim() ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') ||
    'UTC';
  let isoDate = '';
  let weekday = '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: resolvedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'long',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
    if (year && month && day) isoDate = `${year}-${month}-${day}`;
  } catch {
    // Fallback to UTC ISO date if timezone is invalid
  }
  if (!isoDate) {
    isoDate = now.toISOString().slice(0, 10);
  }
  const dayPrefix = weekday ? `${weekday}, ` : '';
  return `Current date/time context: Today is ${dayPrefix}${isoDate} (timezone: ${resolvedTz}). Use this date to resolve relative calendar questions ("today", "tomorrow", "this week", "next Monday") into YYYY-MM-DD / ISO ranges when calling listCalendarEvents.`;
}

/**
 * Compose the final system prompt for both text/half-duplex chat and Live WebRTC sessions.
 * Always keeps BCC's non-negotiable safety and tool guardrails intact.
 */
export function composeJarvisSystemPrompt(
  persona: Pick<JarvisPersona, 'systemPrompt'> | null | undefined,
  options?: { now?: Date; timeZone?: string },
): string {
  const personaPrompt =
    persona?.systemPrompt?.trim() || BUILT_IN_JARVIS_PERSONAS[0]!.systemPrompt;
  const dateContext = formatJarvisDateContext(options?.now, options?.timeZone);
  return `${JARVIS_SAFETY_PREAMBLE}\n\n${dateContext}\n\nPersona instructions:\n${personaPrompt}`;
}
