import { describe, expect, it } from 'vitest';
import { publishMediumDraft } from '../apps/desktop/src/main/mediumClient.js';

describe('Medium client', () => {
  it('creates a draft and does not send the token back in the result', async () => {
    const calls: Array<{ url: string; body?: string; auth: string }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, body: typeof init?.body === 'string' ? init.body : undefined, auth: String(new Headers(init?.headers).get('authorization')) });
      if (url.endsWith('/me')) {
        return new Response(JSON.stringify({ data: { id: 'author-1' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { id: 'post-1', url: 'https://medium.com/p/post-1' } }), { status: 200 });
    };
    const result = await publishMediumDraft({
      token: 'secret-token',
      title: 'Agency',
      markdown: 'The body.',
      canonicalUrl: 'https://example.com/blog/f/agency',
      tags: ['Writing'],
      fetchImpl,
    });
    expect(result).toEqual({ ok: true, postId: 'post-1', url: 'https://medium.com/p/post-1', visibility: 'draft' });
    expect(calls[1]?.url).toContain('/users/author-1/posts');
    expect(calls[1]?.auth).toBe('Bearer secret-token');
    expect(JSON.parse(calls[1]?.body ?? '{}').publishStatus).toBe('draft');
    expect(JSON.stringify(result)).not.toContain('secret-token');
  });

  it('reports a missing token without calling Medium', async () => {
    let called = false;
    const result = await publishMediumDraft({
      token: '  ',
      title: 'Agency',
      markdown: 'Body',
      fetchImpl: async () => {
        called = true;
        return new Response('no', { status: 500 });
      },
    });
    expect(result.ok).toBe(false);
    expect(called).toBe(false);
  });
});
