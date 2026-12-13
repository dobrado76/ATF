import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { IPC } from '../../shared/contracts.js';
import { channelIsMutation, forwardDecision } from '../libraryAccess/policy.js';
import { provisionTestInstallAuth } from '../../../../../tests/setup/installAuth.js';

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-wf-userdata-'));
provisionTestInstallAuth(userDataDir);

vi.mock('electron', () => ({
  app: { getPath: () => userDataDir, isPackaged: false, getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { showItemInFolder: () => undefined, openPath: async () => '' },
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService } = await import('./workforceService.js');
const { capabilityService } = await import('./capabilityService.js');
const { planningService } = await import('./planningService.js');
const { improvementReviewService } = await import('./improvementReviewService.js');
const { dashboardService } = await import('./dashboardService.js');
const { productEvolutionService } = await import('./productEvolutionService.js');
const { modelIntelligenceService } = await import('./modelIntelligenceService.js');
const { contextSeedService } = await import('../contextSeedService.js');
const { contextIntelligenceService } = await import('../contextIntelligenceService.js');
const { wikiService } = await import('../wikiService.js');

const roots: string[] = [];

function setupLibraryWithOrg(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-wf-svc-'));
  roots.push(root);
  initLibrary({ root, name: 'Integrated Control Plane Test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);

  fs.mkdirSync(path.join(root, 'workforce'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'workforce', 'org-brief.md'),
    '# Test Org\n\n## Purpose\n\nDeliver verifiable local software.\n',
    'utf8',
  );

  // Staff CoS, Software Engineer, Advisor, Knowledge Curator.
  const cos = workforceService.command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true });
  if (!cos.ok) throw new Error(cos.message);
  const eng = workforceService.command({ action: 'applyTemplate', templateKey: 'software_engineer', staff: true });
  if (!eng.ok) throw new Error(eng.message);
  const adv = workforceService.command({ action: 'applyTemplate', templateKey: 'advisor', staff: true });
  if (!adv.ok) throw new Error(adv.message);
  const cur = workforceService.command({ action: 'applyTemplate', templateKey: 'knowledge_curator', staff: true });
  if (!cur.ok) throw new Error(cur.message);

  // Create an IP, campaign with an objective, and stalled project so orgContext + planning + evolution have real MCC entities.
  const ip = libraryService.create({
    entityType: 'ip',
    record: { title: 'Test IP', slug: 'test-ip', status: 'active' },
  });
  if (!ip.ok) throw new Error(ip.message);
  const ipId = ip.detail.summary.id;
  const proj = libraryService.create({
    entityType: 'project',
    ipSlug: 'test-ip',
    record: { title: 'Calendar Sync', status: 'blocked', health: 'blocked', ipId },
  });
  if (!proj.ok) throw new Error(proj.message);
  const camp = libraryService.create({
    entityType: 'campaign',
    ipSlug: 'test-ip',
    record: {
      title: 'Desk Launch',
      slug: 'desk-launch',
      status: 'active',
      ipId,
      projectId: proj.detail.summary.id,
      objective: 'Ship deterministic offline calendar sync',
    },
  });
  if (!camp.ok) throw new Error(camp.message);

  return root;
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('Desktop services end-to-end integration (I6–I12 + Context Seeds + Wiki)', () => {
  it('integrates orgContextPreview, Health Check, Planning, Self-Improvement, Autonomy Enforcement, Product Evolution, Model Intelligence, Context Seeds, and Wiki Grasp', async () => {
    const root = setupLibraryWithOrg();
    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;
    const employees = (snap.desk as { snapshot: { employees: Array<{ id: string; title: string }> } }).snapshot.employees;
    const cos = employees.find((e) => /chief of staff/i.test(e.title))!;
    const eng = employees.find((e) => /software engineer/i.test(e.title))!;
    const advisor = employees.find((e) => /advisor/i.test(e.title))!;

    // 1. I7 Org context preview
    const orgCtx = workforceService.command({ action: 'orgContextPreview', employeeId: eng.id });
    expect(orgCtx.ok).toBe(true);
    if (orgCtx.ok) {
      expect(orgCtx.message).toContain('Deliver verifiable local software');
      expect(orgCtx.message).toContain('Ship deterministic offline calendar sync');
    }

    // 2. I6 Simulated Health Check + live refusal without confirmLive
    expect(capabilityService.preview({ mode: 'live', scope: 'workforce' }).ok).toBe(false);
    const capRun = capabilityService.runSimulated({ scope: 'workforce' });
    expect(capRun.ok).toBe(true);
    if (capRun.ok) expect(capRun.run.passed).toBeGreaterThan(0);

    // 3. I8 Proactive Planning: CoS review -> Advisor challenge -> Approve -> Assignment
    const planRev = planningService.runReview({ mode: 'full', cosEmployeeId: cos.id, submitForApproval: true });
    expect(planRev.ok).toBe(true);
    if (!planRev.ok) return;
    expect(planRev.proposals.length).toBeGreaterThan(0);
    const topProp = planRev.proposals[0]!;
    const advNote = planningService.advisorChallenge({
      proposalId: topProp.id,
      advisorEmployeeId: advisor.id,
      note: 'Verify existing tasks before expanding scope.',
    });
    expect(advNote.ok).toBe(true);

    const assigned = planningService.approveAndAssign({
      proposalId: topProp.id,
      authorisedAction: topProp.proposedNextAction,
      asOwner: true,
    });
    expect(assigned.ok).toBe(true);
    if (!assigned.ok) return;

    // Context preview on the created assignment includes orgContext summary + revision key.
    const ctxPrev = workforceService.command({ action: 'contextPreview', taskId: assigned.taskId, instructions: 'Follow canon.' });
    expect(ctxPrev.ok).toBe(true);
    if (ctxPrev.ok) expect(ctxPrev.message).toContain('[org-context revision');

    // 4. I10 Autonomy policy enforcement on dispatch
    const narrowed = dashboardService.setAutonomyPolicy({
      employeeId: eng.id,
      level: 'monitor_only',
      updatedBy: 'human-owner',
    });
    expect(narrowed.ok).toBe(true);
    // Reassign task to eng and attempt dispatch -> blocked by monitor_only policy!
    const engTask = workforceService.command({ action: 'objective', title: 'Test autonomy gate', managerId: eng.id });
    expect(engTask.ok).toBe(true);
    if (engTask.ok) {
      const createdId = (engTask.desk as { snapshot: { tasks: Array<{ id: string }> } }).snapshot.tasks.at(-1)!.id;
      const blockedDispatch = await workforceService.dispatch({ taskId: createdId });
      expect(blockedDispatch.ok).toBe(false);
      if (!blockedDispatch.ok) expect(blockedDispatch.message).toMatch(/Read-only monitoring/i);
    }

    // 5. I9 Self-improvement cycle from real blocker/feedback -> approve -> implement -> evaluate -> rollback
    const impRev = improvementReviewService.runReview({
      humanNote: 'Delegation routing failed on reparent check.',
    });
    expect(impRev.ok).toBe(true);
    if (!impRev.ok) return;
    const impApp = improvementReviewService.transition({
      cycleId: impRev.cycle.id,
      to: 'approved',
      actorEmployeeId: 'human-owner',
    });
    expect(impApp.ok).toBe(true);
    const impImpl = improvementReviewService.transition({
      cycleId: impRev.cycle.id,
      to: 'implementing',
      actorEmployeeId: 'human-owner',
    });
    expect(impImpl.ok).toBe(true);
    const impWorse = improvementReviewService.evaluate({
      cycleId: impRev.cycle.id,
      afterMetrics: impRev.cycle.baselines.map((b) => ({ ...b, value: b.value + 3 })),
      operationalEvidence: 'Regressed in follow-up verification.',
      actorEmployeeId: 'human-owner',
    });
    expect(impWorse.ok).toBe(true);
    if (impWorse.ok) expect(impWorse.improved).toBe(false);
    const impRolled = improvementReviewService.rollback({
      cycleId: impRev.cycle.id,
      reason: 'Restored prior routing config.',
      actorEmployeeId: 'human-owner',
    });
    expect(impRolled.ok).toBe(true);

    // 6. I11 Product Evolution discovery + supervised task/gap bridge
    const evoFound = productEvolutionService.discover();
    expect(evoFound.ok).toBe(true);
    if (!evoFound.ok) return;
    expect(evoFound.createdCount).toBeGreaterThan(0);
    const evidenceProp = evoFound.proposals.find((p) => p.evidenceKind === 'evidence_backed') ?? evoFound.proposals[0]!;
    const evoStarted = await productEvolutionService.approveAndStartSupervised({
      proposalId: evidenceProp.id,
      authorisedScope: evidenceProp.proposedUxAndFunctionality,
      confirmSpeculativeHypothesis: evidenceProp.evidenceKind === 'speculative_hypothesis',
    });
    expect(evoStarted.ok).toBe(true);
    if (evoStarted.ok) {
      expect(evoStarted.proposal.stage).toBe('implementation');
      expect(evoStarted.taskId).toBeTruthy();
      expect(evoStarted.gapId).toBeTruthy();
    }

    // 7. I10 Dashboard summary + preset checks
    const dash = dashboardService.summary();
    expect(dash.ok).toBe(true);
    if (dash.ok) {
      expect(dash.summary.operationalSummary.activeEmployees).toBeGreaterThanOrEqual(4);
      expect(dash.summary.awareness.strategicObjectives.length).toBeGreaterThan(0);
    }
    expect(dashboardService.runPreset({ presetId: 'e2e_delegation', confirmLive: false }).ok).toBe(false);
    expect(dashboardService.runPreset({ presetId: 'org_awareness' }).ok).toBe(true);

    // 8. Context Seeds + Wiki Grasp + Remote Library Access Policy
    const seedDir = path.join(root, 'seeds', 'knowledge');
    fs.mkdirSync(path.join(seedDir, '02_Research'), { recursive: true });
    fs.writeFileSync(path.join(seedDir, 'MANIFEST.yaml'), 'package: Service-Seed\nversion: "1.0"\n');
    fs.writeFileSync(
      path.join(seedDir, '02_Research', 'TR-002.md'),
      '---\ntitle: TR-002\nauthority: published_research\n---\n# DSP\n\nDisclosure-Stable Prediction preserves invariance.\n',
    );
    expect(contextSeedService.upsert({
      id: 'svc-seed',
      title: 'Service Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/knowledge',
      scope: 'organization',
    }).ok).toBe(true);
    expect(contextSeedService.validate('svc-seed').ok).toBe(true);
    const rebuilt = await contextSeedService.rebuild('svc-seed', false);
    expect(rebuilt.ok).toBe(true);
    const queryRes = contextSeedService.query({ query: 'Disclosure-Stable Prediction', mode: 'focused_lookup' });
    expect(queryRes.ok).toBe(true);
    if (queryRes.ok && queryRes.result) {
      expect(queryRes.result.outcome).toBe('supported');
      expect(contextSeedService.expandPassage({ passageId: queryRes.result.delivered[0]!.passageId }).ok).toBe(true);
    }
    const benchRes = contextSeedService.runBenchmark({ seedId: 'svc-seed', k: 3 });
    expect(benchRes.ok).toBe(true);

    // Wiki init + ingestContextSeeds -> approve -> vault page exists
    expect((await wikiService.command({ action: 'init' })).ok).toBe(true);
    const grasped = await wikiService.command({ action: 'ingestContextSeeds' });
    expect(grasped.ok).toBe(true);
    const pendingProposalId = (grasped as { status?: { proposals?: Array<{ id: string }> } }).status?.proposals?.[0]?.id;
    expect(pendingProposalId).toBeTruthy();
    const approvedWiki = await wikiService.command({ action: 'approve', proposalId: pendingProposalId });
    expect(approvedWiki.ok).toBe(true);
    expect(fs.existsSync(path.join(root, 'knowledge-vault', 'research', 'Context-Seed-svc-seed.md'))).toBe(true);

    // Verify remote library access classifies contextSeeds & workforce channels properly
    expect(forwardDecision(IPC.contextSeedsQuery, 'remote')).toBe('forward');
    expect(channelIsMutation(IPC.contextSeedsQuery)).toBe(false);
    expect(channelIsMutation(IPC.contextSeedsRebuild)).toBe(true);
    expect(channelIsMutation(IPC.workforceModelsGetState)).toBe(false);
    expect(channelIsMutation(IPC.workforceModelsSetPolicy)).toBe(true);

    // 9. I12 Model Intelligence service: policy, deterministic tool route, evaluation, outcome learning
    expect(modelIntelligenceService.setDefaultPolicy({ preference: 'local_first' }).ok).toBe(true);
    const detRoute = modelIntelligenceService.routeTask({ title: 'Compare hash sha256 on release archive' });
    expect(detRoute.ok).toBe(true);
    expect(detRoute.decision.tier).toBe('deterministic_tool');
    expect(detRoute.decision.expectedCostUsd).toBe(0);
    expect((await modelIntelligenceService.runEvaluation({ mode: 'live', confirmLive: false })).ok).toBe(false);
    expect(modelIntelligenceService.proposeLifecycleUpdates().ok).toBe(true);

    // 10. I13 Context Intelligence: profiles, integrity check, operational memory, knowledge gap -> curator task, seed compiler
    expect(contextIntelligenceService.upsertEmployeeOverride({
      employeeId: eng.id,
      preferredDomains: ['02_Research'],
      tokenBudgetOverride: 1500,
      updatedAt: new Date().toISOString(),
    }).ok).toBe(true);
    const resolvedProf = contextIntelligenceService.resolveProfileForEmployee({ employeeId: eng.id });
    expect(resolvedProf?.preferredDomains).toContain('02_Research');
    expect(resolvedProf?.tokenBudget).toBe(1500);

    const integrity = contextIntelligenceService.runIntegrityCheck();
    expect(integrity.ok).toBe(true);

    const mem = contextIntelligenceService.recordMemory({
      employeeId: eng.id,
      category: 'finding',
      content: 'TR-002 DSP invariance verified against local seed.',
      sourceRefs: ['svc-seed:02_Research/TR-002.md'],
    });
    expect(mem.ok).toBe(true);
    if (mem.ok && mem.record) {
      expect(contextIntelligenceService.promoteMemory({ memoryId: mem.record.id, targetStage: 'evidence_review' }).ok).toBe(true);
      expect(contextIntelligenceService.promoteMemory({ memoryId: mem.record.id, targetStage: 'validated' }).ok).toBe(true);
      expect(contextIntelligenceService.promoteMemory({ memoryId: mem.record.id, targetStage: 'promoted', humanApproved: true }).ok).toBe(true);
    }

    const gapRep = contextIntelligenceService.reportManualGap({
      domain: '03_Literature',
      description: 'Clarify canon boundary in TCC Ch 4',
      evidenceRefs: ['tcc-ch4'],
    });
    expect(gapRep.ok).toBe(true);
    if (gapRep.ok && gapRep.gap) {
      expect(contextIntelligenceService.proposeCuratorTaskForGap(gapRep.gap.id).ok).toBe(true);
    }

    const compiledZip = path.join(root, 'exports', 'compiled-seed.zip');
    const compiled = contextIntelligenceService.compileSeed({
      packageId: 'compiled-svc',
      title: 'Compiled Service Seed',
      profile: 'scoped',
      dependencyStrategy: 'self_contained',
      outputFormat: 'zip',
      outputPath: compiledZip,
      sourceSeedIds: ['svc-seed'],
    });
    expect(compiled.ok).toBe(true);
    if (compiled.ok && 'validated' in compiled) expect(compiled.validated).toBe(true);
    expect(fs.existsSync(compiledZip)).toBe(true);
    expect(channelIsMutation(IPC.contextIntelGetState)).toBe(false);
    expect(channelIsMutation(IPC.contextIntelCompileSeed)).toBe(true);
  }, 60_000);
});
