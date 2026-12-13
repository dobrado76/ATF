import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import type { AppSettings } from '../../shared/contracts.js';

let mockSettings: Partial<AppSettings> = {};

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  nativeImage: {
    createFromPath: () => ({ isEmpty: () => true, toDataURL: () => '' }),
    createFromBuffer: () => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }) }),
  },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

vi.mock('../settingsStore.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../settingsStore.js')>();
  return {
    ...actual,
    loadSettings: () => ({
      ...actual.loadSettings(),
      ...mockSettings,
    }),
  };
});

const { libraryService } = await import('../libraryService.js');
const { mediaServicesService, resolveImageProviderConfig } = await import('./mediaServicesService.js');
const { mediaManagerService } = await import('../media/mediaManagerService.js');

const roots: string[] = [];

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-svc-'));
  roots.push(root);
  initLibrary({ root, name: 'Media services test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  mockSettings = {};
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('mediaServicesService — aiConnections provider resolution & Media Manager registration', () => {
  it('resolves OpenAI from aiConnections even when active connection is LM Studio, and registers into Generated Media', async () => {
    const root = openLibrary();
    mockSettings = {
      aiEnabled: true,
      aiActiveConnectionId: 'conn-lm',
      aiBaseUrl: 'http://127.0.0.1:1234/v1',
      aiApiKey: '',
      aiModel: 'local-model',
      aiConnections: [
        {
          id: 'conn-lm',
          name: 'LM Studio',
          provider: 'lm_studio',
          baseUrl: 'http://127.0.0.1:1234/v1',
          model: 'local-model',
          apiKey: '',
        },
        {
          id: 'conn-openai',
          name: 'OpenAI',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o',
          apiKey: 'sk-test-openai-key',
        },
      ],
    };

    const resolved = resolveImageProviderConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.provider).toBe('openai');
      expect(resolved.apiKey).toBe('sk-test-openai-key');
      expect(resolved.baseUrl).toBe('https://api.openai.com/v1');
      expect(resolved.model).toBe('gpt-image-1');
    }

    let capturedUrl = '';
    let capturedAuth = '';
    let capturedBody: Record<string, unknown> | undefined;
    const pngBytes = Buffer.from('fake-openai-png-bytes');
    const result = await mediaServicesService.submitImage({
      prompt: 'Minimalist studio illustration of a glowing compass',
      intendedUse: 'Hero banner',
      requestingEmployeeId: 'emp_glyph',
      fetchImpl: async (url, init) => {
        capturedUrl = String(url);
        capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          data: [{ b64_json: pngBytes.toString('base64') }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    expect(result.ok).toBe(true);
    expect(capturedUrl).toBe('https://api.openai.com/v1/images/generations');
    expect(capturedAuth).toBe('Bearer sk-test-openai-key');
    expect(capturedBody?.model).toBe('gpt-image-1');
    expect('response_format' in (capturedBody ?? {})).toBe(false);
    if (!result.ok) return;

    expect(result.assets).toHaveLength(1);
    const asset = result.assets[0]!;
    expect(asset.id).toMatch(/^MASSET_/);
    expect(asset.relativePath).toMatch(/^media\/projects\/jobs\/.+\.png$/);
    expect(asset.generatorTool).toBe('openai_images');
    expect(fs.existsSync(path.join(root, asset.relativePath!))).toBe(true);

    // Verify Media Manager registration & Generated media collection membership
    const generatedCol = mediaManagerService.collection('generated');
    expect(generatedCol.ok).toBe(true);
    if (generatedCol.ok) {
      expect(generatedCol.assets.some((item) => item.sourceRecordId === asset.id)).toBe(true);
      const indexed = generatedCol.assets.find((item) => item.sourceRecordId === asset.id)!;
      expect(indexed.origin).toBe('generated');
      expect(indexed.collectionIds).toContain(generatedCol.collection.id);
    }
  });

  it('resolves Gemini Imagen from aiConnections when no OpenAI key is configured', async () => {
    const root = openLibrary();
    mockSettings = {
      aiEnabled: true,
      aiActiveConnectionId: 'conn-gemini',
      aiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      aiApiKey: '',
      aiModel: 'gemini-2.5-flash',
      aiConnections: [
        {
          id: 'conn-lm',
          name: 'LM Studio',
          provider: 'lm_studio',
          baseUrl: 'http://127.0.0.1:1234/v1',
          model: 'local-model',
          apiKey: '',
        },
        {
          id: 'conn-gemini',
          name: 'Google Gemini',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          model: 'gemini-2.5-flash',
          apiKey: 'gm-test-key-123',
        },
      ],
    };

    const resolved = resolveImageProviderConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.provider).toBe('gemini');
      expect(resolved.apiKey).toBe('gm-test-key-123');
      expect(resolved.model).toBe('imagen-3.0-generate-002');
    }

    let capturedUrl = '';
    const pngBytes = Buffer.from('fake-gemini-imagen-bytes');
    const result = await mediaServicesService.submitImage({
      prompt: 'Editorial vector graphic of mountain watershed',
      intendedUse: 'Newsletter header',
      requestingEmployeeId: 'emp_glyph',
      fetchImpl: async (url) => {
        capturedUrl = String(url);
        return new Response(JSON.stringify({
          predictions: [{ bytesBase64Encoded: pngBytes.toString('base64'), mimeType: 'image/png' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    expect(result.ok).toBe(true);
    expect(capturedUrl).toContain('https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict');
    expect(capturedUrl).toContain('key=gm-test-key-123');
    if (!result.ok) return;

    expect(result.job.providerId).toBe('gemini');
    expect(result.assets[0]?.generatorTool).toBe('gemini_images');
    expect(fs.existsSync(path.join(root, result.assets[0]!.relativePath!))).toBe(true);

    const generatedCol = mediaManagerService.collection('generated');
    expect(generatedCol.ok).toBe(true);
    if (generatedCol.ok) {
      expect(generatedCol.assets.some((item) => item.sourceRecordId === result.assets[0]!.id)).toBe(true);
    }
  });

  it('supports Gemini native image model (:generateContent) when explicitly requested', async () => {
    openLibrary();
    mockSettings = {
      aiEnabled: true,
      aiActiveConnectionId: 'conn-gemini',
      aiConnections: [
        {
          id: 'conn-gemini',
          name: 'Google Gemini',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          model: 'gemini-2.5-flash',
          apiKey: 'gm-native-key',
        },
      ],
    };

    let capturedUrl = '';
    const result = await mediaServicesService.submitImage({
      prompt: 'Clean isometric product diagram',
      model: 'gemini-2.5-flash-image',
      fetchImpl: async (url) => {
        capturedUrl = String(url);
        return new Response(JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { inlineData: { mimeType: 'image/png', data: Buffer.from('gemini-native-png').toString('base64') } },
                ],
              },
            },
          ],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    expect(result.ok).toBe(true);
    expect(capturedUrl).toContain('models/gemini-2.5-flash-image:generateContent');
  });

  it('falls back to legacy aiApiKey / aiBaseUrl when aiConnections has no image provider', () => {
    mockSettings = {
      aiEnabled: true,
      aiConnections: [],
      aiBaseUrl: 'https://api.openai.com/v1',
      aiApiKey: 'sk-legacy-key',
      aiModel: 'dall-e-3',
    };
    const resolved = resolveImageProviderConfig();
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.provider).toBe('openai');
      expect(resolved.apiKey).toBe('sk-legacy-key');
      expect(resolved.model).toBe('dall-e-3');
    }
  });

  it('returns an actionable error when no image-capable provider/key is configured', async () => {
    openLibrary();
    mockSettings = {
      aiEnabled: true,
      aiActiveConnectionId: 'conn-lm',
      aiBaseUrl: 'http://127.0.0.1:1234/v1',
      aiApiKey: '',
      aiConnections: [
        {
          id: 'conn-lm',
          name: 'LM Studio',
          provider: 'lm_studio',
          baseUrl: 'http://127.0.0.1:1234/v1',
          model: 'local-model',
          apiKey: '',
        },
      ],
    };

    const result = await mediaServicesService.submitImage({
      prompt: 'Should fail cleanly without calling localhost LM Studio',
      fetchImpl: async () => {
        throw new Error('fetch should not be called');
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/OpenAI or Google Gemini/i);
    }
  });

  it('omits response_format for gpt-image-1-mini / gpt-image-1.5 and sends it for dall-e-3 / dall-e-2', async () => {
    openLibrary();
    mockSettings = {
      aiEnabled: true,
      aiActiveConnectionId: 'conn-openai',
      aiConnections: [
        {
          id: 'conn-openai',
          name: 'OpenAI',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o',
          apiKey: 'sk-test-openai-key',
        },
      ],
    };

    for (const model of ['gpt-image-1-mini', 'gpt-image-1.5']) {
      let body: Record<string, unknown> | undefined;
      const res = await mediaServicesService.submitImage({
        prompt: `Test prompt for ${model}`,
        model,
        quality: 'standard',
        fetchImpl: async (_url, init) => {
          body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return new Response(JSON.stringify({
            data: [{ b64_json: Buffer.from(`bytes-${model}`).toString('base64') }],
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        },
      });
      expect(res.ok).toBe(true);
      expect(body?.model).toBe(model);
      expect('response_format' in (body ?? {})).toBe(false);
      expect(body?.quality).toBe('medium');
    }

    let dalle3Body: Record<string, unknown> | undefined;
    const dalle3Res = await mediaServicesService.submitImage({
      prompt: 'Test prompt for dall-e-3',
      model: 'dall-e-3',
      quality: 'hd',
      fetchImpl: async (_url, init) => {
        dalle3Body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          data: [{ b64_json: Buffer.from('bytes-dalle3').toString('base64') }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
    expect(dalle3Res.ok).toBe(true);
    expect(dalle3Body?.response_format).toBe('b64_json');
    expect(dalle3Body?.quality).toBe('hd');

    let dalle2Body: Record<string, unknown> | undefined;
    const dalle2Res = await mediaServicesService.submitImage({
      prompt: 'Test prompt for dall-e-2',
      model: 'dall-e-2',
      quality: 'standard',
      fetchImpl: async (_url, init) => {
        dalle2Body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          data: [{ b64_json: Buffer.from('bytes-dalle2').toString('base64') }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
    expect(dalle2Res.ok).toBe(true);
    expect(dalle2Body?.response_format).toBe('b64_json');
    expect('quality' in (dalle2Body ?? {})).toBe(false);
  });

  it('routes submitImage through Model Router (image_generation) when no explicit model is passed and records routing + usage telemetry', async () => {
    const root = openLibrary();
    mockSettings = {
      aiEnabled: true,
      aiActiveConnectionId: 'conn-openai',
      aiConnections: [
        {
          id: 'conn-openai',
          name: 'OpenAI',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o',
          apiKey: 'sk-router-key',
        },
      ],
    };

    const { writeModelRegistryStore, emptyModelRegistryStore, buildModelEntryId } = await import('@mmg/domain/workforce');
    const { modelIntelligenceService } = await import('./modelIntelligenceService.js');

    const store = emptyModelRegistryStore();
    store.entries = [
      {
        id: buildModelEntryId({ provider: 'openai', connectionId: 'conn-openai', providerModelId: 'gpt-4o' }),
        modelFamily: 'gpt-4o',
        provider: 'openai',
        connectionId: 'conn-openai',
        providerModelId: 'gpt-4o',
        displayName: 'GPT-4o',
        endpoint: 'https://api.openai.com/v1',
        availability: 'discovered',
        isLocal: false,
        runtimeCompatibility: ['openai_compatible', 'tool_loop'],
        metadata: {
          modalities: { textIn: true, textOut: true, imageIn: true },
          toolCalling: true,
          sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
        },
        pricing: { currency: 'USD', billingUnit: 'per_1m_tokens', inputPerMillion: 2.5, outputPerMillion: 10, priceSource: 'test', confidence: 'verified' },
        evidenceProfiles: { published: {}, mcc_benchmark: {}, observed_operational: {} },
        lastDiscoveredAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: buildModelEntryId({ provider: 'openai', connectionId: 'conn-openai', providerModelId: 'dall-e-2' }),
        modelFamily: 'dall-e-2',
        provider: 'openai',
        connectionId: 'conn-openai',
        providerModelId: 'dall-e-2',
        displayName: 'DALL-E 2',
        endpoint: 'https://api.openai.com/v1',
        availability: 'discovered',
        isLocal: false,
        runtimeCompatibility: ['image_generation'],
        metadata: {
          modalities: { textIn: true, textOut: false, imageOut: true },
          sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
        },
        pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
        evidenceProfiles: { published: {}, mcc_benchmark: {}, observed_operational: {} },
        lastDiscoveredAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: buildModelEntryId({ provider: 'openai', connectionId: 'conn-openai', providerModelId: 'gpt-image-1.5' }),
        modelFamily: 'gpt-image-1.5',
        provider: 'openai',
        connectionId: 'conn-openai',
        providerModelId: 'gpt-image-1.5',
        displayName: 'GPT Image 1.5',
        endpoint: 'https://api.openai.com/v1',
        availability: 'discovered',
        isLocal: false,
        runtimeCompatibility: ['image_generation'],
        metadata: {
          modalities: { textIn: true, textOut: false, imageOut: true },
          sources: { discovery: { source: 'test', retrievedAt: '2026-12-10T00:00:00.000Z' } },
        },
        pricing: { currency: 'USD', billingUnit: 'unknown', priceSource: 'test', confidence: 'unknown' },
        evidenceProfiles: { published: {}, mcc_benchmark: {}, observed_operational: {} },
        lastDiscoveredAt: '2026-12-10T00:00:00.000Z',
      },
    ];
    writeModelRegistryStore(root, store);

    let capturedBody: Record<string, unknown> | undefined;
    const res = await mediaServicesService.submitImage({
      prompt: 'Studio artwork of a glowing geometric emblem',
      intendedUse: 'Brand logo',
      requestingEmployeeId: 'emp_glyph',
      fetchImpl: async (_url, init) => {
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({
          data: [{ b64_json: Buffer.from('routed-image-bytes').toString('base64') }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });

    expect(res.ok).toBe(true);
    expect(capturedBody?.model).toBe('gpt-image-1.5');
    if (res.ok) {
      expect(res.job.modelId).toBe('gpt-image-1.5');
    }

    const miState = modelIntelligenceService.getState();
    expect(miState.store.routingHistory.some((r) => r.providerModelId === 'gpt-image-1.5')).toBe(true);
    const usage = modelIntelligenceService.listUsage({ limit: 10 });
    expect(usage.events.some((ev) => ev.modelId === 'gpt-image-1.5' && ev.providerId === 'openai')).toBe(true);
  });
});
