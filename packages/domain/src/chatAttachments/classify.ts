import type { ChatAttachmentKind } from './types.js';

const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.svg', '.heic']);
const VIDEO = new Set(['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v']);
const AUDIO = new Set(['.mp3', '.wav', '.m4a', '.flac', '.ogg', '.aac']);
const CODE = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.py', '.rs', '.go', '.java', '.cs', '.cpp', '.c', '.h',
  '.hpp', '.rb', '.php', '.swift', '.kt', '.scala', '.sql', '.sh', '.ps1', '.bat', '.yml', '.yaml', '.toml',
  '.md', '.css', '.scss', '.html', '.vue', '.svelte',
]);
const ARCHIVE = new Set(['.zip', '.7z', '.rar', '.tar', '.gz', '.tgz', '.bz2']);
const DOC = new Set(['.doc', '.docx', '.rtf', '.odt', '.xls', '.xlsx', '.ppt', '.pptx', '.csv']);

function extOf(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? name;
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot).toLowerCase() : '';
}

/** Classify by name/mime. Prefer mime when present; extension is advisory only. */
export function classifyAttachment(input: {
  name: string;
  mimeType?: string;
  isDirectory?: boolean;
}): ChatAttachmentKind {
  if (input.isDirectory) return 'folder';
  const mime = (input.mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.includes('zip') || mime.includes('compressed') || mime.includes('tar')) return 'archive';
  if (mime.startsWith('text/')) {
    const ext = extOf(input.name);
    return CODE.has(ext) ? 'code' : 'text';
  }
  const ext = extOf(input.name);
  if (ext === '.pdf') return 'pdf';
  if (IMAGE.has(ext)) return 'image';
  if (VIDEO.has(ext)) return 'video';
  if (AUDIO.has(ext)) return 'audio';
  if (ARCHIVE.has(ext)) return 'archive';
  if (CODE.has(ext)) return 'code';
  if (DOC.has(ext)) return 'document';
  return 'other';
}

export function suggestionsForKind(kind: ChatAttachmentKind): string[] {
  switch (kind) {
    case 'image':
      return ['Describe a bug or request a UI change.', 'Ask for visual analysis.'];
    case 'pdf':
    case 'document':
      return ['Ask for a summary, comparison or review.'];
    case 'code':
      return ['Request a code review or implementation.'];
    case 'audio':
      return ['Transcribe, summarise or extract action items.'];
    case 'video':
      return ['Analyse, transcribe or extract clips.'];
    case 'folder':
      return ['Inspect the project or search within it.'];
    case 'archive':
      return ['List contents before extracting anything.'];
    default:
      return ['Describe what you need done with this file.'];
  }
}

export function formatAttachmentBytes(bytes: number | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10_485_760 ? 1 : 0)} MB`;
}

export function summarizeAttachments(attachments: Array<{ byteSize?: number }>): {
  count: number;
  totalBytes: number;
  label: string;
} {
  const count = attachments.length;
  const totalBytes = attachments.reduce((sum, item) => sum + (item.byteSize ?? 0), 0);
  const size = formatAttachmentBytes(totalBytes);
  const label = size
    ? `${count} attachment${count === 1 ? '' : 's'} · ${size}`
    : `${count} attachment${count === 1 ? '' : 's'}`;
  return { count, totalBytes, label };
}
