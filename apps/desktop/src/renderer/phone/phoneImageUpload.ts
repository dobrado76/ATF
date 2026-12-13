/** Mobile gallery photos are often multi‑MB; data URLs over Tailscale need compression. */

const MAX_EDGE = 1920;
const JPEG_QUALITY = 0.82;
const MAX_DATA_URL_CHARS = 3_500_000; // ~2.5 MB binary after base64

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

export function readFileAsDataUrl(file: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    return file.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]!);
      }
      const mime = file.type || 'application/octet-stream';
      return `data:${mime};base64,${btoa(binary)}`;
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

export function isHeic(file: File): boolean {
  return /heic|heif/i.test(file.type) || /\.heic$/i.test(file.name) || /\.heif$/i.test(file.name);
}

/** Android gallery picks often omit MIME; treat by extension too. */
export function looksLikeCompressibleImage(file: File): boolean {
  if (isHeic(file)) return false;
  if (file.type === 'image/gif') return false;
  if (file.type.startsWith('image/')) return true;
  if (!file.type || file.type === 'application/octet-stream') {
    return IMAGE_EXT.test(file.name);
  }
  return false;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode that image.'));
    img.src = dataUrl;
  });
}

function canvasToJpeg(source: CanvasImageSource, width: number, height: number, baseName: string): { dataUrl: string; name: string } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare that image.');
  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  return { dataUrl, name: `${baseName}.jpg` };
}

async function compressImageFile(file: File): Promise<{ dataUrl: string; name: string }> {
  const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      return canvasToJpeg(bitmap, width, height, base);
    } finally {
      bitmap.close();
    }
  } catch {
    // createImageBitmap is flaky on some Android browsers — fall back to <img>.
    const raw = await readFileAsDataUrl(file);
    const img = await loadImageElement(raw);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    return canvasToJpeg(img, width, height, base);
  }
}

/**
 * Prepare a phone file for home staging.
 * Images are JPEG-compressed; other types go through as data URLs.
 */
export async function preparePhoneUpload(file: File): Promise<{ dataUrl: string; name: string }> {
  if (isHeic(file)) {
    throw new Error('HEIC photos are not supported on phone Attach yet. Convert to JPG in Gallery, or take a screenshot and tap Paste.');
  }
  if (looksLikeCompressibleImage(file)) {
    try {
      const compressed = await compressImageFile(file);
      if (compressed.dataUrl.length <= MAX_DATA_URL_CHARS) return compressed;
      throw new Error('That photo is still too large after compression. Try a screenshot or a smaller crop.');
    } catch (error) {
      if (error instanceof Error && /too large|HEIC|screenshot/i.test(error.message)) throw error;
      // Fall through to the original file when canvas decode fails for a non-photo.
    }
  }
  const dataUrl = await readFileAsDataUrl(file);
  if (!dataUrl) throw new Error('Could not read that file.');
  if (dataUrl.length > MAX_DATA_URL_CHARS) {
    throw new Error('That file is too large to send from the phone. Try a smaller photo or a screenshot.');
  }
  return { dataUrl, name: file.name || `upload-${Date.now()}` };
}
