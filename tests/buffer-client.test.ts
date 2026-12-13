import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUFFER_GRAPHQL_ENDPOINT,
  BufferClient,
} from '../apps/desktop/src/main/bufferClient.js';
import { BufferRequestGate } from '../apps/desktop/src/main/bufferRequestGate.js';

const fixtures = JSON.parse(
  fs.readFileSync(
    path.resolve(
      'packages/domain/src/marketing/__fixtures__/buffer-contract-responses.json',
    ),
    'utf8',
  ),
) as {
  cases: Array<{
    name: string;
    httpStatus: number | null;
    body: unknown;
    headers?: {
      rateLimit?: string[];
      rateLimitPolicy?: string[];
      retryAfter?: string;
    };
  }>;
};

function responseFor(name: string): Response {
  const fixture = fixtures.cases.find((candidate) => candidate.name === name)!;
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (fixture.headers?.rateLimit) {
    headers.set('RateLimit', fixture.headers.rateLimit.join(', '));
  }
  if (fixture.headers?.rateLimitPolicy) {
    headers.set('RateLimit-Policy', fixture.headers.rateLimitPolicy.join(', '));
  }
  if (fixture.headers?.retryAfter) headers.set('Retry-After', fixture.headers.retryAfter);
  return new Response(JSON.stringify(fixture.body), {
    status: fixture.httpStatus ?? 500,
    headers,
  });
}

