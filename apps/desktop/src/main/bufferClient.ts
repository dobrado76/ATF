import {
  normalizeBufferHttpError,
  parseBufferAccount,
  parseBufferChannels,
  parseBufferDeletePost,
  parseBufferGraphQlError,
  parseBufferPost,
  parseBufferPostAction,
  parseBufferRateLimit,
  type BufferAccount,
  type BufferChannel,
  type BufferPost,
  type BufferRateLimit,
  type TransportResult,
} from '@mmg/domain';
import { BufferRequestGate, bufferOperationFromQuery } from './bufferRequestGate.js';

export const BUFFER_GRAPHQL_ENDPOINT = 'https://api.buffer.com';
export const BUFFER_POST_PAGE_SIZE = 50;
export const BUFFER_POST_MAX_PAGES = 5;

const GET_ORGANIZATIONS = `query GetOrganizations {
  account {
    id
    organizations {
      id
      name
    }
  }
}`;

const GET_CHANNELS = `query GetChannels($input: ChannelsInput!) {
  channels(input: $input) {
    id
    organizationId
    name
    displayName
    service
    avatar
    externalLink
    isQueuePaused
    timezone
    allowedActions
  }
}`;

export interface BufferClientLike {
  getAccount(apiKey: string): Promise<TransportResult<BufferAccount>>;
  getChannels(
    apiKey: string,
    organizationId: string,
  ): Promise<TransportResult<BufferChannel[]>>;
}

export type BufferCreatePostInput = {
  text: string;
  channelId: string;
  mode: 'customScheduled' | 'shareNow';
  dueAt?: string;
  mediaUrls?: string[];
  aiAssisted?: boolean;
};

export type BufferEditPostInput = {
  id: string;
  text: string;
  dueAt?: string;
  mode?: 'customScheduled';
  mediaUrls?: string[];
};

export interface BufferPublishingClientLike {
  createPost(
    apiKey: string,
    input: BufferCreatePostInput,
  ): Promise<TransportResult<BufferPost>>;
  editPost(
    apiKey: string,
    input: BufferEditPostInput,
  ): Promise<TransportResult<BufferPost>>;
  deletePost(apiKey: string, remotePostId: string): Promise<TransportResult<{ id: string }>>;
  getPost(apiKey: string, remotePostId: string): Promise<TransportResult<BufferPost>>;
  listPosts(
    apiKey: string,
    input: { organizationId: string; channelId: string; from: string; to: string },
  ): Promise<TransportResult<BufferPost[]>>;
}

export type BufferClientOptions = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  gate?: BufferRequestGate;
  now?: () => Date;
};

export class BufferClient implements BufferClientLike, BufferPublishingClientLike {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly gate: BufferRequestGate;
  private readonly now: () => Date;

  constructor(options: BufferClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? liveFetch();
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.gate = options.gate ?? new BufferRequestGate();
    this.now = options.now ?? (() => new Date());
  }

  getAccount(apiKey: string): Promise<TransportResult<BufferAccount>> {
    return this.request(apiKey, GET_ORGANIZATIONS, {}, parseBufferAccount);
  }

  getChannels(
    apiKey: string,
    organizationId: string,
  ): Promise<TransportResult<BufferChannel[]>> {
    return this.request(
      apiKey,
      GET_CHANNELS,
      { input: { organizationId } },
      parseBufferChannels,
    );
  }

  async createPost(
    apiKey: string,
    input: BufferCreatePostInput,
  ): Promise<TransportResult<BufferPost>> {
    const result = await this.request(
      apiKey,
      `mutation CreatePost($input: CreatePostInput!) {
        createPost(input: $input) {
          __typename
          ... on PostActionSuccess {
            post { id channelId channelService text status dueAt sentAt externalLink createdAt updatedAt }
          }
          ... on MutationError { message }
        }
      }`,
      {
        input: {
          text: input.text,
          channelId: input.channelId,
          schedulingType: 'automatic',
          mode: input.mode,
          ...(input.dueAt ? { dueAt: input.dueAt } : {}),
          ...(input.aiAssisted === true ? { aiAssisted: true } : {}),
          ...(input.mediaUrls?.length
            ? { assets: input.mediaUrls.map((url) => ({ url })) }
            : {}),
        },
      },
      (body) => parseBufferPostAction(body, 'createPost'),
    );
    return markMutationTimeoutIndeterminate(result);
  }

