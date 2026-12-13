import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateDemoLibrary } from './generate.js';
import { DEMO_PACKAGES } from './registry.js';
import { assessIpCoverage } from '../marketingCampaignEngine/ipCoverage.js';
import type { CampaignEngineRun } from '../marketingCampaignEngine/types.js';
import type { ChannelIntelligenceStore } from '../channelIntelligence/types.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function readJsonDir<T>(dir: string): T[] {
  return fs.readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T);
}

describe('demo Editorial unit and Audience Review Board fixture', () => {
  it('emberforge ships a staffed Editorial unit and a pinned Editorial review round fixture', () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-demo-editorial-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const units = readJsonDir<{ id: string; title: string }>(path.join(root, 'workforce', 'units'));
    const editorialUnit = units.find((u) => u.title === 'Editorial');
    expect(editorialUnit).toBeDefined();

    const positions = readJsonDir<{ id: string; title: string; unitId: string; templateKey?: string }>(path.join(root, 'workforce', 'positions'));
    const editorialPositions = positions.filter((p) => p.unitId === editorialUnit!.id);
    expect(editorialPositions.map((p) => p.templateKey)).toEqual(
      expect.arrayContaining(['chief_editor', 'content_writer', 'graphic_designer', 'audience_review_analyst']),
    );

    const reviewStore = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'review-board', 'registry.json'), 'utf8')) as {
      reviews: Array<{ id: string; fixture?: boolean; source: { versionHash: string } }>;
    };
    expect(reviewStore.reviews.length).toBeGreaterThanOrEqual(1);
    const review = reviewStore.reviews[0]!;
    expect(review.fixture).toBe(true);
    expect(fs.existsSync(path.join(root, 'workforce', 'review-board', 'sources', `${review.source.versionHash}.txt`))).toBe(true);

    const editorialStore = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'editorial', 'registry.json'), 'utf8')) as {
      cycles: Array<{
        id: string;
        fixture?: boolean;
        rounds: Array<{ reviewedVersionHash: string; reviewId?: string; brief?: { rewroteDraftDirectly: boolean } }>;
        ownerHandoff?: { publicationApproved: boolean; requiresHitlApproval: boolean };
      }>;
    };
    expect(editorialStore.cycles).toHaveLength(1);
    const cycle = editorialStore.cycles[0]!;
    expect(cycle.fixture).toBe(true);
    expect(cycle.rounds[0]!.reviewId).toBe(review.id);
    expect(cycle.rounds[0]!.reviewedVersionHash).toBe(review.source.versionHash);
    expect(cycle.rounds[0]!.brief?.rewroteDraftDirectly).toBe(false);
    expect(cycle.ownerHandoff?.publicationApproved).toBe(false);
    expect(cycle.ownerHandoff?.requiresHitlApproval).toBe(true);

    const scenarios = JSON.parse(fs.readFileSync(path.join(root, 'demo', 'scenarios.json'), 'utf8')) as {
      scenarios: Array<{ id: string }>;
    };
    expect(scenarios.scenarios.some((s) => s.id === 'ember-editorial-review-loop')).toBe(true);
    expect(scenarios.scenarios.some((s) => s.id === 'ember-marketing-ip-coverage-editorial')).toBe(true);

    // Verify covered + uncovered IPs and Marketing → Editorial campaign linkage.
    const marketingUnit = units.find((u) => u.title === 'Marketing & Community');
    expect(marketingUnit).toBeDefined();

    const ipDirs = fs.readdirSync(path.join(root, 'ip'));
    const ips = ipDirs
      .map((slug) => path.join(root, 'ip', slug, 'ip.json'))
      .filter((file) => fs.existsSync(file))
      .map((file) => JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string; title: string; slug: string; status: string });
    expect(ips.map((i) => i.slug).sort()).toEqual(['echoes-of-aether', 'lanternwake-chronicles']);

    const channelStore = JSON.parse(
      fs.readFileSync(path.join(root, 'workforce', 'channel-intelligence', 'registry.json'), 'utf8'),
    ) as ChannelIntelligenceStore;
    const engineStore = JSON.parse(
      fs.readFileSync(path.join(root, 'workforce', 'marketing-campaign-engine', 'registry.json'), 'utf8'),
    ) as { runs: CampaignEngineRun[] };
    expect(engineStore.runs).toHaveLength(1);
    const linkedItem = engineStore.runs[0]!.contentPlan[0]!;
    expect(linkedItem.editorialCycleId).toBe(cycle.id);
    expect(linkedItem.approvalState).toBe('pending_review');

    const campaigns = ipDirs.flatMap((slug) => {
      const campRoot = path.join(root, 'ip', slug, 'campaigns');
      if (!fs.existsSync(campRoot)) return [];
      return fs.readdirSync(campRoot)
        .map((cSlug) => path.join(campRoot, cSlug, 'campaign.json'))
        .filter((f) => fs.existsSync(f))
        .map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as { id: string; title: string; ipId?: string; status?: string; channels?: string[] });
    });

    const coverage = assessIpCoverage({
      ips,
      channels: channelStore.channels,
      opportunities: channelStore.opportunities,
      campaigns,
      engineRuns: engineStore.runs,
    });
    expect(coverage.totalIps).toBe(2);
    expect(coverage.assessments.find((a) => a.slug === 'echoes-of-aether')?.coverageStatus).toBe('covered');
    expect(coverage.assessments.find((a) => a.slug === 'lanternwake-chronicles')?.coverageStatus).toBe('uncovered');
  }, 60_000);
});
