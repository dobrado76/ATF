/** Map file paths/extensions to document catalogue type icons. */

export type DocumentFileKind =
  | 'pdf'
  | 'word'
  | 'text'
  | 'markdown'
  | 'image'
  | 'photoshop'
  | 'spreadsheet'
  | 'presentation'
  | 'other';

const EXT_KIND: Record<string, DocumentFileKind> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  rtf: 'word',
  odt: 'word',
  txt: 'text',
  log: 'text',
  json: 'other',
  html: 'other',
  htm: 'other',
  md: 'markdown',
  markdown: 'markdown',
  mdown: 'markdown',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  tif: 'image',
  tiff: 'image',
  ico: 'image',
  heic: 'image',
  avif: 'image',
  psd: 'photoshop',
  xls: 'spreadsheet',
  xlsx: 'spreadsheet',
  csv: 'spreadsheet',
  ods: 'spreadsheet',
  ppt: 'presentation',
  pptx: 'presentation',
  odp: 'presentation',
};

export const DOCUMENT_FILE_KIND_LABEL: Record<DocumentFileKind, string> = {
  pdf: 'PDF document',
  word: 'Word document',
  text: 'Text file',
  markdown: 'Markdown file',
  image: 'Image',
  photoshop: 'Photoshop document',
  spreadsheet: 'Spreadsheet',
  presentation: 'Presentation',
  other: 'File',
};

/** Extensions offered in the Documents “Browse file” picker. */
export const DOCUMENT_PICK_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'txt',
  'md',
  'markdown',
  'json',
  'html',
  'htm',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
  'psd',
  'xls',
  'xlsx',
  'csv',
  'ppt',
  'pptx',
] as const;

export function extensionFromPath(filePath: string): string {
  const base = filePath.trim().split(/[/\\]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function documentFileKind(filePath: string): DocumentFileKind {
  const ext = extensionFromPath(filePath);
  return (ext && EXT_KIND[ext]) || 'other';
}