  async editPost(
    apiKey: string,
    input: BufferEditPostInput,
  ): Promise<TransportResult<BufferPost>> {
    const result = await this.request(
      apiKey,
      `mutation EditPost($input: EditPostInput!) {
        editPost(input: $input) {
          __typename
          ... on PostActionSuccess {
            post { id channelId channelService text status dueAt sentAt externalLink createdAt updatedAt }
          }
          ... on MutationError { message }
        }
      }`,
      {
        input: {
          id: input.id,
          text: input.text,
          ...(input.dueAt
            ? { dueAt: input.dueAt, mode: input.mode ?? 'customScheduled' }
            : {}),
          ...(input.mediaUrls !== undefined
            ? { assets: input.mediaUrls.map((url) => ({ url })) }
            : {}),
        },
      },
      (body) => parseBufferPostAction(body, 'editPost'),
    );
    return markMutationTimeoutIndeterminate(result);
  }

  async deletePost(
    apiKey: string,
    remotePostId: string,
  ): Promise<TransportResult<{ id: string }>> {
    const result = await this.request(
      apiKey,
      `mutation DeletePost($input: DeletePostInput!) {
        deletePost(input: $input) {
          __typename
          ... on DeletePostSuccess { postId }
          ... on MutationError { message }
        }
      }`,
      { input: { id: remotePostId } },
      (body) => parseBufferDeletePost(body, remotePostId),
    );
    return markMutationTimeoutIndeterminate(result);
  }

  getPost(apiKey: string, remotePostId: string): Promise<TransportResult<BufferPost>> {
    return this.request(
      apiKey,
      `query GetPost($id: ID!) {
        post(id: $id) {
          id channelId channelService text status dueAt sentAt externalLink
          createdAt updatedAt error { message supportUrl }
          metrics { type name value unit }
          metricsUpdatedAt
        }
      }`,
      { id: remotePostId },
      (body) => {
        const providerError = parseBufferGraphQlError(body);
        if (providerError) return { ok: false, error: providerError };
        const post = asRecord(asRecord(asRecord(body)?.data)?.post);
        return parseBufferPost(post);
      },
    );
  }

  listPosts(
    apiKey: string,
    input: { organizationId: string; channelId: string; from: string; to: string },
  ): Promise<TransportResult<BufferPost[]>> {
    return this.listPostPages(apiKey, input);
  }

  private async listPostPages(
    apiKey: string,
    input: { organizationId: string; channelId: string; from: string; to: string },
  ): Promise<TransportResult<BufferPost[]>> {
    const collected = new Map<string, BufferPost>();
    let after: string | null = null;
    let latestRateLimit: BufferRateLimit | undefined;
    for (let page = 0; page < BUFFER_POST_MAX_PAGES; page += 1) {
      const result: TransportResult<BufferPostPage> = await this.request<BufferPostPage>(
        apiKey,
        `query FindPosts($input: PostsInput!, $first: Int!, $after: String) {
          posts(input: $input, first: $first, after: $after) {
            edges { node { id channelId channelService text status dueAt sentAt externalLink createdAt updatedAt } }
            pageInfo { endCursor hasNextPage }
          }
        }`,
        {
          first: BUFFER_POST_PAGE_SIZE,
          after,
          input: {
            organizationId: input.organizationId,
            channelIds: [input.channelId],
            from: input.from,
            to: input.to,
          },
        },
        parseBufferPostPage,
      );
      if (!result.ok) return result;
      if (result.rateLimit) latestRateLimit = result.rateLimit;
      for (const post of result.value.posts) collected.set(post.id, post);
      if (!result.value.hasNextPage) {
        return {
          ok: true,
          value: [...collected.values()],
          ...(latestRateLimit ? { rateLimit: latestRateLimit } : {}),
        };
      }
      after = result.value.endCursor;
      if (!after) {
        return {
          ok: false,
          error: {
            code: 'malformed_response',
            message: 'Buffer pagination did not include an end cursor.',
            retryable: false,
          },
          ...(latestRateLimit ? { rateLimit: latestRateLimit } : {}),
        };
      }
    }
    return {
      ok: true,
      value: [...collected.values()],
      ...(latestRateLimit ? { rateLimit: latestRateLimit } : {}),
    };
  }

  private async request<T>(
    apiKey: string,
    query: string,
    variables: Record<string, unknown>,
    parse: (body: unknown) => TransportResult<T>,
  ): Promise<TransportResult<T>> {
    const operation = bufferOperationFromQuery(query);
    const gated = await this.gate.run(operation, () => this.send<T>(apiKey, query, variables, parse), this.now());
    if (!gated.ok) {
      return {
        ok: false,
        error: { code: 'rate_limited', message: gated.message, retryable: true },
      };
    }
    return gated.value;
  }

