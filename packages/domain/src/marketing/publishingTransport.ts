import type { PromotionRecord } from '@mmg/schemas';
import {
  isBufferDestinationCompatible,
  promotionDeliveryStatus,
  type BufferChannel,
  type BufferDestinationMapping,
  type BufferPost,
} from './bufferTransport.js';
import {
  promotionContentFingerprint,
  promotionPublishSnapshot,
  type PromotionPublishSnapshot,
} from './promotionWorkflow.js';
import { promotionOutboundUrl } from './promotionTracking.js';

export type PromotionTransportCommandKind =
  | 'schedule'
  | 'publish_now'
  | 'update'
  | 'cancel'
  | 'reconcile';

export type PromotionTransportValidation = {
  ok: boolean;
  fingerprint: string;
  issues: string[];
  text: string;
  mediaUrls: string[];
};

export type PromotionTransportDiff = {
  field: keyof PromotionPublishSnapshot;
  before: unknown;
  after: unknown;
};

const REQUIRED_BUFFER_ACTION: Readonly<
  Partial<Record<PromotionTransportCommandKind, string>>
> = {
  schedule: 'createPost',
  publish_now: 'createPost',
  update: 'editPost',
  cancel: 'deletePost',
};

export function promotionOutboundText(promotion: PromotionRecord): string {
  return [
    promotion.body?.trim(),
    promotion.callToAction?.trim(),
    promotionOutboundUrl(promotion),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function promotionPublicMediaUrls(promotion: PromotionRecord): {
  urls: string[];
  issues: string[];
} {
  const urls: string[] = [];
  const issues: string[] = [];
  for (const media of promotion.mediaLinks ?? []) {
    if (media.kind !== 'url') {
      issues.push(`Media "${media.label ?? media.id}" is local or authenticated; Buffer requires a public HTTPS URL.`);
      continue;
    }
    if (!/^https:\/\//i.test(media.value)) {
      issues.push(`Media "${media.label ?? media.id}" must use a public HTTPS URL.`);
      continue;
    }
    urls.push(media.value);
  }
  return { urls, issues };
}

export function validatePromotionTransport(input: {
  promotion: PromotionRecord;
  command: PromotionTransportCommandKind;
  mapping?: BufferDestinationMapping;
  remoteChannel?: BufferChannel;
  now?: Date;
}): PromotionTransportValidation {
  const { promotion, command, mapping, remoteChannel } = input;
  const issues: string[] = [];
  const text = promotionOutboundText(promotion);
  const media = promotionPublicMediaUrls(promotion);
  if (command === 'schedule' || command === 'publish_now' || command === 'update') {
    issues.push(...media.issues);
  }
  if (promotion.approvalState !== 'approved' && command !== 'reconcile' && command !== 'cancel') {
    issues.push('Promotion must be approved before an external publishing action.');
  }
  if (!text && command !== 'cancel' && command !== 'reconcile') {
    issues.push('Promotion copy is empty.');
  }
  if (!promotion.destinationKey) issues.push('Promotion has no destination key.');
  if (!mapping) issues.push('Promotion destination is not mapped to Buffer.');
  if (mapping && mapping.destinationKey !== promotion.destinationKey) {
    issues.push('Resolved destination mapping does not match the Promotion key.');
  }
  if (
    mapping &&
    remoteChannel &&
    (!isBufferDestinationCompatible(promotion.channel, remoteChannel.service) ||
      remoteChannel.id !== mapping.bufferChannelId)
  ) {
    issues.push('Promotion channel and Buffer destination are incompatible.');
  }
  const requiredAction = REQUIRED_BUFFER_ACTION[command];
  if (
    remoteChannel &&
    requiredAction &&
    !remoteChannel.allowedActions.includes(requiredAction)
  ) {
    issues.push(
      `Buffer does not report ${requiredAction} permission for this destination.`,
    );
  }
  if (remoteChannel?.isQueuePaused && command === 'schedule') {
    issues.push('Buffer reports that this destination queue is paused.');
  }
  if (command === 'schedule') {
    const due = Date.parse(promotion.scheduledAt ?? '');
    if (!Number.isFinite(due)) issues.push('A valid schedule time is required.');
    else if (due <= (input.now ?? new Date()).getTime()) {
      issues.push('Schedule time must be in the future.');
    }
  }
  if ((command === 'update' || command === 'cancel' || command === 'reconcile') && !promotion.transport?.remotePostId) {
    issues.push('Promotion has no Buffer post reference.');
  }
  return {
    ok: issues.length === 0,
    fingerprint: promotionContentFingerprint(promotion),
    issues,
    text,
    mediaUrls: media.urls,
  };
}

export function diffPromotionSnapshots(
  before: PromotionPublishSnapshot,
  afterPromotion: PromotionRecord,
): PromotionTransportDiff[] {
  const after = promotionPublishSnapshot(afterPromotion);
  return (Object.keys(after) as Array<keyof PromotionPublishSnapshot>).flatMap((field) =>
    JSON.stringify(before[field]) === JSON.stringify(after[field])
      ? []
      : [{ field, before: before[field], after: after[field] }],
  );
}

export function reconcileBufferPost(input: {
  promotion: PromotionRecord;
  post: BufferPost;
  expectedText?: string;
  now?: Date;
}): {
  patch: Record<string, unknown>;
  remoteEditorialConflict: boolean;
} {
  const now = (input.now ?? new Date()).toISOString();
  const remoteEditorialConflict =
    typeof input.expectedText === 'string' && input.post.text !== input.expectedText;
  return {
    patch: {
      status: promotionDeliveryStatus(input.post.status),
      transport: {
        ...(input.promotion.transport ?? { provider: 'buffer' }),
        provider: 'buffer',
        remotePostId: input.post.id,
        remoteChannelId: input.post.channelId,
        remoteStatus: input.post.status,
        synchronisedFingerprint:
          input.promotion.transport?.synchronisedFingerprint ??
          promotionContentFingerprint(input.promotion),
        outOfSync:
          remoteEditorialConflict ||
          input.promotion.transport?.synchronisedFingerprint !==
            promotionContentFingerprint(input.promotion),
        ...(input.post.dueAt ? { remoteDueAt: input.post.dueAt } : {}),
        ...(input.post.sentAt ? { remoteSentAt: input.post.sentAt } : {}),
        lastSyncedAt: now,
      },
      ...(input.post.sentAt ? { publishedAt: input.post.sentAt } : {}),
      ...(input.post.externalLink ? { url: input.post.externalLink } : {}),
      deliveryError: input.post.error
        ? {
            message: input.post.error.message,
            occurredAt: now,
            ...(input.post.error.supportUrl
              ? { supportUrl: input.post.error.supportUrl }
              : {}),
          }
        : null,
    },
    remoteEditorialConflict,
  };
}
