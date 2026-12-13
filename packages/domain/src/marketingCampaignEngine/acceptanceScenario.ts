import { assertPublicationAllowed } from '../hitl/gateway.js';
import { bindPayload } from '../hitl/binding.js';
import type { HitlActionAuthorisation } from '../hitl/types.js';
import { HITL_SCHEMA, HITL_SCHEMA_VERSION } from '../hitl/types.js';
import { proposeCampaignStrategy, approvePreparation, markAwaitingHitl, applyItemDecision, publishableItems } from './strategy.js';
import type { CampaignEngineRun } from './types.js';

export type MockConnectorResult =
  | { ok: true; publishedId: string; evidence: string }
  | { ok: false; code: string; message: string };

/**
 * Controlled end-to-end acceptance scenario (mocked connector).
 * Verifies no publication before HITL approval of the exact payload.
 */
export function runMarketingAcceptanceScenario(now = '2026-11-14T12:00:00.000Z'): {
  run: CampaignEngineRun;
  steps: string[];
  published: string[];
  blocked: string[];
  improvement: string;
} {
  const steps: string[] = [];
  const published: string[] = [];
  const blocked: string[] = [];

  steps.push('1. News Manager flags a Meaningfulness-relevant topic');
  steps.push('2. Channel Researcher surfaces an audience opportunity');

  const { run: proposed } = proposeCampaignStrategy({
    id: 'MCE_acceptance',
    now,
    objective: 'Promote the latest Meaningfulness research through authentic channels',
    audience: 'Readers interested in Functional Agency and free will',
    theme: 'Functional Agency',
    strategicGoal: 'Meaningful engagement, not mass promotion',
    signals: [
      {
        id: 'news:topic-1',
        title: 'News: discussion of agency and meaning',
        kind: 'community_engagement',
        audienceRelevance: 80,
        availableContent: 70,
        preparationEffortInverse: 65,
        expectedBenefit: 70,
        strategicAlignment: 85,
        evidenceQuality: 60,
        newsItemId: 'NEWS_demo',
        sourceRefs: ['news:topic-1', 'channel:philosophy'],
      },
      {
        id: 'channel:philosophy-gap',
        title: 'Coverage gap: philosophy forums unmonitored',
        kind: 'coverage_gap',
        audienceRelevance: 75,
        preparationEffortInverse: 40,
        expectedBenefit: 65,
        strategicAlignment: 80,
        evidenceQuality: 55,
        channelOpportunityId: 'COP_demo',
      },
    ],
    availableEmployees: [
      { employeeId: 'emp-mgr', templateKey: 'marketing_manager' },
      { employeeId: 'emp-res', templateKey: 'audience_channel_researcher' },
      { employeeId: 'emp-wrt', templateKey: 'content_writer' },
      { employeeId: 'emp-an', templateKey: 'campaign_analyst' },
    ],
    existingContentTitles: ['Functional Agency — research note'],
  });
  steps.push('3. Marketing Manager evaluates and proposes a campaign');
  steps.push('4. Writer prepares an article and two channel-specific posts');

  let run = approvePreparation(proposed, now);
  steps.push('5–7. Internal review → campaign proposal → user approves preparation');

  run = {
    ...run,
    contentPlan: run.contentPlan.map((item, index) => ({
      ...item,
      body:
        index === 0
          ? 'Full article draft grounded in existing research note. No invented citations.'
          : index === 1
            ? 'LinkedIn-specific short insight on Functional Agency.'
            : 'Philosophy-forum reply that stands without a promotional link.',
      stage: 'internal_review',
    })),
    status: 'in_progress',
    updatedAt: now,
  };
  steps.push('5. Internal review checks accuracy and suitability');

  run = markAwaitingHitl(run, now);
  steps.push('8. Content enters Human Approval Inbox');

  const article = run.contentPlan[0]!;
  const linkedin = run.contentPlan[1]!;
  const community = run.contentPlan[2]!;

  run = applyItemDecision(run, linkedin.id, 'approved', now);
  run = applyItemDecision(run, community.id, 'rejected', now);
  steps.push('9. User approves one post and rejects another');

  const approvedMaterial = {
    text: linkedin.body,
    channel: 'linkedin',
    schedule: null,
  };
  const hitlApproved: HitlActionAuthorisation = {
    id: 'HITL_acc_1',
    schema: HITL_SCHEMA,
    schemaVersion: HITL_SCHEMA_VERSION,
    actionType: 'public_post',
    targetSystem: 'mock-linkedin',
    connectorMode: 'api',
    risk: 'medium',
    state: 'approved',
    binding: bindPayload(approvedMaterial),
    preview: { title: 'LinkedIn post', body: linkedin.body },
    approvedBy: { kind: 'human', id: 'principal', label: 'Principal' },
    approvedAt: now,
    createdAt: now,
    updatedAt: now,
    audit: [],
  };

  const tryPublish = (label: string, material: unknown, auth: HitlActionAuthorisation | null): MockConnectorResult => {
    if (!auth) {
      blocked.push(label);
      return { ok: false, code: 'no_hitl', message: 'No HITL authorisation.' };
    }
    const gate = assertPublicationAllowed({
      action: auth,
      material,
      now,
      requesterIsAutomated: true,
    });
    if (!gate.ok) {
      blocked.push(label);
      return { ok: false, code: gate.code, message: gate.message };
    }
    published.push(label);
    return { ok: true, publishedId: `mock_${label}`, evidence: 'mock-connector' };
  };

  tryPublish('article', { text: article.body, channel: 'owned_site' }, null);
  tryPublish('community', { text: community.body, channel: 'philosophy' }, null);
  tryPublish('linkedin', approvedMaterial, hitlApproved);
  tryPublish(
    'linkedin_tampered',
    { text: 'CHANGED AFTER APPROVAL', channel: 'linkedin', schedule: null },
    hitlApproved,
  );

  steps.push('10–11. Only approved matching payload publishes; evidence recorded');
  const publishable = publishableItems(run);
  run = {
    ...run,
    status: 'monitoring',
    lessons: [
      'Approved LinkedIn post published via test connector.',
      `Publishable items: ${publishable.length} (rejected/deferred excluded).`,
    ],
    updatedAt: now,
    history: [...run.history, { at: now, event: 'monitoring', note: 'Mock publication complete' }],
  };

  const improvement =
    'Evidence-backed improvement: keep community replies valuable without links; only promote when topical relevance is verified.';
  steps.push('12–13. Results available; workforce proposes improvement');
  steps.push(`Published: ${published.join(', ') || 'none'}; Blocked: ${blocked.join(', ') || 'none'}`);

  return { run, steps, published, blocked, improvement };
}
