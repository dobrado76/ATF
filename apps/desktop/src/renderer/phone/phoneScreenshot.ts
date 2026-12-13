import { clearPhoneFlash } from '../state/phoneFlash';
import { preparePhoneUpload } from './phoneImageUpload';
import { looksLikeHomeUnreachable } from './phoneHomeLink';

export type BccPhoneShellScreenshotBridge = {
  hasNativeScreenshot?: () => boolean;
  captureScreenshot?: (requestId: string) => void;
};

type PhoneScreenshotGlobals = typeof globalThis & {
  BccPhoneShell?: BccPhoneShellScreenshotBridge;
  __bccPhoneScreenshotResult?: (requestId: string, dataUrl: string | null, error?: string | null) => void;
};

export type PhoneScreenshotCaptureResult =
  | { ok: true; dataUrl: string; method: 'native' | 'dom' | 'picker' }
  | { ok: false; message: string; cancelled?: boolean };

export type PhoneScreenshotUploadResult =
  | { ok: true; assetId: string; copiedToClipboard: boolean; message: string }
  | { ok: false; message: string; cancelled?: boolean };

const NATIVE_CAPTURE_TIMEOUT_MS = 15_000;
const MAX_DOM_CAPTURE_EDGE = 1920;

let requestSeq = 0;

const pendingNativeCaptures = new Map<
  string,
  {
    resolve: (result: PhoneScreenshotCaptureResult) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

function ensureNativeCallbackInstalled(): void {
  const g = globalThis as PhoneScreenshotGlobals;
  if (typeof g.__bccPhoneScreenshotResult === 'function') return;
  g.__bccPhoneScreenshotResult = (requestId: string, dataUrl: string | null, error?: string | null) => {
    const entry = pendingNativeCaptures.get(requestId);
    if (!entry) return;
    pendingNativeCaptures.delete(requestId);
    clearTimeout(entry.timer);
    const trimmed = typeof dataUrl === 'string' ? dataUrl.trim() : '';
    if (trimmed.startsWith('data:image/')) {
      entry.resolve({ ok: true, dataUrl: trimmed, method: 'native' });
      return;
    }
    const reason = typeof error === 'string' && error.trim()
      ? error.trim()
      : 'Native screenshot capture returned no image.';
    entry.resolve({ ok: false, message: reason });
  };
}

/** True when running inside a BCC Phone Android APK that exposes native PixelCopy capture. */
export function hasNativePhoneScreenshot(): boolean {
  const shell = (globalThis as PhoneScreenshotGlobals).BccPhoneShell;
  if (!shell) return false;
  try {
    return (
      typeof shell.hasNativeScreenshot === 'function'
      && shell.hasNativeScreenshot() === true
      && typeof shell.captureScreenshot === 'function'
    );
  } catch {
    return false;
  }
}

export function captureViaNativePhoneShell(timeoutMs = NATIVE_CAPTURE_TIMEOUT_MS): Promise<PhoneScreenshotCaptureResult> {
  const shell = (globalThis as PhoneScreenshotGlobals).BccPhoneShell;
  if (!hasNativePhoneScreenshot() || !shell?.captureScreenshot) {
    return Promise.resolve({ ok: false, message: 'Native screenshot bridge is not available.' });
  }
  ensureNativeCallbackInstalled();
  const requestId = `pshot-${Date.now().toString(36)}-${++requestSeq}`;
  return new Promise<PhoneScreenshotCaptureResult>((resolve) => {
    const timer = setTimeout(() => {
      if (!pendingNativeCaptures.delete(requestId)) return;
      resolve({ ok: false, message: 'Native screenshot timed out. Please try again.' });
    }, timeoutMs);
    pendingNativeCaptures.set(requestId, { resolve, timer });
    try {
      shell.captureScreenshot!(requestId);
    } catch (error) {
      if (pendingNativeCaptures.delete(requestId)) {
        clearTimeout(timer);
        resolve({
          ok: false,
          message: error instanceof Error ? error.message : 'Native screenshot call failed.',
        });
      }
    }
  });
}

function collectInlineCss(): string {
  if (typeof document === 'undefined') return '';
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        chunks.push(rule.cssText);
      }
    } catch {
      // Cross-origin stylesheet — skip cleanly without failing capture.
    }
  }
  return chunks.join('\n');
}

