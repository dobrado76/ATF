/**
 * Google Gemini / Imagen API adapter (text-to-image).
 * Uses the library's configured Gemini AI connection credentials — no second key store.
 * Supports both Imagen `:predict` models and Gemini native image `:generateContent` models.
 */

export type GeminiImageModelManifest = {
  id: string;
  apiKind: 'imagen_predict' | 'gemini_generate_content';
  aspectRatios: string[];
  notes: string;
};

export const GEMINI_IMAGE_MODEL_MANIFEST: readonly GeminiImageModelManifest[] = [
  {
    id: 'imagen-3.0-generate-002',
    apiKind: 'imagen_predict',
    aspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9'],
    notes: 'Google Imagen 3 via Generative Language :predict endpoint.',
  },
  {
    id: 'gemini-2.5-flash-image',
    apiKind: 'gemini_generate_content',
    aspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9'],
    notes: 'Gemini native image generation via :generateContent with IMAGE response modality.',
  },
  {
    id: 'gemini-2.0-flash-exp-image-generation',
    apiKind: 'gemini_generate_content',
    aspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9'],
    notes: 'Gemini 2.0 Flash experimental native image generation.',
  },
];

export type GeminiImageGenerateInput = {
  baseUrl?: string;
  apiKey: string;
  model?: string;
  prompt: string;
  size?: string;
  n?: number;
  fetchImpl?: typeof fetch;
};

export type GeminiImageGenerateResult =
  | {
      ok: true;
      model: string;
      images: Array<{ b64?: string; url?: string; mimeType?: string; revisedPrompt?: string }>;
      raw?: unknown;
    }
  | { ok: false; code: 'network' | 'provider_error' | 'invalid_response' | 'missing_prompt'; message: string };

export const DEFAULT_GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export function resolveGeminiImageModel(preferred?: string): string {
  const id = preferred?.trim();
  if (id && /^(?:imagen|gemini)/i.test(id)) return id;
  return GEMINI_IMAGE_MODEL_MANIFEST[0]?.id ?? 'imagen-3.0-generate-002';
}

/**
 * Derive the native Gemini REST base URL from an aiConnections baseUrl
 * (which defaults to `https://generativelanguage.googleapis.com/v1beta/openai`).
 */
export function normalizeGeminiApiBaseUrl(baseUrl?: string): string {
  const raw = (baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!raw) return DEFAULT_GEMINI_API_BASE_URL;
  return raw.replace(/\/openai$/i, '').replace(/\/+$/, '') || DEFAULT_GEMINI_API_BASE_URL;
}

export function sizeToGeminiAspectRatio(size?: string): string | undefined {
  const raw = (size ?? '').trim().toLowerCase();
  if (!raw || raw === 'auto') return undefined;
  const match = raw.match(/^(\d+)x(\d+)$/);
  if (!match) return undefined;
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (!w || !h) return undefined;
  const ratio = w / h;
  if (Math.abs(ratio - 1) < 0.1) return '1:1';
  if (ratio > 1.55) return '16:9';
  if (ratio > 1.1) return '4:3';
  if (ratio < 0.65) return '9:16';
  return '3:4';
}

function isGeminiGenerateContentModel(model: string): boolean {
  return /^gemini/i.test(model.trim());
}

/** Generate an image via Google Gemini Imagen (`:predict`) or Gemini native image (`:generateContent`). */
export async function geminiGenerateImage(input: GeminiImageGenerateInput): Promise<GeminiImageGenerateResult> {
  const prompt = input.prompt.trim();
  if (!prompt) return { ok: false, code: 'missing_prompt', message: 'A prompt is required.' };
  const apiKey = input.apiKey.trim();
  if (!apiKey) return { ok: false, code: 'provider_error', message: 'A Gemini API key is required for image generation.' };

  const base = normalizeGeminiApiBaseUrl(input.baseUrl);
  const model = resolveGeminiImageModel(input.model);
  const fetchImpl = input.fetchImpl ?? fetch;
  const count = Math.min(Math.max(input.n ?? 1, 1), 4);
  const aspectRatio = sizeToGeminiAspectRatio(input.size);

  if (isGeminiGenerateContentModel(model)) {
    const endpoint = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE', 'TEXT'],
      },
    };
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      if (!response.ok) {
        return {
          ok: false,
          code: 'provider_error',
          message: `Gemini Images HTTP ${response.status}: ${text.slice(0, 400)}`,
        };
      }
      let json: unknown;
      try {
        json = JSON.parse(text) as unknown;
      } catch {
        return { ok: false, code: 'invalid_response', message: 'Gemini Images response was not JSON.' };
      }
      const candidates = (json as { candidates?: unknown }).candidates;
      const images: Array<{ b64?: string; mimeType?: string }> = [];
      if (Array.isArray(candidates)) {
        for (const candidate of candidates) {
          const parts = (candidate as { content?: { parts?: unknown } })?.content?.parts;
          if (!Array.isArray(parts)) continue;
          for (const part of parts) {
            const p = part as {
              inlineData?: { data?: string; mimeType?: string };
              inline_data?: { data?: string; mime_type?: string };
            };
            const data = p.inlineData?.data ?? p.inline_data?.data;
            const mimeType = p.inlineData?.mimeType ?? p.inline_data?.mime_type;
            if (typeof data === 'string' && data.length > 0) {
              images.push({ b64: data, ...(mimeType ? { mimeType } : {}) });
            }
          }
        }
      }
      if (images.length === 0) {
        return { ok: false, code: 'invalid_response', message: 'Gemini response contained no inline image data.' };
      }
      return { ok: true, model, images, raw: json };
    } catch (error) {
      return {
        ok: false,
        code: 'network',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  // Imagen :predict endpoint
  const endpoint = `${base}/models/${encodeURIComponent(model)}:predict?key=${encodeURIComponent(apiKey)}`;
  const parameters: Record<string, unknown> = { sampleCount: count };
  if (aspectRatio) parameters.aspectRatio = aspectRatio;
  const body = {
    instances: [{ prompt }],
    parameters,
  };
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        code: 'provider_error',
        message: `Gemini Imagen HTTP ${response.status}: ${text.slice(0, 400)}`,
      };
    }
    let json: unknown;
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      return { ok: false, code: 'invalid_response', message: 'Gemini Imagen response was not JSON.' };
    }
    const predictions = (json as { predictions?: unknown }).predictions;
    if (!Array.isArray(predictions) || predictions.length === 0) {
      return { ok: false, code: 'invalid_response', message: 'Gemini Imagen response missing predictions[].' };
    }
    const images = predictions.flatMap((row) => {
      const item = row as { bytesBase64Encoded?: string; mimeType?: string };
      if (typeof item.bytesBase64Encoded !== 'string' || !item.bytesBase64Encoded) return [];
      return [{
        b64: item.bytesBase64Encoded,
        ...(typeof item.mimeType === 'string' ? { mimeType: item.mimeType } : {}),
      }];
    });
    if (images.length === 0) {
      return { ok: false, code: 'invalid_response', message: 'Gemini Imagen response contained no image bytes.' };
    }
    return { ok: true, model, images, raw: json };
  } catch (error) {
    return {
      ok: false,
      code: 'network',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
