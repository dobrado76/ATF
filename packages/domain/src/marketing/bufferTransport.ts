import {
  resolveMarketingChannel,
  type MarketingChannel,
  type PromotionRecord,
} from '@mmg/schemas';

export type TransportAction =
  | 'verify'
  | 'discover'
  | 'schedule'
  | 'publish_now'
  | 'update'
  | 'cancel'
  | 'reconcile';

export type TransportErrorCode =
  | 'invalid_credentials'
  | 'provider_validation'
  | 'rate_limited'
  | 'timeout'
  | 'network'
  | 'malformed_response'
  | 'provider_error'
  | 'encryption_unavailable'
  | 'not_connected'
  | 'conflict'
  | 'indeterminate';

export type TransportError = {
  code: TransportErrorCode;
  message: string;
  retryable: boolean;
  indeterminate?: boolean;
};

export type TransportResult<T> =
  | { ok: true; value: T; rateLimit?: BufferRateLimit }
  | { ok: false; error: TransportError; rateLimit?: BufferRateLimit };

export type BufferOrganization = {
  id: string;
  name: string;
};

export type BufferAccount = {
  id: string;
  organizations: BufferOrganization[];
};

export type BufferChannel = {
  id: string;
  organizationId: string;
  name: string;
  displayName: string;
  service: string;
  avatar?: string;
  externalLink?: string;
  isQueuePaused: boolean;
  timezone?: string;
  allowedActions: string[];
};

export type BufferPostStatus =
  | 'draft'
  | 'needs_approval'
  | 'scheduled'
  | 'sending'
  | 'sent'
  | 'error'
  | 'unknown';

export type BufferPostMetric = {
  type: string;
  name: string;
  value: number;
  unit?: string;
};

export type BufferPost = {
  id: string;
  channelId: string;
  channelService: string;
  text: string;
  status: BufferPostStatus;
  dueAt?: string;
  sentAt?: string;
  externalLink?: string;
  createdAt?: string;
  updatedAt?: string;
  error?: { message: string; supportUrl?: string };
  metrics?: BufferPostMetric[] | null;
  metricsUpdatedAt?: string | null;
};

export type BufferRateLimitWindow = {
  name: string;
  remaining?: number;
  resetSeconds?: number;
  limit?: number;
  windowSeconds?: number;
};

export type BufferRateLimit = {
  windows: BufferRateLimitWindow[];
  retryAfterSeconds?: number;
};

export type BufferDestinationMapping = {
  destinationKey: string;
  channel: MarketingChannel;
  bufferChannelId: string;
  organizationId: string;
  label: string;
};

const BUFFER_SERVICE_CHANNELS: Readonly<Record<string, MarketingChannel>> = {
  twitter: 'x',
  x: 'x',
  linkedin: 'linkedin',
  facebook: 'facebook',
  instagram: 'instagram',
  bluesky: 'bluesky',
  threads: 'threads',
  pinterest: 'pinterest',
  mastodon: 'mastodon',
  youtube: 'youtube',
  tiktok: 'tiktok',
  googlebusiness: 'google_business',
  google_business: 'google_business',
  substack: 'substack',
};

const BUFFER_STATUSES = new Set<BufferPostStatus>([
  'draft',
  'needs_approval',
  'scheduled',
  'sending',
  'sent',
  'error',
  'unknown',
]);

export function mapBufferServiceToMarketingChannel(
  service: string,
): MarketingChannel | null {
  return BUFFER_SERVICE_CHANNELS[service.trim().toLowerCase()] ?? null;
}

export function isBufferDestinationCompatible(
  channel: string,
  bufferService: string,
): boolean {
  const local = resolveMarketingChannel(channel)?.channel;
  const remote = mapBufferServiceToMarketingChannel(bufferService);
  return Boolean(local && remote && local === remote);
}

