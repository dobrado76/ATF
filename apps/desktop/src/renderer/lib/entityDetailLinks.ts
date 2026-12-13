import {
  applyExternalLinks,
  externalLinkKindLabel,
  externalLinksFromRecord,
  type ExternalLink,
  type ExternalLinkKind,
} from '@mmg/domain/externalLinks';
import type { EntityDetail, SaveEntityResult } from '../../shared/contracts';
import { githubWebUrl } from './assetLinks';
import { formatLabel } from './formatLabel';

export type ResolvedEntityLink = {
  id: string;
  kind: string;
  kindLabel: string;
  label?: string;
  value: string;
  href: string | null;
};

export type ExtensionFieldRow = {
  key: string;
  label: string;
  value: string;
  href: string | null;
};

export type EditableExternalLinkRow = {
  id: string;
  kind: ExternalLinkKind;
  label: string;
  value: string;
};

export type EntityEditFormState = {
  title: string;
  status: string;
  code: string;
  assetType: string;
  priority: string;
  classification: string;
  phase: string;
  health: string;
  nextAction: string;
  ipId: string;
  tagsText: string;
  links: EditableExternalLinkRow[];
  markdown: string;
};

const HTTP_URL_RE = /^https?:\/\/\S+$/i;
const DOI_RE = /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i;

/** Turn a link kind + value into a clickable http(s) URL when possible. */
export function resolveClickableHref(kind: string, value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (HTTP_URL_RE.test(trimmed)) return trimmed;

  const lowerKind = kind.trim().toLowerCase();
  if (lowerKind === 'github_repo' || lowerKind === 'github') {
    return githubWebUrl(trimmed);
  }
  if (lowerKind === 'doi' || /^doi:/i.test(trimmed) || DOI_RE.test(trimmed)) {
    const bare = trimmed.replace(/^doi:\s*/i, '').trim();
    if (bare) return `https://doi.org/${bare}`;
  }
  if (lowerKind === 'zenodo') {
    const bare = trimmed.replace(/^zenodo\./i, '').trim();
    if (/^\d+$/.test(bare)) return `https://zenodo.org/records/${bare}`;
  }
  if (lowerKind === 'orcid' && /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(trimmed)) {
    return `https://orcid.org/${trimmed}`;
  }
  return null;
}

/** Human-readable display text for a link row. */
export function externalLinkDisplayLabel(link: Pick<ResolvedEntityLink, 'label' | 'value'>): string {
  const label = link.label?.trim();
  if (label) return label;
  return link.value;
}

/** Format a camelCase or snake_case extension key into a readable label. */
export function formatExtensionKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!spaced) return key;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Extract all external links on an IP, Asset, or Project record:
 * - `externalLinksFromRecord` (URL, GitHub, File, Folder, legacy `externalAssetFolder`)
 * - `externalIds` (DOI, Zenodo, ORCID, GitHub, custom systems)
 * - Top-level URL/DOI fields when present
 * - Any `http(s)://` URLs stored inside `extensions`
 */
export function extractRecordExternalLinks(record: Record<string, unknown>): ResolvedEntityLink[] {
  const out: ResolvedEntityLink[] = [];
  const seen = new Set<string>();

  const push = (row: ResolvedEntityLink) => {
    const key = `${row.href ?? row.value}`.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(row);
  };

  for (const link of externalLinksFromRecord(record)) {
    push({
      id: link.id,
      kind: link.kind,
      kindLabel: externalLinkKindLabel(link.kind),
      label: link.label,
      value: link.value,
      href: resolveClickableHref(link.kind, link.value),
    });
  }

  if (Array.isArray(record.externalIds)) {
    record.externalIds.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
      const rec = entry as Record<string, unknown>;
      const system = typeof rec.system === 'string' ? rec.system.trim() : '';
      const value = typeof rec.value === 'string' ? rec.value.trim() : '';
      const explicitUrl = typeof rec.url === 'string' ? rec.url.trim() : '';
      if (!system && !value && !explicitUrl) return;
      const href =
        (explicitUrl && HTTP_URL_RE.test(explicitUrl) ? explicitUrl : null) ??
        resolveClickableHref(system, value);
      const kindLabel = system ? formatLabel(system) : 'External ID';
      push({
        id: `ext-id-${index}-${system}-${value}`,
        kind: system || 'external_id',
        kindLabel,
        label: value && explicitUrl ? value : undefined,
        value: value || explicitUrl,
        href,
      });
    });
  }

  for (const [field, kind, kindLabel] of [
    ['url', 'url', 'URL'],
    ['website', 'url', 'Website'],
    ['targetUrl', 'url', 'Target URL'],
    ['doi', 'doi', 'DOI'],
    ['github', 'github_repo', 'GitHub'],
  ] as const) {
    const raw = record[field];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const value = raw.trim();
    push({
      id: `field-${field}`,
      kind,
      kindLabel,
      value,
      href: resolveClickableHref(kind, value),
    });
  }

  const extensions = record.extensions;
  if (extensions && typeof extensions === 'object' && !Array.isArray(extensions)) {
    for (const [key, raw] of Object.entries(extensions as Record<string, unknown>)) {
      if (typeof raw === 'string' && HTTP_URL_RE.test(raw.trim())) {
        const value = raw.trim();
        push({
          id: `ext-url-${key}`,
          kind: 'url',
          kindLabel: formatExtensionKey(key),
          value,
          href: value,
        });
      }
    }
  }

  return out;
}

