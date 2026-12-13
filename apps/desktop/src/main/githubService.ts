import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { serializeCanonicalJson } from '@mmg/schemas';
import { libraryService } from './libraryService.js';
import { taskService } from './taskService.js';

export interface GithubBinding {
  id: string;
  owner: string;
  repo: string;
  /** IP slug folder that imported issues become tasks under. */
  ipSlug: string;
  /** Decrypted token (in memory only). Never return this to the renderer. */
  token?: string;
  lastSyncedAt?: string;
}

/** On-disk shape — token stored encrypted when OS secure storage is available. */
interface StoredGithubBinding {
  id: string;
  owner: string;
  repo: string;
  ipSlug: string;
  tokenEnc?: string;
  /** Legacy plaintext; migrated on next save. */
  token?: string;
  lastSyncedAt?: string;
}

export interface GithubBindingPublic {
  id: string;
  owner: string;
  repo: string;
  ipSlug: string;
  hasToken: boolean;
  lastSyncedAt?: string;
}

export interface GithubIssue {
  number: number;
  title: string;
  body: string;
  state: string;
  htmlUrl: string;
  updatedAt: string;
  labels: string[];
}

export type IssueDisposition = 'new' | 'update' | 'conflict' | 'linked-unchanged';

export interface IssuePreviewRow {
  number: number;
  title: string;
  htmlUrl: string;
  state: string;
  updatedAt: string;
  disposition: IssueDisposition;
  taskId?: string;
  /** For conflicts: what changed locally vs the last synced snapshot. */
  localTitle?: string;
}

function bindingsPath(): string {
  // Electron userData (e.g. %APPDATA%\…), never inside the git working tree.
  return path.join(app.getPath('userData'), 'github-bindings.json');
}

function encryptToken(value: string): string | undefined {
  if (!value) return undefined;
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.encryptString(value).toString('base64');
    }
  } catch {
    // fall through
  }
  return undefined;
}

function decryptToken(enc: string | undefined): string {
  if (!enc) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(enc, 'base64'));
    }
  } catch {
    // fall through
  }
  return '';
}

/**
 * GitHub's Issues API wants owner + repo name, not a clone URL.
 * Accepts `owner`/`repo`, a pasted `https://github.com/o/r.git`, or owner=`MMG` + repo=full URL.
 */
export function normaliseGithubOwnerRepo(
  ownerRaw: string,
  repoRaw: string,
): { owner: string; repo: string } | null {
  const ownerTrim = ownerRaw.trim();
  const repoTrim = repoRaw.trim();
  const blob = `${ownerTrim} ${repoTrim}`.trim();
  const fromUrl = blob.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?(?:\/|$|\s|#|\?)/i,
  );
  if (fromUrl) {
    return { owner: fromUrl[1], repo: fromUrl[2].replace(/\.git$/i, '') };
  }
  const owner = ownerTrim;
  const repo = repoTrim.replace(/\.git$/i, '');
  if (!owner || !repo || repo.includes('/') || repo.includes(':') || repo.includes('github.com')) {
    return null;
  }
  return { owner, repo };
}

function fromStored(row: StoredGithubBinding): GithubBinding {
  const token = row.tokenEnc ? decryptToken(row.tokenEnc) : (row.token ?? '');
  return {
    id: row.id,
    owner: row.owner,
    repo: row.repo,
    ipSlug: row.ipSlug,
    token: token || undefined,
    lastSyncedAt: row.lastSyncedAt,
  };
}

function toStored(row: GithubBinding): StoredGithubBinding {
  const stored: StoredGithubBinding = {
    id: row.id,
    owner: row.owner,
    repo: row.repo,
    ipSlug: row.ipSlug,
    lastSyncedAt: row.lastSyncedAt,
  };
  if (row.token) {
    const enc = encryptToken(row.token);
    if (enc) {
      stored.tokenEnc = enc;
    } else {
      // Encryption unavailable: still keep the token ONLY in Electron userData
      // (outside the git repo). Never write PATs into the library or workspace.
      stored.token = row.token;
      console.warn(
        '[mmg] GitHub PAT stored without OS encryption (safeStorage unavailable). File remains under userData, not the git repo.',
      );
    }
  }
  return stored;
}

export function toPublicBinding(row: GithubBinding): GithubBindingPublic {
  return {
    id: row.id,
    owner: row.owner,
    repo: row.repo,
    ipSlug: row.ipSlug,
    hasToken: Boolean(row.token),
    lastSyncedAt: row.lastSyncedAt,
  };
}

