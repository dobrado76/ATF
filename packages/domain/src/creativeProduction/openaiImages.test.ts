import { describe, expect, it } from 'vitest';
import {
  openAiGenerateImage,
  OPENAI_IMAGE_MODEL_MANIFEST,
  resolveOpenAiImageModel,
  validateOpenAiImageParams,
} from './openaiImages.js';
import {
  geminiGenerateImage,
  normalizeGeminiApiBaseUrl,
  resolveGeminiImageModel,
  sizeToGeminiAspectRatio,
} from './geminiImages.js';
import { createMediaJob, findOpenDuplicate, mediaJobFingerprint, transitionMediaJob } from './mediaJobs.js';
import { createMeetingRecord, applyMeetingAnalysisDraft } from './meetings.js';

describe('openai images adapter', () => {
  it('resolves a default model from the manifest', () => {
    expect(resolveOpenAiImageModel()).toBe(OPENAI_IMAGE_MODEL_MANIFEST[0]!.id);
    expect(resolveOpenAiImageModel('dall-e-3')).toBe('dall-e-3');
  });

  it('rejects unsupported size for a known model', () => {
    const bad = validateOpenAiImageParams({ model: 'dall-e-3', size: '999x999' });
    expect(bad.ok).toBe(false);
  });

  it('generates via mocked Images API for gpt-image-* models without response_format and parses b64_json', async () => {
    for (const model of ['gpt-image-1', 'gpt-image-1-mini', 'gpt-image-1.5']) {
      let sentBody: Record<string, unknown> | undefined;
      const result = await openAiGenerateImage({
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'test',
        model,
        prompt: 'A quiet library at dusk',
        responseFormat: 'b64_json',
        fetchImpl: async (_url, init) => {
          sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return new Response(JSON.stringify({
            data: [{ b64_json: Buffer.from(`png-bytes-${model}`).toString('base64') }],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        },
      });
      expect(result.ok).toBe(true);
      expect(sentBody).toBeDefined();
      expect('response_format' in sentBody!).toBe(false);
      expect(sentBody!.model).toBe(model);
      if (result.ok) {
        expect(result.images[0]?.b64).toBe(Buffer.from(`png-bytes-${model}`).toString('base64'));
        expect(result.model).toBe(model);
      }
    }
  });

  it('maps legacy quality values (standard -> medium, hd -> high) for gpt-image-* models', async () => {
    const cases: Array<{ model: string; quality: string; expected: string }> = [
      { model: 'gpt-image-1', quality: 'standard', expected: 'medium' },
      { model: 'gpt-image-1', quality: 'hd', expected: 'high' },
      { model: 'gpt-image-1-mini', quality: 'standard', expected: 'medium' },
      { model: 'gpt-image-1.5', quality: 'hd', expected: 'high' },
    ];
    for (const c of cases) {
      let sentBody: Record<string, unknown> | undefined;
      const result = await openAiGenerateImage({
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'test',
        model: c.model,
        prompt: 'Studio badge',
        quality: c.quality,
        fetchImpl: async (_url, init) => {
          sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return new Response(JSON.stringify({
            data: [{ b64_json: Buffer.from('png').toString('base64') }],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        },
      });
      expect(result.ok).toBe(true);
      expect(sentBody?.quality).toBe(c.expected);
      expect('response_format' in (sentBody ?? {})).toBe(false);
    }
  });

  it('sends response_format for dall-e-3 and dall-e-2 and omits quality for dall-e-2', async () => {
    let dalle3Body: Record<string, unknown> | undefined;
    const dalle3 = await openAiGenerateImage({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test',
      model: 'dall-e-3',
      prompt: 'Editorial illustration',
      quality: 'hd',
      fetchImpl: async (_url, init) => {
        dalle3Body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          data: [{ b64_json: Buffer.from('dalle3').toString('base64') }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
    expect(dalle3.ok).toBe(true);
    expect(dalle3Body?.response_format).toBe('b64_json');
    expect(dalle3Body?.quality).toBe('hd');

    let dalle2Body: Record<string, unknown> | undefined;
    const dalle2 = await openAiGenerateImage({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test',
      model: 'dall-e-2',
      prompt: 'Simple icon',
      quality: 'standard',
      fetchImpl: async (_url, init) => {
        dalle2Body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          data: [{ b64_json: Buffer.from('dalle2').toString('base64') }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
    expect(dalle2.ok).toBe(true);
    expect(dalle2Body?.response_format).toBe('b64_json');
    expect('quality' in (dalle2Body ?? {})).toBe(false);
  });

  it('surfaces provider errors without inventing pixels', async () => {
    const result = await openAiGenerateImage({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'test',
      model: 'gpt-image-1',
      prompt: 'x',
      fetchImpl: async () => new Response('quota', { status: 429 }),
    });
    expect(result.ok).toBe(false);
  });
});

describe('gemini images adapter', () => {
  it('normalizes OpenAI-compat Gemini base URL and maps sizes to aspect ratios', () => {
    expect(normalizeGeminiApiBaseUrl('https://generativelanguage.googleapis.com/v1beta/openai'))
      .toBe('https://generativelanguage.googleapis.com/v1beta');
    expect(resolveGeminiImageModel()).toBe('imagen-3.0-generate-002');
    expect(resolveGeminiImageModel('gemini-2.5-flash-image')).toBe('gemini-2.5-flash-image');
    expect(sizeToGeminiAspectRatio('1024x1024')).toBe('1:1');
    expect(sizeToGeminiAspectRatio('1792x1024')).toBe('16:9');
    expect(sizeToGeminiAspectRatio('1024x1792')).toBe('9:16');
  });

  it('generates via mocked Imagen :predict endpoint', async () => {
    const result = await geminiGenerateImage({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      apiKey: 'gm-key',
      prompt: 'Minimalist compass icon',
      size: '1024x1024',
      fetchImpl: async (url) => {
        expect(String(url)).toContain('/models/imagen-3.0-generate-002:predict?key=gm-key');
        return new Response(JSON.stringify({
          predictions: [{ bytesBase64Encoded: Buffer.from('imagen-png').toString('base64'), mimeType: 'image/png' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.images[0]?.b64).toBeTruthy();
      expect(result.model).toBe('imagen-3.0-generate-002');
    }
  });

  it('generates via mocked Gemini :generateContent endpoint for native image models', async () => {
    const result = await geminiGenerateImage({
      apiKey: 'gm-key',
      model: 'gemini-2.5-flash-image',
      prompt: 'Isometric diagram',
      fetchImpl: async (url) => {
        expect(String(url)).toContain('/models/gemini-2.5-flash-image:generateContent?key=gm-key');
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.from('g-png').toString('base64') } }] } }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.images[0]?.b64).toBeTruthy();
      expect(result.model).toBe('gemini-2.5-flash-image');
    }
  });
});

describe('media jobs', () => {
  it('fingerprints requests to prevent duplicate paid generation', () => {
    const a = createMediaJob({ operation: 'image.generate', prompt: 'Cat', size: '1024x1024' });
    const b = createMediaJob({ operation: 'image.generate', prompt: 'Cat', size: '1024x1024' });
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(mediaJobFingerprint({ operation: 'image.generate', prompt: 'Dog' })).not.toBe(a.fingerprint);
    const done = transitionMediaJob(a, 'completed');
    expect(findOpenDuplicate([done], b.fingerprint)?.id).toBe(a.id);
  });
});

describe('meeting notes', () => {
  it('marks inferred action items unaccepted until review', () => {
    const meeting = createMeetingRecord({ title: 'Standup', sourceKind: 'import' });
    const reviewed = applyMeetingAnalysisDraft(meeting, {
      summary: 'Discussed Alpha',
      actionItems: [{ text: 'Cut swing for Alpha', inferred: true }],
      decisions: [{ text: 'Defer trailer', inferred: false }],
    });
    expect(reviewed.status).toBe('review');
    expect(reviewed.actionItems[0]?.accepted).toBe(false);
    expect(reviewed.decisions[0]?.inferred).toBe(false);
  });
});
