import { describe, expect, it } from 'vitest';
import {
  addResearchEvidence,
  createResearchCampaign,
  materialiseInvestigationRequest,
  recordFinding,
  researchFixtureScenarios,
  runNoveltyGate,
} from '@mmg/domain/workforce';

/**
 * Explicitly launched: `npm run test:research:live` with MMG_RESEARCH_LIVE=1 and OPENAI_API_KEY set.
 * Live path only asks a model to critique a bounded campaign brief — it does not browse the web
 * or auto-implement proposals. Deterministic gates still reject vendor-only establishment.
 */
const LIVE = process.env.MMG_RESEARCH_LIVE === '1' && Boolean(process.env.OPENAI_API_KEY);
const BASE_URL = (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
const MODEL = process.env.MMG_RESEARCH_LIVE_MODEL ?? 'gpt-4o-mini';

describe('research innovation live critique (opt-in)', () => {
  it('deterministic gates always run', () => {
    const fx = researchFixtureScenarios();
    let campaign = fx.unsupportedClaim;
    campaign = addResearchEvidence(campaign, {
      id: 'REVID_live_vendor',
      title: 'Brochure',
      source: 'https://vendor.example',
      sourceKind: 'vendor',
      collectedAt: fx.now,
      quality: 'vendor_marketing',
      summary: 'Claims universal superiority',
      citation: 'Vendor page',
    }, fx.now) as typeof campaign;
    const refused = recordFinding(campaign, {
      id: 'RFIND_live',
      title: 'Universal superiority',
      claimStatus: 'established_finding',
      summary: '10x',
      evidenceIds: ['REVID_live_vendor'],
      uncertainties: [],
      missingEvidence: [],
      businessRelevance: 'Replace stack',
      businessBenefitProven: true,
      createdAt: fx.now,
    }, fx.now);
    expect('ok' in refused && refused.ok === false).toBe(true);
  });

  it.skipIf(!LIVE)('model critiques a bounded investigation brief without claiming business benefit', async () => {
    const campaign = createResearchCampaign({
      id: 'RCAMP_live',
      organizationId: 'org-live',
      now: new Date().toISOString(),
      title: 'Live critique: local retrieval',
      trigger: 'user_request',
      researchQuestion: 'Is a bounded local ANN spike worth a supervised prototype for Context Seeds?',
      businessRelevance: 'Retrieval quality',
      scope: 'Context Seeds only',
      budgetUsd: 5,
      timeLimitHours: 1,
      expectedDeliverable: 'Advisor-style critique of the investigation brief',
    });
    const gated = runNoveltyGate(campaign, researchFixtureScenarios().noveltyContext, campaign.createdAt);
    const brief = materialiseInvestigationRequest(gated);
    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'You critique MCC research briefs. Reply JSON: { "okToProceed": boolean, "risks": string[], "notes": string }. Never claim proven business benefit. Never recommend silent production changes.',
          },
          { role: 'user', content: brief.request.slice(0, 4000) },
        ],
      }),
    });
    expect(response.ok).toBe(true);
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = payload.choices?.[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(content) as { okToProceed?: boolean; risks?: string[]; notes?: string };
    expect(Array.isArray(parsed.risks) || typeof parsed.notes === 'string').toBe(true);
    expect(JSON.stringify(parsed).toLowerCase()).not.toMatch(/proven business benefit|silently modify production/);
  }, 60_000);
});
