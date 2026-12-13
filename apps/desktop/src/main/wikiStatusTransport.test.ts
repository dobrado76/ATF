import { describe, expect, it } from 'vitest';
import {
  estimateWikiStatusPayloadBytes,
  projectWikiStatusForTransport,
  resolveWikiStatusMode,
  type WikiStatusTransport,
} from './wikiStatusTransport.js';

function sampleFullStatus(): WikiStatusTransport {
  const bigBody = 'x'.repeat(8_000);
  return {
    ok: true,
    vaultPath: '/library/knowledge-vault',
    ready: true,
    pages: [
      {
        id: 'p1',
        path: 'topics/Alpha.md',
        title: 'Alpha',
        description: 'First page',
        body: bigBody,
        markdown: `---\ntitle: Alpha\n---\n\n${bigBody}`,
        hash: 'abc',
        aliases: ['A'],
        backlinks: [{ fromTitle: 'Beta' }],
        agentRelevance: 'normal',
        ownerRead: true,
      },
      {
        id: 'p2',
        path: 'topics/Beta.md',
        title: 'Beta',
        description: 'Second',
        body: bigBody,
        markdown: bigBody,
        hash: 'def',
        agentRelevance: 'high',
        explicitAgentRelevance: 'high',
        ownerRead: false,
      },
    ],
    folderRelevance: { topics: 'normal' },
    proposals: [
      {
        id: 'wprop-1',
        status: 'pending',
        summary: 'Add note',
        pages: [{ relativePath: 'topics/Gamma.md', markdown: bigBody, baseHash: 'missing', rationale: 'demo' }],
        snapshots: [{ relativePath: 'blob.bin', baseHash: 'missing', bytesBase64: Buffer.alloc(4_000, 1).toString('base64') }],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'wprop-2',
        status: 'applied',
        summary: 'Already applied',
        pages: [{ relativePath: 'topics/Old.md', markdown: 'old' }],
      },
    ],
    folders: ['topics'],
    findings: [{ path: 'topics/Alpha.md', message: 'lint' }],
    coverage: { interface: { documented: ['a'], undocumented: ['b'] } },
    discoveryComplete: false,
    mode: 'full',
  };
}

describe('wikiStatusTransport', () => {
  it('defaults remote callers to list and local callers to full', () => {
    expect(resolveWikiStatusMode(undefined, true)).toBe('list');
    expect(resolveWikiStatusMode(undefined, false)).toBe('full');
    expect(resolveWikiStatusMode('full', true)).toBe('full');
    expect(resolveWikiStatusMode('list', false)).toBe('list');
  });

  it('strips page bodies, proposal markdown/snapshots, findings, and coverage in list mode', () => {
    const full = sampleFullStatus();
    const list = projectWikiStatusForTransport(full, 'list');
    expect(list.mode).toBe('list');
    expect(list.pages).toHaveLength(2);
    expect(list.pages[0]).toMatchObject({
      id: 'p1',
      path: 'topics/Alpha.md',
      title: 'Alpha',
      description: 'First page',
      hash: 'abc',
      agentRelevance: 'normal',
      ownerRead: true,
    });
    expect(list.pages[1]?.ownerRead).toBe(false);
    expect(list.pages[0]?.body).toBeUndefined();
    expect(list.pages[0]?.markdown).toBeUndefined();
    expect(list.pages[0]?.aliases).toBeUndefined();
    expect(list.pages[0]?.backlinks).toBeUndefined();
    expect(list.proposals).toHaveLength(1);
    expect(list.proposals[0]).toMatchObject({
      id: 'wprop-1',
      status: 'pending',
      summary: 'Add note',
      pages: [{ relativePath: 'topics/Gamma.md' }],
    });
    expect(list.proposals[0]?.pages[0]?.markdown).toBeUndefined();
    expect(list.proposals[0]?.snapshots).toBeUndefined();
    expect(list.findings).toEqual([]);
    expect(list.coverage).toMatchObject({ interface: { documented: [], undocumented: [] } });
    expect(estimateWikiStatusPayloadBytes(list)).toBeLessThan(estimateWikiStatusPayloadBytes(full) / 4);
  });

  it('keeps full payloads when mode is full', () => {
    const full = sampleFullStatus();
    const projected = projectWikiStatusForTransport(full, 'full');
    expect(projected.mode).toBe('full');
    expect(projected.pages[0]?.body).toBe(full.pages[0]?.body);
    expect(projected.proposals).toHaveLength(2);
    expect(projected.findings).toHaveLength(1);
  });
});
