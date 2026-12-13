import { normalizeCanonicalUrl } from './match.js';
import type { FolioNotification, FolioSource, FolioSourceType, FolioTopic, FolioTopicMode } from './types.js';

export type FolioSuggestedSourceDraft = {
  name: string;
  url: string;
  type: FolioSourceType;
  official: boolean;
  notes?: string;
  verified?: boolean;
  itemCount?: number;
  sampleTitle?: string;
  error?: string;
};

export type FolioGeneratedTopicDraft = {
  name: string;
  description: string;
  priority: number;
  mode: FolioTopicMode;
  notification: FolioNotification;
  dedicatedView: boolean;
  includeTerms: string[];
  requiredPhrases: string[];
  contextTerms: string[];
  excludeTerms: string[];
  existingSourceIds: string[];
  suggestedNewSources: FolioSuggestedSourceDraft[];
};

export function buildFolioTopicGenerationMessages(
  userPrompt: string,
  existingTopics: FolioTopic[],
  existingSources: FolioSource[],
): Array<{ role: 'system' | 'user'; content: string }> {
  const existingTopicsSummary = existingTopics
    .map((t) => `- ${t.id} ("${t.name}", priority ${t.priority}, mode ${t.mode})`)
    .join('\n');
  const existingSourcesSummary = existingSources
    .map((s) => `- id: "${s.id}", name: "${s.name}", url: "${s.url}"`)
    .join('\n');

  const system = `You configure topics, keywords, and RSS/Atom sources for Folio, a personal news reader.
Given a user's plain-English description of what they want to follow, return ONLY valid JSON (no markdown fences, no commentary) matching this exact object shape:
{
  "name": "Concise 1-4 word topic name",
  "description": "One concise sentence explaining what this topic tracks",
  "priority": 68,
  "mode": "broad" | "product-tracker",
  "notification": "immediate" | "digest" | "silent",
  "dedicatedView": false,
  "includeTerms": ["10 to 18 lowercase high-signal keywords or short phrases"],
  "requiredPhrases": [],
  "contextTerms": [],
  "excludeTerms": [],
  "existingSourceIds": [],
  "suggestedNewSources": [
    { "name": "Feed Name", "url": "https://...", "type": "rss" | "atom" | "json", "official": false, "notes": "" }
  ]
}

KEYWORD GENERATION RULES:
- ALWAYS populate includeTerms with 10 to 18 well-chosen, lowercase keywords or short phrases (never return an empty includeTerms array).
- An article matches a broad topic when ANY term in includeTerms appears in the title or body/excerpt. Short tokens match whole words.
- For specific products (mode: "product-tracker"), set requiredPhrases, contextTerms, and excludeTerms to avoid false positives.

SOURCE & NON-OVERLAP RULES:
- Each article belongs exclusively to its single highest-scoring topic so sections never show duplicate news. Choose a sensible priority (1-100) relative to existing topics.
- In existingSourceIds, include IDs from existing sources that publish relevant coverage (or [] if unrelated).
- In suggestedNewSources, propose 4 well-known, reliable, direct public RSS or Atom XML feed URLs (avoid paywalled or Cloudflare-blocked feeds; prefer reliable public feeds such as BBC World News https://feeds.bbci.co.uk/news/world/rss.xml, The Guardian World https://www.theguardian.com/world/rss, NPR World https://feeds.npr.org/1004/rss.xml, Al Jazeera https://www.aljazeera.com/xml/rss/all.xml, France 24 https://www.france24.com/en/rss, or equivalent high-signal feeds for the requested subject).`;

  const user = `User request: "${userPrompt.trim()}"

Existing topics in vault:
${existingTopicsSummary || '(none)'}

Existing sources in vault:
${existingSourcesSummary || '(none)'}`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function cleanStrings(raw: unknown): string[] {
  return Array.isArray(raw)
    ? raw.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];
}

/** Parse and normalize an AI-generated topic JSON payload without performing network I/O. */
export function parseGeneratedTopicDraftJson(
  rawText: string,
  existingSources: FolioSource[],
): FolioGeneratedTopicDraft {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const slice = firstBrace !== -1 && lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned;

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(slice);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('not an object');
    }
    parsed = obj as Record<string, unknown>;
  } catch {
    throw new Error('AI returned an invalid topic configuration. Try rephrasing your prompt.');
  }

  const existingIdSet = new Set(existingSources.map((s) => s.id));
  const existingByUrl = new Map(existingSources.map((s) => [normalizeCanonicalUrl(s.url), s.id]));
  const validExistingIds = new Set(
    cleanStrings(parsed.existingSourceIds).filter((id) => existingIdSet.has(id)),
  );

  const rawSuggested = Array.isArray(parsed.suggestedNewSources) ? parsed.suggestedNewSources : [];
  const suggestedNewSources: FolioSuggestedSourceDraft[] = [];
  const seenUrls = new Set<string>();

  for (const entry of rawSuggested.slice(0, 6)) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const name = String(item.name ?? '').trim();
    const rawUrl = String(item.url ?? '').trim();
    if (!name || !rawUrl) continue;
    const normUrl = normalizeCanonicalUrl(rawUrl);
    if (!normUrl.startsWith('http://') && !normUrl.startsWith('https://')) continue;
    const existingMatch = existingByUrl.get(normUrl);
    if (existingMatch) {
      validExistingIds.add(existingMatch);
      continue;
    }
    if (seenUrls.has(normUrl)) continue;
    seenUrls.add(normUrl);
    const type: FolioSourceType = item.type === 'atom' || item.type === 'json' ? item.type : 'rss';
    suggestedNewSources.push({
      name,
      url: rawUrl,
      type,
      official: Boolean(item.official),
      notes: typeof item.notes === 'string' ? item.notes.trim() : '',
    });
  }

  const mode: FolioTopicMode = parsed.mode === 'product-tracker' ? 'product-tracker' : 'broad';
  const notification: FolioNotification =
    parsed.notification === 'immediate' || parsed.notification === 'silent'
      ? parsed.notification
      : 'digest';
  const priorityRaw = Number(parsed.priority ?? 68);
  const priority = Number.isFinite(priorityRaw) ? Math.max(1, Math.min(100, Math.round(priorityRaw))) : 68;

  return {
    name: String(parsed.name || 'New Topic').trim().slice(0, 60) || 'New Topic',
    description: String(parsed.description || '').trim(),
    priority,
    mode,
    notification,
    dedicatedView: Boolean(parsed.dedicatedView),
    includeTerms: cleanStrings(parsed.includeTerms),
    requiredPhrases: cleanStrings(parsed.requiredPhrases),
    contextTerms: cleanStrings(parsed.contextTerms),
    excludeTerms: cleanStrings(parsed.excludeTerms),
    existingSourceIds: Array.from(validExistingIds),
    suggestedNewSources,
  };
}
