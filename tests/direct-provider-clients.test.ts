import { describe, expect, it } from 'vitest';
import {
  createBlueskyClient,
  createInstagramClient,
  createLinkedInClient,
  createMastodonClient,
  createThreadsClient,
} from '../apps/desktop/src/main/directProviderClients.js';

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

describe('direct provider clients', () => {
  it('creates a Bluesky post and uploads images with alt text', async () => {
    const calls: string[] = [];
    const client = createBlueskyClient(async (url, init) => {
      const target = String(url);
      calls.push(target);
      if (target.endsWith('createSession')) return json(200, { accessJwt: 'session-token', did: 'did:plc:fixture' });
      if (target === 'https://cdn.example/cover.jpg') return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
      if (target.endsWith('uploadBlob')) {
        expect(init?.headers).toMatchObject({ authorization: 'Bearer session-token' });
        return json(200, { blob: { ref: { $link: 'bafy' }, mimeType: 'image/jpeg', size: 3 } });
      }
      const record = JSON.parse(String(init?.body)) as { record: { embed?: { images?: Array<{ alt: string }> } } };
      expect(record.record.embed?.images?.[0]?.alt).toBe('Cover');
      return json(200, { uri: 'at://did:plc:fixture/app.bsky.feed.post/abc', cid: 'cid' });
    });
    const result = await client.publish({
      identifier: 'mmg.bsky.social',
      appPassword: 'app-password',
      title: 'Agency',
      createdAt: '2026-11-01T00:00:00.000Z',
      request: { text: 'Hello', images: [{ url: 'https://cdn.example/cover.jpg', alt: 'Cover' }] },
    });
    expect(result).toMatchObject({ ok: true, value: { uri: 'at://did:plc:fixture/app.bsky.feed.post/abc' } });
    expect(calls).toContain('https://bsky.social/xrpc/com.atproto.repo.uploadBlob');
  });

  it('classifies Bluesky credential, rate-limit, validation, and indeterminate failures', async () => {
    const rejected = await createBlueskyClient(async () => json(401, { error: 'AuthenticationRequired' })).publish({
      identifier: 'mmg.bsky.social',
      appPassword: 'nope',
      title: 'Agency',
      createdAt: '2026-11-01T00:00:00.000Z',
      request: { text: 'Hello', images: [] },
    });
    expect(rejected).toMatchObject({ ok: false, code: 'invalid_credentials' });

    const limited = await createBlueskyClient(async (url) => {
      if (String(url).endsWith('createSession')) return json(200, { accessJwt: 'token', did: 'did:plc:fixture' });
      return json(429, { error: 'RateLimit' });
    }).publish({
      identifier: 'mmg.bsky.social',
      appPassword: 'app-password',
      title: 'Agency',
      createdAt: '2026-11-01T00:00:00.000Z',
      request: { text: 'Hello', images: [] },
    });
    expect(limited).toMatchObject({ ok: false, code: 'rate_limited' });

    const invalid = await createBlueskyClient(async (url) => {
      if (String(url).endsWith('createSession')) return json(200, { accessJwt: 'token', did: 'did:plc:fixture' });
      return json(400, { message: 'InvalidRequest bearer leaked' });
    }).publish({
      identifier: 'mmg.bsky.social',
      appPassword: 'app-password',
      title: 'Agency',
      createdAt: '2026-11-01T00:00:00.000Z',
      request: { text: 'Hello', images: [] },
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.code).toBe('provider_validation');
      expect(invalid.message).not.toMatch(/leaked/);
    }

    const lost = await createBlueskyClient(async (url) => {
      if (String(url).endsWith('createSession')) return json(200, { accessJwt: 'token', did: 'did:plc:fixture' });
      throw new Error('socket hang up');
    }).publish({
      identifier: 'mmg.bsky.social',
      appPassword: 'app-password',
      title: 'Agency',
      createdAt: '2026-11-01T00:00:00.000Z',
      request: { text: 'Hello', images: [] },
    });
    expect(lost).toMatchObject({ ok: false, code: 'indeterminate' });
  });

  it('inspects a Bluesky session and reconciles a stored URI without publishing again', async () => {
    const client = createBlueskyClient(async (url) => {
      const target = String(url);
      if (target.includes('createSession')) return json(200, { accessJwt: 'token', did: 'did:plc:fixture', handle: 'mmg.bsky.social' });
      if (target.includes('getRecord')) return json(200, { uri: 'at://did:plc:fixture/app.bsky.feed.post/abc', value: { text: 'Hello' } });
      throw new Error(`unexpected ${target}`);
    });
    const identity = await client.inspect({ identifier: 'mmg.bsky.social', appPassword: 'app-password' });
    expect(identity).toMatchObject({ ok: true, value: { id: 'did:plc:fixture' } });
    await expect(client.getPost({
      identifier: 'mmg.bsky.social',
      appPassword: 'app-password',
      uri: 'at://did:plc:fixture/app.bsky.feed.post/abc',
    })).resolves.toMatchObject({ kind: 'found', match: { remotePostId: 'at://did:plc:fixture/app.bsky.feed.post/abc' } });
  });

  it('treats a missing Mastodon id as absent and a timeout as indeterminate lookup', async () => {
    const missing = await createMastodonClient(async () => json(404, { error: 'Record not found' })).getPost({
      instanceUrl: 'https://social.example',
      accessToken: 'token',
      id: 'missing',
    });
    expect(missing).toMatchObject({ kind: 'absent' });
    const lost = await createMastodonClient(async () => {
      throw new Error('socket hang up');
    }).getPost({
      instanceUrl: 'https://social.example',
      accessToken: 'token',
      id: 'status-1',
    });
    expect(lost).toMatchObject({ kind: 'network' });
  });

  it('posts to Mastodon with a described image and rejects a bad token', async () => {
    const posted = await createMastodonClient(async (url, init) => {
      const target = String(url);
      if (target === 'https://cdn.example/cover.jpg') return new Response(new Uint8Array([1]), { status: 200 });
      if (target.endsWith('/api/v2/media')) return json(200, { id: 'media-1' });
      const body = JSON.parse(String(init?.body));
      expect(body.media_ids).toEqual(['media-1']);
      expect((init?.headers as Record<string, string>)['idempotency-key']).toBe('mcc-promo-1-abc');
      return json(200, { id: 'status-1', url: 'https://social.example/@mmg/status-1' });
    }).publish({
      instanceUrl: 'https://social.example',
      accessToken: 'token',
      request: { text: 'Hello', images: [{ url: 'https://cdn.example/cover.jpg', alt: 'Cover' }] },
      idempotencyKey: 'mcc-promo-1-abc',
    });
    expect(posted).toMatchObject({ ok: true, value: { id: 'status-1' } });

    const rejected = await createMastodonClient(async () => json(401, { error: 'unauthorized' })).publish({
      instanceUrl: 'https://social.example',
      accessToken: 'nope',
      request: { text: 'Hello', images: [] },
    });
    expect(rejected).toMatchObject({ ok: false, code: 'invalid_credentials' });
  });

  it('refuses LinkedIn organization authors and reads the person post id', async () => {
    const organization = await createLinkedInClient(async () => {
      throw new Error('should not call');
    }).publish({
      accessToken: 'token',
      authorUrn: 'urn:li:organization:1',
      request: { text: 'Hello', images: [] },
    });
    expect(organization).toMatchObject({ ok: false, code: 'provider_validation' });

    const person = await createLinkedInClient(async () => json(201, {}, { 'x-restli-id': 'urn:li:share:1' })).publish({
      accessToken: 'token',
      authorUrn: 'urn:li:person:fixture',
      request: { text: 'Hello', images: [] },
    });
    expect(person).toMatchObject({ ok: true, value: { id: 'urn:li:share:1' } });

    const images = await createLinkedInClient(async () => json(201, {})).publish({
      accessToken: 'token',
      authorUrn: 'urn:li:person:fixture',
      request: { text: 'Hello', images: [{ url: 'https://cdn.example/cover.jpg', alt: 'Cover' }] },
    });
    expect(images).toMatchObject({ ok: false, code: 'provider_validation' });
  });

  it('creates then publishes a Threads text container', async () => {
    const client = createThreadsClient(async (url) => {
      const target = String(url);
      if (target.includes('/threads_publish')) return json(200, { id: 'thread-2' });
      return json(200, { id: 'thread-1' });
    });
    const result = await client.publish({
      accessToken: 'token',
      userId: 'me',
      request: { text: 'Hello', images: [] },
    });
    expect(result).toMatchObject({ ok: true, value: { id: 'thread-2' } });
  });

  it('refuses Instagram without an image and publishes a container when one exists', async () => {
    const missing = await createInstagramClient(async () => json(200, {})).publish({
      accessToken: 'token',
      userId: '1784',
      request: { text: 'Caption', images: [] },
    });
    expect(missing).toMatchObject({ ok: false, code: 'provider_validation' });
    const client = createInstagramClient(async (url) => {
      const target = String(url);
      if (target.includes('media_publish')) return json(200, { id: 'ig-2' });
      return json(200, { id: 'ig-1' });
    });
    const result = await client.publish({
      accessToken: 'token',
      userId: '1784',
      request: { text: 'Caption', images: [{ url: 'https://cdn.example/cover.jpg', alt: 'Cover' }] },
    });
    expect(result).toMatchObject({ ok: true, value: { id: 'ig-2' } });
  });
});
