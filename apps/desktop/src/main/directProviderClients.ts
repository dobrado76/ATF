import {
  buildBlueskyPost,
  buildInstagramContainer,
  buildLinkedInPost,
  buildMastodonStatus,
  buildThreadsContainer,
  parseAtUri,
  type DirectPublishRequest,
  type DirectRemoteLookup,
  type DirectRemoteMatch,
} from '@mmg/domain';
import { createDirectE2eFetch } from './directProviderE2eMock.js';

export type DirectClientResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: 'invalid_credentials' | 'rate_limited' | 'provider_validation' | 'network' | 'indeterminate' | 'provider_error'; message: string };

export type DirectIdentity = {
  id: string;
  handle?: string;
  displayName?: string;
  permissions: string[];
  destinations: string[];
};

type FetchLike = typeof fetch;

export function createDirectFetch(): FetchLike {
  if (process.env.MMG_E2E_DIRECT_MOCK === '1' && typeof process.env.MMG_E2E_LIBRARY_ROOT === 'string') {
    return createDirectE2eFetch();
  }
  return fetch;
}

function safeMessage(status: number, body: string): string {
  const text = body.replace(/bearer\s+\S+/gi, 'bearer [redacted]').slice(0, 300);
  return `Provider responded ${status}. ${text}`;
}

