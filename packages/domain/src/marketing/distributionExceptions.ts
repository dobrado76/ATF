export const DISTRIBUTION_EXCEPTION_KINDS = [
  'missing_credentials',
  'expired_permissions',
  'failed_schedule',
  'quota_limited',
  'unverified_publication',
  'indeterminate_outcome',
  'awaiting_approval',
  'insufficient_coverage',
  'scheduler_offline',
] as const;

export type DistributionExceptionKind = (typeof DISTRIBUTION_EXCEPTION_KINDS)[number];

export type DistributionException = {
  id: string;
  kind: DistributionExceptionKind;
  title: string;
  detail: string;
  campaignId?: string;
  promotionId?: string;
  providerId?: string;
  destinationKey?: string;
};

export type ExceptionSourcePromotion = {
  id: string;
  title: string;
  campaignId?: string;
  approvalState?: string;
  status?: string;
  destinationKey?: string;
  providerId?: string;
  remotePostId?: string;
  remoteStatus?: string;
  deliveryError?: string;
  scheduledAt?: string;
};

export function collectDistributionExceptions(input: {
  promotions: readonly ExceptionSourcePromotion[];
  missingCredentials?: Array<{ providerId: string; destinationKey?: string; label: string }>;
  quotaLimited?: Array<{ destinationKey: string; label: string }>;
  schedulerOnline?: boolean;
  now?: string;
}): DistributionException[] {
  const exceptions: DistributionException[] = [];
  for (const missing of input.missingCredentials ?? []) {
    exceptions.push({
      id: `cred:${missing.providerId}:${missing.destinationKey ?? 'none'}`,
      kind: 'missing_credentials',
      title: `${missing.label} needs credentials`,
      detail: 'Store the official credential in Settings → Integrations.',
      providerId: missing.providerId,
      destinationKey: missing.destinationKey,
    });
  }
  for (const quota of input.quotaLimited ?? []) {
    exceptions.push({
      id: `quota:${quota.destinationKey}`,
      kind: 'quota_limited',
      title: `${quota.label} queue is full`,
      detail: 'Later approved posts stay in MCC until a Buffer slot opens.',
      destinationKey: quota.destinationKey,
      providerId: 'buffer',
    });
  }
  if (input.schedulerOnline === false) {
    exceptions.push({
      id: 'scheduler:offline',
      kind: 'scheduler_offline',
      title: 'Local scheduler runs only while MCC is open',
      detail: 'Direct posts and Buffer refills resume when the app starts again.',
    });
  }

  for (const promotion of input.promotions) {
    if (promotion.approvalState === 'pending_review') {
      exceptions.push({
        id: `review:${promotion.id}`,
        kind: 'awaiting_approval',
        title: `${promotion.title} is waiting for review`,
        detail: 'Approve it from the campaign review board.',
        promotionId: promotion.id,
        campaignId: promotion.campaignId,
      });
    }
    if (promotion.status === 'failed' || promotion.deliveryError) {
      exceptions.push({
        id: `fail:${promotion.id}`,
        kind: 'failed_schedule',
        title: `${promotion.title} failed`,
        detail: promotion.deliveryError || 'The last publishing action failed.',
        promotionId: promotion.id,
        campaignId: promotion.campaignId,
        providerId: promotion.providerId,
        destinationKey: promotion.destinationKey,
      });
    }
    if (promotion.remoteStatus === 'indeterminate') {
      exceptions.push({
        id: `indeterminate:${promotion.id}`,
        kind: 'indeterminate_outcome',
        title: `${promotion.title} needs reconcile`,
        detail: 'The provider did not confirm the last action. Reconcile before retrying.',
        promotionId: promotion.id,
        campaignId: promotion.campaignId,
        providerId: promotion.providerId,
      });
    }
    if (promotion.status === 'published' && !promotion.remotePostId) {
      exceptions.push({
        id: `unverified:${promotion.id}`,
        kind: 'unverified_publication',
        title: `${promotion.title} is unpublished remotely`,
        detail: 'The local record says published, but there is no remote post id.',
        promotionId: promotion.id,
        campaignId: promotion.campaignId,
      });
    }
  }

  return exceptions;
}