export function listBindings(): GithubBinding[] {
  const file = bindingsPath();
  if (!fs.existsSync(file)) return [];
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as StoredGithubBinding[];
  return raw.map(fromStored);
}

export function listBindingsPublic(): GithubBindingPublic[] {
  return listBindings().map(toPublicBinding);
}

function persist(rows: GithubBinding[]): void {
  fs.mkdirSync(path.dirname(bindingsPath()), { recursive: true });
  fs.writeFileSync(bindingsPath(), serializeCanonicalJson(rows.map(toStored)), 'utf8');
}

export function saveBinding(
  input: Partial<GithubBinding> & { owner: string; repo: string; ipSlug: string },
): GithubBindingPublic {
  const all = listBindings();
  const existing = input.id ? all.find((b) => b.id === input.id) : undefined;
  const normalised = normaliseGithubOwnerRepo(input.owner, input.repo);
  if (!normalised) {
    throw new Error(
      'Invalid GitHub owner/repo. Use owner and repo name (e.g. octocat / Hello-World), or paste a github.com URL.',
    );
  }
  const row: GithubBinding = {
    id: existing?.id ?? `gh_${Date.now().toString(36)}`,
    owner: normalised.owner,
    repo: normalised.repo,
    ipSlug: input.ipSlug.trim(),
    token: input.token ?? existing?.token,
    lastSyncedAt: existing?.lastSyncedAt,
  };
  persist(existing ? all.map((b) => (b.id === row.id ? row : b)) : [...all, row]);
  return toPublicBinding(row);
}

export function deleteBinding(id: string): void {
  persist(listBindings().filter((b) => b.id !== id));
}

function apiAuthError(status: number, hasToken: boolean, owner: string, repo: string): string {
  if (status === 401) {
    return 'GitHub rejected the token (401). Use a classic personal access token with the repo scope (GitHub → Settings → Developer settings → Tokens (classic)), then Edit this binding and paste it.';
  }
  if (status === 403) {
    return 'GitHub forbidden (403). Prefer a classic PAT with the repo scope. If using fine-grained, grant Issues: Read on this repository. Rate limits can also cause 403.';
  }
  if (status === 404) {
    if (!hasToken) {
      return `Repository ${owner}/${repo} returned 404. If it is private, Edit this binding and add a classic personal access token with the repo scope (private repos look like “not found” without auth). For public repos, check owner/repo spelling.`;
    }
    return `Authenticated, but GitHub returned 404 for ${owner}/${repo}. Prefer a Tokens (classic) PAT with the repo scope. Fine-grained tokens often fail unless Repository access explicitly includes this private repo and Issues: Read is granted.`;
  }
  return `GitHub API ${status}`;
}

function githubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Business-Control-Centre',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    // Fine-grained PATs require Bearer; classic `ghp_` tokens accept Bearer too.
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function githubGetJson(
  url: string,
  token: string | undefined,
): Promise<{ ok: true; status: number; body: unknown } | { ok: false; status: number; body: unknown }> {
  const res = await fetch(url, { headers: githubHeaders(token) });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) return { ok: false, status: res.status, body };
  return { ok: true, status: res.status, body };
}

/**
 * Probe auth + repo access so 404s explain token scope vs wrong name.
 */
