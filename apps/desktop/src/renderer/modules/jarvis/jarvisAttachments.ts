/**
 * Shared Jarvis attachment helper for Desktop and Phone.
 * Validates, resizes/compresses images, extracts UTF-8 text files, and reads
 * clipboard / drag-drop / file-picker inputs with consistent limits and errors.
 */

import {
  isHeic,
  looksLikeCompressibleImage,
  preparePhoneUpload,
  readFileAsDataUrl,
} from '../../phone/phoneImageUpload';
import { isSafeImageUrl } from '../../components/chatMedia';

export type JarvisAttachmentPreviewItem = {
  name: string;
  mimeType?: string;
  kind: 'image' | 'text';
  sizeBytes?: number;
  previewDataUrl?: string;
  dataUrl?: string;
};

export type JarvisPendingAttachment = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'text';
  dataUrl?: string;
  textContent?: string;
};

export type JarvisAttachmentPayload = {
  name: string;
  mimeType: string;
  kind: 'image' | 'text';
  sizeBytes?: number;
  dataUrl?: string;
  textContent?: string;
};

export const JARVIS_MAX_ATTACHMENTS = 5;
export const JARVIS_MAX_TEXT_BYTES = 24 * 1024; // 24 KB UTF-8 cap per text file
export const JARVIS_MAX_IMAGE_DATA_URL_CHARS = 3_500_000; // ~2.5 MB binary after base64
export const JARVIS_DEFAULT_ATTACHMENT_PROMPT = 'Analyze the attached image(s)/file(s).';

export const JARVIS_FILE_INPUT_ACCEPT =
  'image/*,.txt,.md,.json,.csv,.log,.xml,.yml,.yaml,.ts,.tsx,.js,.jsx,.py,.html,.css';

const ALLOWED_IMAGE_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif));base64,/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const TEXT_EXT_RE = /\.(txt|md|json|csv|ts|tsx|js|jsx|py|html|css|yml|yaml|xml|log)$/i;

const TEXT_MIME_EXACT = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-javascript',
  'application/typescript',
  'application/x-yaml',
  'application/yaml',
]);