function isSameOriginUrl(src: string): boolean {
  if (!src) return true;
  if (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/')) return true;
  if (typeof window === 'undefined') return false;
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

function cloneBodyForCapture(): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-screenshot-ignore="true"], script, noscript').forEach((el) => el.remove());

  // Sync live input / textarea / select values into the cloned DOM attributes.
  const origFields = document.body.querySelectorAll('input, textarea, select');
  const cloneFields = clone.querySelectorAll('input, textarea, select');
  origFields.forEach((orig, idx) => {
    const target = cloneFields[idx];
    if (!target) return;
    if (orig instanceof HTMLInputElement && target instanceof HTMLInputElement) {
      if (orig.type === 'checkbox' || orig.type === 'radio') {
        if (orig.checked) target.setAttribute('checked', 'checked');
        else target.removeAttribute('checked');
      } else {
        target.setAttribute('value', orig.value);
      }
    } else if (orig instanceof HTMLTextAreaElement && target instanceof HTMLTextAreaElement) {
      target.textContent = orig.value;
    } else if (orig instanceof HTMLSelectElement && target instanceof HTMLSelectElement) {
      Array.from(target.options).forEach((opt, i) => {
        if (i === orig.selectedIndex) opt.setAttribute('selected', 'selected');
        else opt.removeAttribute('selected');
      });
    }
  });

  // Neutralise cross-origin <img> elements so SVG foreignObject does not taint the canvas.
  clone.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') ?? '';
    if (!isSameOriginUrl(src)) {
      img.removeAttribute('src');
    }
  });

  return clone;
}

/**
 * Lightweight zero-dependency DOM-to-PNG capture via SVG `<foreignObject>` + `<canvas>`.
 * Used in plain mobile browsers or older APKs where `BccPhoneShell.hasNativeScreenshot` is absent.
 */
