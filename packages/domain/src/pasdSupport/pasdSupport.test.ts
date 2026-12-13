import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getPasdSupportStatus,
  preparePasdSupportAsk,
  preparePasdSupportSync,
  searchPasdOfflineAction,
} from './actions.js';
import { PASD_SUPPORT_INSTRUCTIONS, hintEpistemicFromAnswer } from './instructions.js';
import { searchPasdOffline } from './localPasd.js';
import { extractResponseText } from './openaiFileSearch.js';
import { PASD_SUPPORT_BENCHMARKS } from './benchmarks.js';

const SAMPLE = `# MMG Control Centre — AI support knowledge base

Document version: **0.1.11**

## Getting started

### Run from source

Use npm install and npm run to start MCC from source.

## What this version does not do

SQLite is not the canonical library database. Canonical data is human-readable JSON and Markdown.
`;

describe('pasdSupport', () => {
  it('encodes Three-State Epistemic Rule and offline search finds sections', () => {
    expect(PASD_SUPPORT_INSTRUCTIONS).toMatch(/Three-State Epistemic Rule/);
    expect(PASD_SUPPORT_INSTRUCTIONS).toMatch(/Never claim a feature is unsupported solely/);
    expect(hintEpistemicFromAnswer('SUPPORTED: Use npm run.')).toBe('SUPPORTED');
    const hits = searchPasdOffline(SAMPLE, 'run from source npm');
    expect(hits[0]?.heading.toLowerCase()).toMatch(/source|getting/);
    expect(PASD_SUPPORT_BENCHMARKS.length).toBeGreaterThanOrEqual(4);
  });

  it('idempotent sync skips re-upload when hash matches', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-'));
    const doc = path.join(root, 'AI-SUPPORT.md');
    const state = path.join(root, 'state.json');
    fs.writeFileSync(doc, SAMPLE, 'utf8');

    let uploads = 0;
    let stores = 0;
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/vector_stores') && init?.method === 'POST') {
        stores += 1;
        return new Response(JSON.stringify({ id: 'vs_test' }), { status: 200 });
      }
      if (url.includes('/vector_stores/vs_test/files') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'file_test', status: 'in_progress' }), { status: 200 });
      }
      if (/\/v1\/files$/.test(url) && init?.method === 'POST') {
        uploads += 1;
        return new Response(JSON.stringify({ id: 'file_test' }), { status: 200 });
      }
      if (url.includes('/vector_stores/vs_test/files/file_test')) {
        return new Response(JSON.stringify({ id: 'file_test', status: 'completed' }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    };

    const first = await preparePasdSupportSync({
      statePath: state,
      apiKey: 'sk-test',
      documentCandidates: [doc],
      fetchImpl,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.uploaded).toBe(true);
    expect(uploads).toBe(1);
    expect(stores).toBe(1);

    const second = await preparePasdSupportSync({
      statePath: state,
      apiKey: 'sk-test',
      documentCandidates: [doc],
      fetchImpl,
    });
    expect(second.ok && second.uploaded).toBe(false);
    expect(uploads).toBe(1);

    const status = getPasdSupportStatus({ statePath: state, documentCandidates: [doc] });
    expect(status.indexedReady).toBe(true);
    expect(status.gpuRequired).toBe(false);
    expect(status.customRag).toBe(false);
  });

  it('ask uses Responses file_search and does not attach full PASD body', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-'));
    const doc = path.join(root, 'AI-SUPPORT.md');
    const state = path.join(root, 'state.json');
    fs.writeFileSync(doc, SAMPLE, 'utf8');

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/vector_stores') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'vs_ask' }), { status: 200 });
      }
      if (url.includes('/vector_stores/vs_ask/files') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'file_ask', status: 'completed' }), { status: 200 });
      }
      if (/\/v1\/files$/.test(url) && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'file_ask' }), { status: 200 });
      }
      if (url.includes('/vector_stores/vs_ask/files/file_ask')) {
        return new Response(JSON.stringify({ id: 'file_ask', status: 'completed' }), { status: 200 });
      }
      if (url.endsWith('/responses')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          tools?: Array<{ type?: string; vector_store_ids?: string[] }>;
          input?: string;
          instructions?: string;
        };
        expect(body.tools?.[0]?.type).toBe('file_search');
        expect(body.tools?.[0]?.vector_store_ids).toEqual(['vs_ask']);
        expect(body.input).not.toContain('SQLite is not the canonical');
        expect(body.instructions).toMatch(/Three-State/);
        return new Response(JSON.stringify({
          output_text: 'SUPPORTED: Run from source with npm as documented in Getting started.',
          usage: { input_tokens: 100, output_tokens: 40, total_tokens: 140 },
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
      question: 'How do I run from source?',
      fetchImpl,
    });
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    expect(asked.epistemicHint).toBe('SUPPORTED');
    expect(asked.honesty).toMatch(/No local GPU/);
  });

  it('offline search action works without API', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pasd-'));
    const doc = path.join(root, 'AI-SUPPORT.md');
    fs.writeFileSync(doc, SAMPLE, 'utf8');
    const got = searchPasdOfflineAction({ documentCandidates: [doc], query: 'sqlite canonical' });
    expect(got.ok && got.hits.length).toBeGreaterThan(0);
  });

  it('extractResponseText prefers output_text', () => {
    expect(extractResponseText({ output_text: 'hello' })).toBe('hello');
  });
});
