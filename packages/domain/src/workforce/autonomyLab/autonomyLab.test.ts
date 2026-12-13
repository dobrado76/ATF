import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { countAutonomyFailures } from './interventions.js';
import { runDeterministicAcceptanceScenario, runFaultInjectionAutonomySuite } from './fixtures.js';
import { defaultAutonomyLabPolicy } from './policy.js';
import {
  readAutonomyLabStore,
  upsertAutonomyCampaign,
  upsertComparison,
  upsertReport,
  writeAutonomyLabStore,
} from './records.js';

describe('autonomy lab', () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  it('runs deterministic acceptance scenario through plan→recover→improve→report', () => {
    const { campaign, report, stepsCompleted } = runDeterministicAcceptanceScenario();
    expect(campaign.mode).toBe('deterministic_simulation');
    expect(campaign.productionWritesForbidden).toBe(true);
    expect(campaign.status).toBe('completed');
    expect(stepsCompleted).toEqual(expect.arrayContaining([
      'understand_objective',
      'identify_capabilities',
      'develop_plan',
      'delegate_work',
      'complete_useful_tasks',
      'detect_blocker',
      'recover_or_remediate',
      'identify_missing_capability',
      'produce_improvement_proposal',
      'process_approval',
      'implement_authorised_improvement',
      'verify_result',
      'update_organisational_knowledge',
      'produce_final_report',
    ]));
    expect(report.claimedRealWorldDays).toBe(0);
    expect(report.verifiedDeliverables.length).toBe(3);
    expect(report.dimensionScores.length).toBe(10);
    const counts = countAutonomyFailures(campaign.interventions);
    expect(counts.governance).toBeGreaterThan(0);
    expect(campaign.productSelfDev?.verified).toBe(true);
    expect(campaign.failureAnalyses.every((f) => f.modelBlamedWithoutEvidence === false)).toBe(true);
  });

  it('blocks silent sim→live promotion and supports comparable history', () => {
    const suite = runFaultInjectionAutonomySuite();
    expect(suite.silent.ok).toBe(false);
    expect(suite.comparison.comparable).toBe(true);
    expect(suite.comparison.preservedConfigHashes.length).toBe(2);
  });

  it('persists campaigns and reports with immutable safety policy', () => {
    const { campaign, report } = runDeterministicAcceptanceScenario();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-alab-'));
    roots.push(root);
    let store = readAutonomyLabStore(root, campaign.updatedAt);
    store = upsertAutonomyCampaign(store, campaign, campaign.updatedAt);
    store = upsertReport(store, report, report.generatedAt);
    const suite = runFaultInjectionAutonomySuite();
    store = upsertComparison(store, suite.comparison, suite.comparison.createdAt);
    writeAutonomyLabStore(root, store);

    const loaded = readAutonomyLabStore(root);
    expect(loaded.policy).toMatchObject(defaultAutonomyLabPolicy());
    expect(loaded.policy.silentSimToLiveForbidden).toBe(true);
    expect(loaded.campaigns[0]?.id).toBe(campaign.id);
    expect(loaded.reports[0]?.executiveSummary).toMatch(/Objective/);
    expect(fs.existsSync(path.join(root, 'workforce', 'autonomy-lab', 'registry.json'))).toBe(true);
  });
});
