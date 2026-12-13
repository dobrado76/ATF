import type { PromotionRecord } from '@mmg/schemas';
import { mediumStoryFromUrl } from '../journal/mediumPost.js';
import { promotionOutboundText } from './publishingTransport.js';
import {
  publishingProviders,
  schedulingModeFor,
  textLimitIssue,
  type PublishingProviderAction,
} from './publishingProvider.js';

export type DirectPublishRequest = {
  text: string;
  link?: string;
  images: Array<{ url: string; alt: string }>;
};

export function directPublishRequest(promotion: PromotionRecord): {
  ok: true;
  request: DirectPublishRequest;
} | { ok: false; issues: string[] } {
  const providerId = promotion.transport?.provider ?? 'buffer';
  const text = promotionOutboundText(promotion);
  const issues: string[] = [];
  const limit = textLimitIssue(providerId, text);
  if (limit) issues.push(limit);
  if (!text.trim()) issues.push('Promotion copy is empty.');
  if (promotion.approvalState !== 'approved') {
    issues.push('Promotion must be approved before an external publishing action.');
  }
  const images: DirectPublishRequest['images'] = [];
  for (const media of promotion.mediaLinks ?? []) {
    if (media.kind !== 'url' || !/^https:\/\//i.test(media.value)) {
      issues.push(`Media "${media.label ?? media.id}" must be a public HTTPS URL.`);
      continue;
    }
    images.push({ url: media.value, alt: media.label?.trim() || promotion.title });
  }
  if (issues.length > 0) return { ok: false, issues };
  const link = /^https:\/\//i.test(promotion.targetUrl ?? '') ? promotion.targetUrl : undefined;
  return { ok: true, request: { text, ...(link ? { link } : {}), images } };
}

export function validateDirectTransport(input: {
  promotion: PromotionRecord;
  action: PublishingProviderAction;
}): { ok: boolean; issues: string[] } {
  const providerId = String(input.promotion.transport?.provider ?? 'buffer');
  if (providerId === 'manual' && input.action === 'publish_now') {
    const issues: string[] = [];
    if (input.promotion.approvalState !== 'approved') {
      issues.push('Promotion must be approved before an external publishing action.');
    }
    if (!input.promotion.destinationKey) issues.push('Promotion has no destination key.');
    return { ok: issues.length === 0, issues };
  }
  const gate = publishingProviders.assertAction(providerId, input.action);
  if (!gate.ok) return { ok: false, issues: [gate.message] };
  if (input.action === 'confirm') {
    return { ok: true, issues: [] };
  }
  if (input.action === 'reconcile') {
    return { ok: true, issues: [] };
  }
  if (input.action === 'cancel' || input.action === 'update') {
    if (!input.promotion.transport?.remotePostId) {
      return { ok: false, issues: ['Promotion has no remote post reference.'] };
    }
    return { ok: true, issues: [] };
  }
  const request = directPublishRequest(input.promotion);
  if (!request.ok) return request;
  if (!input.promotion.destinationKey) {
    return { ok: false, issues: ['Promotion has no destination key.'] };
  }
  return { ok: true, issues: [] };
}

export function manualConfirmPatch(input: {
  promotion: PromotionRecord;
  url: string;
  now: string;
}): { ok: true; patch: Record<string, unknown> } | { ok: false; message: string } {
  const raw = input.url.trim();
  const medium = input.promotion.channel === 'medium' ? mediumStoryFromUrl(raw) : null;
  const generic = /^https:\/\/\S+$/i.test(raw) ? raw : '';
  const url = medium?.url ?? generic;
  if (!url) {
    return {
      ok: false,
      message: input.promotion.channel === 'medium'
        ? 'Paste the Medium story URL, starting with https://medium.com/.'
        : 'Paste the published https URL.',
    };
  }
  const provider = publishingProviders.get('manual');
  return {
    ok: true,
    patch: {
      status: 'published',
      url,
      publishedAt: input.now,
      transport: {
        provider: 'manual',
        schedulingMode: provider ? schedulingModeFor(provider) : 'manual',
        remotePostId: medium?.postId ?? url,
        remoteStatus: 'sent',
        lastSyncedAt: input.now,
      },
    },
  };
}

export function manualPreparePatch(now: string): Record<string, unknown> {
  return {
    transport: {
      provider: 'manual',
      schedulingMode: 'manual',
      remoteStatus: 'awaiting_confirmation',
      lastSyncedAt: now,
    },
  };
}

export type BlueskyPostRecord = {
  $type: 'app.bsky.feed.post';
  text: string;
  createdAt: string;
  facets?: Array<{
    index: { byteStart: number; byteEnd: number };
    features: Array<{ $type: 'app.bsky.richtext.facet#link'; uri: string }>;
  }>;
  embed?:
    | {
        $type: 'app.bsky.embed.external';
        external: { uri: string; title: string; description: string };
      }
    | {
        $type: 'app.bsky.embed.images';
        images: Array<{ alt: string; image: Record<string, unknown> }>;
      };
};

function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function buildBlueskyPost(input: DirectPublishRequest & { createdAt: string; title: string }): BlueskyPostRecord {
  const record: BlueskyPostRecord = {
    $type: 'app.bsky.feed.post',
    text: input.text,
    createdAt: input.createdAt,
  };
  if (input.link) {
    const uri = input.link;
    const already = input.text.includes(uri);
    record.text = already ? input.text : `${input.text}\n${uri}`;
    const prefix = already ? input.text.slice(0, input.text.indexOf(uri)) : `${input.text}\n`;
    const byteStart = utf8Length(prefix);
    record.facets = [{
      index: { byteStart, byteEnd: byteStart + utf8Length(uri) },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
    }];
    if (!already) {
      record.embed = {
        $type: 'app.bsky.embed.external',
        external: { uri, title: input.title, description: input.text.slice(0, 200) },
      };
    }
  }
  return record;
}

export function buildMastodonStatus(input: DirectPublishRequest & { scheduledAt?: string }): {
  status: string;
  media: Array<{ url: string; description: string }>;
  scheduled_at?: string;
} {
  return {
    status: input.text,
    media: input.images.map((image) => ({ url: image.url, description: image.alt })),
    ...(input.scheduledAt ? { scheduled_at: input.scheduledAt } : {}),
  };
}

export { draftPromotionFromPublishedArticle } from '../journal/promotionSeed.js';

export function buildLinkedInPost(input: DirectPublishRequest & { authorUrn: string }): Record<string, unknown> {
  return {
    author: input.authorUrn,
    commentary: input.text,
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };
}

export function buildThreadsContainer(input: DirectPublishRequest):
  | { ok: true; body: Record<string, string> }
  | { ok: false; message: string } {
  if (input.images.length > 1) {
    return { ok: false, message: 'This Threads adapter posts text or one public image.' };
  }
  if (input.images[0]) {
    return {
      ok: true,
      body: { media_type: 'IMAGE', image_url: input.images[0].url, text: input.text },
    };
  }
  return { ok: true, body: { media_type: 'TEXT', text: input.text } };
}

export function buildInstagramContainer(input: DirectPublishRequest):
  | { ok: true; body: Record<string, string> }
  | { ok: false; message: string } {
  const image = input.images[0];
  if (!image) {
    return { ok: false, message: 'Instagram professional publishing needs a public image URL.' };
  }
  return {
    ok: true,
    body: { image_url: image.url, caption: input.text },
  };
}
