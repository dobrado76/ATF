import { describe, expect, it } from 'vitest';
import { filterClaimedComposerAttachments } from './composerClaimedAttachments';

describe('filterClaimedComposerAttachments', () => {
  it('filters out already-claimed attachment ids (prevents late draft/hydration from resurrecting chips)', () => {
    const claimed = new Set(['a1', 'a3']);
    const raw = [
      { id: 'a1', name: 'one.png', kind: 'image' },
      { id: 'a2', name: 'two.pdf', kind: 'file' },
      { id: 'a3', name: 'three.txt', kind: 'text' },
    ] as unknown as Array<{ id: string; name: string; kind: string }>;

    const filtered = filterClaimedComposerAttachments(raw as any, claimed);
    expect(filtered.map((item) => item.id)).toEqual(['a2']);
  });

  it('returns empty for null/undefined/empty inputs', () => {
    expect(filterClaimedComposerAttachments(undefined as any, new Set())).toEqual([]);
    expect(filterClaimedComposerAttachments(null as any, new Set())).toEqual([]);
    expect(filterClaimedComposerAttachments([] as any, new Set())).toEqual([]);
  });
});

