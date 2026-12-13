import {
  newNotebookLmId,
  type NotebookLmSourcePackage,
  type NotebookLmSourceRef,
  type NotebookLmSourceRole,
} from './types.js';

const UNSUPPORTED_EXT = new Set(['.exe', '.dll', '.zip', '.7z', '.rar', '.dmg', '.iso']);

export function detectUnsupportedFormat(pathOrName: string): boolean {
  const lower = pathOrName.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  return UNSUPPORTED_EXT.has(lower.slice(dot));
}

export function buildSourcePackage(input: {
  title: string;
  sources: Array<Omit<NotebookLmSourceRef, 'id' | 'syncStatus'> & { id?: string; syncStatus?: NotebookLmSourceRef['syncStatus'] }>;
  now?: string;
}): NotebookLmSourcePackage {
  const now = input.now ?? new Date().toISOString();
  const seen = new Set<string>();
  let duplicatesRemoved = 0;
  const unsupportedFormats: string[] = [];
  const sources: NotebookLmSourceRef[] = [];

  for (const raw of input.sources) {
    const key = [
      raw.documentId ?? '',
      raw.relativePath ?? '',
      raw.url ?? '',
      raw.contentHash ?? '',
      raw.title.trim().toLowerCase(),
    ].join('|');
    if (seen.has(key)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(key);
    const pathHint = raw.relativePath ?? raw.title;
    if (detectUnsupportedFormat(pathHint)) {
      unsupportedFormats.push(pathHint);
    }
    sources.push({
      id: raw.id ?? newNotebookLmId('NLSRC'),
      title: raw.title.trim() || 'Untitled source',
      role: raw.role,
      originKind: raw.originKind,
      documentId: raw.documentId,
      relativePath: raw.relativePath,
      url: raw.url,
      mimeType: raw.mimeType,
      contentHash: raw.contentHash,
      revisionLabel: raw.revisionLabel,
      syncStatus: raw.syncStatus ?? 'unknown',
      notes: raw.notes,
    });
  }

  return {
    id: newNotebookLmId('NLSRC'),
    title: input.title.trim() || 'Source package',
    sources,
    duplicatesRemoved,
    unsupportedFormats,
    createdAt: now,
  };
}

export function authoritativeSources(pkg: NotebookLmSourcePackage): NotebookLmSourceRef[] {
  return pkg.sources.filter((item) => item.role === 'authoritative');
}

export function detectRoleConflicts(pkg: NotebookLmSourcePackage): string[] {
  const warnings: string[] = [];
  const byTitle = new Map<string, NotebookLmSourceRole[]>();
  for (const source of pkg.sources) {
    if (source.role === 'excluded') continue;
    const key = source.title.trim().toLowerCase();
    const roles = byTitle.get(key) ?? [];
    roles.push(source.role);
    byTitle.set(key, roles);
  }
  for (const [title, roles] of byTitle) {
    if (roles.includes('authoritative') && roles.includes('contradictory')) {
      warnings.push(`Source "${title}" is marked both authoritative and contradictory.`);
    }
  }
  const authoritative = authoritativeSources(pkg);
  if (authoritative.length === 0 && pkg.sources.some((s) => s.role !== 'excluded')) {
    warnings.push('No authoritative source selected — designate which document governs the explanation.');
  }
  const contradictory = pkg.sources.filter((s) => s.role === 'contradictory');
  if (contradictory.length > 0) {
    warnings.push(
      `${contradictory.length} contradictory source(s) included — surface disagreements; do not silently reconcile.`,
    );
  }
  return warnings;
}

export function syncStatusAfterLocalChange(
  previousHash: string | undefined,
  currentHash: string | undefined,
): NotebookLmSourceRef['syncStatus'] {
  if (!previousHash || !currentHash) return 'unknown';
  if (previousHash === currentHash) return 'unchanged';
  return 'changed_locally';
}