const IGNORED_EXTENSION_KEYS = new Set(['provenance']);

/** Extract non-empty custom / extension fields from `record.extensions` for display. */
export function extractCustomExtensionFields(record: Record<string, unknown>): ExtensionFieldRow[] {
  const extensions = record.extensions;
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) return [];

  const rows: ExtensionFieldRow[] = [];
  for (const [key, raw] of Object.entries(extensions as Record<string, unknown>)) {
    if (IGNORED_EXTENSION_KEYS.has(key)) continue;
    if (raw == null) continue;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      rows.push({
        key,
        label: formatExtensionKey(key),
        value: trimmed,
        href: resolveClickableHref(key, trimmed),
      });
      continue;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      rows.push({ key, label: formatExtensionKey(key), value: String(raw), href: null });
      continue;
    }
    if (typeof raw === 'boolean') {
      rows.push({ key, label: formatExtensionKey(key), value: raw ? 'Yes' : 'No', href: null });
      continue;
    }
    if (Array.isArray(raw)) {
      const items = raw
        .map((item) => (typeof item === 'string' || typeof item === 'number' ? String(item).trim() : ''))
        .filter(Boolean);
      if (items.length > 0) {
        rows.push({ key, label: formatExtensionKey(key), value: items.join(', '), href: null });
      }
    }
  }
  return rows;
}

/**
 * Companion markdown path for an IP, Asset, or Project entity.
 * - IP (`ip/<slug>/ip.json`) -> `ip/<slug>/summary.md`
 * - Asset (`ip/<slug>/assets/<slug>/asset.json`) -> `ip/<slug>/assets/<slug>/summary.md`
 * - Project (`ip/<slug>/projects/<id>.json`) -> `ip/<slug>/projects/<id>.md`
 *   (or `summary.md` when the manifest is named `project.json`)
 */
export function companionMarkdownPath(entityType: string, summaryPath: string): string {
  const normalized = summaryPath.replaceAll('\\', '/').trim();
  if (entityType === 'project' && !/\/project\.json$/i.test(normalized) && /\.json$/i.test(normalized)) {
    return normalized.replace(/\.json$/i, '.md');
  }
  const dir = normalized.replace(/\/[^/]+$/, '');
  return dir ? `${dir}/summary.md` : 'summary.md';
}

/** Build initial edit form state from an EntityDetail and its companion markdown. */
export function buildEntityEditForm(detail: EntityDetail, markdown: string | null): EntityEditFormState {
  const r = detail.record;
  const extensions =
    r.extensions && typeof r.extensions === 'object' && !Array.isArray(r.extensions)
      ? (r.extensions as Record<string, unknown>)
      : {};
  const code =
    (typeof r.code === 'string' && r.code.trim()) ||
    (typeof extensions.catalogCode === 'string' && extensions.catalogCode.trim()) ||
    '';
  const tags = Array.isArray(r.tags) ? r.tags.map(String).filter(Boolean) : [];
  const links: EditableExternalLinkRow[] = externalLinksFromRecord(r).map((link) => ({
    id: link.id,
    kind: link.kind,
    label: link.label ?? '',
    value: link.value,
  }));

  return {
    title: String(r.title ?? detail.summary.title ?? ''),
    status: String(r.status ?? detail.summary.status ?? ''),
    code,
    assetType: String(r.assetType ?? detail.summary.assetType ?? ''),
    priority: String(r.priority ?? detail.summary.priority ?? ''),
    classification: typeof r.classification === 'string' ? r.classification : '',
    phase: typeof r.phase === 'string' ? r.phase : '',
    health: typeof r.health === 'string' ? r.health : '',
    nextAction: typeof r.nextAction === 'string' ? r.nextAction : '',
    ipId: typeof r.ipId === 'string' ? r.ipId : (detail.summary.ipId ?? ''),
    tagsText: tags.join(', '),
    links,
    markdown: markdown ?? '',
  };
}