async function readBody(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

export function createBlueskyClient(fetchImpl: FetchLike = createDirectFetch()) {
  const session = async (identifier: string, appPassword: string) => {
    let sessionResponse: Response;
    try {
      sessionResponse = await fetchImpl('https://bsky.social/xrpc/com.atproto.server.createSession', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identifier, password: appPassword }),
      });
    } catch (error) {
      return { ok: false as const, code: 'network' as const, message: error instanceof Error ? error.message : 'Bluesky network error' };
    }
    const sessionText = await readBody(sessionResponse);
    if (sessionResponse.status === 401) return { ok: false as const, code: 'invalid_credentials' as const, message: 'Bluesky rejected the app password.' };
    if (!sessionResponse.ok) return { ok: false as const, code: 'provider_error' as const, message: safeMessage(sessionResponse.status, sessionText) };
    const parsed = JSON.parse(sessionText) as { accessJwt?: string; did?: string; handle?: string };
    if (!parsed.accessJwt || !parsed.did) {
      return { ok: false as const, code: 'provider_error' as const, message: 'Bluesky session did not include an access token.' };
    }
    return { ok: true as const, value: parsed as { accessJwt: string; did: string; handle?: string } };
  };

  return {
    async inspect(input: { identifier: string; appPassword: string }): Promise<DirectClientResult<DirectIdentity>> {
      const opened = await session(input.identifier, input.appPassword);
      if (!opened.ok) return opened;
      return {
        ok: true,
        value: {
          id: opened.value.did,
          handle: opened.value.handle ?? input.identifier,
          permissions: ['create post'],
          destinations: [opened.value.handle ?? input.identifier],
        },
      };
    },
    async getPost(input: { identifier: string; appPassword: string; uri: string }): Promise<DirectRemoteLookup> {
      const opened = await session(input.identifier, input.appPassword);
      if (!opened.ok) {
        return opened.code === 'network'
          ? { kind: 'network', message: opened.message }
          : { kind: 'unauthorized', message: opened.message };
      }
      const parsed = parseAtUri(input.uri);
      if (!parsed) return { kind: 'absent', message: 'The stored Bluesky URI is not a valid AT URI.' };
      try {
        const response = await fetchImpl(
          `https://bsky.social/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(parsed.repo)}&collection=${encodeURIComponent(parsed.collection)}&rkey=${encodeURIComponent(parsed.rkey)}`,
          { headers: { authorization: `Bearer ${opened.value.accessJwt}` } },
        );
        if (response.status === 404) return { kind: 'absent', message: 'Bluesky has no record at the stored URI.' };
        if (response.status === 401) return { kind: 'unauthorized', message: 'Bluesky rejected the app password during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const body = JSON.parse(await readBody(response)) as { uri?: string; value?: { text?: string } };
        return {
          kind: 'found',
          match: { remotePostId: body.uri ?? input.uri, remoteStatus: 'sent', text: body.value?.text },
        };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Bluesky lookup failed.' };
      }
    },
    async searchRecent(input: { identifier: string; appPassword: string; text: string }): Promise<DirectRemoteLookup> {
      const opened = await session(input.identifier, input.appPassword);
      if (!opened.ok) {
        return opened.code === 'network'
          ? { kind: 'network', message: opened.message }
          : { kind: 'unauthorized', message: opened.message };
      }
      try {
        const response = await fetchImpl(
          `https://bsky.social/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(opened.value.did)}&collection=app.bsky.feed.post&limit=20`,
          { headers: { authorization: `Bearer ${opened.value.accessJwt}` } },
        );
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const body = JSON.parse(await readBody(response)) as { records?: Array<{ uri?: string; value?: { text?: string } }> };
        const matches = (body.records ?? [])
          .filter((record) => (record.value?.text ?? '').includes(input.text.slice(0, 80)))
          .map((record) => ({ remotePostId: record.uri ?? '', text: record.value?.text, remoteStatus: 'sent' }))
          .filter((record) => record.remotePostId);
        if (matches.length === 1 && matches[0]) return { kind: 'found', match: matches[0] };
        if (matches.length > 1) return { kind: 'ambiguous', matches, message: `${matches.length} recent Bluesky posts match the submitted text.` };
        return { kind: 'empty', message: 'No recent Bluesky post matched the submitted text. The create may still have succeeded.' };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Bluesky search failed.' };
      }
    },
    async publish(input: {
      identifier: string;
      appPassword: string;
      request: DirectPublishRequest;
      title: string;
      createdAt: string;
    }): Promise<DirectClientResult<{ uri: string; cid: string }>> {
      let sessionResponse: Response;
      try {
        sessionResponse = await fetchImpl('https://bsky.social/xrpc/com.atproto.server.createSession', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ identifier: input.identifier, password: input.appPassword }),
        });
      } catch (error) {
        return { ok: false, code: 'network', message: error instanceof Error ? error.message : 'Bluesky network error' };
      }
      const sessionText = await readBody(sessionResponse);
      if (sessionResponse.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Bluesky rejected the app password.' };
      if (!sessionResponse.ok) return { ok: false, code: 'provider_error', message: safeMessage(sessionResponse.status, sessionText) };
      const session = JSON.parse(sessionText) as { accessJwt?: string; did?: string };
      if (!session.accessJwt || !session.did) {
        return { ok: false, code: 'provider_error', message: 'Bluesky session did not include an access token.' };
      }
      const record = buildBlueskyPost({ ...input.request, createdAt: input.createdAt, title: input.title });
      if (input.request.images.length > 0) {
        const images: Array<{ alt: string; image: Record<string, unknown> }> = [];
        for (const image of input.request.images.slice(0, 4)) {
          let downloaded: Response;
          try {
            downloaded = await fetchImpl(image.url);
          } catch {
            return { ok: false, code: 'provider_validation', message: 'Bluesky could not fetch an image. The post was not created.' };
          }
          if (!downloaded.ok) {
            return { ok: false, code: 'provider_validation', message: 'Bluesky could not fetch an image. The post was not created.' };
          }
          const contentType = downloaded.headers.get('content-type') ?? 'application/octet-stream';
          const bytes = await downloaded.arrayBuffer();
          let uploaded: Response;
          try {
            uploaded = await fetchImpl('https://bsky.social/xrpc/com.atproto.repo.uploadBlob', {
              method: 'POST',
              headers: {
                authorization: `Bearer ${session.accessJwt}`,
                'content-type': contentType,
              },
              body: bytes,
            });
          } catch {
            return { ok: false, code: 'indeterminate', message: 'Bluesky did not confirm whether an image upload finished.' };
          }
          const uploadedText = await readBody(uploaded);
          if (!uploaded.ok) return { ok: false, code: 'provider_validation', message: safeMessage(uploaded.status, uploadedText) };
          const blob = (JSON.parse(uploadedText) as { blob?: Record<string, unknown> }).blob;
          if (!blob) return { ok: false, code: 'provider_validation', message: 'Bluesky image upload returned no blob. The post was not created.' };
          images.push({ alt: image.alt, image: blob });
        }
        record.embed = { $type: 'app.bsky.embed.images', images };
      }
      let createResponse: Response;
      try {
        createResponse = await fetchImpl('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${session.accessJwt}`,
          },
          body: JSON.stringify({ repo: session.did, collection: 'app.bsky.feed.post', record }),
        });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'Bluesky did not confirm whether the post was created.' };
      }
      const createText = await readBody(createResponse);
      if (createResponse.status === 429) return { ok: false, code: 'rate_limited', message: 'Bluesky rate limit.' };
      if (!createResponse.ok) return { ok: false, code: 'provider_validation', message: safeMessage(createResponse.status, createText) };
      const created = JSON.parse(createText) as { uri?: string; cid?: string };
      if (!created.uri) return { ok: false, code: 'indeterminate', message: 'Bluesky create response had no record uri.' };
      return { ok: true, value: { uri: created.uri, cid: created.cid ?? '' } };
    },
  };
}

