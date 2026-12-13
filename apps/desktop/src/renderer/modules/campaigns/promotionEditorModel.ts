import { buildPromotionTrackingUrl } from '@mmg/domain/marketing/promotionTracking';

export type PromotionTrackingDraft = {
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
};

export function buildPromotionTrackingPreview(
  targetUrl: string,
  tracking: PromotionTrackingDraft,
): { ok: true; url: string } | { ok: false; value: string; reason: string } {
  return buildPromotionTrackingUrl(targetUrl, tracking);
}

export function allowImplicitPromotionEditorDismiss(dirty: boolean): boolean {
  return !dirty;
}

export function promotionEditorConflictMessage(result: {
  ok: boolean;
  code?: string;
  message?: string;
}): string | null {
  if (result.ok || result.code !== 'stale_revision') return null;
  return result.message?.trim() || 'This Promotion changed outside the editor. Reload it first.';
}
