import { describe, expect, it } from 'vitest';
import { expandDataRows, interpolateDataTemplate, parseDataTable } from './dataDriven.js';
import { compileUiaRecordingToFlow } from './uiaRecorder.js';

describe('Windows UIA recorder compiler & data-driven rows', () => {
  it('compiles invoke + checkpoint events into a draft flow mapped to object aliases', () => {
    const compiled = compileUiaRecordingToFlow({
      name: 'Double joist dropdown',
      objects: [
        {
          id: 'OBJ-DJ',
          name: 'Double joist',
          screen: 'Floor Framing',
          locators: [{ strategy: 'uia', value: 'AutomationId=cmbOpeningOption' }],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      events: [
        {
          at: '2026-01-01T00:00:01.000Z',
          kind: 'invoke',
          windowTitle: 'ENDUROCADD NX',
          name: 'Opening option',
          automationId: 'cmbOpeningOption',
          controlType: 'ComboBox',
          uiaSelector: 'AutomationId=cmbOpeningOption',
        },
        {
          at: '2026-01-01T00:00:02.000Z',
          kind: 'checkpoint',
          windowTitle: 'ENDUROCADD NX',
          name: 'Opening option',
          automationId: 'cmbOpeningOption',
          controlType: 'ComboBox',
          uiaSelector: 'AutomationId=cmbOpeningOption',
          value: 'Double joist',
          checkpointKind: 'name_contains',
        },
      ],
    });
    expect(compiled.flow.name).toContain('(Draft)');
    expect(compiled.flow.nodes.some((n) => n.kind === 'windows_uia_action' && n.config.objectId === 'OBJ-DJ')).toBe(true);
    expect(compiled.flow.nodes.some((n) => n.kind === 'windows_uia_checkpoint')).toBe(true);
  });

  it('expands data rows and interpolates drawing templates', () => {
    const rows = expandDataRows(['drawing', 'option'], [
      { drawing: 'A.dwg', option: 'Double joist' },
      { drawing: 'B.dwg', option: 'Single joist' },
    ]);
    expect(rows).toHaveLength(2);
    expect(interpolateDataTemplate('testing/fixtures/{{drawing}}', rows[0]!.row)).toBe('testing/fixtures/A.dwg');
    expect(interpolateDataTemplate('{{option}}', rows[1]!.row)).toBe('Single joist');
    const table = parseDataTable('drawing,option\nA.dwg,Double joist\nB.dwg,Single joist');
    expect(table.columns).toEqual(['drawing', 'option']);
    expect(table.rows[1]).toEqual({ drawing: 'B.dwg', option: 'Single joist' });
  });
});