function makeAttachmentId(): string {
  return `jatt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function toJarvisAttachmentPayloads(
  items: readonly JarvisPendingAttachment[],
): JarvisAttachmentPayload[] {
  return items.map((item) => ({
    name: item.name,
    mimeType: item.mimeType,
    kind: item.kind,
    sizeBytes: item.sizeBytes,
    ...(item.dataUrl ? { dataUrl: item.dataUrl } : {}),
    ...(item.textContent !== undefined ? { textContent: item.textContent } : {}),
  }));
}

function isSupportedImageFile(file: File): boolean {
  if (isHeic(file)) return false;
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/gif') {
    return true;
  }
  if (looksLikeCompressibleImage(file)) return true;
  if ((!mime || mime === 'application/octet-stream') && IMAGE_EXT_RE.test(file.name)) {
    return true;
  }
  return false;
}

function isSupportedTextFile(file: File): boolean {
  if (TEXT_EXT_RE.test(file.name)) return true;
  const mime = (file.type || '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (mime.startsWith('text/')) return true;
  if (TEXT_MIME_EXACT.has(mime)) return true;
  return false;
}

function normalizeImageDataUrl(dataUrl: string): string {
  return dataUrl.replace(/^data:image\/jpg;base64,/i, 'data:image/jpeg;base64,');
}

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const b64 = dataUrl.slice(comma + 1).trim();
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function readFileAsUtf8Text(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not read that text file.'));
    reader.readAsText(file, 'utf-8');
  });
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

async function prepareSingleJarvisAttachment(file: File): Promise<JarvisPendingAttachment> {
  const name = (file.name || '').trim() || `attachment-${Date.now()}`;

  if (isHeic(file)) {
    throw new Error(
      `HEIC images ("${name}") are not supported. Convert to JPG or PNG, or paste a screenshot.`,
    );
  }

  if (isSupportedImageFile(file)) {
    let dataUrl = '';
    let finalName = name;
    if (looksLikeCompressibleImage(file)) {
      const prepared = await preparePhoneUpload(file);
      dataUrl = normalizeImageDataUrl(prepared.dataUrl);
      finalName = prepared.name || name;
    } else {
      dataUrl = normalizeImageDataUrl(await readFileAsDataUrl(file));
    }

    const match = ALLOWED_IMAGE_DATA_URL_RE.exec(dataUrl);
    if (!match) {
      throw new Error(
        `Unsupported image format for "${name}". Use PNG, JPG, WebP, or GIF.`,
      );
    }
    if (dataUrl.length > JARVIS_MAX_IMAGE_DATA_URL_CHARS) {
      throw new Error(
        `Image "${finalName}" is too large to send (${formatAttachmentSize(estimateBase64Bytes(dataUrl))}). Try a smaller image or screenshot.`,
      );
    }
    const mimeType = match[1]!.toLowerCase();
    const sizeBytes = estimateBase64Bytes(dataUrl) || file.size || 0;
    return {
      id: makeAttachmentId(),
      name: finalName,
      mimeType,
      sizeBytes,
      kind: 'image',
      dataUrl,
    };
  }

  if (isSupportedTextFile(file)) {
    if (file.size > JARVIS_MAX_TEXT_BYTES) {
      throw new Error(
        `Text file "${name}" is too large (${formatAttachmentSize(file.size)}). Maximum size is 24 KB per file.`,
      );
    }
    const textContent = await readFileAsUtf8Text(file);
    if (textContent.includes('\u0000')) {
      throw new Error(
        `File "${name}" appears to be binary and is not supported. Attach images or UTF-8 text/code files.`,
      );
    }
    const byteLength = utf8ByteLength(textContent);
    if (byteLength > JARVIS_MAX_TEXT_BYTES) {
      throw new Error(
        `Text file "${name}" is too large (${formatAttachmentSize(byteLength)}). Maximum size is 24 KB per file.`,
      );
    }
    const mimeType = (file.type || 'text/plain').split(';')[0]?.trim() || 'text/plain';
    return {
      id: makeAttachmentId(),
      name,
      mimeType,
      sizeBytes: byteLength,
      kind: 'text',
      textContent,
    };
  }

  throw new Error(
    `Unsupported file type for "${name}". Attach images (PNG, JPG, WebP, GIF) or text/code files (.txt, .md, .json, .csv, .log, .ts, .js, .py, .html, .css, .yml, .xml).`,
  );
}

/**
 * Validate and prepare one or more Files (from `<input type="file">`, `onPaste`, or `onDrop`).
 * Enforces the per-turn attachment cap (`JARVIS_MAX_ATTACHMENTS = 5`).
 */
export async function prepareJarvisAttachmentsFromFiles(
  files: FileList | readonly File[] | null | undefined,
  existingCount = 0,
): Promise<{ attachments: JarvisPendingAttachment[]; errors: string[] }> {
  const list = files ? Array.from(files) : [];
  if (list.length === 0) return { attachments: [], errors: [] };

  const remaining = Math.max(0, JARVIS_MAX_ATTACHMENTS - Math.max(0, existingCount));
  const errors: string[] = [];
  if (remaining === 0) {
    return {
      attachments: [],
      errors: [`You can attach up to ${JARVIS_MAX_ATTACHMENTS} files per message.`],
    };
  }

  const attachments: JarvisPendingAttachment[] = [];
  let overflowed = false;

  for (const file of list) {
    if (attachments.length >= remaining) {
      overflowed = true;
      break;
    }
    try {
      const prepared = await prepareSingleJarvisAttachment(file);
      attachments.push(prepared);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Could not attach "${file.name || 'file'}".`);
    }
  }

  if (overflowed) {
    errors.push(`Limit reached: up to ${JARVIS_MAX_ATTACHMENTS} attachments per message.`);
  }

  return { attachments, errors };
}

/**
 * Extract pasted files/images from a `ClipboardEvent.clipboardData` (`onPaste`).
 * Returns an empty array for plain-text pastes so normal text pasting is untouched.
 */
export function extractFilesFromClipboardData(
  clipboardData: DataTransfer | null | undefined,
): File[] {
  if (!clipboardData) return [];
  const extracted: File[] = [];

  const items = clipboardData.items;
  if (items && items.length > 0) {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!item || item.kind !== 'file') continue;
      const blob = item.getAsFile();
      if (!blob) continue;
      if (blob instanceof File && blob.name) {
        extracted.push(blob);
      } else {
        const ext = (item.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        extracted.push(
          new File([blob], `pasted-image-${Date.now()}-${i + 1}.${ext}`, {
            type: item.type || 'image/png',
          }),
        );
      }
    }
  }

  if (extracted.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i += 1) {
      const file = clipboardData.files[i];
      if (file) extracted.push(file);
    }
  }

  return extracted;
}

/**
 * Read an image from the system clipboard via `navigator.clipboard.read()` (used by Phone Paste button).
 */
