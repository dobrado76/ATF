import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { shell } from 'electron';
import {
  appendAttachment,
  buildAttachment,
  createComposerDraft,
  emptyDraftStore,
  findDraft,
  formatAttachmentManifestForPrompt,
  prepareDraftForGet,
  removeAttachment,
  removeEmptyDrafts,
  reorderAttachments,
  setDraftMode,
  setDraftPrompt,
  summarizeAttachments,
  upsertDraft,
  type ChatAttachment,
  type ChatAttachmentDraftStore,
  type ChatComposerDraft,
} from '@mmg/domain';
import { libraryService } from '../libraryService.js';
import { setCtoConversationMode } from './conversations.js';
import { renameSyncWithRetry } from '@mmg/domain';

const STORE_DIR = 'workforce/chat-attachments';
const DRAFTS_FILE = 'drafts.json';
const STAGED_DIR = 'staged';
const MAX_FILE_BYTES = 80 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;
const MAX_ATTACHMENTS = 24;
const SAFE_ATTACHMENT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.zip': 'application/zip',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function mimeForFilename(name: string): string {
  const ext = path.extname(name).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

function isPreviewableImageMime(mime: string): boolean {
  return mime === 'image/png'
    || mime === 'image/jpeg'
    || mime === 'image/webp'
    || mime === 'image/gif'
    || mime === 'image/bmp'
    || mime === 'image/avif';
}

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function libraryContext(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  const status = libraryService.status();
  const libraryId = status.libraryId ?? path.basename(root);
  return { root, libraryId };
}

function storePaths(root: string) {
  const base = path.join(root, STORE_DIR);
  return {
    base,
    drafts: path.join(base, DRAFTS_FILE),
    staged: path.join(base, STAGED_DIR),
  };
}

function readStore(root: string): ChatAttachmentDraftStore {
  const { drafts } = storePaths(root);
  try {
    if (!fs.existsSync(drafts)) return emptyDraftStore();
    const raw = JSON.parse(fs.readFileSync(drafts, 'utf8')) as ChatAttachmentDraftStore;
    if (!raw || raw.schema !== 'mcc.chat-attachments' || !Array.isArray(raw.drafts)) return emptyDraftStore();
    return raw;
  } catch {
    return emptyDraftStore();
  }
}

