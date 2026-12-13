import { describe, expect, it } from 'vitest';
import { decideDirectReconcile, parseAtUri } from './directReconcile.js';

describe('direct reconcile decisions', () => {
  it('confirms a found remote post', () => {
    expect(
      decideDirectReconcile({
        remotePostId: 'at://did/app.bsky.feed.post/1',
        lookup: { kind: 'found', match: { remotePostId: 'at://did/app.bsky.feed.post/1', url: 'https://bsky.app/1' } },
      }),
    ).toMatchObject({ outcome: 'confirmed_published', remotePostId: 'at://did/app.bsky.feed.post/1' });
  });

  it('marks a known missing id as a confirmed failure', () => {
    expect(
      decideDirectReconcile({
        remotePostId: 'status-1',
        lookup: { kind: 'absent', message: 'Mastodon returned 404.' },
      }),
    ).toMatchObject({ outcome: 'confirmed_failed', remotePostId: 'status-1' });
  });

  it('keeps network and unauthorized lookups indeterminate', () => {
    expect(
      decideDirectReconcile({
        remotePostId: 'status-1',
        lookup: { kind: 'network', message: 'timeout' },
      }).outcome,
    ).toBe('indeterminate');
    expect(
      decideDirectReconcile({
        lookup: { kind: 'unauthorized', message: 'token expired' },
      }).outcome,
    ).toBe('indeterminate');
  });

  it('does not treat an empty search as a confirmed failure', () => {
    const decision = decideDirectReconcile({
      lookup: { kind: 'empty', message: 'No recent Mastodon status matched the submitted text.' },
    });
    expect(decision.outcome).toBe('indeterminate');
  });

  it('returns candidates when several posts match', () => {
    const decision = decideDirectReconcile({
      lookup: {
        kind: 'ambiguous',
        message: 'Two recent posts match the submitted text.',
        matches: [{ remotePostId: '1' }, { remotePostId: '2' }],
      },
    });
    expect(decision).toMatchObject({ outcome: 'indeterminate', candidates: [{ remotePostId: '1' }, { remotePostId: '2' }] });
  });

  it('parses an AT URI', () => {
    expect(parseAtUri('at://did:plc:abc/app.bsky.feed.post/xyz')).toEqual({
      repo: 'did:plc:abc',
      collection: 'app.bsky.feed.post',
      rkey: 'xyz',
    });
    expect(parseAtUri('https://bsky.app/profile/x/post/1')).toBeNull();
  });
});
