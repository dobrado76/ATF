import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_DETAIL_ROUTE,
  CAMPAIGNS_ROUTE,
  campaignDetailPath,
} from '../apps/desktop/src/renderer/modules/campaigns/marketingRoutes.js';

describe('Marketing Studio routes', () => {
  it('preserves the existing Campaigns route', () => {
    expect(CAMPAIGNS_ROUTE).toBe('/campaigns');
  });

  it('provides a stable campaign detail route and encoded path builder', () => {
    expect(CAMPAIGN_DETAIL_ROUTE).toBe('/campaigns/:campaignId');
    expect(campaignDetailPath('MMG-CAMP-01/fixture')).toBe(
      '/campaigns/MMG-CAMP-01%2Ffixture',
    );
  });
});