export function createMastodonClient(fetchImpl: FetchLike = createDirectFetch()) {
  return {
    async inspect(input: { instanceUrl: string; accessToken: string }): Promise<DirectClientResult<DirectIdentity>> {
      const origin = input.instanceUrl.replace(/\/$/, '');
      try {
        const response = await fetchImpl(`${origin}/api/v1/accounts/verify_credentials`, {
          headers: { authorization: `Bearer ${input.accessToken}` },
        });
        const text = await readBody(response);
        if (response.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Mastodon rejected the access token.' };
        if (!response.ok) return { ok: false, code: 'provider_error', message: safeMessage(response.status, text) };
        const account = JSON.parse(text) as { id?: string; username?: string; acct?: string; url?: string };
        return {
          ok: true,
          value: {
            id: account.id ?? origin,
            handle: account.acct ?? account.username,
            displayName: account.username,
            permissions: ['write:statuses', 'write:media'],
            destinations: [account.url ?? origin],
          },
        };
      } catch (error) {
        return { ok: false, code: 'network', message: error instanceof Error ? error.message : 'Mastodon network error' };
      }
    },
    async getPost(input: { instanceUrl: string; accessToken: string; id: string }): Promise<DirectRemoteLookup> {
      const origin = input.instanceUrl.replace(/\/$/, '');
      try {
        const response = await fetchImpl(`${origin}/api/v1/statuses/${encodeURIComponent(input.id)}`, {
          headers: { authorization: `Bearer ${input.accessToken}` },
        });
        if (response.status === 404) return { kind: 'absent', message: 'Mastodon has no status at the stored id.' };
        if (response.status === 401) return { kind: 'unauthorized', message: 'Mastodon rejected the access token during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const status = JSON.parse(await readBody(response)) as { id?: string; url?: string; content?: string };
        if (!status.id) return { kind: 'absent', message: 'Mastodon status response had no id.' };
        return { kind: 'found', match: { remotePostId: status.id, url: status.url, text: status.content, remoteStatus: 'sent' } };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Mastodon lookup failed.' };
      }
    },
    async searchRecent(input: { instanceUrl: string; accessToken: string; text: string }): Promise<DirectRemoteLookup> {
      const origin = input.instanceUrl.replace(/\/$/, '');
      const identity = await this.inspect(input);
      if (!identity.ok) {
        return identity.code === 'network'
          ? { kind: 'network', message: identity.message }
          : { kind: 'unauthorized', message: identity.message };
      }
      try {
        const response = await fetchImpl(`${origin}/api/v1/accounts/${encodeURIComponent(identity.value.id)}/statuses?limit=20`, {
          headers: { authorization: `Bearer ${input.accessToken}` },
        });
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const statuses = JSON.parse(await readBody(response)) as Array<{ id?: string; url?: string; content?: string }>;
        const matches = statuses
          .filter((status) => (status.content ?? '').includes(input.text.slice(0, 80)) || input.text.includes(status.id ?? 'no-id'))
          .map((status) => ({ remotePostId: status.id ?? '', url: status.url, text: status.content, remoteStatus: 'sent' }))
          .filter((status) => status.remotePostId);
        if (matches.length === 1 && matches[0]) return { kind: 'found', match: matches[0] };
        if (matches.length > 1) return { kind: 'ambiguous', matches, message: `${matches.length} recent Mastodon statuses may match.` };
        return { kind: 'empty', message: 'No recent Mastodon status matched the submitted text. The create may still have succeeded.' };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Mastodon search failed.' };
      }
    },
    async publish(input: {
      instanceUrl: string;
      accessToken: string;
      request: DirectPublishRequest;
      scheduledAt?: string;
      /** Mastodon retains this for one hour so a retried create does not post twice. */
      idempotencyKey?: string;
    }): Promise<DirectClientResult<{ id: string; url: string }>> {
      const origin = input.instanceUrl.replace(/\/$/, '');
      const body = buildMastodonStatus({ ...input.request, ...(input.scheduledAt ? { scheduledAt: input.scheduledAt } : {}) });
      const mediaIds: string[] = [];
      for (const image of body.media) {
        let downloaded: Response;
        try {
          downloaded = await fetchImpl(image.url);
        } catch {
          return { ok: false, code: 'provider_validation', message: 'Mastodon could not fetch an image. The status was not created.' };
        }
        if (!downloaded.ok) {
          return { ok: false, code: 'provider_validation', message: 'Mastodon could not fetch an image. The status was not created.' };
        }
        const form = new FormData();
        form.append('file', new Blob([await downloaded.arrayBuffer()]), 'image');
        form.append('description', image.description);
        let uploaded: Response;
        try {
          uploaded = await fetchImpl(`${origin}/api/v2/media`, {
            method: 'POST',
            headers: { authorization: `Bearer ${input.accessToken}` },
            body: form,
          });
        } catch {
          return { ok: false, code: 'indeterminate', message: 'Mastodon did not confirm whether a media upload finished.' };
        }
        const uploadedText = await readBody(uploaded);
        if (!uploaded.ok) return { ok: false, code: 'provider_validation', message: safeMessage(uploaded.status, uploadedText) };
        const media = JSON.parse(uploadedText) as { id?: string };
        if (!media.id) return { ok: false, code: 'provider_validation', message: 'Mastodon media upload returned no id. The status was not created.' };
        mediaIds.push(media.id);
      }
      let response: Response;
      try {
        response = await fetchImpl(`${origin}/api/v1/statuses`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${input.accessToken}`,
            ...(input.idempotencyKey ? { 'idempotency-key': input.idempotencyKey } : {}),
          },
          body: JSON.stringify({
            status: body.status,
            ...(body.scheduled_at ? { scheduled_at: body.scheduled_at } : {}),
            ...(mediaIds.length > 0 ? { media_ids: mediaIds } : {}),
          }),
        });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'Mastodon did not confirm whether the status was created.' };
      }
      const text = await readBody(response);
      if (response.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Mastodon rejected the access token.' };
      if (response.status === 429) return { ok: false, code: 'rate_limited', message: 'Mastodon rate limit.' };
      if (!response.ok) return { ok: false, code: 'provider_validation', message: safeMessage(response.status, text) };
      const status = JSON.parse(text) as { id?: string; url?: string };
      if (!status.id) return { ok: false, code: 'indeterminate', message: 'Mastodon response had no status id.' };
      return { ok: true, value: { id: status.id, url: status.url ?? `${origin}/statuses/${status.id}` } };
    },
  };
}

export function createLinkedInClient(fetchImpl: FetchLike = createDirectFetch()) {
  return {
    async inspect(input: { accessToken: string; authorUrn: string }): Promise<DirectClientResult<DirectIdentity>> {
      if (!input.authorUrn.startsWith('urn:li:person:')) {
        return { ok: false, code: 'provider_validation', message: 'LinkedIn organization pages are not authorized. Use a person URN.' };
      }
      try {
        const response = await fetchImpl('https://api.linkedin.com/v2/userinfo', {
          headers: { authorization: `Bearer ${input.accessToken}` },
        });
        const text = await readBody(response);
        if (response.status === 401) return { ok: false, code: 'invalid_credentials', message: 'LinkedIn rejected the access token.' };
        if (!response.ok) return { ok: false, code: 'provider_error', message: safeMessage(response.status, text) };
        const profile = JSON.parse(text) as { sub?: string; name?: string };
        return {
          ok: true,
          value: {
            id: profile.sub ?? input.authorUrn,
            displayName: profile.name,
            permissions: ['w_member_social'],
            destinations: [input.authorUrn],
          },
        };
      } catch (error) {
        return { ok: false, code: 'network', message: error instanceof Error ? error.message : 'LinkedIn network error' };
      }
    },
    async getPost(input: { accessToken: string; id: string }): Promise<DirectRemoteLookup> {
      try {
        const response = await fetchImpl(`https://api.linkedin.com/rest/posts/${encodeURIComponent(input.id)}`, {
          headers: {
            authorization: `Bearer ${input.accessToken}`,
            'linkedin-version': '202601',
            'x-restli-protocol-version': '2.0.0',
          },
        });
        if (response.status === 404) return { kind: 'absent', message: 'LinkedIn has no post at the stored id.' };
        if (response.status === 401) return { kind: 'unauthorized', message: 'LinkedIn rejected the access token during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const post = JSON.parse(await readBody(response)) as { id?: string; commentary?: string };
        return { kind: 'found', match: { remotePostId: post.id ?? input.id, text: post.commentary, remoteStatus: 'sent' } };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'LinkedIn lookup failed.' };
      }
    },
    async searchRecent(): Promise<DirectRemoteLookup> {
      return {
        kind: 'empty',
        message: 'LinkedIn does not expose a personal-post search that is safe to use for reconciliation. The outcome stays indeterminate.',
      };
    },
    async publish(input: {
      accessToken: string;
      authorUrn: string;
      request: DirectPublishRequest;
    }): Promise<DirectClientResult<{ id: string }>> {
      if (!input.authorUrn.startsWith('urn:li:person:')) {
        return { ok: false, code: 'provider_validation', message: 'LinkedIn organization pages are not authorized. Use a person URN.' };
      }
      if (input.request.images.length > 0) {
        return { ok: false, code: 'provider_validation', message: 'LinkedIn image posts are not available until the image upload API is approved. The text was not published.' };
      }
      const body = buildLinkedInPost({ ...input.request, authorUrn: input.authorUrn });
      let response: Response;
      try {
        response = await fetchImpl('https://api.linkedin.com/rest/posts', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${input.accessToken}`,
            'linkedin-version': '202601',
            'x-restli-protocol-version': '2.0.0',
          },
          body: JSON.stringify(body),
        });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'LinkedIn did not confirm whether the post was created.' };
      }
      const text = await readBody(response);
      if (response.status === 401) return { ok: false, code: 'invalid_credentials', message: 'LinkedIn rejected the access token.' };
      if (response.status === 429) return { ok: false, code: 'rate_limited', message: 'LinkedIn rate limit.' };
      if (!response.ok) return { ok: false, code: 'provider_validation', message: safeMessage(response.status, text) };
      const id = response.headers.get('x-restli-id') ?? 'linkedin-post';
      return { ok: true, value: { id } };
    },
  };
}

export function createThreadsClient(fetchImpl: FetchLike = createDirectFetch()) {
  return {
    async inspect(input: { accessToken: string; userId: string }): Promise<DirectClientResult<DirectIdentity>> {
      try {
        const response = await fetchImpl(`https://graph.threads.net/v1.0/${encodeURIComponent(input.userId)}?${new URLSearchParams({
          fields: 'id,username',
          access_token: input.accessToken,
        })}`);
        const text = await readBody(response);
        if (response.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Threads rejected the access token.' };
        if (!response.ok) return { ok: false, code: 'provider_error', message: safeMessage(response.status, text) };
        const profile = JSON.parse(text) as { id?: string; username?: string };
        return {
          ok: true,
          value: {
            id: profile.id ?? input.userId,
            handle: profile.username,
            permissions: ['threads_basic', 'threads_content_publish'],
            destinations: [profile.username ?? input.userId],
          },
        };
      } catch (error) {
        return { ok: false, code: 'network', message: error instanceof Error ? error.message : 'Threads network error' };
      }
    },
    async getPost(input: { accessToken: string; id: string }): Promise<DirectRemoteLookup> {
      try {
        const response = await fetchImpl(`https://graph.threads.net/v1.0/${encodeURIComponent(input.id)}?${new URLSearchParams({
          fields: 'id,text,permalink',
          access_token: input.accessToken,
        })}`);
        if (response.status === 404) return { kind: 'absent', message: 'Threads has no post at the stored id.' };
        if (response.status === 401) return { kind: 'unauthorized', message: 'Threads rejected the access token during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const post = JSON.parse(await readBody(response)) as { id?: string; text?: string; permalink?: string };
        if (!post.id) return { kind: 'absent', message: 'Threads lookup returned no id.' };
        return { kind: 'found', match: { remotePostId: post.id, text: post.text, url: post.permalink, remoteStatus: 'sent' } };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Threads lookup failed.' };
      }
    },
    async searchRecent(input: { accessToken: string; userId: string; text: string }): Promise<DirectRemoteLookup> {
      try {
        const response = await fetchImpl(`https://graph.threads.net/v1.0/${encodeURIComponent(input.userId)}/threads?${new URLSearchParams({
          fields: 'id,text,permalink',
          access_token: input.accessToken,
        })}`);
        if (response.status === 401) return { kind: 'unauthorized', message: 'Threads rejected the access token during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const body = JSON.parse(await readBody(response)) as { data?: Array<{ id?: string; text?: string; permalink?: string }> };
        const matches = (body.data ?? [])
          .filter((post) => (post.text ?? '').includes(input.text.slice(0, 80)))
          .map((post) => ({ remotePostId: post.id ?? '', text: post.text, url: post.permalink, remoteStatus: 'sent' }))
          .filter((post) => post.remotePostId);
        if (matches.length === 1 && matches[0]) return { kind: 'found', match: matches[0] };
        if (matches.length > 1) return { kind: 'ambiguous', matches, message: `${matches.length} recent Threads posts may match.` };
        return { kind: 'empty', message: 'No recent Threads post matched the submitted text. The create may still have succeeded.' };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Threads search failed.' };
      }
    },
    async publish(input: {
      accessToken: string;
      userId: string;
      request: DirectPublishRequest;
    }): Promise<DirectClientResult<{ id: string }>> {
      const container = buildThreadsContainer(input.request);
      if (!container.ok) return { ok: false, code: 'provider_validation', message: container.message };
      const createUrl = `https://graph.threads.net/v1.0/${encodeURIComponent(input.userId)}/threads`;
      let created: Response;
      try {
        created = await fetchImpl(`${createUrl}?${new URLSearchParams({ ...container.body, access_token: input.accessToken })}`, {
          method: 'POST',
        });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'Threads did not confirm whether the container was created.' };
      }
      const createdText = await readBody(created);
      if (created.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Threads rejected the access token.' };
      if (created.status === 429) return { ok: false, code: 'rate_limited', message: 'Threads rate limit.' };
      if (!created.ok) return { ok: false, code: 'provider_validation', message: safeMessage(created.status, createdText) };
      const creation = JSON.parse(createdText) as { id?: string };
      if (!creation.id) return { ok: false, code: 'indeterminate', message: 'Threads response had no container id.' };
      let published: Response;
      try {
        published = await fetchImpl(`https://graph.threads.net/v1.0/${encodeURIComponent(input.userId)}/threads_publish?${new URLSearchParams({
          creation_id: creation.id,
          access_token: input.accessToken,
        })}`, { method: 'POST' });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'Threads did not confirm whether the post was published.' };
      }
      const publishedText = await readBody(published);
      if (!published.ok) return { ok: false, code: 'provider_validation', message: safeMessage(published.status, publishedText) };
      const post = JSON.parse(publishedText) as { id?: string };
      if (!post.id) return { ok: false, code: 'indeterminate', message: 'Threads publish response had no post id.' };
      return { ok: true, value: { id: post.id } };
    },
  };
}