export async function testBindingAccess(bindingId: string): Promise<{
  ok: boolean;
  message: string;
  login?: string;
  repoFullName?: string;
  hasIssues?: boolean;
}> {
  const binding = listBindings().find((b) => b.id === bindingId);
  if (!binding) return { ok: false, message: 'Binding not found' };
  const normalised = normaliseGithubOwnerRepo(binding.owner, binding.repo);
  if (!normalised) {
    return { ok: false, message: 'Invalid owner/repo on this binding.' };
  }
  const token = binding.token?.trim();
  if (!token) {
    return {
      ok: false,
      message: `No PAT on this binding. Private repo ${normalised.owner}/${normalised.repo} requires one.`,
    };
  }

  const who = await githubGetJson('https://api.github.com/user', token);
  if (!who.ok) {
    return {
      ok: false,
      message: apiAuthError(who.status, true, normalised.owner, normalised.repo),
    };
  }
  const login =
    who.body && typeof who.body === 'object' && typeof (who.body as { login?: unknown }).login === 'string'
      ? (who.body as { login: string }).login
      : undefined;

  const repoUrl = `https://api.github.com/repos/${encodeURIComponent(normalised.owner)}/${encodeURIComponent(normalised.repo)}`;
  const repo = await githubGetJson(repoUrl, token);
  if (!repo.ok) {
    return {
      ok: false,
      login,
      message: login
        ? `Signed in as ${login}, but cannot access ${normalised.owner}/${normalised.repo} (${repo.status}). Use a classic PAT with the repo scope (recommended). Fine-grained tokens must list this exact private repo under Repository access with Issues: Read.`
        : apiAuthError(repo.status, true, normalised.owner, normalised.repo),
    };
  }

  const repoBody = repo.body as { full_name?: string; has_issues?: boolean; private?: boolean };
  const issuesUrl = `${repoUrl}/issues?state=all&per_page=1`;
  const issues = await githubGetJson(issuesUrl, token);
  if (!issues.ok) {
    return {
      ok: false,
      login,
      repoFullName: repoBody.full_name,
      hasIssues: repoBody.has_issues,
      message: `Repo ${repoBody.full_name ?? `${normalised.owner}/${normalised.repo}`} is visible, but Issues API failed (${issues.status}). Use a classic PAT with the repo scope, or grant Issues: Read on a fine-grained token.`,
    };
  }

  return {
    ok: true,
    login,
    repoFullName: repoBody.full_name,
    hasIssues: repoBody.has_issues,
    message: `OK — authenticated as ${login ?? 'user'}, repo ${repoBody.full_name ?? `${normalised.owner}/${normalised.repo}`} accessible${repoBody.private ? ' (private)' : ''}.`,
  };
}

