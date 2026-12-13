import { describe, expect, it } from 'vitest';
import { OPERATIONAL_TOOL_NAMES, OPERATIONAL_WRITE_TOOLS } from '@mmg/domain/agentSurfaces';
import { POSITION_TEMPLATES, routeProvider } from '@mmg/domain/workforce';
import { listWorkforceProviders } from '../apps/desktop/src/main/workforce/providers.js';

/**
 * Regression: Marketing Manager (Marq) was blocked before campaign tools ran because
 * providers did not advertise the `marketing` capability required by Marketing templates.
 */
describe('Marketing Manager campaign access', () => {
  const marketingTemplates = POSITION_TEMPLATES.filter((template) =>
    template.requiredCapabilities.includes('marketing'),
  );

  it('keeps Marketing templates requiring the marketing chip', () => {
    expect(marketingTemplates.map((t) => t.key)).toEqual(
      expect.arrayContaining([
        'marketing_manager',
        'marketing_coordinator',
        'audience_channel_researcher',
        'content_writer',
        'campaign_analyst',
      ]),
    );
  });

  it('routes every Marketing template against its default provider catalog', () => {
    const providers = listWorkforceProviders();
    for (const template of marketingTemplates) {
      const providerId = template.defaultProviderId ?? 'openai';
      const routed = routeProvider({
        employee: {
          id: `EMP-${template.key}`,
          title: template.title,
          actorKind: 'virtual',
          organizationId: 'ORG',
          status: 'active',
          preferredProviderId: providerId,
          allowedCapabilities: [...template.requiredCapabilities],
        },
        requiredCapabilities: template.requiredCapabilities.filter(
          (capability) => capability !== 'knowledge' && capability !== 'research',
        ),
        allowPaidFallback: false,
        allowImplicit: false,
        providers,
      });
      expect(routed, `${template.key} → ${providerId}`).toEqual({ ok: true, providerId });
    }
  });

  it('exposes campaign preparation tools (writes included) without publish verbs', () => {
    expect(OPERATIONAL_TOOL_NAMES).toEqual(
      expect.arrayContaining([
        'listMarketingEngineRuns',
        'proposeMarketingCampaign',
        'prepareTopMarketingOpportunities',
        'getMarketingProposal',
        'writeMarketingContent',
        'submitMarketingContentForApproval',
        'assessIpCoverage',
        'requestEditorialMaterial',
      ]),
    );
    expect(OPERATIONAL_WRITE_TOOLS).toEqual(
      expect.arrayContaining([
        'proposeMarketingCampaign',
        'writeMarketingContent',
        'submitMarketingContentForApproval',
      ]),
    );
    expect(OPERATIONAL_TOOL_NAMES.join(' ')).not.toMatch(/\bpublish\b/i);
  });
});