  private async send<T>(
    apiKey: string,
    query: string,
    variables: Record<string, unknown>,
    parse: (body: unknown) => TransportResult<T>,
  ): Promise<TransportResult<T>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(BUFFER_GRAPHQL_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });
      const rateLimit = rateLimitFromHeaders(response.headers, this.now());
      this.gate.note(rateLimit, this.now());
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        return {
          ok: false,
          error: {
            code: 'malformed_response',
            message: 'Buffer returned a response that was not valid JSON.',
            retryable: false,
          },
          ...(rateLimit ? { rateLimit } : {}),
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          error: normalizeBufferHttpError(response.status, body),
          ...(rateLimit ? { rateLimit } : {}),
        };
      }
      const parsed = parse(body);
      return rateLimit ? { ...parsed, rateLimit } : parsed;
    } catch (error) {
      if (error instanceof Error && error.message.includes('MMG_BUFFER_LIVE=1')) {
        return {
          ok: false,
          error: { code: 'network', message: error.message, retryable: false },
        };
      }
      const timeoutFailure =
        controller.signal.aborted ||
        (error instanceof Error && error.name === 'AbortError');
      return {
        ok: false,
        error: {
          code: timeoutFailure ? 'timeout' : 'network',
          message: timeoutFailure
            ? 'Buffer did not respond before the request timeout.'
            : 'Buffer could not be reached.',
          retryable: true,
        },
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

function liveFetch(): typeof fetch {
  if (process.env.VITEST && process.env.MMG_BUFFER_LIVE !== '1') {
    return async () => {
      throw new Error('Refusing a live Buffer request in tests. Pass fetchImpl or set MMG_BUFFER_LIVE=1.');
    };
  }
  return fetch;
}

type BufferPostPage = {
  posts: BufferPost[];
  hasNextPage: boolean;
  endCursor: string | null;
};

function parseBufferPostPage(body: unknown): TransportResult<BufferPostPage> {
  const providerError = parseBufferGraphQlError(body);
  if (providerError) return { ok: false, error: providerError };
  const posts = asRecord(asRecord(asRecord(body)?.data)?.posts);
  const pageInfo = asRecord(posts?.pageInfo);
  if (!posts || !pageInfo || typeof pageInfo.hasNextPage !== 'boolean') {
    return {
      ok: false,
      error: {
        code: 'malformed_response',
        message: 'Buffer post pagination response is incomplete.',
        retryable: false,
      },
    };
  }
  const raw = Array.isArray(posts.nodes)
    ? posts.nodes
    : Array.isArray(posts.edges)
      ? posts.edges.map((edge) => asRecord(edge)?.node)
      : null;
  if (!raw) {
    return {
      ok: false,
      error: {
        code: 'malformed_response',
        message: 'Buffer post list is missing.',
        retryable: false,
      },
    };
  }
  const parsed: BufferPost[] = [];
  for (const candidate of raw.slice(0, BUFFER_POST_PAGE_SIZE)) {
    const result = parseBufferPost(candidate);
    if (!result.ok) return result;
    parsed.push(result.value);
  }
  return {
    ok: true,
    value: {
      posts: parsed,
      hasNextPage: pageInfo.hasNextPage,
      endCursor:
        typeof pageInfo.endCursor === 'string' && pageInfo.endCursor
          ? pageInfo.endCursor
          : null,
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function markMutationTimeoutIndeterminate<T>(
  result: TransportResult<T>,
): TransportResult<T> {
  if (result.ok || (result.error.code !== 'timeout' && result.error.code !== 'network')) {
    return result;
  }
  return {
    ...result,
    error: {
      code: 'indeterminate',
      message: 'The Buffer response was not received; the remote action may have succeeded.',
      retryable: false,
      indeterminate: true,
    },
  };
}

function rateLimitFromHeaders(headers: Headers, now: Date): BufferRateLimit | undefined {
  return parseBufferRateLimit({
    rateLimit: headers.get('RateLimit'),
    rateLimitPolicy: headers.get('RateLimit-Policy'),
    retryAfter: retryAfterSeconds(headers.get('Retry-After'), now),
  });
}

function retryAfterSeconds(value: string | null, now: Date): string | null {
  if (!value) return null;
  if (Number.isFinite(Number(value))) return value;
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return null;
  return String(Math.max(0, Math.ceil((date - now.getTime()) / 1000)));
}
