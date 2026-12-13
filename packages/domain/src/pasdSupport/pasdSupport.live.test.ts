import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyLiveSessionAction,
  createLiveSession,
  listPasdLiveProviderCapabilities,
  sanitizeSessionAfterRestart,
} from './sessions.js';
import {
  getPasdUiContextAction,
  preparePasdConsult,
  preparePasdLiveSessionAction,
  preparePasdLiveSessionStart,
  preparePasdSupportAsk,
  preparePasdSupportSync,
  resolvePasdGuidanceAction,
} from './actions.js';
import { parseGuidanceHints } from './guidance.js';

const SAMPLE = `# MMG Control Centre — AI support knowledge base

Document version: **0.1.11**

## Getting started

### Run from source

Use npm install and npm run to start MCC from source.

## What this version does not do

SQLite is not the canonical library database. Canonical data is human-readable JSON and Markdown.
`;

describe('pasdSupport I45B live/visual', () => {
  it('lists OpenAI Realtime as ready and Gemini Live as planned', () => {
    const caps = listPasdLiveProviderCapabilities();
    expect(caps.find((c) => c.providerId === 'mock')?.readiness).toBe('ready');
    expect(caps.find((c) => c.providerId === 'openai_realtime')?.readiness).toBe('ready');
    expect(caps.find((c) => c.providerId === 'gemini_live')?.readiness).toBe('planned');
    expect(caps.every((c) => c.providerId !== 'lm_studio')).toBe(true);
  });

  it('requires sharing consent before capture and does not restore after restart', () => {
    let session = createLiveSession({ providerId: 'mock' });
    expect(session.gpuRequired).toBe(false);
    expect(session.recordingsRetained).toBe(false);
    session = applyLiveSessionAction(session, { type: 'start_sharing' });
    expect(session.sharingActive).toBe(false);
    expect(session.lastError).toMatch(/consent/i);
    session = applyLiveSessionAction(session, { type: 'consent_sharing' });
    session = applyLiveSessionAction(session, { type: 'start_sharing', captureSource: 'mcc_window' });
    expect(session.sharingActive).toBe(true);
    expect(session.status).toBe('sharing');
    const sanitized = sanitizeSessionAfterRestart(session);
    expect(sanitized.sharingActive).toBe(false);
    expect(sanitized.micActive).toBe(false);
    expect(sanitized.status).toBe('paused');
  });

  it('accepts openai_realtime session start and still rejects gemini_live', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-live-'));
    const sessionPath = path.join(root, 'session.json');
    const statePath = path.join(root, 'state.json');
    const openai = preparePasdLiveSessionStart({
      sessionPath,
      statePath,
      providerId: 'openai_realtime',
    });
    expect(openai.ok).toBe(true);
    const gemini = preparePasdLiveSessionStart({
      sessionPath: path.join(root, 'session-g.json'),
      statePath,
      providerId: 'gemini_live',
    });
    expect(gemini.ok).toBe(false);
  });

  it('mock live session file round-trips consent and end', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-live-'));
    const sessionPath = path.join(root, 'session.json');
    const statePath = path.join(root, 'state.json');
    const started = preparePasdLiveSessionStart({ sessionPath, statePath, providerId: 'mock' });
    expect(started.ok).toBe(true);
    const consented = preparePasdLiveSessionAction({
      sessionPath,
      action: { type: 'consent_sharing' },
    });
    expect(consented.ok && consented.session.sharingConsent).toBe(true);
    const ended = preparePasdLiveSessionAction({ sessionPath, action: { type: 'end' } });
    expect(ended.ok && ended.session.status).toBe('ended');
  });

  it('resolves UI context and guidance targets', () => {
    const ctx = getPasdUiContextAction({ route: '/settings', appVersion: '0.1.11' });
    expect(ctx.ok && ctx.moduleId).toBe('settings');
    expect(ctx.knownTargetsOnRoute.some((t) => t.id === 'settings.ai.providers')).toBe(true);
    const hints = parseGuidanceHints('Open Settings.\nHIGHLIGHT:settings.ai.providers\nNAVIGATE:/settings');
    expect(hints.targetIds).toContain('settings.ai.providers');
    const resolved = resolvePasdGuidanceAction({
      answer: 'SUPPORTED: Configure AI in Settings.\nHIGHLIGHT:settings.ai.providers',
    });
    expect(resolved.ok && resolved.targetIds).toContain('settings.ai.providers');
  });

  it('visual ask may include image without embedding full PASD body', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-vis-'));
    const doc = path.join(root, 'AI-SUPPORT.md');
    const state = path.join(root, 'state.json');
    fs.writeFileSync(doc, SAMPLE, 'utf8');

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/vector_stores') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'vs_vis' }), { status: 200 });
      }
      if (url.includes('/vector_stores/vs_vis/files') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'file_vis', status: 'completed' }), { status: 200 });
      }
      if (url.includes('/vector_stores/vs_vis/files/file_vis')) {
        return new Response(JSON.stringify({ id: 'file_vis', status: 'completed' }), { status: 200 });
      }
      if (/\/v1\/files$/.test(url) && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'file_vis' }), { status: 200 });
      }
      if (url.endsWith('/responses')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          tools?: Array<{ type?: string }>;
          input?: unknown;
        };
        expect(body.tools?.[0]?.type).toBe('file_search');
        const blob = JSON.stringify(body.input);
        expect(blob).not.toContain('SQLite is not the canonical');
        if (Array.isArray(body.input)) {
          expect(blob).toContain('input_image');
        }
        return new Response(JSON.stringify({
          output_text: 'SUPPORTED: Use Settings for AI providers.\nHIGHLIGHT:settings.ai.providers',
          usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
          output: [],
        }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    await preparePasdSupportSync({ statePath: state, apiKey: 'sk-test', documentCandidates: [doc], fetchImpl });
    const asked = await preparePasdSupportAsk({
      statePath: state,
      apiKey: 'sk-test',
      model: 'gpt-4.1',
      question: 'Where do I configure the API key?',
      context: { route: '/settings', helpMode: 'visual' },
      imageUrl: 'data:image/png;base64,aaa',
      fetchImpl,
    });
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    expect(asked.imageAttached).toBe(true);
    expect(asked.guidanceTargetIds).toContain('settings.ai.providers');

    const consulted = await preparePasdConsult({
      statePath: state,
      apiKey: 'sk-test',
      model: 'gpt-4.1',
      question: 'Does MCC use SQLite as canonical?',
      context: { helpMode: 'live', screenDescription: 'Settings page visible' },
      fetchImpl,
    });
    expect(consulted.ok).toBe(true);
  });
});
