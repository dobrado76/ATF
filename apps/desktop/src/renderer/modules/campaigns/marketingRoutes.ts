export const CAMPAIGNS_ROUTE = '/campaigns';
export const CAMPAIGN_DETAIL_ROUTE = '/campaigns/:campaignId';

export function campaignDetailPath(campaignId: string): string {
  return `${CAMPAIGNS_ROUTE}/${encodeURIComponent(campaignId)}`;
}
