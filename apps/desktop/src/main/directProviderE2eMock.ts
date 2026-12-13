type FetchLike = typeof fetch;

/**
 * Deterministic official-API stand-in for Electron E2E.
 * Never contacts a live network when MMG_E2E_DIRECT_MOCK=1.
 */
export function createDirectE2eFetch(): FetchLike {
  const posts = new Map<string, { id: string; text: string; url: string }>();
  return async (input, init) => {
    const url = String(input);
    const method = String(init?.method ?? 'GET').toUpperCase();
    if (url.endsWith('com.atproto.server.createSession') || url.includes('/xrpc/com.atproto.server.createSession')) {
      return json(200, { accessJwt: 'e2e-bsky-token', did: 'did:plc:e2e', handle: 'mmg.e2e.bsky.social' });
    }
    if (url.includes('com.atproto.repo.createRecord')) {
      const body = parseBody(init?.body);
      const text = String((body.record as { text?: string } | undefined)?.text ?? '');
      const uri = `at://did:plc:e2e/app.bsky.feed.post/e2e-${posts.size + 1}`;
      posts.set(uri, { id: uri, text, url: `https://bsky.app/profile/mmg.e2e.bsky.social/post/e2e-${posts.size + 1}` });
      return json(200, { uri, cid: 'e2e-cid' });
    }
    if (url.includes('com.atproto.repo.getRecord')) {
      const target = new URL(url);
      const uri = `at://${target.searchParams.get('repo')}/${target.searchParams.get('collection')}/${target.searchParams.get('rkey')}`;
      const post = posts.get(uri);
      return post
        ? json(200, { uri, value: { text: post.text } })
        : json(404, { error: 'NotFound' });
    }
    if (url.includes('com.atproto.repo.listRecords')) {
      return json(200, {
        records: [...posts.values()].map((post) => ({ uri: post.id, value: { text: post.text } })),
      });
    }
    if (url.includes('/api/v1/accounts/verify_credentials')) {
      return json(200, { id: 'e2e-masto', username: 'mmg', acct: 'mmg@social.example', url: 'https://social.example/@mmg' });
    }
    if (url.endsWith('/api/v1/statuses') && method === 'POST') {
      const body = parseBody(init?.body);
      const id = `e2e-status-${posts.size + 1}`;
      const statusUrl = `https://social.example/@mmg/${id}`;
      posts.set(id, { id, text: String(body.status ?? ''), url: statusUrl });
      return json(200, { id, url: statusUrl, content: body.status });
    }
    if (url.includes('/api/v1/statuses/')) {
      const id = url.split('/api/v1/statuses/')[1]?.split('?')[0] ?? '';
      const post = posts.get(id);
      return post ? json(200, { id: post.id, url: post.url, content: post.text }) : json(404, { error: 'Record not found' });
    }
    if (url.includes('/api/v1/accounts/') && url.includes('/statuses')) {
      return json(200, [...posts.values()].map((post) => ({ id: post.id, url: post.url, content: post.text })));
    }
    if (url.includes('api.linkedin.com/v2/userinfo') || url.includes('api.linkedin.com/rest/me')) {
      return json(200, { sub: 'e2e-person', name: 'E2E Person', id: 'e2e-person' });
    }
    if (url.includes('api.linkedin.com/rest/posts') && method === 'POST') {
      const id = `urn:li:share:e2e-${posts.size + 1}`;
      const body = parseBody(init?.body);
      posts.set(id, { id, text: String(body.commentary ?? ''), url: `https://www.linkedin.com/feed/update/${id}` });
      return json(201, {}, { 'x-restli-id': id });
    }
    if (url.includes('api.linkedin.com/rest/posts/')) {
      const id = decodeURIComponent(url.split('/rest/posts/')[1]?.split('?')[0] ?? '');
      const post = posts.get(id);
      return post ? json(200, { id: post.id, commentary: post.text }) : json(404, { message: 'Not found' });
    }
    if (url.includes('graph.threads.net') && url.includes('/threads') && !url.includes('threads_publish') && method === 'GET') {
      return json(200, { data: [...posts.values()].map((post) => ({ id: post.id, text: post.text, permalink: post.url })) });
    }
    if (url.includes('graph.threads.net') && method === 'GET' && !url.includes('/threads')) {
      return json(200, { id: 'e2e-threads', username: 'mmg_e2e' });
    }
    if (url.includes('graph.threads.net') && url.includes('/threads_publish')) {
      const id = `e2e-thread-${posts.size + 1}`;
      posts.set(id, { id, text: 'e2e', url: `https://www.threads.net/@mmg_e2e/post/${id}` });
      return json(200, { id });
    }
    if (url.includes('graph.threads.net') && url.includes('/threads')) {
      return json(200, { id: `e2e-thread-container-${posts.size + 1}` });
    }
    if (url.includes('graph.facebook.com') && url.includes('/media_publish')) {
      const id = `e2e-ig-${posts.size + 1}`;
      posts.set(id, { id, text: 'e2e', url: `https://www.instagram.com/p/${id}` });
      return json(200, { id });
    }
    if (url.includes('graph.facebook.com') && url.includes('/media') && method === 'POST') {
      return json(200, { id: `e2e-ig-container-${posts.size + 1}` });
    }
    if (url.includes('graph.facebook.com') && method === 'GET') {
      return json(200, { id: 'e2e-ig', username: 'mmg.e2e' });
    }
    return json(404, { error: 'e2e-unhandled', url });
  };
}

function parseBody(body: unknown): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}