export function isDestinationKey(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function mapBufferPostStatus(status: string): BufferPostStatus {
  const normalized = status.trim().toLowerCase() as BufferPostStatus;
  return BUFFER_STATUSES.has(normalized) ? normalized : 'unknown';
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required`);
  return value.trim();
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function parseBufferGraphQlError(body: unknown): TransportError | null {
  const root = record(body);
  const errors = Array.isArray(root?.errors) ? root.errors : [];
  if (errors.length === 0) return null;
  const first = record(errors[0]);
  const message = optionalString(first?.message) ?? 'Buffer returned a GraphQL error.';
  const code = optionalString(record(first?.extensions)?.code);
  if (code === 'UNAUTHENTICATED' || code === 'FORBIDDEN') {
    return {
      code: 'invalid_credentials',
      message: 'Buffer rejected the API key.',
      retryable: false,
    };
  }
  if (code === 'RATE_LIMIT_EXCEEDED') {
    return { code: 'rate_limited', message: 'Buffer rate limit exceeded.', retryable: true };
  }
  return {
    code: 'provider_error',
    message: message.slice(0, 300),
    retryable: false,
  };
}

export function parseBufferAccount(body: unknown): TransportResult<BufferAccount> {
  const providerError = parseBufferGraphQlError(body);
  if (providerError) return { ok: false, error: providerError };
  try {
    const account = record(record(record(body)?.data)?.account);
    if (!account) throw new Error('data.account is missing');
    const organizationsRaw = Array.isArray(account.organizations)
      ? account.organizations
      : [];
    const organizations = organizationsRaw.map((candidate, index) => {
      const organization = record(candidate);
      if (!organization) throw new Error(`organization ${index} is invalid`);
      return {
        id: requiredString(organization.id, `organization ${index} id`),
        name: requiredString(organization.name, `organization ${index} name`),
      };
    });
    return {
      ok: true,
      value: {
        id: requiredString(account.id, 'account id'),
        organizations,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'malformed_response',
        message: error instanceof Error ? error.message : 'Malformed Buffer account response.',
        retryable: false,
      },
    };
  }
}

export function parseBufferChannels(body: unknown): TransportResult<BufferChannel[]> {
  const providerError = parseBufferGraphQlError(body);
  if (providerError) return { ok: false, error: providerError };
  try {
    const channelsRaw = record(record(body)?.data)?.channels;
    if (!Array.isArray(channelsRaw)) throw new Error('data.channels is missing');
    const channels = channelsRaw.map((candidate, index) => {
      const channel = record(candidate);
      if (!channel) throw new Error(`channel ${index} is invalid`);
      return {
        id: requiredString(channel.id, `channel ${index} id`),
        organizationId: requiredString(
          channel.organizationId,
          `channel ${index} organizationId`,
        ),
        name: requiredString(channel.name, `channel ${index} name`),
        displayName:
          optionalString(channel.displayName) ??
          requiredString(channel.name, `channel ${index} name`),
        service: requiredString(channel.service, `channel ${index} service`),
        ...(optionalString(channel.avatar) ? { avatar: optionalString(channel.avatar) } : {}),
        ...(optionalString(channel.externalLink)
          ? { externalLink: optionalString(channel.externalLink) }
          : {}),
        isQueuePaused: channel.isQueuePaused === true,
        ...(optionalString(channel.timezone)
          ? { timezone: optionalString(channel.timezone) }
          : {}),
        allowedActions: Array.isArray(channel.allowedActions)
          ? channel.allowedActions.filter(
              (action): action is string => typeof action === 'string' && action.length > 0,
            )
          : [],
      };
    });
    return { ok: true, value: channels };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'malformed_response',
        message: error instanceof Error ? error.message : 'Malformed Buffer channels response.',
        retryable: false,
      },
    };
  }
}

export function parseBufferPost(value: unknown): TransportResult<BufferPost> {
  try {
    const post = record(value);
    if (!post) throw new Error('Buffer post is missing');
    const failure = record(post.error);
    const metrics =
      post.metrics === null
        ? null
        : Array.isArray(post.metrics)
          ? post.metrics.map((candidate, index) => {
              const metric = record(candidate);
              if (!metric) throw new Error(`post metric ${index} is invalid`);
              if (typeof metric.value !== 'number' || !Number.isFinite(metric.value)) {
                throw new Error(`post metric ${index} value is invalid`);
              }
              return {
                type: requiredString(metric.type, `post metric ${index} type`),
                name: requiredString(metric.name, `post metric ${index} name`),
                value: metric.value,
                ...(optionalString(metric.unit) ? { unit: optionalString(metric.unit) } : {}),
              };
            })
          : undefined;
    return {
      ok: true,
      value: {
        id: requiredString(post.id, 'post id'),
        channelId: requiredString(post.channelId, 'post channelId'),
        channelService: requiredString(post.channelService, 'post channelService'),
        text: typeof post.text === 'string' ? post.text : '',
        status: mapBufferPostStatus(String(post.status ?? 'unknown')),
        ...(optionalString(post.dueAt) ? { dueAt: optionalString(post.dueAt) } : {}),
        ...(optionalString(post.sentAt) ? { sentAt: optionalString(post.sentAt) } : {}),
        ...(optionalString(post.externalLink)
          ? { externalLink: optionalString(post.externalLink) }
          : {}),
        ...(optionalString(post.createdAt)
          ? { createdAt: optionalString(post.createdAt) }
          : {}),
        ...(optionalString(post.updatedAt)
          ? { updatedAt: optionalString(post.updatedAt) }
          : {}),
        ...(failure && optionalString(failure.message)
          ? {
              error: {
                message: optionalString(failure.message)!,
                ...(optionalString(failure.supportUrl)
                  ? { supportUrl: optionalString(failure.supportUrl) }
                  : {}),
              },
            }
          : {}),
        ...(metrics !== undefined ? { metrics } : {}),
        ...(post.metricsUpdatedAt === null
          ? { metricsUpdatedAt: null }
          : optionalString(post.metricsUpdatedAt)
            ? { metricsUpdatedAt: optionalString(post.metricsUpdatedAt) }
            : {}),
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'malformed_response',
        message: error instanceof Error ? error.message : 'Malformed Buffer post response.',
        retryable: false,
      },
    };
  }
}

export function parseBufferPostAction(
  body: unknown,
  field: 'createPost' | 'editPost',
): TransportResult<BufferPost> {
  const providerError = parseBufferGraphQlError(body);
  if (providerError) return { ok: false, error: providerError };
  const action = record(record(record(body)?.data)?.[field]);
  if (!action) {
    return {
      ok: false,
      error: {
        code: 'malformed_response',
        message: `data.${field} is missing`,
        retryable: false,
      },
    };
  }
  if (action.__typename !== 'PostActionSuccess') {
    return {
      ok: false,
      error: {
        code: 'provider_validation',
        message:
          optionalString(action.message)?.slice(0, 300) ??
          'Buffer rejected the post operation.',
        retryable: false,
      },
    };
  }
  return parseBufferPost(action.post);
}

export function parseBufferDeletePost(
  body: unknown,
  fallbackPostId?: string,
): TransportResult<{ id: string }> {
  const providerError = parseBufferGraphQlError(body);
  if (providerError) return { ok: false, error: providerError };
  const action = record(record(record(body)?.data)?.deletePost);
  if (action?.__typename === 'DeletePostSuccess') {
    const id = optionalString(action.postId) ?? fallbackPostId?.trim();
    if (!id) {
      return {
        ok: false,
        error: {
          code: 'malformed_response',
          message: 'Buffer delete success did not include a post identifier.',
          retryable: false,
        },
      };
    }
    return { ok: true, value: { id } };
  }
  return {
    ok: false,
    error: {
      code: 'provider_validation',
      message:
        optionalString(action?.message)?.slice(0, 300) ??
        'Buffer rejected the cancel operation.',
      retryable: false,
    },
  };
}

function values(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

export function parseBufferRateLimit(input: {
  rateLimit?: string | string[] | null;
  rateLimitPolicy?: string | string[] | null;
  retryAfter?: string | null;
}): BufferRateLimit | undefined {
  const byName = new Map<string, BufferRateLimitWindow>();
  for (const header of values(input.rateLimit)) {
    const matcher = /"([^"]+)"\s*;\s*r=(\d+)\s*;\s*t=(\d+)/g;
    for (const match of header.matchAll(matcher)) {
      byName.set(match[1]!, {
        name: match[1]!,
        remaining: Number(match[2]),
        resetSeconds: Number(match[3]),
      });
    }
  }
  for (const header of values(input.rateLimitPolicy)) {
    const matcher = /"([^"]+)"\s*;\s*q=(\d+)\s*;\s*w=(\d+)/g;
    for (const match of header.matchAll(matcher)) {
      const current = byName.get(match[1]!) ?? { name: match[1]! };
      byName.set(match[1]!, {
        ...current,
        limit: Number(match[2]),
        windowSeconds: Number(match[3]),
      });
    }
  }
  const retryAfterSeconds =
    input.retryAfter && Number.isFinite(Number(input.retryAfter))
      ? Math.max(0, Number(input.retryAfter))
      : undefined;
  if (byName.size === 0 && retryAfterSeconds == null) return undefined;
  return {
    windows: [...byName.values()],
    ...(retryAfterSeconds != null ? { retryAfterSeconds } : {}),
  };
}

export function normalizeBufferHttpError(
  status: number,
  body: unknown,
): TransportError {
  const graph = parseBufferGraphQlError(body);
  if (status === 401 || status === 403) {
    return {
      code: 'invalid_credentials',
      message: 'Buffer rejected the API key.',
      retryable: false,
    };
  }
  if (status === 429 || graph?.code === 'rate_limited') {
    return { code: 'rate_limited', message: 'Buffer rate limit exceeded.', retryable: true };
  }
  return (
    graph ?? {
      code: 'provider_error',
      message: `Buffer request failed with HTTP ${status}.`,
      retryable: status >= 500,
    }
  );
}

export function promotionDeliveryStatus(
  remoteStatus: BufferPostStatus,
): PromotionRecord['status'] {
  if (remoteStatus === 'sent') return 'published';
  if (remoteStatus === 'error') return 'failed';
  if (remoteStatus === 'scheduled' || remoteStatus === 'sending') return 'scheduled';
  return 'planned';
}
