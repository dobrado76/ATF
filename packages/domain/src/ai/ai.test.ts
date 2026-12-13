import { describe, expect, it } from 'vitest';
import { MockAiProvider } from './mockProvider.js';
import {
  listOpenAiCompatibleModels,
  OpenAiCompatibleProvider,
} from './openaiCompatibleProvider.js';
import { assertNoSilentEscalation, createAiProvider } from './createProvider.js';
import { buildJournalRemixPrompt, validateJournalRemixPayload } from './journalRemixRewrite.js';
import { describeDisclosure, runBoundedAiTask } from './runTask.js';
import type { ContextPackage } from '../search/contextPackage.js';

const sampleContext: ContextPackage = {
  scope: 'asset',
  focusId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
  generatedAt: new Date().toISOString(),
  bounded: true,
  summary: {
    libraryId: null,
    entityCount: 1,
    includedIds: ['MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T'],
  },
  entities: [
    {
      id: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'asset',
      title: 'LSM Studio Application',
      path: 'ip/lsm-studio/assets/lsm-studio-application/asset.json',
      status: 'published',
    },
  ],
  markdownExcerpts: [
    {
      entityId: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      provenance: 'ip/lsm-studio/assets/lsm-studio-application/summary.md',
      excerpt: 'LSM Studio is the flagship application.',
    },
  ],
  relationships: [],
  notes: [],
};