export async function readJarvisAttachmentFromClipboard(
  existingCount = 0,
): Promise<{ attachments: JarvisPendingAttachment[]; errors: string[] }> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.read !== 'function'
  ) {
    return {
      attachments: [],
      errors: [
        'Clipboard image read is not available here. Long-press in the message box and paste, or use Attach.',
      ],
    };
  }

  try {
    const clipboardItems = await navigator.clipboard.read();
    const files: File[] = [];
    for (const item of clipboardItems) {
      const imageType = item.types.find((t) => /^image\/(png|jpeg|webp|gif)$/i.test(t))
        ?? item.types.find((t) => t.startsWith('image/'));
      if (!imageType) continue;
      const blob = await item.getType(imageType);
      const ext = (imageType.split('/')[1] || 'png').replace('jpeg', 'jpg');
      files.push(
        new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imageType }),
      );
    }
    if (files.length === 0) {
      return {
        attachments: [],
        errors: ['No image found on the clipboard. Copy a screenshot first, or use Attach.'],
      };
    }
    return prepareJarvisAttachmentsFromFiles(files, existingCount);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not read clipboard.';
    const friendly = /denied|permission|secure|NotAllowedError/i.test(message)
      ? 'Allow clipboard access, or long-press in the message box and paste the screenshot.'
      : message;
    return { attachments: [], errors: [friendly] };
  }
}

const MAX_SESSION_PREVIEW_ENTRIES = 60;
const sessionAttachmentPreviews = new Map<string, string>();

function attachmentPreviewKey(
  threadId: string | undefined,
  att: Pick<JarvisAttachmentPreviewItem, 'name' | 'kind' | 'sizeBytes'>,
): string {
  return `${threadId || '_'}:${att.kind}:${att.name}:${att.sizeBytes ?? 0}`;
}

/**
 * Returns a validated safe image URL/data URL for an attachment if it is an image
 * with a `previewDataUrl` or `dataUrl`; otherwise returns `null`.
 */
export function resolveAttachmentPreviewUrl(att: JarvisAttachmentPreviewItem): string | null {
  if (att.kind !== 'image') return null;
  const candidate = att.previewDataUrl ?? att.dataUrl;
  if (!candidate || !isSafeImageUrl(candidate)) return null;
  return candidate.trim();
}

/**
 * Remembers image preview data URLs in renderer session memory so they remain visible
 * as clickable thumbnails after Jarvis reloads the saved thread from disk.
 */
export function rememberJarvisAttachmentPreviews(
  threadId: string | undefined,
  attachments: readonly JarvisAttachmentPreviewItem[],
): void {
  for (const att of attachments) {
    const previewUrl = resolveAttachmentPreviewUrl(att);
    if (!previewUrl) continue;
    const key = attachmentPreviewKey(threadId, att);
    sessionAttachmentPreviews.delete(key);
    sessionAttachmentPreviews.set(key, previewUrl);
    if (sessionAttachmentPreviews.size > MAX_SESSION_PREVIEW_ENTRIES) {
      const oldest = sessionAttachmentPreviews.keys().next().value;
      if (oldest !== undefined) sessionAttachmentPreviews.delete(oldest);
    }
  }
}

/**
 * Attaches remembered session `previewDataUrl` values onto reloaded Jarvis messages
 * whose saved attachment metadata omitted raw base64 data.
 */
export function hydrateJarvisMessageAttachmentPreviews<
  T extends {
    attachments?: Array<{
      name: string;
      mimeType: string;
      kind: 'image' | 'text';
      sizeBytes: number;
      previewDataUrl?: string;
    }>;
  },
>(threadId: string | undefined, messages: readonly T[]): T[] {
  if (sessionAttachmentPreviews.size === 0) return [...messages];
  return messages.map((msg) => {
    if (!msg.attachments || msg.attachments.length === 0) return msg;
    let changed = false;
    const nextAttachments = msg.attachments.map((att) => {
      if (att.kind !== 'image' || att.previewDataUrl) return att;
      const remembered =
        sessionAttachmentPreviews.get(attachmentPreviewKey(threadId, att)) ??
        sessionAttachmentPreviews.get(attachmentPreviewKey(undefined, att));
      if (!remembered) return att;
      changed = true;
      return { ...att, previewDataUrl: remembered };
    });
    return changed ? { ...msg, attachments: nextAttachments } : msg;
  });
}

export function clearJarvisAttachmentPreviewCache(): void {
  sessionAttachmentPreviews.clear();
}