export function createInstagramClient(fetchImpl: FetchLike = createDirectFetch()) {
  return {
    async inspect(input: { accessToken: string; userId: string }): Promise<DirectClientResult<DirectIdentity>> {
      try {
        const response = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(input.userId)}?${new URLSearchParams({
          fields: 'id,username',
          access_token: input.accessToken,
        })}`);
        const text = await readBody(response);
        if (response.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Instagram rejected the access token.' };
        if (!response.ok) return { ok: false, code: 'provider_error', message: safeMessage(response.status, text) };
        const profile = JSON.parse(text) as { id?: string; username?: string };
        return {
          ok: true,
          value: {
            id: profile.id ?? input.userId,
            handle: profile.username,
            permissions: ['instagram_content_publish'],
            destinations: [profile.username ?? input.userId],
          },
        };
      } catch (error) {
        return { ok: false, code: 'network', message: error instanceof Error ? error.message : 'Instagram network error' };
      }
    },
    async getPost(input: { accessToken: string; id: string }): Promise<DirectRemoteLookup> {
      try {
        const response = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(input.id)}?${new URLSearchParams({
          fields: 'id,caption,permalink',
          access_token: input.accessToken,
        })}`);
        if (response.status === 404) return { kind: 'absent', message: 'Instagram has no media at the stored id.' };
        if (response.status === 401) return { kind: 'unauthorized', message: 'Instagram rejected the access token during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const post = JSON.parse(await readBody(response)) as { id?: string; caption?: string; permalink?: string };
        if (!post.id) return { kind: 'absent', message: 'Instagram lookup returned no id.' };
        return { kind: 'found', match: { remotePostId: post.id, text: post.caption, url: post.permalink, remoteStatus: 'sent' } };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Instagram lookup failed.' };
      }
    },
    async searchRecent(input: { accessToken: string; userId: string; text: string }): Promise<DirectRemoteLookup> {
      try {
        const response = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(input.userId)}/media?${new URLSearchParams({
          fields: 'id,caption,permalink',
          access_token: input.accessToken,
        })}`);
        if (response.status === 401) return { kind: 'unauthorized', message: 'Instagram rejected the access token during reconcile.' };
        if (!response.ok) return { kind: 'network', message: safeMessage(response.status, await readBody(response)) };
        const body = JSON.parse(await readBody(response)) as { data?: Array<{ id?: string; caption?: string; permalink?: string }> };
        const matches = (body.data ?? [])
          .filter((post) => (post.caption ?? '').includes(input.text.slice(0, 80)))
          .map((post) => ({ remotePostId: post.id ?? '', text: post.caption, url: post.permalink, remoteStatus: 'sent' }))
          .filter((post) => post.remotePostId);
        if (matches.length === 1 && matches[0]) return { kind: 'found', match: matches[0] };
        if (matches.length > 1) return { kind: 'ambiguous', matches, message: `${matches.length} recent Instagram posts may match.` };
        return { kind: 'empty', message: 'No recent Instagram media matched the submitted text. The create may still have succeeded.' };
      } catch (error) {
        return { kind: 'network', message: error instanceof Error ? error.message : 'Instagram search failed.' };
      }
    },
    async publish(input: {
      accessToken: string;
      userId: string;
      request: DirectPublishRequest;
    }): Promise<DirectClientResult<{ id: string }>> {
      const container = buildInstagramContainer(input.request);
      if (!container.ok) return { ok: false, code: 'provider_validation', message: container.message };
      let created: Response;
      try {
        created = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(input.userId)}/media?${new URLSearchParams({
          ...container.body,
          access_token: input.accessToken,
        })}`, { method: 'POST' });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'Instagram did not confirm whether the container was created.' };
      }
      const createdText = await readBody(created);
      if (created.status === 401) return { ok: false, code: 'invalid_credentials', message: 'Instagram rejected the access token.' };
      if (created.status === 429) return { ok: false, code: 'rate_limited', message: 'Instagram rate limit.' };
      if (!created.ok) return { ok: false, code: 'provider_validation', message: safeMessage(created.status, createdText) };
      const creation = JSON.parse(createdText) as { id?: string };
      if (!creation.id) return { ok: false, code: 'indeterminate', message: 'Instagram response had no container id.' };
      let published: Response;
      try {
        published = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(input.userId)}/media_publish?${new URLSearchParams({
          creation_id: creation.id,
          access_token: input.accessToken,
        })}`, { method: 'POST' });
      } catch {
        return { ok: false, code: 'indeterminate', message: 'Instagram did not confirm whether the post was published.' };
      }
      const publishedText = await readBody(published);
      if (!published.ok) return { ok: false, code: 'provider_validation', message: safeMessage(published.status, publishedText) };
      const post = JSON.parse(publishedText) as { id?: string };
      if (!post.id) return { ok: false, code: 'indeterminate', message: 'Instagram publish response had no media id.' };
      return { ok: true, value: { id: post.id } };
    },
  };
}
