import { createHash } from 'node:crypto';
import {
  resolveMarketingChannel,
  type AssetLinkRecord,
  type PromotionRecord,
  type PromotionTracking,
} from '@mmg/schemas';

export type PromotionApprovalAction = 'submit' | 'approve' | 'reject' | 'reopen';
export type PromotionApprovalState = NonNullable<PromotionRecord['approvalState']>;

export type PromotionApprovalTransition =
  | { ok: true; record: PromotionRecord; from: PromotionApprovalState; to: PromotionApprovalState }
  | {
      ok: false;
      record: PromotionRecord;
      from: PromotionApprovalState;
      action: PromotionApprovalAction;
      reason: string;
    };

export type PromotionPublishPatch = Partial<
  Pick<
    PromotionRecord,
    | 'body'
    | 'callToAction'
    | 'targetUrl'
    | 'tracking'
    | 'channel'
    | 'destinationKey'
    | 'mediaLinks'
    | 'scheduledAt'
  >
>;

export type PromotionPublishSnapshot = {
  body: string;
  callToAction: string;
  targetUrl: string;
  tracking: Required<PromotionTracking>;
  channel: string;
  destinationKey: string;
  media: Array<{ kind: AssetLinkRecord['kind']; value: string }>;
  scheduledAt: string;
};

const TRANSITIONS: Readonly<
  Record<
    PromotionApprovalAction,
    Readonly<Partial<Record<PromotionApprovalState, PromotionApprovalState>>>
  >
> = {
  submit: {
    draft: 'pending_review',
    rejected: 'pending_review',
  },
  approve: {
    pending_review: 'approved',
  },
  reject: {
    pending_review: 'rejected',
  },
  reopen: {
    pending_review: 'draft',
    approved: 'draft',
    rejected: 'draft',
  },
};

export function transitionPromotionApproval(
  record: PromotionRecord,
  action: PromotionApprovalAction,
): PromotionApprovalTransition {
  const from = record.approvalState ?? 'draft';
  const to = TRANSITIONS[action][from];
  if (!to) {
    return {
      ok: false,
      record,
      from,
      action,
      reason: `Cannot ${action} Promotion while approval state is ${from}`,
    };
  }
  return {
    ok: true,
    record: { ...record, approvalState: to },
    from,
    to,
  };
}

export function promotionPublishSnapshot(record: PromotionRecord): PromotionPublishSnapshot {
  const resolvedChannel = resolveMarketingChannel(record.channel);
  const destinationKey =
    normalizeText(record.destinationKey) || resolvedChannel?.destinationKey || '';

  return {
    body: normalizeMultilineText(record.body),
    callToAction: normalizeMultilineText(record.callToAction),
    targetUrl: normalizeUrl(record.targetUrl),
    tracking: {
      source: normalizeText(record.tracking?.source),
      medium: normalizeText(record.tracking?.medium),
      campaign: normalizeText(record.tracking?.campaign),
      content: normalizeText(record.tracking?.content),
      term: normalizeText(record.tracking?.term),
    },
    channel: resolvedChannel?.channel ?? record.channel.trim(),
    destinationKey,
    media: (record.mediaLinks ?? []).map((link) => ({
      kind: link.kind,
      value: link.kind === 'url' ? normalizeUrl(link.value) : normalizeText(link.value),
    })),
    scheduledAt: normalizeDateTime(record.scheduledAt),
  };
}

export function promotionContentFingerprint(record: PromotionRecord): string {
  const snapshot = promotionPublishSnapshot(record);
  const digest = createHash('sha256').update(JSON.stringify(snapshot), 'utf8').digest('hex');
  return `sha256:${digest}`;
}

export function isPromotionOutOfSync(record: PromotionRecord): boolean {
  const transport = record.transport;
  if (!transport?.remotePostId && !transport?.synchronisedFingerprint) return false;
  if (!transport.synchronisedFingerprint) return true;
  return transport.synchronisedFingerprint !== promotionContentFingerprint(record);
}

/**
 * Applies publish-relevant edits without mutating the original record.
 * Material edits invalidate approval and mark an existing remote post stale.
 */
export function applyPromotionPublishEdit(
  record: PromotionRecord,
  patch: PromotionPublishPatch,
): PromotionRecord {
  const before = promotionContentFingerprint(record);
  const updated: PromotionRecord = { ...record, ...patch };
  const after = promotionContentFingerprint(updated);
  if (before === after) return updated;

  if (record.approvalState === 'approved') {
    updated.approvalState = 'pending_review';
  }

  if (record.transport?.remotePostId || record.transport?.synchronisedFingerprint) {
    updated.transport = {
      ...record.transport,
      outOfSync: record.transport.synchronisedFingerprint !== after,
    };
  }

  return updated;
}

/**
 * Enforces approval invalidation against a complete candidate record at the
 * canonical write boundary. This also handles field removal, unlike a patch.
 */
export function reconcilePromotionEditorialSave(
  previous: PromotionRecord,
  candidate: PromotionRecord,
): PromotionRecord {
  const before = promotionContentFingerprint(previous);
  const after = promotionContentFingerprint(candidate);
  if (before === after) return { ...candidate };

  const updated: PromotionRecord = { ...candidate };
  if (previous.approvalState === 'approved') {
    updated.approvalState = 'pending_review';
  }

  const transport = candidate.transport ?? previous.transport;
  if (transport?.remotePostId || transport?.synchronisedFingerprint) {
    updated.transport = {
      ...transport,
      outOfSync: transport.synchronisedFingerprint !== after,
    };
  }
  return updated;
}

function normalizeText(value: string | undefined): string {
  return value?.trim() ?? '';
}

function normalizeMultilineText(value: string | undefined): string {
  return (value ?? '')
    .replaceAll('\r\n', '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function normalizeDateTime(value: string | undefined): string {
  if (!value) return '';
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : value.trim();
}

function normalizeUrl(value: string | undefined): string {
  if (!value) return '';
  try {
    const url = new URL(value.trim());
    url.searchParams.sort();
    return url.toString();
  } catch {
    return value.trim();
  }
}
