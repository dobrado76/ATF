import type {
  BufferAccount,
  BufferChannel,
  BufferPost,
  TransportResult,
} from '@mmg/domain';
import type {
  BufferClientLike,
  BufferCreatePostInput,
  BufferEditPostInput,
  BufferPublishingClientLike,
} from './bufferClient.js';

const organizationId = 'e2e-buffer-organization';
const channels: BufferChannel[] = [
  {
    id: 'e2e-linkedin-channel',
    organizationId,
    name: 'e2e-linkedin',
    displayName: 'E2E LinkedIn',
    service: 'linkedin',
    isQueuePaused: false,
    timezone: 'UTC',
    allowedActions: ['createPost', 'editPost', 'deletePost'],
  },
  {
    id: 'e2e-facebook-channel',
    organizationId,
    name: 'e2e-facebook',
    displayName: 'E2E Facebook Page',
    service: 'facebook',
    isQueuePaused: false,
    timezone: 'UTC',
    allowedActions: ['createPost', 'editPost', 'deletePost'],
  },
];

export class BufferE2eMockClient
  implements BufferClientLike, BufferPublishingClientLike
{
  private readonly posts = new Map<string, BufferPost>();
  private nextPost = 1;

  async getAccount(): Promise<TransportResult<BufferAccount>> {
    return {
      ok: true,
      value: {
        id: 'e2e-buffer-account',
        organizations: [{ id: organizationId, name: 'E2E Workspace' }],
      },
    };
  }

  async getChannels(
    _apiKey: string,
    requestedOrganizationId: string,
  ): Promise<TransportResult<BufferChannel[]>> {
    return {
      ok: true,
      value: requestedOrganizationId === organizationId ? channels : [],
    };
  }

  async createPost(
    _apiKey: string,
    input: BufferCreatePostInput,
  ): Promise<TransportResult<BufferPost>> {
    const now = new Date().toISOString();
    const id = `e2e-buffer-post-${this.nextPost++}`;
    const post: BufferPost = {
      id,
      channelId: input.channelId,
      channelService: channels.find((item) => item.id === input.channelId)?.service ?? 'linkedin',
      text: input.text,
      status: input.mode === 'shareNow' ? 'sent' : 'scheduled',
      ...(input.dueAt ? { dueAt: input.dueAt } : {}),
      ...(input.mode === 'shareNow' ? { sentAt: now } : {}),
      ...(input.mode === 'shareNow'
        ? { externalLink: `https://buffer.example/e2e/${id}` }
        : {}),
      createdAt: now,
      updatedAt: now,
      metrics: [
        { type: 'impressions', name: 'Impressions', value: 120, unit: 'count' },
        { type: 'clicks', name: 'Clicks', value: 8, unit: 'count' },
      ],
      metricsUpdatedAt: now,
    };
    this.posts.set(id, post);
    return { ok: true, value: structuredClone(post) };
  }

  async editPost(
    _apiKey: string,
    input: BufferEditPostInput,
  ): Promise<TransportResult<BufferPost>> {
    const current = this.posts.get(input.id);
    if (!current) return this.notFound();
    const next: BufferPost = {
      ...current,
      text: input.text,
      ...(input.dueAt ? { dueAt: input.dueAt } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.posts.set(input.id, next);
    return { ok: true, value: structuredClone(next) };
  }

  async deletePost(
    _apiKey: string,
    remotePostId: string,
  ): Promise<TransportResult<{ id: string }>> {
    if (!this.posts.delete(remotePostId)) return this.notFound();
    return { ok: true, value: { id: remotePostId } };
  }

  async getPost(
    _apiKey: string,
    remotePostId: string,
  ): Promise<TransportResult<BufferPost>> {
    const post = this.posts.get(remotePostId);
    return post
      ? { ok: true, value: structuredClone(post) }
      : this.notFound();
  }

  async listPosts(
    _apiKey: string,
    input: { organizationId: string; channelId: string; from: string; to: string },
  ): Promise<TransportResult<BufferPost[]>> {
    if (input.organizationId !== organizationId) return { ok: true, value: [] };
    return {
      ok: true,
      value: [...this.posts.values()]
        .filter((post) => post.channelId === input.channelId)
        .map((post) => structuredClone(post)),
    };
  }

  private notFound<T>(): TransportResult<T> {
    return {
      ok: false,
      error: {
        code: 'provider_validation',
        message: 'The E2E Buffer post was not found.',
        retryable: false,
      },
    };
  }
}
