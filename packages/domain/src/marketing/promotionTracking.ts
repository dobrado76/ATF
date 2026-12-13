import type { PromotionRecord } from '@mmg/schemas';

export type PromotionTrackingParameters = {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
};

const TRACKING_QUERY_KEYS: Readonly<Record<keyof PromotionTrackingParameters, string>> = {
  source: 'utm_source',
  medium: 'utm_medium',
  campaign: 'utm_campaign',
  content: 'utm_content',
  term: 'utm_term',
};

export function buildPromotionTrackingUrl(
  targetUrl: string,
  tracking: PromotionTrackingParameters,
): { ok: true; url: string } | { ok: false; value: string; reason: string } {
  if (!targetUrl.trim()) {
    return { ok: false, value: '', reason: 'Add a target URL to preview tracking.' };
  }
  let url: URL;
  try {
    url = new URL(targetUrl.trim());
  } catch {
    return { ok: false, value: targetUrl, reason: 'Target URL is not valid.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return {
      ok: false,
      value: targetUrl,
      reason: 'Target URL must use HTTP or HTTPS.',
    };
  }
  for (const [field, queryKey] of Object.entries(TRACKING_QUERY_KEYS) as Array<
    [keyof PromotionTrackingParameters, string]
  >) {
    const value = tracking[field]?.trim();
    if (value) url.searchParams.set(queryKey, value);
    else url.searchParams.delete(queryKey);
  }
  return { ok: true, url: url.toString() };
}

export function promotionOutboundUrl(promotion: PromotionRecord): string {
  const targetUrl = promotion.targetUrl?.trim() ?? '';
  if (!targetUrl) return '';
  const tracked = buildPromotionTrackingUrl(targetUrl, promotion.tracking ?? {});
  return tracked.ok ? tracked.url : targetUrl;
}
