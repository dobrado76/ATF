export function draftPromotionFromPublishedArticle(input: {
  publicUrl: string;
  title: string;
  assetId?: string;
  campaignId?: string;
  channel: string;
  destinationKey: string;
  providerId: string;
}): { ok: true; record: Record<string, unknown> } | { ok: false; message: string } {
  if (!input.publicUrl.startsWith('https://')) {
    return { ok: false, message: 'Publish the article to the website before creating a promotion.' };
  }
  if (!input.assetId) return { ok: false, message: 'Link an asset on this article before creating a promotion.' };
  if (!input.campaignId) return { ok: false, message: 'Link a campaign on this article before creating a promotion.' };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.destinationKey)) {
    return { ok: false, message: 'Destination key must use lowercase letters, numbers, and single hyphens.' };
  }
  return {
    ok: true,
    record: {
      title: input.title,
      assetId: input.assetId,
      campaignId: input.campaignId,
      channel: input.channel,
      destinationKey: input.destinationKey,
      status: 'planned',
      approvalState: 'draft',
      targetUrl: input.publicUrl,
      transport: { provider: input.providerId },
      provenance: { sourceKind: 'human' },
    },
  };
}