function writeStore(root: string, store: ChatAttachmentDraftStore): void {
  const paths = storePaths(root);
  fs.mkdirSync(paths.base, { recursive: true });
  const tmp = `${paths.drafts}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(tmp, paths.drafts);
}

function ensureDraft(input: {
  root: string;
  libraryId: string;
  employeeId: string;
  conversationId: string;
}): { store: ChatAttachmentDraftStore; draft: ChatComposerDraft } {
  const store = readStore(input.root);
  const existing = findDraft(store, input.conversationId, input.employeeId);
  if (existing) return { store, draft: existing };
  const draft = createComposerDraft({
    libraryId: input.libraryId,
    employeeId: input.employeeId,
    conversationId: input.conversationId,
  });
  return { store: upsertDraft(store, draft), draft };
}

function isUnder(root: string, absolute: string): boolean {
  const rel = path.relative(root, absolute);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolveSafeStagedFile(
  root: string,
  input: { attachmentId?: string; stagedPath?: string },
): Result<{
  filePath: string;
  attachmentId: string;
  name: string;
  byteSize: number;
  mimeType: string;
  isImage: boolean;
}> {
  const stagedRoot = path.resolve(storePaths(root).staged);
  if (!fs.existsSync(stagedRoot)) {
    return { ok: false, message: 'Attachment not found.' };
  }
  let realStagedRoot: string;
  try {
    realStagedRoot = fs.realpathSync(stagedRoot);
  } catch {
    return { ok: false, message: 'Attachment store is unavailable.' };
  }

  const rawId = typeof input.attachmentId === 'string' ? input.attachmentId.trim() : '';
  const rawPath = typeof input.stagedPath === 'string' ? input.stagedPath.trim() : '';

  let targetPath: string | null = null;
  let resolvedId = rawId;

  if (rawId) {
    if (!SAFE_ATTACHMENT_ID_RE.test(rawId)) {
      return { ok: false, message: 'Invalid attachment id.' };
    }
    const dir = path.resolve(stagedRoot, rawId);
    if (!isUnder(stagedRoot, dir)) {
      return { ok: false, message: 'Attachment path is outside the staged folder.' };
    }
    try {
      const dirLstat = fs.lstatSync(dir);
      if (dirLstat.isSymbolicLink() || !dirLstat.isDirectory()) {
        return { ok: false, message: 'Attachment not found.' };
      }
      const realDir = fs.realpathSync(dir);
      if (!isUnder(realStagedRoot, realDir)) {
        return { ok: false, message: 'Attachment path is outside the staged folder.' };
      }
      const entries = fs.readdirSync(realDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink() || !entry.isFile()) continue;
        const candidate = path.join(realDir, entry.name);
        const realCandidate = fs.realpathSync(candidate);
        if (!isUnder(realStagedRoot, realCandidate)) continue;
        targetPath = realCandidate;
        break;
      }
    } catch {
      return { ok: false, message: 'Attachment not found.' };
    }
  } else if (rawPath) {
    if (rawPath.includes('\0')) {
      return { ok: false, message: 'Invalid attachment path.' };
    }
    const candidate = path.isAbsolute(rawPath)
      ? path.resolve(rawPath)
      : path.resolve(stagedRoot, rawPath);
    if (!isUnder(stagedRoot, candidate)) {
      return { ok: false, message: 'Attachment path is outside the staged folder.' };
    }
    try {
      const lstat = fs.lstatSync(candidate);
      if (lstat.isSymbolicLink() || !lstat.isFile()) {
        return { ok: false, message: 'Attachment not found.' };
      }
      const realCandidate = fs.realpathSync(candidate);
      if (!isUnder(realStagedRoot, realCandidate)) {
        return { ok: false, message: 'Attachment path is outside the staged folder.' };
      }
      targetPath = realCandidate;
      const rel = path.relative(realStagedRoot, realCandidate).replaceAll('\\', '/');
      resolvedId = rel.split('/')[0] ?? '';
    } catch {
      return { ok: false, message: 'Attachment not found.' };
    }
  } else {
    return { ok: false, message: 'Attachment id or path is required.' };
  }

  if (!targetPath) {
    return { ok: false, message: 'The file is no longer available.' };
  }

  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isFile()) return { ok: false, message: 'Attachment is not a file.' };
    const name = path.basename(targetPath);
    const mimeType = mimeForFilename(name);
    return {
      ok: true,
      filePath: targetPath,
      attachmentId: resolvedId,
      name,
      byteSize: stat.size,
      mimeType,
      isImage: isPreviewableImageMime(mimeType),
    };
  } catch {
    return { ok: false, message: 'The file is no longer available.' };
  }
}

export type ChatAttachmentPreviewResult = Result<{
  attachmentId: string;
  name: string;
  mimeType: string;
  isImage: boolean;
  byteSize: number;
  dataUrl?: string;
}>;

function hashFile(absolute: string): string | undefined {
  try {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(absolute));
    return hash.digest('hex');
  } catch {
    return undefined;
  }
}

function stageOne(root: string, absolutePath: string): Result<{ attachment: ChatAttachment }> {
  const resolved = path.resolve(absolutePath);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return { ok: false, message: `Cannot read ${path.basename(resolved)}.` };
  }
  if (stat.isSymbolicLink?.() || fs.lstatSync(resolved).isSymbolicLink()) {
    return { ok: false, message: 'Symbolic links are not attached.' };
  }
  if (stat.isDirectory()) {
    const attachment = buildAttachment({
      name: path.basename(resolved),
      sourceKind: 'folder',
      isDirectory: true,
      stagedPath: resolved,
      libraryRelativePath: isUnder(root, resolved) ? path.relative(root, resolved).replaceAll('\\', '/') : undefined,
      prepStatus: 'ready',
      prepMessage: 'Folder reference only — not recursively ingested.',
    });
    return { ok: true, attachment };
  }
  if (!stat.isFile()) return { ok: false, message: 'That path is not a file.' };
  if (stat.size > MAX_FILE_BYTES) {
    return { ok: false, message: `${path.basename(resolved)} exceeds the ${MAX_FILE_BYTES / (1024 * 1024)} MB limit.` };
  }

  if (isUnder(root, resolved)) {
    const relative = path.relative(root, resolved).replaceAll('\\', '/');
    const attachment = buildAttachment({
      name: path.basename(resolved),
      sourceKind: 'library_file',
      byteSize: stat.size,
      libraryRelativePath: relative,
      contentHash: hashFile(resolved),
      prepStatus: 'ready',
    });
    return { ok: true, attachment };
  }

  const id = buildAttachment({
    name: path.basename(resolved),
    sourceKind: 'external_file',
  }).id;
  const destDir = path.join(storePaths(root).staged, id);
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, path.basename(resolved));
  fs.copyFileSync(resolved, dest);
  const attachment = buildAttachment({
    id,
    name: path.basename(resolved),
    sourceKind: 'external_file',
    byteSize: stat.size,
    stagedPath: dest,
    contentHash: hashFile(dest),
    prepStatus: 'ready',
  });
  return { ok: true, attachment };
}

export const chatAttachmentService = {
  getDraft(input: { employeeId: string; conversationId: string }): Result<{
    draft: ChatComposerDraft;
    summary: ReturnType<typeof summarizeAttachments>;
  }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    const employeeId = String(input.employeeId ?? '').trim();
    const conversationId = String(input.conversationId ?? '').trim();
    if (!employeeId || !conversationId) return { ok: false, message: 'Select a conversation first.' };
    const store = readStore(ctx.root);
    const prepared = prepareDraftForGet(store, {
      libraryId: ctx.libraryId,
      employeeId,
      conversationId,
    });
    // Never rewrite an existing draft on get — a stale getDraft must not undo clearDraft.
    if (prepared.created) writeStore(ctx.root, prepared.store);
    return { ok: true, draft: prepared.draft, summary: summarizeAttachments(prepared.draft.attachments) };
  },

  updatePrompt(input: {
    employeeId: string;
    conversationId: string;
    prompt: string;
    mode?: 'agent' | 'plan' | 'ask';
  }): Result<{ draft: ChatComposerDraft }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    let { store, draft } = ensureDraft({
      root: ctx.root,
      libraryId: ctx.libraryId,
      employeeId: String(input.employeeId),
      conversationId: String(input.conversationId),
    });
    draft = setDraftPrompt(draft, String(input.prompt ?? ''));
    if (input.mode) {
      draft = setDraftMode(draft, input.mode);
      setCtoConversationMode(String(input.conversationId), input.mode);
    }
    store = upsertDraft(store, draft);
    writeStore(ctx.root, removeEmptyDrafts(store));
    return { ok: true, draft };
  },

  stagePaths(input: {
    employeeId: string;
    conversationId: string;
    paths: string[];
  }): Result<{ draft: ChatComposerDraft; summary: ReturnType<typeof summarizeAttachments>; added: number; message?: string }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first. Attachments stage into the library folder.' };
    const paths = Array.isArray(input.paths) ? input.paths.map(String).filter(Boolean) : [];
    if (!paths.length) return { ok: false, message: 'No files were provided.' };
    let { store, draft } = ensureDraft({
      root: ctx.root,
      libraryId: ctx.libraryId,
      employeeId: String(input.employeeId),
      conversationId: String(input.conversationId),
    });
    let added = 0;
    const errors: string[] = [];
    for (const item of paths) {
      if (draft.attachments.length >= MAX_ATTACHMENTS) {
        errors.push(`Limit of ${MAX_ATTACHMENTS} attachments reached.`);
        break;
      }
      const staged = stageOne(ctx.root, item);
      if (!staged.ok) {
        errors.push(staged.message);
        continue;
      }
      draft = appendAttachment(draft, staged.attachment);
      added += 1;
    }
    store = upsertDraft(store, draft);
    writeStore(ctx.root, store);
    return {
      ok: true,
      draft,
      summary: summarizeAttachments(draft.attachments),
      added,
      ...(errors.length ? { message: errors.join(' ') } : {}),
    };
  },

  stageClipboardImage(input: {
    employeeId: string;
    conversationId: string;
    dataUrl: string;
    /** Optional display name (phone file picker / paste). */
    name?: string;
  }): Result<{ draft: ChatComposerDraft; summary: ReturnType<typeof summarizeAttachments> }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    const match = /^data:([a-zA-Z0-9.+/-]+);base64,(.+)$/s.exec(String(input.dataUrl ?? ''));
    if (!match) return { ok: false, message: 'That file or clipboard image was not recognised.' };
    const mime = match[1]!;
    const bytes = Buffer.from(match[2]!, 'base64');
    if (bytes.length > MAX_FILE_BYTES) return { ok: false, message: 'That attachment is too large.' };
    let { store, draft } = ensureDraft({
      root: ctx.root,
      libraryId: ctx.libraryId,
      employeeId: String(input.employeeId),
      conversationId: String(input.conversationId),
    });
    if (draft.attachments.length >= MAX_ATTACHMENTS) {
      return { ok: false, message: `Limit of ${MAX_ATTACHMENTS} attachments reached.` };
    }
    const isImage = mime.startsWith('image/');
    const ext = mime.includes('png') ? 'png'
      : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg'
      : mime.includes('webp') ? 'webp'
      : mime.includes('gif') ? 'gif'
      : mime.includes('pdf') ? 'pdf'
      : mime.includes('json') ? 'json'
      : mime.includes('text') ? 'txt'
      : 'bin';
    const requested = typeof input.name === 'string' ? input.name.trim() : '';
    const safeName = (requested || (isImage ? `clipboard-${Date.now()}.${ext}` : `upload-${Date.now()}.${ext}`))
      // eslint-disable-next-line no-control-regex -- control characters are matched deliberately
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .slice(0, 120);
    const attachment = buildAttachment({
      name: safeName,
      sourceKind: isImage ? 'clipboard_image' : 'external_file',
      mimeType: mime,
      byteSize: bytes.length,
      prepStatus: 'ready',
    });
    const destDir = path.join(storePaths(ctx.root).staged, attachment.id);
    fs.mkdirSync(destDir, { recursive: true });
    const dest = path.join(destDir, attachment.name);
    fs.writeFileSync(dest, bytes);
    draft = appendAttachment(draft, { ...attachment, stagedPath: dest, contentHash: crypto.createHash('sha256').update(bytes).digest('hex') });
    store = upsertDraft(store, draft);
    writeStore(ctx.root, store);
    return { ok: true, draft, summary: summarizeAttachments(draft.attachments) };
  },

  remove(input: {
    employeeId: string;
    conversationId: string;
    attachmentId: string;
  }): Result<{ draft: ChatComposerDraft; summary: ReturnType<typeof summarizeAttachments> }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    let { store, draft } = ensureDraft({
      root: ctx.root,
      libraryId: ctx.libraryId,
      employeeId: String(input.employeeId),
      conversationId: String(input.conversationId),
    });
    draft = removeAttachment(draft, String(input.attachmentId));
    store = upsertDraft(store, draft);
    writeStore(ctx.root, removeEmptyDrafts(store));
    return { ok: true, draft, summary: summarizeAttachments(draft.attachments) };
  },

  reorder(input: {
    employeeId: string;
    conversationId: string;
    attachmentIds: string[];
  }): Result<{ draft: ChatComposerDraft; summary: ReturnType<typeof summarizeAttachments> }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    let { store, draft } = ensureDraft({
      root: ctx.root,
      libraryId: ctx.libraryId,
      employeeId: String(input.employeeId),
      conversationId: String(input.conversationId),
    });
    const ids = Array.isArray(input.attachmentIds) ? input.attachmentIds.map(String) : [];
    draft = reorderAttachments(draft, ids);
    store = upsertDraft(store, draft);
    writeStore(ctx.root, store);
    return { ok: true, draft, summary: summarizeAttachments(draft.attachments) };
  },

  clearDraft(input: {
    employeeId: string;
    conversationId: string;
    consumedAttachmentIds?: string[];
  }): Result<{ cleared: true }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    const store = readStore(ctx.root);
    if (Array.isArray(input.consumedAttachmentIds)) {
      const consumed = new Set(input.consumedAttachmentIds);
      const nextDrafts = store.drafts.flatMap((d) => {
        if (!(d.conversationId === input.conversationId && d.employeeId === input.employeeId)) {
          return [d];
        }
        const remaining = d.attachments.filter((att) => !consumed.has(att.id));
        if (remaining.length === 0) return [];
        return [{ ...d, prompt: '', attachments: remaining, updatedAt: new Date().toISOString() }];
      });
      writeStore(ctx.root, { ...store, drafts: nextDrafts });
      return { ok: true, cleared: true };
    }
    const next = {
      ...store,
      drafts: store.drafts.filter(
        (d) => !(d.conversationId === input.conversationId && d.employeeId === input.employeeId),
      ),
    };
    writeStore(ctx.root, next);
    return { ok: true, cleared: true };
  },

  resolveAttachments(attachmentIds: string[], employeeId: string, conversationId: string): ChatAttachment[] {
    const ctx = libraryContext();
    if (!ctx) return [];
    const draft = findDraft(readStore(ctx.root), conversationId, employeeId);
    if (!draft) return [];
    const wanted = new Set(attachmentIds);
    return draft.attachments.filter((item) => wanted.has(item.id));
  },

  savedMode(employeeId: string, conversationId: string): 'agent' | 'plan' | 'ask' | undefined {
    const ctx = libraryContext();
    if (!ctx) return undefined;
    const mode = findDraft(readStore(ctx.root), conversationId, employeeId)?.mode;
    return mode === 'agent' || mode === 'plan' || mode === 'ask' ? mode : undefined;
  },

  listDraftAttachments(employeeId: string, conversationId: string): ChatAttachment[] {
    const ctx = libraryContext();
    if (!ctx) return [];
    return findDraft(readStore(ctx.root), conversationId, employeeId)?.attachments ?? [];
  },

  promptManifest(attachments: ChatAttachment[]): string {
    return formatAttachmentManifestForPrompt(attachments);
  },

  readPreview(input: { attachmentId?: string; stagedPath?: string }): ChatAttachmentPreviewResult {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    const resolved = resolveSafeStagedFile(ctx.root, input);
    if (!resolved.ok) return resolved;
    let dataUrl: string | undefined;
    if (resolved.isImage && resolved.byteSize <= MAX_PREVIEW_BYTES) {
      try {
        const bytes = fs.readFileSync(resolved.filePath);
        dataUrl = `data:${resolved.mimeType};base64,${bytes.toString('base64')}`;
      } catch {
        return { ok: false, message: 'Could not read attachment preview.' };
      }
    }
    return {
      ok: true,
      attachmentId: resolved.attachmentId,
      name: resolved.name,
      mimeType: resolved.mimeType,
      isImage: resolved.isImage,
      byteSize: resolved.byteSize,
      ...(dataUrl ? { dataUrl } : {}),
    };
  },

  openPreview(attachmentId: string, employeeId?: string, conversationId?: string): Result<{ opened: true }> {
    const ctx = libraryContext();
    if (!ctx) return { ok: false, message: 'Open a local library first.' };
    const cleanId = String(attachmentId ?? '').trim();
    if (!cleanId) return { ok: false, message: 'Attachment not found.' };
    if (employeeId && conversationId) {
      const draft = findDraft(readStore(ctx.root), conversationId, employeeId);
      const item = draft?.attachments.find((a) => a.id === cleanId);
      if (item) {
        const target = item.stagedPath
          ?? (item.libraryRelativePath ? path.join(ctx.root, item.libraryRelativePath) : undefined);
        if (!target || !fs.existsSync(target)) return { ok: false, message: 'The file is no longer available.' };
        void shell.openPath(target);
        return { ok: true, opened: true };
      }
    }
    const resolved = resolveSafeStagedFile(ctx.root, { attachmentId: cleanId });
    if (!resolved.ok) return resolved;
    void shell.openPath(resolved.filePath);
    return { ok: true, opened: true };
  },
};
