import fs from 'node:fs';
import path from 'node:path';

export type ScreenshotSource = 'capture' | 'chat_attachment';
export type ScreenshotSourceFilter = 'all' | ScreenshotSource;

export const CHAT_ATTACHMENT_ASSET_PREFIX = 'chatatt:';

const STAGED_REL_DIR = path.join('workforce', 'chat-attachments', 'staged');

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export interface WorkforceEmployeeLike {
  id: string;
  name?: string;
  title?: string;
}

export interface WorkforceEventLike {
  id: string;
  title?: string;
  at?: string;
  actorEmployeeId?: string;
  assignmentTaskId?: string;
  correlationId?: string;
  detail?: string | Record<string, unknown>;
}

export interface WorkforceSnapshotLike {
  employees?: WorkforceEmployeeLike[];
  events?: WorkforceEventLike[];
}

export interface ChatAttachmentScreenshotAsset {
  id: string;
  source: 'chat_attachment';
  title: string;
  createdAt: string;
  updatedAt: string;
  captureMode: 'chat_attachment';
  relativePath: string;
  absolutePath: string;
  width: number;
  height: number;
  byteSize: number;
  tags: string[];
  notes?: string;
  conversationId?: string;
  messageEventId?: string;
  employeeId?: string;
  employeeName?: string;
  caption?: string;
  taskId?: string;
  eventId?: string;
  attachmentId?: string;
  archived: false;
}

interface EventAttachmentMeta {
  employeeId?: string;
  employeeName?: string;
  timestamp?: string;
  caption?: string;
  taskId?: string;
  conversationId?: string;
  eventId?: string;
}

export function isSupportedChatImageFile(fileName: string): boolean {
  const ext = path.extname(fileName).toLowerCase();
  return Object.prototype.hasOwnProperty.call(IMAGE_MIME_BY_EXT, ext);
}

export function isChatAttachmentAssetId(assetId: string): boolean {
  return assetId.startsWith(CHAT_ATTACHMENT_ASSET_PREFIX);
}

function normalizePathKey(p: string): string {
  return path.resolve(p).replaceAll('\\', '/').toLowerCase();
}

