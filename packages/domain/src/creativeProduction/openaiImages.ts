/**
 * OpenAI Images API adapter (text-to-image).
 * Uses the library's configured OpenAI-compatible credentials — no second key store.
 * Model ids are discovered/selected by the caller; this file only knows how to call /images/generations.
 */

export type OpenAiImageModelManifest = {
  id: string;
  operations: Array<'image.generate' | 'image.edit'>;
  sizes: string[];
  quality?: string[];
  responseFormats: Array<'b64_json' | 'url'>;
  notes: string;
};

/** Versioned capability manifest grounded in documented Images API behaviour (unknowns stay unknown). */
export const OPENAI_IMAGE_MODEL_MANIFEST: readonly OpenAiImageModelManifest[] = [
  {
    id: 'gpt-image-1',
    operations: ['image.generate'],
    sizes: ['1024x1024', '1536x1024', '1024x1536', 'auto'],
    quality: ['low', 'medium', 'high', 'auto'],
    responseFormats: ['b64_json'],
    notes: 'GPT Image family via Images API. Prefer when the account supports it.',
  },
  {
    id: 'dall-e-3',
    operations: ['image.generate'],
    sizes: ['1024x1024', '1792x1024', '1024x1792'],
    quality: ['standard', 'hd'],
    responseFormats: ['url', 'b64_json'],
    notes: 'Legacy DALL·E 3. Still valid on many accounts.',
  },
  {
    id: 'dall-e-2',
    operations: ['image.generate', 'image.edit'],
    sizes: ['256x256', '512x512', '1024x1024'],
    responseFormats: ['url', 'b64_json'],
    notes: 'Legacy DALL·E 2. Edit/variations only where the account still exposes them.',
  },
];

export type OpenAiImageGenerateInput = {
  baseUrl: string;
  apiKey?: string;
  model: string;
  prompt: string;
  size?: string;
  quality?: string;
  n?: number;
  responseFormat?: 'b64_json' | 'url';
  fetchImpl?: typeof fetch;
};

export type OpenAiImageGenerateResult =
  | {
      ok: true;
      model: string;
      images: Array<{ b64?: string; url?: string; revisedPrompt?: string }>;
      usage?: Record<string, number>;
      raw?: unknown;
    }
  | { ok: false; code: 'network' | 'provider_error' | 'invalid_response' | 'missing_prompt'; message: string };

function authHeaders(apiKey?: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  };
}

export function resolveOpenAiImageModel(preferred?: string): string {
  const id = preferred?.trim();
  if (id) return id;
  return OPENAI_IMAGE_MODEL_MANIFEST[0]?.id ?? 'gpt-image-1';
}

export function validateOpenAiImageParams(input: {
  model: string;
  size?: string;
  quality?: string;
}): { ok: true } | { ok: false; message: string } {
  const manifest = OPENAI_IMAGE_MODEL_MANIFEST.find((item) => item.id === input.model);
  if (!manifest) {
    // Unknown model — allow attempt; provider may accept newer ids.
    return { ok: true };
  }
  if (input.size && !manifest.sizes.includes(input.size) && input.size !== 'auto') {
    return { ok: false, message: `Size ${input.size} is not listed for ${input.model}. Supported: ${manifest.sizes.join(', ')}.` };
  }
  if (input.quality && manifest.quality && !manifest.quality.includes(input.quality)) {
    return { ok: false, message: `Quality ${input.quality} is not listed for ${input.model}.` };
  }
  return { ok: true };
}

export function isGptImageModel(model: string): boolean {
  return /(?:^|\/)gpt-image-/i.test(model.trim());
}

function isDallE2Model(model: string): boolean {
  return /(?:^|\/)dall-e-2$/i.test(model.trim());
}

export function normalizeOpenAiImageQuality(model: string, quality?: string): string | undefined {
  const trimmed = quality?.trim();
  if (!trimmed) return undefined;
  if (isDallE2Model(model)) return undefined;
  if (isGptImageModel(model)) {
    const lower = trimmed.toLowerCase();
    if (lower === 'standard') return 'medium';
    if (lower === 'hd') return 'high';
    return lower;
  }
  return trimmed;
}

/** POST /images/generations against an OpenAI-compatible Images endpoint. */
export async function openAiGenerateImage(input: OpenAiImageGenerateInput): Promise<OpenAiImageGenerateResult> {
  const prompt = input.prompt.trim();
  if (!prompt) return { ok: false, code: 'missing_prompt', message: 'A prompt is required.' };
  const base = input.baseUrl.trim().replace(/\/$/, '');
  if (!base) return { ok: false, code: 'provider_error', message: 'OpenAI base URL is not configured.' };
  const model = resolveOpenAiImageModel(input.model);
  const quality = normalizeOpenAiImageQuality(model, input.quality);
  const validated = validateOpenAiImageParams({ model, size: input.size, quality });
  if (!validated.ok) return { ok: false, code: 'invalid_response', message: validated.message };

  const body: Record<string, unknown> = {
    model,
    prompt,
    n: Math.min(Math.max(input.n ?? 1, 1), 4),
  };
  if (input.size) body.size = input.size;
  if (quality) body.quality = quality;
  // gpt-image-* models return b64_json by default and reject response_format with HTTP 400.
  if (!isGptImageModel(model)) {
    // Prefer b64 so we can store bytes without depending on temporary URLs.
    body.response_format = input.responseFormat ?? 'b64_json';
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(`${base}/images/generations`, {
      method: 'POST',
      headers: authHeaders(input.apiKey),
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        code: 'provider_error',
        message: `Images HTTP ${response.status}: ${text.slice(0, 400)}`,
      };
    }
    let json: unknown;
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      return { ok: false, code: 'invalid_response', message: 'Images response was not JSON.' };
    }
    const data = (json as { data?: unknown }).data;
    if (!Array.isArray(data) || data.length === 0) {
      return { ok: false, code: 'invalid_response', message: 'Images response missing data[].' };
    }
    const images = data.map((row) => {
      const item = row as { b64_json?: string; url?: string; revised_prompt?: string };
      return {
        ...(typeof item.b64_json === 'string' ? { b64: item.b64_json } : {}),
        ...(typeof item.url === 'string' ? { url: item.url } : {}),
        ...(typeof item.revised_prompt === 'string' ? { revisedPrompt: item.revised_prompt } : {}),
      };
    });
    if (!images.some((item) => item.b64 || item.url)) {
      return { ok: false, code: 'invalid_response', message: 'No image bytes or URL in response.' };
    }
    const usageRaw = (json as { usage?: Record<string, number> }).usage;
    return {
      ok: true,
      model,
      images,
      ...(usageRaw ? { usage: usageRaw } : {}),
      raw: json,
    };
  } catch (error) {
    return {
      ok: false,
      code: 'network',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
