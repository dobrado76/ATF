import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  executeOperationalTool,
  OPERATIONAL_READ_TOOLS,
  type OperationalWorkspaceView,
} from '@mmg/domain/agentSurfaces';
import {
  assessIpCoverage,
  campaignItemMaterial,
  campaignItemSubmission,
  proposeCampaignStrategy,
  type CampaignEngineRun,
} from '@mmg/domain/marketingCampaignEngine';
import {
  attachEditorialDraftToRun,
  buildEditorialWorkSpec,
  buildInitialEditorialDraft,
  createEditorialCycle,
  mapContentFormatToReviewType,
  normaliseContentFormat,
  readEditorialStore,
  resolveEditorialStaff,
  runEditorialServiceStep,
  upsertEditorialCycle,
  writeEditorialStore,
} from '@mmg/domain/editorial';
import {
  buildReviewWorkSpec,
  planReview,
  readReviewBoardStore,
  rubricFor,
  runReviewServiceStep,
  saveSourceSnapshot,
  upsertReview,
  writeReviewBoardStore,
  type AudienceReview,
  type HatCompleter,
} from '@mmg/domain/reviewBoard';
import { advanceWork } from '@mmg/domain/workforce';
import { assertPublicationAllowed, createHitlDraft, transitionHitl } from '@mmg/domain/hitl';

/**
 * Deterministic cross-system scenario:
 *   Marketing assesses IP coverage (assessIpCoverage / listIps / listSkills / listChannels / listCoverageGaps)
 *   → identifies an uncovered IP & channel
 *   → proposes a campaign (proposeMarketingCampaign)
 *   → commissions material from Editorial (requestEditorialMaterial)
 *   → Editorial runs Work Engine loop: draft → Audience Review Board → Chief Editor brief → Writer revision → re-review → owner hand-off
 *   → reviewed draft is linked back to the Marketing campaign awaiting human HITL approval (no paid inference, no real publishing).
 */

const NOW = '2026-12-03T10:00:00.000Z';
const roots: string[] = [];
let seq = 0;
const newId = (prefix: string) => `${prefix}-${String(++seq).padStart(4, '0')}`;

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scenario-mkt-editorial-'));
  roots.push(root);
  return root;
}

function makeStubCompleter(round: number): HatCompleter {
  return async (prompt, meta) => {
    const rubric = rubricFor('newsletter');
    const majorIssue = round === 1;
    expect(prompt.system).toContain('This is a simulation, not a real person.');
    const scores = rubric.criteria.map((c) => ({
      criterion: c.id,
      score: majorIssue ? 46 : 84,
      confidence: 'medium',
      reason: 'Deterministic stub evaluation.',
      anchor: { paragraph: 2 },
    }));
    return {
      text: JSON.stringify({
        reaction: majorIssue ? 'Clarify why returning players should revisit Lanternwake Chronicles now.' : 'Clear, engaging newsletter piece.',
        wouldContinue: majorIssue ? 'no' : 'yes',
        wouldShare: majorIssue ? 'maybe' : 'yes',
        overall: majorIssue ? 46 : 84,
        scores,
        observations: [
          {
            kind: majorIssue ? 'suggestion' : 'reaction',
            text: majorIssue
              ? 'Lead with one concrete reason returning players care about Lanternwake Chronicles.'
              : 'Opening value proposition is clear and concrete.',
            sentiment: majorIssue ? 'negative' : 'positive',
            severity: majorIssue ? 'major' : 'minor',
            criterion: 'clarity',
            anchor: { paragraph: 2 },
          },
        ],
        confusions: [],
      }),
      promptTokens: 100,
      completionTokens: 80,
      costUsd: 0.0003,
      model: `stub-model-${meta.hatId}`,
      providerId: 'anthropic',
    };
  };
}