function parseTagsText(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Build a schema-safe record payload for `window.mmg.entities.save`.
 * Respects `additionalProperties: false` on ip, asset, and project schemas.
 */
export function buildEntitySavePayload(
  entityType: 'ip' | 'asset' | 'project',
  baseRecord: Record<string, unknown>,
  form: EntityEditFormState,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...baseRecord };
  const title = form.title.trim();
  if (title) next.title = title;
  if (form.status.trim()) next.status = form.status.trim();

  if (entityType === 'ip') {
    next.classification = form.classification.trim() || null;
    const tags = parseTagsText(form.tagsText);
    next.tags = tags.length > 0 ? tags : null;
    const code = form.code.trim();
    const existingExt =
      baseRecord.extensions && typeof baseRecord.extensions === 'object' && !Array.isArray(baseRecord.extensions)
        ? { ...(baseRecord.extensions as Record<string, unknown>) }
        : {};
    if (code) {
      existingExt.catalogCode = code;
      next.extensions = existingExt;
    } else if ('catalogCode' in existingExt) {
      delete existingExt.catalogCode;
      next.extensions = Object.keys(existingExt).length > 0 ? existingExt : null;
    }
  } else if (entityType === 'asset') {
    next.code = form.code.trim() || null;
    if (form.assetType.trim()) next.assetType = form.assetType.trim();
    next.priority = form.priority.trim() || null;
    if (form.ipId.trim()) next.ipId = form.ipId.trim();
    const tags = parseTagsText(form.tagsText);
    next.tags = tags.length > 0 ? tags : null;

    const cleanLinks: ExternalLink[] = form.links
      .filter((row) => row.value.trim().length > 0)
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        value: row.value.trim(),
        ...(row.label.trim() ? { label: row.label.trim() } : {}),
      }));
    const applied = applyExternalLinks(baseRecord.links, cleanLinks);
    next.links = applied.links;
    next.externalAssetFolder = applied.externalAssetFolder;
  } else if (entityType === 'project') {
    next.phase = form.phase.trim() || null;
    next.priority = form.priority.trim() || null;
    next.health = form.health.trim() || null;
    next.nextAction = form.nextAction.trim() || null;
    next.ipId = form.ipId.trim() || null;

    const cleanLinks: ExternalLink[] = form.links
      .filter((row) => row.value.trim().length > 0)
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        value: row.value.trim(),
        ...(row.label.trim() ? { label: row.label.trim() } : {}),
      }));
    const applied = applyExternalLinks(baseRecord.links, cleanLinks);
    next.links = applied.links;
  }

  for (const key of Object.keys(next)) {
    const val = next[key];
    if (val === '') next[key] = null;
  }

  return next;
}

export type EntityDetailApi = {
  get(id: string): Promise<EntityDetail | null>;
  readMarkdown(path: string): Promise<string | null>;
  writeMarkdown(path: string, contents: string): Promise<{ ok: boolean; message?: string }>;
  save(input: { id: string; record: Record<string, unknown>; expectedRevision?: string }): Promise<SaveEntityResult>;
};

export async function loadFullEntityDetail(
  id: string,
  api: Pick<EntityDetailApi, 'get' | 'readMarkdown'>,
): Promise<{ detail: EntityDetail | null; markdown: string | null; markdownPath: string | null }> {
  const detail = await api.get(id);
  if (!detail) return { detail: null, markdown: null, markdownPath: null };
  const markdownPath = companionMarkdownPath(detail.summary.entityType, detail.summary.path);
  const markdown = await api.readMarkdown(markdownPath).catch(() => null);
  return { detail, markdown, markdownPath };
}

export async function saveFullEntityDetail(params: {
  detail: EntityDetail;
  form: EntityEditFormState;
  markdownPath: string;
  markdownDirty: boolean;
  api: Pick<EntityDetailApi, 'save' | 'writeMarkdown'>;
}): Promise<{ ok: true; detail: EntityDetail; markdown: string } | { ok: false; message: string }> {
  const { detail, form, markdownPath, markdownDirty, api } = params;
  const entityType = detail.summary.entityType as 'ip' | 'asset' | 'project';
  const payload = buildEntitySavePayload(entityType, detail.record, form);

  const saved = await api.save({
    id: detail.summary.id,
    record: payload,
    expectedRevision: detail.revision,
  });
  if (!saved.ok) {
    const details =
      saved.findings?.map((f) => f.message).filter(Boolean).join('; ') ||
      saved.message ||
      'Save failed.';
    return { ok: false, message: details };
  }

  if (markdownDirty) {
    const mdRes = await api.writeMarkdown(markdownPath, form.markdown);
    if (!mdRes.ok) {
      return { ok: false, message: mdRes.message || 'Record saved, but summary markdown could not be saved.' };
    }
  }

  return { ok: true, detail: saved.detail, markdown: form.markdown };
}