function isStrictlyInside(rootDir: string, candidate: string): boolean {
  const rel = path.relative(rootDir, candidate);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function parseEventDetail(detail: WorkforceEventLike['detail']): Record<string, unknown> | null {
  if (!detail) return null;
  if (typeof detail === 'object') return detail;
  if (typeof detail !== 'string') return null;
  try {
    const parsed = JSON.parse(detail) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function buildEventMetadataIndex(snapshot?: WorkforceSnapshotLike | null): {
  byAttachmentId: Map<string, EventAttachmentMeta>;
  byStagedPath: Map<string, EventAttachmentMeta>;
} {
  const byAttachmentId = new Map<string, EventAttachmentMeta>();
  const byStagedPath = new Map<string, EventAttachmentMeta>();
  if (!snapshot) return { byAttachmentId, byStagedPath };

  const employeeNameById = new Map<string, string>();
  for (const emp of snapshot.employees ?? []) {
    if (!emp?.id) continue;
    const label = (emp.name || emp.title || emp.id).trim();
    if (label) employeeNameById.set(emp.id, label);
  }

  for (const ev of snapshot.events ?? []) {
    const detail = parseEventDetail(ev.detail);
    if (!detail) continue;

    const employeeId = ev.actorEmployeeId?.trim() || undefined;
    const employeeName = employeeId ? (employeeNameById.get(employeeId) ?? employeeId) : undefined;
    const feedback = typeof detail.feedback === 'string' && detail.feedback.trim() ? detail.feedback.trim() : undefined;
    const caption = feedback ?? (ev.title?.trim() || undefined);
    const meta: EventAttachmentMeta = {
      employeeId,
      employeeName,
      timestamp: ev.at?.trim() || undefined,
      caption,
      taskId: ev.assignmentTaskId?.trim() || undefined,
      conversationId: ev.correlationId?.trim() || undefined,
      eventId: ev.id?.trim() || undefined,
    };

    const attachments = Array.isArray(detail.attachments) ? detail.attachments : [];
    for (const rawAtt of attachments) {
      if (!rawAtt || typeof rawAtt !== 'object') continue;
      const att = rawAtt as Record<string, unknown>;
      const attId = typeof att.id === 'string' ? att.id.trim() : '';
      const stagedPath = typeof att.stagedPath === 'string' ? att.stagedPath.trim() : '';
      if (attId) byAttachmentId.set(attId, meta);
      if (stagedPath) byStagedPath.set(normalizePathKey(stagedPath), meta);
    }

    const attachmentIds = Array.isArray(detail.attachmentIds) ? detail.attachmentIds : [];
    for (const rawId of attachmentIds) {
      const attId = typeof rawId === 'string' ? rawId.trim() : '';
      if (attId && !byAttachmentId.has(attId)) {
        byAttachmentId.set(attId, meta);
      }
    }
  }

  return { byAttachmentId, byStagedPath };
}

export function resolveChatAttachmentImagePath(libraryRoot: string, assetId: string): string | null {
  if (!isChatAttachmentAssetId(assetId)) return null;
  const relFromStaged = assetId.slice(CHAT_ATTACHMENT_ASSET_PREFIX.length);
  if (!relFromStaged || relFromStaged.includes('\0')) return null;

  const stagedRoot = path.resolve(libraryRoot, STAGED_REL_DIR);
  const candidate = path.resolve(stagedRoot, relFromStaged);
  if (!isStrictlyInside(stagedRoot, candidate)) return null;
  if (!isSupportedChatImageFile(candidate)) return null;

  try {
    const stat = fs.statSync(candidate);
    if (!stat.isFile()) return null;
    return candidate;
  } catch {
    return null;
  }
}

export function readChatAttachmentImageDataUrl(
  libraryRoot: string,
  assetId: string,
): { ok: true; dataUrl: string } | { ok: false; message: string } {
  const filePath = resolveChatAttachmentImagePath(libraryRoot, assetId);
  if (!filePath) return { ok: false, message: 'Chat attachment image not found.' };
  const ext = path.extname(filePath).toLowerCase();
  const mime = IMAGE_MIME_BY_EXT[ext] ?? 'image/png';
  try {
    const bytes = fs.readFileSync(filePath);
    if (bytes.length === 0) return { ok: false, message: 'Image file is empty.' };
    return { ok: true, dataUrl: `data:${mime};base64,${bytes.toString('base64')}` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not read chat attachment image.' };
  }
}

export function scanChatAttachmentScreenshots(
  libraryRoot: string,
  snapshot?: WorkforceSnapshotLike | null,
): ChatAttachmentScreenshotAsset[] {
  const stagedRoot = path.resolve(libraryRoot, STAGED_REL_DIR);
  if (!fs.existsSync(stagedRoot)) return [];

  let rootEntries: fs.Dirent[];
  try {
    rootEntries = fs.readdirSync(stagedRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const { byAttachmentId, byStagedPath } = buildEventMetadataIndex(snapshot);
  const results: ChatAttachmentScreenshotAsset[] = [];

  const pushFile = (absolutePath: string, attachmentId?: string) => {
    const fileName = path.basename(absolutePath);
    if (!isSupportedChatImageFile(fileName)) return;

    let stat: fs.Stats;
    try {
      stat = fs.statSync(absolutePath);
      if (!stat.isFile()) return;
    } catch {
      return;
    }

    const relFromStaged = path.relative(stagedRoot, absolutePath).replaceAll('\\', '/');
    const relFromLibrary = path.relative(libraryRoot, absolutePath).replaceAll('\\', '/');
    const meta = byStagedPath.get(normalizePathKey(absolutePath))
      ?? (attachmentId ? byAttachmentId.get(attachmentId) : undefined);

    const createdAt = meta?.timestamp || stat.mtime.toISOString();
    const tags: string[] = ['chat-attachment'];
    if (meta?.employeeName) tags.push(meta.employeeName);

    results.push({
      id: `${CHAT_ATTACHMENT_ASSET_PREFIX}${relFromStaged}`,
      source: 'chat_attachment',
      title: fileName,
      createdAt,
      updatedAt: createdAt,
      captureMode: 'chat_attachment',
      relativePath: relFromLibrary,
      absolutePath,
      width: 0,
      height: 0,
      byteSize: stat.size,
      tags,
      notes: meta?.caption,
      conversationId: meta?.conversationId,
      messageEventId: meta?.eventId,
      employeeId: meta?.employeeId,
      employeeName: meta?.employeeName,
      caption: meta?.caption,
      taskId: meta?.taskId,
      eventId: meta?.eventId,
      attachmentId,
      archived: false,
    });
  };

  for (const entry of rootEntries) {
    const entryPath = path.join(stagedRoot, entry.name);
    if (entry.isFile()) {
      pushFile(entryPath);
    } else if (entry.isDirectory()) {
      let subEntries: fs.Dirent[];
      try {
        subEntries = fs.readdirSync(entryPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const sub of subEntries) {
        if (sub.isFile()) {
          pushFile(path.join(entryPath, sub.name), entry.name);
        }
      }
    }
  }

  return results;
}

export interface FilterableScreenshotAsset {
  source: ScreenshotSource;
  title: string;
  createdAt: string;
  notes?: string;
  tags?: string[];
  employeeName?: string;
  caption?: string;
  taskId?: string;
}

export function filterAndSortScreenshots<T extends FilterableScreenshotAsset>(
  assets: T[],
  input?: { q?: string; source?: ScreenshotSourceFilter },
): T[] {
  const sourceFilter: ScreenshotSourceFilter = input?.source === 'capture' || input?.source === 'chat_attachment'
    ? input.source
    : 'all';
  const q = input?.q?.trim().toLowerCase() ?? '';

  return assets
    .filter((item) => sourceFilter === 'all' || item.source === sourceFilter)
    .filter((item) => {
      if (!q) return true;
      if (item.title.toLowerCase().includes(q)) return true;
      if (item.notes?.toLowerCase().includes(q)) return true;
      if (item.employeeName?.toLowerCase().includes(q)) return true;
      if (item.caption?.toLowerCase().includes(q)) return true;
      if (item.taskId?.toLowerCase().includes(q)) return true;
      if (item.tags?.some((tag) => tag.toLowerCase().includes(q))) return true;
      return false;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
