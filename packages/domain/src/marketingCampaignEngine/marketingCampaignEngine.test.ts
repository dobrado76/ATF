import { describe, expect, it } from 'vitest';
import { runMarketingAcceptanceScenario } from './acceptanceScenario.js';
import { findDuplicateCandidates } from './inventory.js';
import { editorialGuidance, pipelineForFormat, stageRequiresHumanApproval } from './pipeline.js';
import { assignMarketingRoles, roleMayAuthorisePublication } from './roles.js';
import { classifyQuickWins, rankCampaignOpportunities } from './opportunityRank.js';
import {
  applyItemDecision,
  approvePreparation,
  markAwaitingHitl,
  proposeCampaignStrategy,
  publishableItems,
} from './strategy.js';
import { POSITION_TEMPLATES } from '../workforce/templates.js';

describe('marketing campaign engine', () => {
  it('includes the four Marketing positions as templates', () => {
    const keys = POSITION_TEMPLATES.map((t) => t.key);
    expect(keys).toContain('marketing_manager');
    expect(keys).toContain('audience_channel_researcher');
    expect(keys).toContain('content_writer');
    expect(keys).toContain('campaign_analyst');
  });

  it('allows one employee to cover multiple roles without forcing hires', () => {
    const assignments = assignMarketingRoles({
      available: [{ employeeId: 'solo', templateKey: 'marketing_manager' }],
    });
    expect(assignments.every((a) => a.employeeId === 'solo' || a.notes?.includes('Unstaffed'))).toBe(true);
    expect(assignments.filter((a) => a.employeeId === 'solo').length).toBeGreaterThanOrEqual(1);
    expect(roleMayAuthorisePublication('advisor')).toBe(false);
    expect(roleMayAuthorisePublication('marketing_manager')).toBe(false);
  });

  it('ranks opportunities without equating reach with value', () => {
    const ranked = rankCampaignOpportunities([
      {
        id: 'viral',
        title: 'Viral but off-topic',
        potentialReach: 99,
        audienceRelevance: 10,
        strategicAlignment: 10,
        evidenceQuality: 20,
        expectedBenefit: 15,
      },
      {
        id: 'fit',
        title: 'Small relevant community',
        potentialReach: 20,
        audienceRelevance: 90,
        strategicAlignment: 90,
        evidenceQuality: 80,
        expectedBenefit: 75,
        preparationEffortInverse: 70,
        availableContent: 70,
      },
    ]);
    expect(ranked[0]!.title).toBe('Small relevant community');
    expect(classifyQuickWins(ranked).some((r) => r.id.includes('fit') || r.title.includes('Small'))).toBe(true);
  });

  it('builds a strategy with channel-specific content and HITL stages', () => {
    const { run, workBrief } = proposeCampaignStrategy({
      id: 'MCE_1',
      now: '2026-11-14T00:00:00.000Z',
      objective: 'Investigate Meaningfulness research opportunities',
      theme: 'Meaningfulness',
      signals: [{ id: 's1', title: 'Forum thread', audienceRelevance: 70, expectedBenefit: 60 }],
    });
    expect(run.status).toBe('proposed');
    expect(run.contentPlan.length).toBeGreaterThanOrEqual(3);
    expect(new Set(run.contentPlan.map((c) => c.editorialProfile)).size).toBeGreaterThan(1);
    expect(workBrief).toMatch(/HITL/);
    expect(pipelineForFormat('full_article')).toContain('human_approval');
    expect(stageRequiresHumanApproval('human_approval')).toBe(true);
    expect(editorialGuidance('philosophy_forum')).toMatch(/without a website link/i);

    let next = approvePreparation(run, '2026-11-14T01:00:00.000Z');
    expect(next.status).toBe('approved_for_preparation');
    next = markAwaitingHitl(next, '2026-11-14T02:00:00.000Z');
    expect(next.status).toBe('awaiting_publication_approvals');
    next = applyItemDecision(next, next.contentPlan[0]!.id, 'approved', '2026-11-14T03:00:00.000Z');
    next = applyItemDecision(next, next.contentPlan[1]!.id, 'rejected', '2026-11-14T03:00:00.000Z');
    expect(publishableItems(next)).toHaveLength(1);
  });

  it('detects duplicate inventory candidates', () => {
    const inventory = [
      { id: '1', title: 'Functional Agency', kind: 'published_article' as const },
      { id: '2', title: 'Other', kind: 'draft' as const },
    ];
    expect(findDuplicateCandidates({ title: 'Functional Agency', kind: 'draft' }, inventory).length).toBeGreaterThan(0);
  });

  it('runs the controlled acceptance scenario with mocked publishing', () => {
    const result = runMarketingAcceptanceScenario();
    expect(result.published).toEqual(['linkedin']);
    expect(result.blocked).toEqual(expect.arrayContaining(['article', 'community', 'linkedin_tampered']));
    expect(result.run.status).toBe('monitoring');
    expect(result.improvement).toMatch(/Evidence-backed/);
    expect(result.steps.length).toBeGreaterThan(8);
  });
});