describe('AI providers', () => {
  it('mock provider returns structured JSON', async () => {
    const provider = new MockAiProvider();
    const result = await provider.complete({
      messages: [{ role: 'user', content: 'task: summarise_asset\ntitle: Demo' }],
      responseFormat: 'json',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.parse(result.text).summary).toBeTruthy();
  });

  it('createAiProvider returns null when disabled', () => {
    expect(createAiProvider({ enabled: false, kind: 'mock' })).toBeNull();
  });

  it('blocks silent provider escalation', () => {
    expect(() => assertNoSilentEscalation('mock', 'openai_compatible')).toThrow(
      /escalation blocked/i,
    );
  });

  it('retries with max_completion_tokens when the model rejects max_tokens', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const provider = new OpenAiCompatibleProvider({
      baseUrl: 'https://api.example/v1',
      model: 'gpt-5',
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        if ('max_tokens' in body) {
          return new Response(
            JSON.stringify({
              error: {
                message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
                type: 'invalid_request_error',
                param: 'max_tokens',
              },
            }),
            { status: 400 },
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: '{"markdown":"Rewritten passage."}' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    const result = await provider.complete({
      messages: [{ role: 'user', content: 'rewrite' }],
      responseFormat: 'json',
      maxTokens: 8192,
      temperature: 0.7,
    });
    expect(result.ok).toBe(true);
    expect(bodies[0]?.max_tokens).toBe(8192);
    expect(bodies[1]?.max_completion_tokens).toBe(8192);
    expect(bodies[1]?.max_tokens).toBeUndefined();
  });

  it('retries cleanly without response_format when provider rejects JSON mode with HTTP 400', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const provider = new OpenAiCompatibleProvider({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: 'gemini-2.0-flash-exp-image-generation',
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        if ('response_format' in body) {
          return new Response(
            JSON.stringify([
              {
                error: {
                  code: 400,
                  message: 'JSON mode is not enabled for this model',
                  status: 'INVALID_ARGUMENT',
                },
              },
            ]),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: '{"action":"reply","text":"ok"}' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    const result = await provider.complete({
      messages: [{ role: 'user', content: 'return json' }],
      responseFormat: 'json',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toBe('{"action":"reply","text":"ok"}');
    }
    expect(bodies).toHaveLength(2);
    expect(bodies[0]?.response_format).toEqual({ type: 'json_object' });
    expect(bodies[1]?.response_format).toBeUndefined();
  });

  it('openai adapter surfaces network failures without fallback', async () => {
    const provider = new OpenAiCompatibleProvider({
      baseUrl: 'http://127.0.0.1:9',
      model: 'test',
      fetchImpl: async () => {
        throw new Error('connection refused');
      },
    });
    const result = await provider.complete({
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('network');
  });

  it('lists models from OpenAI-compatible /models', async () => {
    const result = await listOpenAiCompatibleModels({
      baseUrl: 'http://127.0.0.1:1234/v1',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 'zeta-model' }, { id: 'alpha-model' }, { id: 'alpha-model' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.models).toEqual(['alpha-model', 'zeta-model']);
  });

  it('listModels requires base URL', async () => {
    const result = await listOpenAiCompatibleModels({ baseUrl: '  ' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('missing_base_url');
  });
});

describe('runBoundedAiTask', () => {
  it('refuses when AI disabled', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: false, kind: 'mock' },
      task: 'summarise_asset',
      entityId: sampleContext.focusId!,
      entityType: 'asset',
      context: sampleContext,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('disabled');
  });

  it('requires disclosure for external provider', async () => {
    const result = await runBoundedAiTask({
      config: {
        enabled: true,
        kind: 'openai_compatible',
        baseUrl: 'http://127.0.0.1:1234/v1',
        model: 'local',
      },
      task: 'summarise_asset',
      entityId: sampleContext.focusId!,
      entityType: 'asset',
      context: sampleContext,
      disclosureAccepted: false,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('disclosure_required');
  });

  it('produces a pending proposal from mock provider', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'summarise_asset',
      entityId: sampleContext.focusId!,
      entityType: 'asset',
      context: sampleContext,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.proposal.status).toBe('pending');
    expect(result.proposal.payload.summary).toBeTruthy();
    expect(result.proposal.provenance.sentExternally).toBe(false);
  });

  it('describeDisclosure marks external send for openai_compatible', () => {
    const d = describeDisclosure({
      config: {
        enabled: true,
        kind: 'openai_compatible',
        baseUrl: 'http://127.0.0.1:1234/v1',
        model: 'x',
      },
      context: sampleContext,
    });
    expect(d.sentExternally).toBe(true);
    expect(d.paths.length).toBeGreaterThan(0);
  });

  it('add_new_asset produces a pending proposal from inspected sources', async () => {
    const ipId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'add_new_asset',
      entityId: ipId,
      entityType: 'ip',
      context: {
        ...sampleContext,
        scope: 'ip',
        focusId: ipId,
        entities: [
          {
            id: ipId,
            entityType: 'ip',
            title: 'Demo IP',
            path: 'ip/demo/ip.json',
          },
        ],
        markdownExcerpts: [],
      },
      sourceInspections: [
        {
          path: 'C:/tmp/demo-readme.md',
          name: 'demo-readme.md',
          kind: 'file',
          extension: '.md',
          textExcerpt: '# Demo Project\nA sample product.',
          notes: [],
        },
      ],
      availableIps: [{ id: ipId, title: 'Demo IP', slug: 'demo' }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.proposal.task).toBe('add_new_asset');
    expect(result.proposal.status).toBe('pending');
    const asset = result.proposal.payload.asset as Record<string, unknown>;
    expect(asset.slug).toBe('proposed-new-asset');
    expect(asset.ipId).toBe(ipId);
  });

  it('add_new_asset refuses without sources', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'add_new_asset',
      entityId: 'MMG-IP-1',
      entityType: 'ip',
      context: sampleContext,
      sourceInspections: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('missing_sources');
  });

  it('rewrites a journal remix with the configured provider', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'rewrite_journal_remix',
      entityId: 'linkedin_mmg',
      entityType: 'journal_article',
      context: sampleContext,
      disclosureAccepted: true,
      journalRemix: {
        targetId: 'linkedin_mmg',
        targetLabel: 'LinkedIn',
        permalink: 'https://example.com/blog/f/example',
        parent: { title: 'Agency', description: 'Keep your agency.', markdown: 'The parent article explains agency in full.' },
        current: { title: 'Agency', description: 'Keep your agency.', markdown: 'The parent article explains agency in full.' },
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.proposal.payload.title).toBe('Agency — channel draft');
    expect(String(result.proposal.payload.markdown).length).toBeGreaterThan(20);
  });

  it('refuses to remix a blank article', async () => {
    const result = await runBoundedAiTask({
      config: { enabled: true, kind: 'mock' },
      task: 'rewrite_journal_remix',
      entityId: 'x',
      entityType: 'journal_article',
      context: sampleContext,
      journalRemix: {
        targetId: 'x',
        targetLabel: 'X',
        permalink: 'https://example.com/blog/f/example',
        parent: { title: '', description: '', markdown: '   ' },
        current: { title: '', description: '', markdown: '' },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('missing_context');
  });

  it('asks for a selection replacement and accepts a short passage', () => {
    const prompt = buildJournalRemixPrompt({
      targetId: 'linkedin_mmg',
      targetLabel: 'LinkedIn',
      permalink: 'https://example.com/blog/f/example',
      instruction: 'Make this paragraph more direct.',
      selection: 'The second paragraph wanders.',
      parent: { title: 'Agency', description: 'Keep your agency.', markdown: 'Parent body stays put.' },
      current: { title: 'Agency', description: 'Keep your agency.', markdown: 'Opening.\n\nThe second paragraph wanders.\n\nClose.' },
    });
    expect(prompt).toContain('mode: selection');
    expect(prompt).toContain('Instruction: Make this paragraph more direct.');
    expect(prompt).toContain('selectedPassage:\nThe second paragraph wanders.');
    const parsed = validateJournalRemixPayload({ markdown: 'The second paragraph is direct.' }, { selectionOnly: true });
    expect(parsed.ok).toBe(true);
  });
});
