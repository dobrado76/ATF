/** Decode a base64 data: URL to bytes / blob URLs (PDF iframe, docx-preview). */

function parseBase64DataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } {
  // Allow optional media-type parameters (e.g. charset=utf-8) before ";base64,".
  const match = /^data:([^]*?);base64,([\s\S]*)$/i.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Expected a base64 data URL');
  }
  const mimeRaw = match[1]?.trim() || 'application/octet-stream';
  const mime = mimeRaw.split(';')[0]?.trim() || 'application/octet-stream';
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  return parseBase64DataUrl(dataUrl).bytes;
}

export function dataUrlToText(dataUrl: string): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(dataUrlToBytes(dataUrl));
}

export function dataUrlToObjectUrl(dataUrl: string): string {
  const { mime, bytes } = parseBase64DataUrl(dataUrl);
  const copy = Uint8Array.from(bytes);
  return URL.createObjectURL(new Blob([copy], { type: mime }));
}