async function fetchIssues(binding: GithubBinding): Promise<GithubIssue[]> {
  const normalised = normaliseGithubOwnerRepo(binding.owner, binding.repo);
  if (!normalised) {
    throw new Error(
      `Invalid binding ${binding.owner}/${binding.repo}. Edit it to use owner/repo (not a full .git URL), or paste a github.com link.`,
    );
  }
  // Self-heal stored bindings that still have a .git / clone URL shape.
  if (normalised.owner !== binding.owner || normalised.repo !== binding.repo) {
    persist(
      listBindings().map((b) =>
        b.id === binding.id ? { ...b, owner: normalised.owner, repo: normalised.repo } : b,
      ),
    );
  }

  const token = binding.token?.trim();
  // Prefer a clear auth/repo diagnosis before the issues list call.
  if (token) {
    const probe = await testBindingAccess(binding.id);
    if (!probe.ok) throw new Error(probe.message);
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(normalised.owner)}/${encodeURIComponent(
    normalised.repo,
  )}/issues?state=all&per_page=100`;
  const res = await fetch(url, { headers: githubHeaders(token) });
  if (!res.ok) {
    throw new Error(apiAuthError(res.status, Boolean(token), normalised.owner, normalised.repo));
  }
  const raw = (await res.json()) as unknown[];
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !('pull_request' in (r as object)))
    .map((r) => ({
      number: Number(r.number),
      title: String(r.title ?? ''),
      body: typeof r.body === 'string' ? r.body : '',
      state: String(r.state ?? 'open'),
      htmlUrl: String(r.html_url ?? ''),
      updatedAt: String(r.updated_at ?? ''),
      labels: Array.isArray(r.labels)
        ? (r.labels as Array<Record<string, unknown>>).map((l) => String(l.name ?? '')).filter(Boolean)
        : [],
    }));
}

function githubMeta(record: Record<string, unknown>): { url?: string; updatedAt?: string } {
  const fields = record.fields as Record<string, unknown> | undefined;
  const gh = fields?.github as Record<string, unknown> | undefined;
  return { url: gh?.url as string | undefined, updatedAt: gh?.syncedUpdatedAt as string | undefined };
}

export async function previewImport(
  bindingId: string,
): Promise<{ ok: boolean; message?: string; rows?: IssuePreviewRow[] }> {
  const binding = listBindings().find((b) => b.id === bindingId);
  if (!binding) return { ok: false, message: 'Binding not found' };
  let issues: GithubIssue[];
  try {
    issues = await fetchIssues(binding);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }

  const tasks = taskService.list();
  const byUrl = new Map<string, (typeof tasks)[number]>();
  for (const t of tasks) {
    const meta = githubMeta(t.record);
    if (meta.url) byUrl.set(meta.url, t);
  }

  const rows: IssuePreviewRow[] = issues.map((issue) => {
    const linked = byUrl.get(issue.htmlUrl);
    if (!linked) {
      return {
        number: issue.number,
        title: issue.title,
        htmlUrl: issue.htmlUrl,
        state: issue.state,
        updatedAt: issue.updatedAt,
        disposition: 'new',
      };
    }
    const meta = githubMeta(linked.record);
    const remoteChanged = meta.updatedAt !== issue.updatedAt;
    const localTitle = typeof linked.record.title === 'string' ? linked.record.title : '';
    if (!remoteChanged) {
      return {
        number: issue.number,
        title: issue.title,
        htmlUrl: issue.htmlUrl,
        state: issue.state,
        updatedAt: issue.updatedAt,
        disposition: 'linked-unchanged',
        taskId: linked.id,
        localTitle,
      };
    }
    const localEdited = localTitle !== issue.title;
    return {
      number: issue.number,
      title: issue.title,
      htmlUrl: issue.htmlUrl,
      state: issue.state,
      updatedAt: issue.updatedAt,
      disposition: localEdited ? 'conflict' : 'update',
      taskId: linked.id,
      localTitle,
    };
  });

  return { ok: true, rows };
}

/**
 * Apply selected issues. `resolutions` maps issue number → action.
 * - new/update/take-remote: create or overwrite task from the issue.
 * - keep-local: leave local task untouched (records the sync marker only).
 */
export async function applyImport(
  bindingId: string,
  selections: Array<{ number: number; action: 'import' | 'take-remote' | 'keep-local' }>,
): Promise<{ ok: boolean; message: string; created: number; updated: number }> {
  const binding = listBindings().find((b) => b.id === bindingId);
  if (!binding) return { ok: false, message: 'Binding not found', created: 0, updated: 0 };

  let issues: GithubIssue[];
  try {
    issues = await fetchIssues(binding);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err), created: 0, updated: 0 };
  }
  const issueByNumber = new Map(issues.map((i) => [i.number, i]));

  const tasks = taskService.list();
  const byUrl = new Map<string, (typeof tasks)[number]>();
  for (const t of tasks) {
    const meta = githubMeta(t.record);
    if (meta.url) byUrl.set(meta.url, t);
  }

  let created = 0;
  let updated = 0;
  const errors: string[] = [];

  for (const sel of selections) {
    const issue = issueByNumber.get(sel.number);
    if (!issue || sel.action === 'keep-local') continue;
    const linked = byUrl.get(issue.htmlUrl);
    const status = issue.state === 'closed' ? 'completed' : 'backlog';
    const githubField = {
      url: issue.htmlUrl,
      number: issue.number,
      repo: `${binding.owner}/${binding.repo}`,
      syncedUpdatedAt: issue.updatedAt,
    };

    if (linked && (sel.action === 'take-remote' || sel.action === 'import')) {
      const detail = libraryService.get(linked.id);
      if (!detail) {
        errors.push(`#${issue.number}: linked task missing`);
        continue;
      }
      const next = {
        ...detail.record,
        title: issue.title,
        description: issue.body,
        status: detail.record.status === 'completed' && issue.state === 'open' ? 'backlog' : status,
        tags: issue.labels,
        fields: { ...(detail.record.fields as Record<string, unknown> | undefined), github: githubField },
      };
      const res = libraryService.save({ id: linked.id, record: next, expectedRevision: detail.revision });
      if (res.ok) updated++;
      else errors.push(`#${issue.number}: ${res.message}`);
    } else if (!linked) {
      const record: Record<string, unknown> = {
        title: issue.title,
        description: issue.body,
        status,
        tags: issue.labels,
        fields: { github: githubField },
      };
      const res = libraryService.create({ entityType: 'task', record, ipSlug: binding.ipSlug });
      if (res.ok) created++;
      else errors.push(`#${issue.number}: ${res.message}`);
    }
  }

  const all = listBindings();
  persist(all.map((b) => (b.id === bindingId ? { ...b, lastSyncedAt: new Date().toISOString() } : b)));

  return {
    ok: errors.length === 0,
    message: errors.length
      ? `Completed with issues: ${errors.join('; ')}`
      : `Imported ${created}, updated ${updated}`,
    created,
    updated,
  };
}