describe('Buffer fixed-endpoint client', () => {
  it('discovers an account with redacted rate-limit metadata', async () => {
    let request: RequestInit | undefined;
    const client = new BufferClient({
      fetchImpl: async (url, init) => {
        expect(url).toBe(BUFFER_GRAPHQL_ENDPOINT);
        request = init;
        return responseFor('organizations-success');
      },
    });
    const result = await client.getAccount('secret-test-key');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe('buf_account_fixture');
      expect(result.rateLimit?.windows[0]).toMatchObject({ remaining: 98 });
    }
    expect(String(request?.body)).toContain('GetOrganizations');
    expect((request?.headers as Record<string, string>).Authorization).toBe(
      'Bearer secret-test-key',
    );
    expect(JSON.stringify(result)).not.toContain('secret-test-key');
  });

  it('sends only the selected organization to destination discovery', async () => {
    const client = new BufferClient({
      fetchImpl: async (_url, init) => {
        expect(String(init?.body)).toContain('"organizationId":"buf_org_mmg"');
        return responseFor('channels-success');
      },
    });
    const result = await client.getChannels('secret', 'buf_org_mmg');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(2);
  });

  it('requests and parses post metrics with their effective timestamp', async () => {
    let body = '';
    const client = new BufferClient({
      fetchImpl: async (_url, init) => {
        body = String(init?.body);
        return responseFor('sent-post-with-metrics');
      },
    });

    const result = await client.getPost('secret', 'buf_post_sent_fixture');

    expect(body).toContain('metrics { type name value unit }');
    expect(body).toContain('metricsUpdatedAt');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.metricsUpdatedAt).toBe(
        '2026-09-15T02:30:00.000Z',
      );
      expect(result.value.metrics).toHaveLength(4);
      expect(result.value.metrics?.[0]).toEqual({
        type: 'impressions',
        name: 'Impressions',
        value: 842,
        unit: 'count',
      });
    }
  });

  it('sends complete create and edit variables, including explicit media clearing', async () => {
    const requests: Array<Record<string, unknown>> = [];
    const client = new BufferClient({
      fetchImpl: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        const query = String((requests.at(-1) as { query?: string }).query ?? '');
        const field = query.includes('CreatePost') ? 'createPost' : 'editPost';
        return new Response(
          JSON.stringify({
            data: {
              [field]: {
                __typename: 'PostActionSuccess',
                post: {
                  id: 'post-1',
                  channelId: 'channel-1',
                  channelService: 'linkedin',
                  text: 'Copy',
                  status: 'scheduled',
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    expect(
      await client.createPost('secret', {
        text: 'Copy',
        channelId: 'channel-1',
        mode: 'customScheduled',
        dueAt: '2026-10-01T02:00:00.000Z',
        aiAssisted: true,
      }),
    ).toMatchObject({ ok: true });
    expect(
      (requests[0] as { variables: { input: Record<string, unknown> } }).variables.input,
    ).toMatchObject({
      schedulingType: 'automatic',
      mode: 'customScheduled',
      aiAssisted: true,
    });

    expect(
      await client.editPost('secret', {
        id: 'post-1',
        text: 'Copy',
        dueAt: '2026-10-02T02:00:00.000Z',
        mediaUrls: [],
      }),
    ).toMatchObject({ ok: true });
    expect(
      (requests[1] as { variables: { input: Record<string, unknown> } }).variables.input,
    ).toMatchObject({
      mode: 'customScheduled',
      dueAt: '2026-10-02T02:00:00.000Z',
      assets: [],
    });
  });

  it('normalizes delete GraphQL errors and follows bounded post pagination', async () => {
    const deleteClient = new BufferClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            errors: [
              {
                message: 'Unauthorized',
                extensions: { code: 'UNAUTHENTICATED' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    expect(await deleteClient.deletePost('secret', 'post-1')).toMatchObject({
      ok: false,
      error: { code: 'invalid_credentials' },
    });

    let page = 0;
    const cursors: unknown[] = [];
    const listClient = new BufferClient({
      fetchImpl: async (_url, init) => {
        const request = JSON.parse(String(init?.body)) as {
          variables: { after: unknown };
        };
        cursors.push(request.variables.after);
        page += 1;
        return new Response(
          JSON.stringify({
            data: {
              posts: {
                edges: [
                  {
                    node: {
                      id: `post-${page}`,
                      channelId: 'channel-1',
                      channelService: 'linkedin',
                      text: `Copy ${page}`,
                      status: 'scheduled',
                    },
                  },
                ],
                pageInfo: {
                  hasNextPage: page === 1,
                  endCursor: page === 1 ? 'cursor-1' : 'cursor-2',
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    const listed = await listClient.listPosts('secret', {
      organizationId: 'org-1',
      channelId: 'channel-1',
      from: '2026-09-01T00:00:00.000Z',
      to: '2026-10-01T00:00:00.000Z',
    });
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.value.map((post) => post.id)).toEqual(['post-1', 'post-2']);
    expect(cursors).toEqual([null, 'cursor-1']);
  });

  it('normalizes invalid credentials and timeouts without leaking secrets', async () => {
    const invalid = new BufferClient({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            errors: [{ message: 'Unauthorized', extensions: { code: 'UNAUTHENTICATED' } }],
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    expect(await invalid.getAccount('do-not-leak')).toMatchObject({
      ok: false,
      error: { code: 'invalid_credentials' },
    });

    const timeout = new BufferClient({
      timeoutMs: 5,
      fetchImpl: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    });
    const result = await timeout.getAccount('do-not-leak');
    expect(result).toMatchObject({ ok: false, error: { code: 'timeout' } });
    expect(JSON.stringify(result)).not.toContain('do-not-leak');
  });

  it('refuses a live Buffer call from tests unless explicitly opted in', async () => {
    const previous = process.env.MMG_BUFFER_LIVE;
    delete process.env.MMG_BUFFER_LIVE;
    const result = await new BufferClient().getAccount('secret');
    if (previous === undefined) delete process.env.MMG_BUFFER_LIVE;
    else process.env.MMG_BUFFER_LIVE = previous;
    expect(result).toMatchObject({ ok: false, error: { code: 'network' } });
    expect(result.ok ? '' : result.error.message).toContain('MMG_BUFFER_LIVE=1');
  });

  it('stops nonessential calls when Buffer reports 429 and still records the quota headers', async () => {
    const gate = new BufferRequestGate();
    let calls = 0;
    const now = new Date('2026-09-16T00:00:00.000Z');
    const client = new BufferClient({
      gate,
      now: () => now,
      fetchImpl: async () => {
        calls += 1;
        return new Response(JSON.stringify({ errors: [{ message: 'Slow down' }] }), {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '120',
            RateLimit: '"requests";r=0;t=120',
            'RateLimit-Policy': '"requests";q=100;w=3600',
          },
        });
      },
    });
    const limited = await client.getChannels('secret', 'org');
    expect(limited.ok).toBe(false);
    expect(calls).toBe(1);
    expect(gate.snapshot(now.getTime()).rateLimit?.windows[0]).toMatchObject({
      name: 'requests',
      remaining: 0,
      limit: 100,
      resetSeconds: 120,
    });
    const blocked = await client.createPost('secret', { text: 'Hello', channelId: 'channel', mode: 'shareNow' });
    expect(blocked).toMatchObject({ ok: false, error: { code: 'rate_limited' } });
    expect(calls).toBe(1);
    expect(gate.snapshot(now.getTime()).sessionSuppressed).toBe(1);
  });

  it('keeps an explicit publish available while skipping queue reads near the quota reserve', async () => {
    const gate = new BufferRequestGate();
    let now = new Date('2026-09-16T00:00:00.000Z');
    let calls = 0;
    const client = new BufferClient({
      gate,
      now: () => now,
      fetchImpl: async () => {
        calls += 1;
        return responseFor('organizations-success');
      },
    });
    gate.note({ windows: [{ name: 'requests', remaining: 5, limit: 100, resetSeconds: 60, windowSeconds: 3600 }] }, now);
    const skipped = await client.getAccount('secret');
    expect(skipped).toMatchObject({ ok: false, error: { code: 'rate_limited' } });
    expect(calls).toBe(0);
    const published = await client.createPost('secret', { text: 'Hello', channelId: 'channel', mode: 'shareNow' });
    expect(calls).toBe(1);
    expect(published.ok).toBe(false);

    now = new Date(now.getTime() + 60_000);
    const resumed = await client.getAccount('secret');
    expect(resumed.ok).toBe(true);
    expect(calls).toBe(2);
  });

  it('serializes concurrent Buffer requests through one gate', async () => {
    const gate = new BufferRequestGate();
    let inFlight = 0;
    let maxInFlight = 0;
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const client = new BufferClient({
      gate,
      fetchImpl: async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await held;
        inFlight -= 1;
        return responseFor('organizations-success');
      },
    });
    const first = client.getAccount('secret');
    const second = client.getAccount('secret');
    await Promise.resolve();
    expect(maxInFlight).toBe(1);
    release?.();
    await Promise.all([first, second]);
    expect(maxInFlight).toBe(1);
    expect(gate.snapshot().sessionRequests).toBe(2);
  });
});
