import { describe, expect, it } from 'vitest';
import {
  buildFramingAssertionPack,
  compareGoldenStructured,
  comparePersistedMembers,
  evaluateDomainAssertions,
  parseCsvRecords,
  type StructuredModelSnapshot,
} from './domainDiff.js';
import { planViewportPick } from './nxViewportPick.js';
import { createFramingShowcaseFlow } from './flowGraph.js';
import { nxCaseFromFlowNode } from './flowEngineering.js';

const sampleModel: StructuredModelSnapshot = {
  entities: [
    { id: 'B-01', level: 'L2', memberType: 'bearer', section: 'C150x45x1.6', cutLengthMm: 6000 },
    { id: 'B-02', level: 'L2', memberType: 'bearer', section: 'C150x45x1.6', cutLengthMm: 6000 },
    {
      id: 'J-03A',
      level: 'L2',
      memberType: 'joist',
      section: 'C90x45x1.2',
      openingId: 'O-03',
      cutLengthMm: 3600,
      connectedTo: ['B-01', 'B-02'],
    },
    {
      id: 'J-03B',
      level: 'L2',
      memberType: 'joist',
      section: 'C90x45x1.2',
      openingId: 'O-03',
      cutLengthMm: 3600.4,
      connectedTo: ['B-01', 'B-02'],
    },
  ],
  diagnostics: [],
};

describe('Domain Assertions & Canonicalised Golden Diff', () => {
  it('evaluates entity count, unit-aware numeric tolerance, unique IDs, and support relationships', () => {
    const res = evaluateDomainAssertions(sampleModel, [
      { id: 'r1', label: 'Opening O-03 has 2 joists', kind: 'entity_count', filter: { memberType: 'joist', openingId: 'O-03' }, expectedCount: 2 },
      { id: 'r2', label: 'Joist cut length 3600 ± 1 mm', kind: 'numeric_tolerance', filter: { memberType: 'joist', openingId: 'O-03' }, field: 'cutLengthMm', expected: 3600, tolerance: 1.0, unit: 'mm' },
      { id: 'r3', label: 'All member IDs unique', kind: 'unique_field', field: 'id' },
      { id: 'r4', label: 'Joists connect to B-01 and B-02', kind: 'relationship', filter: { openingId: 'O-03' }, relationField: 'connectedTo', expectedTargetIds: ['B-01', 'B-02'] },
    ]);
    expect(res.every((r) => r.passed)).toBe(true);
  });

  it('canonicalises timestamps and reports added/removed/changed items in CSV golden diff', () => {
    const expected = parseCsvRecords(
      'id,memberType,cutLengthMm,generatedAt\nJ-03A,joist,3600,2026-01-01T00:00:00Z\nJ-03B,joist,3600,2026-01-01T00:00:00Z\n',
    );
    const actualPass = parseCsvRecords(
      'id,memberType,cutLengthMm,generatedAt\nJ-03A,joist,3600,2026-12-13T12:00:00Z\nJ-03B,joist,3600.4,2026-12-13T12:00:00Z\n',
    );
    const passDiff = compareGoldenStructured(expected, actualPass, {
      keyField: 'id',
      numericTolerance: 0.5,
    });
    expect(passDiff.passed).toBe(true);

    const actualMissingJoist = parseCsvRecords(
      'id,memberType,cutLengthMm,generatedAt\nJ-03A,joist,3600,2026-12-13T12:00:00Z\n',
    );
    const failDiff = compareGoldenStructured(expected, actualMissingJoist, { keyField: 'id' });
    expect(failDiff.passed).toBe(false);
    expect(failDiff.removed).toHaveLength(1);
    expect(failDiff.removed[0]?.key).toBe('J-03B');
  });

  it('names the member whose section changed and reports save/reopen drift', () => {
    const pack = buildFramingAssertionPack({
      name: 'Opening joists',
      memberType: 'joist',
      openingId: 'O-03',
      section: 'C150x45x1.6',
      expectedCount: 2,
    });
    const results = evaluateDomainAssertions(sampleModel, pack?.domainRules ?? []);
    const section = results.find((r) => r.label.includes('section'));
    expect(section?.passed).toBe(false);
    expect(section?.actual).toContain('J-03A');
    expect(section?.actual).toContain('C90x45x1.2');

    const diffs = comparePersistedMembers(sampleModel.entities, [
      { ...sampleModel.entities[2]!, section: 'C75x45x0.8' },
    ]);
    expect(diffs.some((d) => d.startsWith('J-03A.section'))).toBe(true);
    expect(diffs.some((d) => d.includes('missing after reopen'))).toBe(true);
  });

  it('builds one NX case per showcase row and resolves a unique viewport target', () => {
    const flow = createFramingShowcaseFlow();
    const row = flow.dataRows![0]!;
    const nx = flow.nodes.find((n) => n.kind === 'nx_command')!;
    const tc = nxCaseFromFlowNode({ id: 'FLW-1', name: flow.name }, nx, row);
    expect(tc.nxSpec?.drawingFile).toBe('TwoStorey_OffsetGrid.dwg');
    expect(tc.nxSpec?.actions.some((a) => a.op === 'export_schedule')).toBe(true);
    expect(tc.assertionPack?.domainRules?.some((r) => r.kind === 'field_equals')).toBe(true);

    const unique = planViewportPick({
      model: sampleModel,
      filter: { memberType: 'joist', openingId: 'O-03' },
      entityId: 'J-03A',
      point: { x: 500, y: 250 },
      transform: {
        worldMinX: 0,
        worldMinY: 0,
        worldMaxX: 1000,
        worldMaxY: 1000,
        viewportX: 100,
        viewportY: 50,
        viewportWidth: 800,
        viewportHeight: 400,
      },
    });
    expect(unique.ok).toBe(true);
    if (unique.ok) expect(unique.entityId).toBe('J-03A');

    const ambiguous = planViewportPick({
      model: sampleModel,
      filter: { memberType: 'joist', openingId: 'O-03' },
      point: { x: 500, y: 250 },
      transform: {
        worldMinX: 0,
        worldMinY: 0,
        worldMaxX: 1000,
        worldMaxY: 1000,
        viewportX: 100,
        viewportY: 50,
        viewportWidth: 800,
        viewportHeight: 400,
      },
    });
    expect(ambiguous.ok).toBe(false);
  });
});
