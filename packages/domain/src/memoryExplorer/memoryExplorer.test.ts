import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDecisionRecord } from '../workforce/decisionRecords.js';
import { emptyAssumptionStore, setAssumptionStatus, upsertAssumption } from '../workforce/assumptions/lifecycle.js';
import { writeAssumptionStore } from '../workforce/assumptions/records.js';
import { federateMemoryGraph } from './federate.js';
import {
  analyseMemoryImpact,
  expandMemoryNeighbours,
  listMemoryContradictions,
  searchMemoryGraph,
  traceDecisionArchaeology,
} from './query.js';
import {
  archaeologyOrganisationalMemory,
  impactOrganisationalMemory,
  prepareMemoryView,
  queryOrganisationalMemory,
} from './actions.js';
import { readMemoryExplorerStore } from './records.js';

describe('memoryExplorer', () => {
  it('federates decisions and assumptions with explicit edges only', () => {
    const now = '2026-06-01T12:00:00.000Z';
    const decisions = [{
      id: 'dec-arch',
      createdAt: now,
      updatedAt: now,
      problem: 'Choose renderer architecture',
      options: ['SPA', 'MPA'],
      criteria: ['maintainability'],
      recommendation: 'SPA with typed preload',
      evidence: ['ADR-12 preload boundary'],
      uncertainties: ['future mobile shell'],
      jevUsed: false,
    }];
    let store = emptyAssumptionStore(now);
    const created = upsertAssumption(store, {
      statement: 'Typed preload remains the only privileged bridge',
      origin: 'manual',
      domain: 'technical',
      subjects: [{ kind: 'decision', id: 'dec-arch', title: 'Renderer architecture' }],
      dependents: [{ kind: 'work_spec', id: 'ws-preload', title: 'Preload hardening' }],
      evidence: [{ kind: 'manual', ref: 'ADR-12', polarity: 'supporting', at: now, note: 'ADR cites preload' }],
    }, { id: 'asm-1', now, actor: 'test' });
    store = created.store;

    const graph = federateMemoryGraph({ decisions, assumptions: store, now });
    expect(graph.nodes.some((n) => n.id === 'decision:dec-arch')).toBe(true);
    expect(graph.nodes.some((n) => n.id === 'assumption:asm-1')).toBe(true);
    expect(graph.edges.every((e) => e.provenance === 'explicit' || e.provenance === 'extracted')).toBe(true);
    expect(graph.edges.some((e) => e.relation === 'depends_on')).toBe(true);
    expect(graph.edges.some((e) => e.relation === 'supported_by')).toBe(true);
  });

  it('expands neighbours and denies unrelated nodes in the focused subgraph', () => {
    const now = '2026-06-01T12:00:00.000Z';
    const decisions = [
      {
        id: 'dec-a', createdAt: now, updatedAt: now, problem: 'Alpha', options: [], criteria: [],
        recommendation: 'A', evidence: ['ea'], uncertainties: [], jevUsed: false,
      },
      {
        id: 'dec-b', createdAt: now, updatedAt: now, problem: 'Beta secret', options: [], criteria: [],
        recommendation: 'B', evidence: ['eb'], uncertainties: [], jevUsed: false,
      },
    ];
    let store = emptyAssumptionStore(now);
    store = upsertAssumption(store, {
      statement: 'Alpha assumption',
      origin: 'manual',
      subjects: [{ kind: 'decision', id: 'dec-a' }],
    }, { id: 'asm-a', now, actor: 'test' }).store;

    const graph = federateMemoryGraph({ decisions, assumptions: store, now });
    const expanded = expandMemoryNeighbours(graph, 'decision:dec-a', { hops: 1 });
    expect(expanded).not.toBeNull();
    expect(expanded!.nodes.some((n) => n.id === 'decision:dec-a')).toBe(true);
    expect(expanded!.nodes.some((n) => n.id === 'assumption:asm-a')).toBe(true);
    expect(expanded!.nodes.some((n) => n.id === 'decision:dec-b')).toBe(false);
  });

  it('lists contradictions without auto-resolving them', () => {
    const now = '2026-06-01T12:00:00.000Z';
    let store = emptyAssumptionStore(now);
    store = upsertAssumption(store, {
      statement: 'Launch next week',
      origin: 'inferred',
      impactIfIncorrect: 'critical',
      dependents: [{ kind: 'project', id: 'proj-1', title: 'Launch' }],
    }, { id: 'asm-bad', now, actor: 'test' }).store;
    const statused = setAssumptionStatus(store, {
      assumptionId: 'asm-bad',
      status: 'contradicted',
      now,
      actor: 'test',
      note: 'Slippage',
    });
    expect(statused.ok).toBe(true);
    if (!statused.ok) return;
    store = statused.store;

    const graph = federateMemoryGraph({ decisions: [], assumptions: store, now });
    const contradictions = listMemoryContradictions(graph);
    expect(contradictions.some((c) => c.nodeIds.includes('assumption:asm-bad'))).toBe(true);
    expect(store.assumptions.find((a) => a.id === 'asm-bad')?.status).toBe('contradicted');
  });

  it('temporal filter hides nodes created after as-of without inventing history', () => {
    const early = '2026-01-01T00:00:00.000Z';
    const late = '2026-08-01T00:00:00.000Z';
    const decisions = [
      {
        id: 'dec-old', createdAt: early, updatedAt: early, problem: 'Old choice', options: [], criteria: [],
        recommendation: 'Stay', evidence: [], uncertainties: [], jevUsed: false,
      },
      {
        id: 'dec-new', createdAt: late, updatedAt: late, problem: 'New choice', options: [], criteria: [],
        recommendation: 'Change', evidence: [], uncertainties: [], jevUsed: false,
      },
    ];
    const graph = federateMemoryGraph({ decisions, assumptions: emptyAssumptionStore(late), now: late });
    const searched = searchMemoryGraph(graph, '', { asOf: '2026-03-01T00:00:00.000Z' });
    expect(searched.graph.nodes.some((n) => n.id === 'decision:dec-old')).toBe(true);
    expect(searched.graph.nodes.some((n) => n.id === 'decision:dec-new')).toBe(false);
  });

  it('decision archaeology cites Decision Journal fields', () => {
    const now = '2026-06-01T12:00:00.000Z';
    const decisions = [{
      id: 'dec-arch',
      createdAt: now,
      updatedAt: now,
      problem: 'Why SPA?',
      options: ['SPA', 'MPA'],
      criteria: ['security'],
      recommendation: 'SPA',
      evidence: ['Threat model'],
      uncertainties: ['Offline'],
      outcome: 'Adopted',
      jevUsed: false,
    }];
    const graph = federateMemoryGraph({ decisions, assumptions: emptyAssumptionStore(now), now });
    const archaeology = traceDecisionArchaeology(decisions, graph, 'dec-arch');
    expect(archaeology?.recommendation).toBe('SPA');
    expect(archaeology?.evidence).toContain('Threat model');
    expect(archaeology?.explanation.some((line) => line.includes('Decision Journal'))).toBe(true);
  });

  it('impact traversal distinguishes direct dependents', () => {
    const now = '2026-06-01T12:00:00.000Z';
    let store = emptyAssumptionStore(now);
    store = upsertAssumption(store, {
      statement: 'Vendor API stable',
      origin: 'manual',
      impactIfIncorrect: 'high',
      dependents: [{ kind: 'work_spec', id: 'ws-1', title: 'Integration' }],
    }, { id: 'asm-imp', now, actor: 'test' }).store;
    const graph = federateMemoryGraph({ decisions: [], assumptions: store, now });
    const impact = analyseMemoryImpact(graph, 'assumption:asm-imp', store);
    expect(impact?.direct.some((d) => d.sourceRecordId === 'ws-1')).toBe(true);
    expect(impact?.explanation.length).toBeGreaterThan(0);
  });

  it('persists saved views and end-to-end query against library root', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'memx-'));
    const now = '2026-06-01T12:00:00.000Z';
    createDecisionRecord({
      libraryRoot: root,
      id: 'dec-live',
      problem: 'Ship Memory Explorer M1',
      recommendation: 'Federate existing stores',
      evidence: ['I38 spec'],
      uncertainties: [],
      jevUsed: false,
    });
    let store = emptyAssumptionStore(now);
    store = upsertAssumption(store, {
      statement: 'No second knowledge DB required',
      origin: 'manual',
      subjects: [{ kind: 'decision', id: 'dec-live' }],
    }, { id: 'asm-live', now, actor: 'test' }).store;
    writeAssumptionStore(root, store);

    const queried = queryOrganisationalMemory(root, { query: 'Memory Explorer' });
    expect(queried.ok).toBe(true);
    expect(queried.hits.some((h) => h.node.sourceRecordId === 'dec-live')).toBe(true);

    const archaeology = archaeologyOrganisationalMemory(root, 'dec-live');
    expect(archaeology.ok).toBe(true);

    const impact = impactOrganisationalMemory(root, 'assumption:asm-live');
    expect(impact.ok).toBe(true);

    const saved = prepareMemoryView(root, {
      title: 'Architecture trail',
      query: 'Memory Explorer',
      focusNodeId: 'decision:dec-live',
      mode: 'archaeology',
    });
    expect(saved.ok).toBe(true);
    expect(readMemoryExplorerStore(root).views).toHaveLength(1);
  });
});