export async function captureViaDomToPng(): Promise<PhoneScreenshotCaptureResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof XMLSerializer === 'undefined') {
    return { ok: false, message: 'In-browser DOM capture is unavailable in this environment.' };
  }
  const width = Math.max(1, Math.round(window.innerWidth || document.documentElement.clientWidth || 390));
  const height = Math.max(1, Math.round(window.innerHeight || document.documentElement.clientHeight || 844));
  const clonedBody = cloneBodyForCapture();
  if (!clonedBody) {
    return { ok: false, message: 'Page body is not ready to capture.' };
  }

  try {
    const css = collectInlineCss();
    const bg = window.getComputedStyle(document.body).backgroundColor || '#12141a';
    const htmlClass = document.documentElement.className;
    const htmlTheme = document.documentElement.getAttribute('data-theme') ?? '';
    const serializer = new XMLSerializer();
    const bodyXhtml = serializer.serializeToString(clonedBody);

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<foreignObject x="0" y="0" width="100%" height="100%">`,
      `<div xmlns="http://www.w3.org/1999/xhtml" class="${htmlClass.replace(/"/g, '&quot;')}" data-theme="${htmlTheme.replace(/"/g, '&quot;')}" style="width:${width}px;height:${height}px;overflow:hidden;background:${bg};">`,
      `<style>${css.replace(/<\/style>/gi, '<\\/style>')}</style>`,
      bodyXhtml,
      `</div>`,
      `</foreignObject>`,
      `</svg>`,
    ].join('');

    const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Browser blocked SVG viewport rasterisation.'));
      el.src = svgUrl;
    });

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const scale = Math.min(dpr, MAX_DOM_CAPTURE_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, message: 'Canvas 2D context is unavailable.' };
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) {
      return { ok: false, message: 'Browser returned an empty screenshot.' };
    }
    return { ok: true, dataUrl, method: 'dom' };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'In-browser capture was blocked.',
    };
  }
}

/** Explicit file/photo picker fallback when browser blocks direct DOM-to-PNG capture. */
export function pickScreenshotImageFallback(): Promise<PhoneScreenshotCaptureResult> {
  if (typeof document === 'undefined') {
    return Promise.resolve({ ok: false, message: 'No image picker is available in this environment.' });
  }
  return new Promise<PhoneScreenshotCaptureResult>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    let settled = false;
    const finish = (result: PhoneScreenshotCaptureResult) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(result);
    };
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ ok: false, message: 'Screenshot cancelled.', cancelled: true });
        return;
      }
      void preparePhoneUpload(file)
        .then((prepared) => finish({ ok: true, dataUrl: prepared.dataUrl, method: 'picker' }))
        .catch((error) => finish({
          ok: false,
          message: error instanceof Error ? error.message : 'Could not read that image.',
        }));
    });
    input.addEventListener('cancel', () => {
      finish({ ok: false, message: 'Screenshot cancelled.', cancelled: true });
    });
    input.style.display = 'none';
    document.body.appendChild(input);
    input.click();
  });
}

function nextPaintFrames(): Promise<void> {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

export async function capturePhoneScreen(deps?: {
  captureNative?: () => Promise<PhoneScreenshotCaptureResult>;
  captureDom?: () => Promise<PhoneScreenshotCaptureResult>;
  pickFallback?: () => Promise<PhoneScreenshotCaptureResult>;
}): Promise<PhoneScreenshotCaptureResult> {
  if (hasNativePhoneScreenshot()) {
    const nativeResult = await (deps?.captureNative ?? captureViaNativePhoneShell)();
    if (nativeResult.ok) return nativeResult;
  }
  const domResult = await (deps?.captureDom ?? captureViaDomToPng)();
  if (domResult.ok) return domResult;
  return (deps?.pickFallback ?? pickScreenshotImageFallback)();
}

export function formatPhoneScreenshotError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (!raw || looksLikeHomeUnreachable(raw) || /failed to fetch|network|abort/i.test(raw)) {
    return 'Home Desktop is offline or unreachable — screenshot could not be uploaded.';
  }
  return raw;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1] || 'image/png';
  const b64 = (match[2] ?? '').replace(/\s+/g, '');
  if (!b64) return null;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

/**
 * Best-effort copy of a captured image data URL to the local browser/WebView clipboard
 * via `navigator.clipboard.write` when supported. Returns `false` quietly if unsupported or blocked.
 */
export async function copyDataUrlToBrowserClipboard(dataUrl: string): Promise<boolean> {
  if (
    typeof navigator === 'undefined'
    || typeof navigator.clipboard?.write !== 'function'
    || typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const blob = dataUrlToBlob(dataUrl);
  if (!blob) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Full one-tap Phone screenshot workflow:
 * 1. Clears any active flash banner and waits for paint so no toast/spinner is baked in.
 * 2. Captures the current mobile screen (native PixelCopy in APK, DOM-to-PNG or file picker in browser).
 * 3. Signals busy state only after capture completes, then uploads to Desktop Screenshots + OS clipboard.
 */
export async function captureAndUploadPhoneScreenshot(options: {
  route?: string;
  title?: string;
  onBusyChange?: (busy: boolean) => void;
  capture?: () => Promise<PhoneScreenshotCaptureResult>;
  upload?: (input: {
    dataUrl: string;
    route?: string;
    title?: string;
    copyToClipboard?: boolean;
  }) => Promise<Record<string, unknown>>;
}): Promise<PhoneScreenshotUploadResult> {
  // Hide any active toast before snapping so it never bakes into the captured frame.
  clearPhoneFlash();
  await nextPaintFrames();

  const shot = await (options.capture ?? (() => capturePhoneScreen()))();
  if (!shot.ok) {
    return { ok: false, message: shot.message, cancelled: shot.cancelled };
  }

  options.onBusyChange?.(true);
  try {
    const uploadFn: (payload: {
      dataUrl: string;
      route?: string;
      title?: string;
      copyToClipboard?: boolean;
    }) => Promise<Record<string, unknown>> = options.upload
      ?? ((payload): Promise<Record<string, unknown>> => {
        const api = (globalThis as { mmg?: { screenshots?: { uploadFromPhone?: (arg: typeof payload) => Promise<Record<string, unknown>> } } }).mmg;
        if (!api?.screenshots?.uploadFromPhone) {
          return Promise.resolve({
            ok: false,
            message: 'Connect to the home Desktop library first to upload screenshots.',
          });
        }
        return api.screenshots.uploadFromPhone(payload);
      });

    const response = await uploadFn({
      dataUrl: shot.dataUrl,
      route: options.route,
      title: options.title,
      copyToClipboard: true,
    });

    // Best-effort copy to local browser/WebView clipboard as well (never blocks or fails upload).
    void copyDataUrlToBrowserClipboard(shot.dataUrl);

    if (!response || response.ok !== true) {
      const msg = typeof response?.message === 'string' && response.message.trim()
        ? response.message.trim()
        : 'Desktop could not save that screenshot.';
      return { ok: false, message: msg };
    }

    const copied = response.copiedToClipboard !== false;
    return {
      ok: true,
      assetId: String(response.assetId ?? ''),
      copiedToClipboard: copied,
      message: copied
        ? 'Screenshot uploaded & copied to Desktop clipboard'
        : 'Screenshot uploaded to Desktop Screenshots',
    };
  } catch (error) {
    return { ok: false, message: formatPhoneScreenshotError(error) };
  } finally {
    options.onBusyChange?.(false);
  }
}