async function runPanelThroughWorkEngine(input: {
  root: string;
  title: string;
  text: string;
  intendedAudience: string;
  objective: string;
  baselineReviewId?: string;
  round: number;
}): Promise<AudienceReview> {
  const store = readReviewBoardStore(input.root, NOW);
  const planned = planReview({
    store,
    submission: {
      title: input.title,
      text: input.text,
      contentType: 'newsletter',
      intendedAudience: input.intendedAudience,
      objective: input.objective,
      ...(input.baselineReviewId
        ? { baselineReviewId: input.baselineReviewId }
        : { hatIds: ['curious-non-specialist', 'copy-editor', 'practical-takeaway-seeker'] }),
    },
    requestedBy: { kind: 'employee', id: 'EMP-CE', label: 'Chief Editor' },
    analystEmployeeId: 'EMP-ARA',
    newId,
    now: NOW,
  });
  if (!planned.ok) throw new Error(planned.message);
  saveSourceSnapshot(input.root, planned.review.source.versionHash, planned.text);
  writeReviewBoardStore(input.root, upsertReview(store, planned.review, NOW));

  const spec = buildReviewWorkSpec({
    review: planned.review,
    specId: newId('WSPEC'),
    organizationId: 'ORG-EMBERFORGE',
    analystEmployeeId: 'EMP-ARA',
    requesterId: 'EMP-CE',
    estimatedCostPerHat: 0.001,
    passesPerHat: 1,
    newId,
    now: NOW,
  });
  await advanceWork(
    spec,
    {
      now: () => NOW,
      newId,
      persist: () => undefined,
      execute: (s, step) =>
        runReviewServiceStep({ libraryRoot: input.root, now: () => NOW, complete: makeStubCompleter(input.round) }, s, step),
    },
    { holder: 'scenario-test' },
  );
  return readReviewBoardStore(input.root, NOW).reviews.find((r) => r.id === planned.review.id)!;
}

