import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertDemoTrailComplete, buildDemoTrail, DEMO_REQUIRED_STAGES } from './demo.js';
import { routeExecutiveRequest } from './executive.js';
import { buildUnifiedOperationsOverview } from './overview.js';
import { readSpineStore, writeSpineStore } from './records.js';
import { appendTrailLink, createTrail, upsertTrail } from './trails.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T17:00:00.000Z';

describe('intelligence spine', () => {
  it('builds a compact multi-signal overview without a single opaque score', () => {
    const overview = buildUnifiedOperationsOverview({
      now: NOW,
      attention: [
        { id: 'ATTN_1', title: 'Stalled project Alpha', status: 'open', severity: 'critical' },
        { id: 'ATTN_2', title: 'Resolved note', status: 'resolved', severity: 'info' },
      ],
      workSpecs: [
        { id: 'WS_1', title: 'Fix Alpha', state: 'running' },
        { id: 'WS_2', title: 'Done', state: 'delivered', result: { outcome: 'verified' }, usage: { costUsd: 0.4 } },
        { id: 'WS_3', title: 'Blocked', state: 'blocked' },
      ],
      planningProposals: [{ id: 'PP_1', title: 'Unblock Alpha', state: 'proposed' }],
      productProposals: [{ id: 'PE_1', title: 'Delegation UI', state: 'proposed' }],
      learning: { observations: 4, lessons: 1, openProposals: 1 },
      recommendations: ['Review Cap Graph readiness for Alpha.'],
    });

    expect(overview.needsAttention).toHaveLength(1);
    expect(overview.inProgress.some((item) => item.refId === 'WS_1')).toBe(true);
    expect(overview.blocked.some((item) => item.refId === 'WS_3')).toBe(true);
    expect(overview.awaitingApproval.length).toBeGreaterThanOrEqual(2);
    expect(overview.recentlyCompleted.some((item) => item.refId === 'WS_2')).toBe(true);
    expect(overview.performance.note).toMatch(/not a single opaque/i);
    expect(overview.unsupported.some((line) => /self-modification/i.test(line))).toBe(true);
  });

  it('routes executive requests onto the Work Engine without a parallel path', () => {
    const next = routeExecutiveRequest('Find the most valuable thing we should work on next.');
    expect(next.intent).toBe('next_valuable_work');
    expect(next.suggestedPolicy).toBe('plan_only');
    expect(next.workEngineRequest).toMatch(/Attention/i);

    const implement = routeExecutiveRequest('Create a plan and implement better task delegation.');
    expect(implement.intent).toBe('plan_and_implement');
    expect(implement.suggestedPolicy).toBe('supervised');
    expect(implement.notes.some((line) => /same Work Engine/i.test(line))).toBe(true);

    const model = routeExecutiveRequest('Find a better model for this kind of work.');
    expect(model.intent).toBe('better_model');
    expect(model.notes.some((line) => /identity remains independent/i.test(line))).toBe(true);
  });

  it('persists correlation trails without duplicating work records', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-spine-'));
    roots.push(root);
    let store = readSpineStore(root, NOW);
    let trail = createTrail({
      id: 'SPINE_1',
      title: 'Alpha',
      origin: 'attention',
      now: NOW,
      link: { stage: 'attention', kind: 'attention_item', id: 'ATTN_1', at: NOW },
    });
    trail = appendTrailLink(trail, {
      stage: 'work_specification',
      kind: 'work_specification',
      id: 'WS_1',
      at: NOW,
    }, 'executing');
    store = upsertTrail(store, trail, NOW);
    writeSpineStore(root, store);

    const reloaded = readSpineStore(root, NOW);
    expect(reloaded.trails).toHaveLength(1);
    expect(reloaded.trails[0]!.links).toHaveLength(2);
    expect(fs.existsSync(path.join(root, 'workforce', 'work-specifications'))).toBe(false);
  });

  it('completes the fixture acceptance demo stage chain', () => {
    const trail = buildDemoTrail({
      id: 'SPINE_demo',
      now: NOW,
      attentionItemId: 'ATTN_demo',
      workSpecId: 'WS_demo',
      proposalId: 'PP_demo',
      learningObservationId: 'LOBS_demo',
      assumptionId: 'ASSUM_demo',
    });
    const check = assertDemoTrailComplete(trail);
    expect(check.ok).toBe(true);
    expect(DEMO_REQUIRED_STAGES.every((stage) => trail.links.some((link) => link.stage === stage))).toBe(true);
    expect(trail.status).toBe('closed');
  });
});
