export type AgentRelevance = 'ignore' | 'low' | 'normal' | 'high';

export const AGENT_RELEVANCE_VALUES: readonly AgentRelevance[] = ['ignore', 'low', 'normal', 'high'];

export function parseAgentRelevance(value: unknown): AgentRelevance | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'ignore' || normalized === 'human' || normalized === 'human_only' || normalized === 'human-only') {
    return 'ignore';
  }
  if (normalized === 'low' || normalized === 'normal' || normalized === 'high') {
    return normalized;
  }
  return undefined;
}

export function normalizeFolderKey(folderPath: string): string {
  return folderPath.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
}

/**
 * Resolves the most specific folder-level agentRelevance rule for a vault path
 * (either a page path like `Tools survey/AI/Cursor.md` or a folder path like `Tools survey/AI`).
 * When `includeSelf` is true, an exact match on `relativePath` itself is considered.
 */
export function resolveFolderRelevance(
  relativePath: string,
  folderRelevance: Readonly<Record<string, AgentRelevance>> | undefined,
  options?: { includeSelf?: boolean },
): { relevance: AgentRelevance; fromFolder: string } | undefined {
  if (!folderRelevance) return undefined;
  const entries = Object.entries(folderRelevance);
  if (entries.length === 0) return undefined;
  const byLower = new Map<string, { key: string; value: AgentRelevance }>();
  for (const [rawKey, value] of entries) {
    const key = normalizeFolderKey(rawKey);
    if (!key) continue;
    const parsed = parseAgentRelevance(value);
    if (!parsed) continue;
    byLower.set(key.toLowerCase(), { key, value: parsed });
  }
  if (byLower.size === 0) return undefined;

  const clean = normalizeFolderKey(relativePath);
  const parts = clean.split('/').filter(Boolean);
  const candidates: string[] = [];
  const startLen = options?.includeSelf ? parts.length : parts.length - 1;
  for (let len = startLen; len >= 1; len -= 1) {
    candidates.push(parts.slice(0, len).join('/'));
  }
  for (const candidate of candidates) {
    const hit = byLower.get(candidate.toLowerCase());
    if (hit) return { relevance: hit.value, fromFolder: hit.key };
  }
  return undefined;
}