describe('Scenario: Marketing IP coverage assessment → campaign proposal → Editorial revision loop → HITL', () => {
  it('runs end-to-end without paid inference or publishing, and blocks cleanly when Editorial is unstaffed', async () => {
    const root = tempLibrary();
    const runs: CampaignEngineRun[] = [];

    const ips = [
      { id: 'IP-ECHOES', title: 'Echoes of Aether', slug: 'echoes-of-aether', status: 'active', classification: 'Video game IP' },
      { id: 'IP-LANTERN', title: 'Lanternwake Chronicles', slug: 'lanternwake-chronicles', status: 'maintained', classification: 'Video game IP' },
    ];
    const channels = [
      {
        id: 'CH-MASTODON',
        title: 'Mastodon',
        platform: 'mastodon',
        marketingChannel: 'mastodon',
        coverageStatus: 'active' as const,
        enabled: true,
        projectIds: [],
        updatedAt: NOW,
      },
      {
        id: 'CH-NEWSLETTER',
        title: 'Studio Newsletter',
        platform: 'newsletter',
        marketingChannel: 'newsletter',
        coverageStatus: 'active' as const,
        enabled: true,
        projectIds: [],
        updatedAt: NOW,
      },
    ];
    const libraryCampaigns = [
      {
        id: 'CAMP-ECHOES',
        title: 'Echoes Reveal',
        ipId: 'IP-ECHOES',
        status: 'active',
        channels: ['mastodon', 'newsletter'],
        updatedAt: '2026-12-01T10:00:00.000Z',
      },
    ];

    // 1. Verify blocker when no Editorial unit / Chief Editor is active.
    const unstaffed = resolveEditorialStaff({
      positions: [{ id: 'POS-MKT', templateKey: 'marketing_manager' }],
      employees: [{ id: 'EMP-MKT', name: 'Mina', title: 'Marketing Manager', positionId: 'POS-MKT', status: 'active' }],
    });
    expect(unstaffed.ok).toBe(false);
    if (!unstaffed.ok) {
      expect(unstaffed.code).toBe('no_editorial_unit');
      expect(unstaffed.message).toMatch(/Chief Editor/i);
    }

    // 2. Staffed Editorial unit.
    const staffed = resolveEditorialStaff({
      positions: [
        { id: 'POS-MKT', templateKey: 'marketing_manager' },
        { id: 'POS-CE', templateKey: 'chief_editor' },
        { id: 'POS-WR', templateKey: 'content_writer' },
        { id: 'POS-ARA', templateKey: 'audience_review_analyst' },
      ],
      employees: [
        { id: 'EMP-MKT', name: 'Mina', title: 'Marketing Manager', positionId: 'POS-MKT', status: 'active' },
        { id: 'EMP-CE', name: 'Clara', title: 'Chief Editor', positionId: 'POS-CE', status: 'active' },
        { id: 'EMP-WR', name: 'Owen', title: 'Editorial Writer', positionId: 'POS-WR', status: 'active' },
        { id: 'EMP-ARA', name: 'Nadia', title: 'Audience Review Analyst', positionId: 'POS-ARA', status: 'active' },
      ],
    });
    expect(staffed.ok).toBe(true);
    if (!staffed.ok) throw new Error(staffed.message);

    // 3. Build an OperationalWorkspaceView wired to our in-memory Marketing + Editorial stores.
    const view: OperationalWorkspaceView = {
      listSummaries: () => [],
      getRecord: () => null,
      createEntity: () => ({ ok: false }),
      saveEntity: () => ({ ok: false }),
      transitionTask: () => ({ ok: false }),
      listSoe: () => [],
      readSoeSection: () => ({ ok: false }),
      upsertSoeRecord: () => ({ ok: false }),
      listNewsFeeds: () => [{ id: 'FEED-1', title: 'Indie Digest', url: 'https://example.com/rss', enabled: true }],
      listChannels: () => channels.map((c) => ({ ...c })),
      listCoverageGaps: () => [{ id: 'GAP-1', title: 'Lanternwake Chronicles has no newsletter coverage', verified: true }],
      listIps: () => ips.map((ip) => ({ ...ip })),
      getIp: (id) => ips.find((ip) => ip.id === id) ?? null,
      assessIpCoverage: (input) =>
        assessIpCoverage({
          ips,
          channels,
          campaigns: libraryCampaigns,
          engineRuns: runs,
          ...(input?.ipId ? { ipId: input.ipId } : {}),
          now: NOW,
        }) as unknown as Record<string, unknown>,
      listSkills: () => [{ id: 'sk-campaign-copy', title: 'Campaign copy drafting', status: 'active', enabled: true }],
      getSkill: (id) => (id === 'sk-campaign-copy' ? { record: { id }, markdown: '# Campaign copy drafting' } : null),
      proposeMarketingCampaign: (input) => {
        const { run, workBrief } = proposeCampaignStrategy({
          id: newId('MCE'),
          now: NOW,
          objective: input.objective,
          audience: input.audience,
          theme: input.theme,
          ipIds: input.ipIds,
          channelIds: input.channelIds,
        });
        runs.push(run);
        return { ok: true, run: run as unknown as Record<string, unknown>, workBrief, message: 'Campaign proposed.' };
      },
      requestEditorialMaterial: async (input) => {
        const ip = ips.find((item) => item.id === input.ipId);
        const title = input.title ?? `${ip?.title ?? 'Campaign'} — ${input.channel} feature`;
        const draftV0 = buildInitialEditorialDraft({
          title,
          brief: input.brief,
          channel: input.channel,
          format: input.format,
          targetAudience: input.targetAudience,
          ipTitle: ip?.title,
        });
        const specId = newId('WSPEC');
        const cycle = createEditorialCycle({
          id: newId('ECYC'),
          title,
          text: draftV0,
          contentType: mapContentFormatToReviewType(input.format),
          intendedAudience: input.targetAudience ?? 'Studio readers',
          objective: input.brief,
          maxRevisionRounds: 2,
          runReviewBoard: input.runReviewBoard !== false,
          workSpecId: specId,
          chiefEditorEmployeeId: staffed.staff.chiefEditor.id,
          writerEmployeeId: staffed.staff.writer?.id,
          analystEmployeeId: staffed.staff.analyst?.id,
          marketingLink: {
            campaignId: input.campaignId,
            ipId: input.ipId,
            channel: input.channel,
            format: input.format,
            requestedByEmployeeId: input.requestingEmployeeId,
          },
          now: NOW,
        });
        writeEditorialStore(root, upsertEditorialCycle(readEditorialStore(root, NOW), cycle, NOW));

        const spec = buildEditorialWorkSpec({
          cycle,
          specId,
          organizationId: 'ORG-EMBERFORGE',
          requesterId: input.requestingEmployeeId ?? 'EMP-MKT',
          newId,
          now: NOW,
        });
        const workResult = await advanceWork(
          spec,
          {
            now: () => NOW,
            newId,
            persist: () => undefined,
            execute: (s, step) =>
              runEditorialServiceStep(
                {
                  libraryRoot: root,
                  now: () => NOW,
                  newId,
                  runReviewBoard: async ({ cycle: c, round, text, baselineReviewId }) => {
                    const review = await runPanelThroughWorkEngine({
                      root,
                      title: c.title,
                      text,
                      intendedAudience: c.intendedAudience,
                      objective: c.objective,
                      ...(baselineReviewId ? { baselineReviewId } : {}),
                      round,
                    });
                    return { ok: true, review };
                  },
                  getReview: (reviewId) => readReviewBoardStore(root, NOW).reviews.find((r) => r.id === reviewId),
                  reviser: ({ brief }) => ({
                    revisedText: [
                      title,
                      'Returning Lanternwake players can jump straight into the 1.3 maintenance-mode retrospective and see how its lighting work shaped Echoes of Aether.',
                      'Read the full breakdown in this month’s studio newsletter — no hype, just craft notes.',
                    ].join('\n\n'),
                    revisionSummary: 'Opened with concrete returning-player value per Chief Editor brief.',
                    addressedDirectives: brief.directives.map((d) => d.id),
                  }),
                },
                s,
                step,
              ),
          },
          { holder: 'scenario-test' },
        );
        expect(workResult.spec.state).toBe('delivered');

        const finalCycle = readEditorialStore(root, NOW).cycles.find((c) => c.id === cycle.id)!;
        const targetIndex = runs.findIndex((r) => r.id === input.campaignId);
        const attached = attachEditorialDraftToRun({
          run: runs[targetIndex]!,
          cycle: finalCycle,
          channel: input.channel,
          format: normaliseContentFormat(input.format),
          now: NOW,
        });
        runs[targetIndex] = attached.run;
        return {
          ok: true,
          cycleId: finalCycle.id,
          workSpecId: specId,
          handoffId: finalCycle.ownerHandoff?.id,
          itemId: attached.item.id,
          publicationApproved: false,
          requiresHitlApproval: true,
        };
      },
    };

    // 4. Universal read tools are available to any employee (even read-only/advisor actors).
    for (const readTool of ['listIps', 'assessIpCoverage', 'listChannels', 'listCoverageGaps', 'listNewsFeeds', 'listSkills'] as const) {
      expect((OPERATIONAL_READ_TOOLS as readonly string[]).includes(readTool)).toBe(true);
      const res = await executeOperationalTool(view, { tool: readTool }, { allowWrites: false, actorEmployeeId: 'EMP-MKT' });
      expect(res.ok).toBe(true);
    }
    expect((await executeOperationalTool(view, { tool: 'getIp', id: 'IP-LANTERN' }, { allowWrites: false })).ok).toBe(true);
    expect((await executeOperationalTool(view, { tool: 'getSkill', id: 'sk-campaign-copy' }, { allowWrites: false })).ok).toBe(true);

    // 5. Marketing assesses IP coverage and identifies uncovered IP & missing channel.
    const coverageRes = await executeOperationalTool(view, { tool: 'assessIpCoverage' }, { actorEmployeeId: 'EMP-MKT' });
    expect(coverageRes.ok).toBe(true);
    const report = coverageRes.output as {
      summary: { covered: number; partial: number; uncovered: number };
      assessments: Array<{ ipId: string; coverageStatus: string; missingChannels: string[] }>;
    };
    expect(report.summary).toEqual({ covered: 1, partial: 0, uncovered: 1 });
    const uncovered = report.assessments.find((a) => a.coverageStatus === 'uncovered')!;
    expect(uncovered.ipId).toBe('IP-LANTERN');
    expect(uncovered.missingChannels).toContain('newsletter');

    // 6. Marketing proposes a campaign for the uncovered IP & channel.
    const proposed = await executeOperationalTool(
      view,
      {
        tool: 'proposeMarketingCampaign',
        objective: 'Re-engage returning players for Lanternwake Chronicles via studio newsletter',
        audience: 'Returning Lanternwake players and indie game fans',
        theme: 'Lanternwake Chronicles Retrospective',
        ipIds: [uncovered.ipId],
        channelIds: ['newsletter'],
      },
      { actorEmployeeId: 'EMP-MKT' },
    );
    expect(proposed.ok).toBe(true);
    const campaignId = ((proposed.output as { run: { id: string } }).run).id;

    // 7. Marketing commissions material from Editorial through Work Engine.
    const commissioned = await executeOperationalTool(
      view,
      {
        tool: 'requestEditorialMaterial',
        campaignId,
        ipId: uncovered.ipId,
        channel: 'newsletter',
        format: 'newsletter_digest',
        brief: 'Write a studio newsletter retrospective highlighting Lanternwake Chronicles and why returning players should revisit it.',
        targetAudience: 'Returning Lanternwake players and indie game fans',
        runReviewBoard: true,
      },
      { actorEmployeeId: 'EMP-MKT' },
    );
    expect(commissioned.ok).toBe(true);
    const commOut = commissioned.output as {
      cycleId: string;
      workSpecId: string;
      handoffId: string;
      itemId: string;
      publicationApproved: boolean;
      requiresHitlApproval: boolean;
    };
    expect(commOut.publicationApproved).toBe(false);
    expect(commOut.requiresHitlApproval).toBe(true);

    // 8. Verify Editorial ran full loop (v0 → Review Board → Chief Editor brief → Writer v1 → re-review → owner hand-off).
    const cycle = readEditorialStore(root, NOW).cycles.find((c) => c.id === commOut.cycleId)!;
    expect(cycle.status).toBe('ready_for_owner_review');
    expect(cycle.versions).toHaveLength(2);
    expect(cycle.rounds).toHaveLength(2);
    expect(cycle.ownerHandoff?.publicationApproved).toBe(false);
    expect(cycle.ownerHandoff?.requiresHitlApproval).toBe(true);
    expect(cycle.marketingLink?.campaignId).toBe(campaignId);
    expect(cycle.marketingLink?.ipId).toBe('IP-LANTERN');

    // 9. Verify reviewed draft is attached back to the Marketing campaign and stops at human HITL approval.
    const updatedRun = runs.find((r) => r.id === campaignId)!;
    const attachedItem = updatedRun.contentPlan.find((item) => item.id === commOut.itemId)!;
    expect(attachedItem.editorialCycleId).toBe(cycle.id);
    expect(attachedItem.editorialHandoffId).toBe(cycle.ownerHandoff?.id);
    expect(attachedItem.editorialVersionHash).toBe(cycle.versions[1]!.versionHash);
    expect(attachedItem.body).toBe(cycle.versions[1]!.text);
    expect(attachedItem.approvalState).toBe('draft');

    // Submit to HITL queue and verify automated publication is refused until a human approves.
    const submission = campaignItemSubmission(updatedRun, attachedItem);
    expect(submission.ok).toBe(true);
    if (!submission.ok) throw new Error(submission.reason);
    const hitlDraft = createHitlDraft({
      id: newId('HITL'),
      now: NOW,
      by: { kind: 'employee', id: 'EMP-MKT', label: 'Marketing Manager' },
      actionType: submission.submission.actionType,
      targetSystem: submission.submission.targetSystem,
      material: submission.submission.material,
      preview: submission.submission.preview,
      subjectEntityId: submission.submission.subjectEntityId,
      subjectEntityType: submission.submission.subjectEntityType,
      campaignId: submission.submission.campaignId,
      destination: submission.submission.destination,
      connectorMode: submission.submission.connectorMode,
    });
    const pending = transitionHitl(hitlDraft, 'submit', { now: NOW, by: { kind: 'employee', id: 'EMP-MKT' } });
    expect(pending.ok).toBe(true);
    if (!pending.ok) throw new Error(pending.message);

    // Employee cannot approve; automated publisher is refused while pending.
    expect(
      transitionHitl(pending.action, 'approve', {
        now: NOW,
        by: { kind: 'employee', id: 'EMP-MKT' },
        material: campaignItemMaterial(attachedItem),
      }).ok,
    ).toBe(false);
    expect(
      assertPublicationAllowed({
        action: pending.action,
        material: campaignItemMaterial(attachedItem),
        now: NOW,
        requesterIsAutomated: true,
      }),
    ).toMatchObject({ ok: false, code: 'not_approved' });
  });
});
