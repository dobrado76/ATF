/**
 * Eight copyable NX examples written into every new library.
 * IntelliCAD behaviour is not trialled; the files show a tester how to author, run, and rerun.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TestCase } from './types.js';
import type { TestFlow, TestFlowEdge, TestFlowNode } from './flowTypes.js';
import { fixturesRootDir } from './fixtures.js';
import { getTestFlow, saveTestFlow } from './flowStore.js';
import { getTestCase, getTestSuite, saveTestCase, saveTestSuite } from './store.js';

const NOW = '2026-01-01T00:00:00.000Z';
const DRAWING = 'drawings/TwoStorey_OffsetGrid.dwg';
const RERUN = (flowId: string, row = 0) =>
  `node --import tsx scripts/atf-run.ts --library <path> --flow ${flowId} --row ${row}`;

function node(
  id: string,
  kind: TestFlowNode['kind'],
  label: string,
  x: number,
  config: TestFlowNode['config'],
): TestFlowNode {
  return { id, kind, label, position: { x, y: 80 }, config };
}

function edge(source: string, target: string): TestFlowEdge {
  return { id: `e-${source}-${target}`, source, target };
}

function flow(input: Omit<TestFlow, 'createdAt' | 'updatedAt' | 'variables'> & { variables?: Record<string, string> }): TestFlow {
  return {
    variables: {},
    createdAt: NOW,
    updatedAt: NOW,
    ...input,
  };
}

export function nxLaunchExampleFlows(): TestFlow[] {
  return [
    flow({
      id: 'FLW-NX-DROPDOWN',
      name: 'NX dropdown workflow',
      description: `Run this graph in Flows. The UIA step selects the framing option, then the NX node checks the members. Rerun the engineering half with ${RERUN('FLW-NX-DROPDOWN')}. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_uia', 'windows_uia_action', 'Choose framing option', 220, {
          windowTitlePattern: 'ENDUROCADD',
          uiaLocator: 'AutomationId=cmbOpeningOption',
          uiaAction: 'select_item',
          uiaValue: '{{option}}',
          expectedDialogTitle: 'Overwrite',
          expectedDialogButton: 'Yes',
        }),
        node('n_nx', 'nx_command', 'Frame the opening', 460, {
          nxMode: 'scr_batch',
          nxDrawingFile: '{{drawing}}',
          nxCommand: 'NX_FLOOR_FRAME',
          nxOptionName: 'openingOption',
          nxOptionValue: '{{option}}',
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxSection: '{{section}}',
          nxExpectedCountText: '{{joists}}',
          nxCutLengthMm: 3600,
          nxToleranceMm: 1,
          nxSupportIds: 'B-01,B-02',
          nxLengthMm: 3600,
          nxViewName: 'PLAN_L2',
        }),
      ],
      edges: [edge('n_start', 'n_uia'), edge('n_uia', 'n_nx')],
      dataColumns: ['drawing', 'option', 'section', 'joists'],
      dataRows: [{ drawing: DRAWING, option: 'Double joist', section: 'C90x45x1.2', joists: '2' }],
    }),
    flow({
      id: 'FLW-NX-COMMAND',
      name: 'NX command regression',
      description: `One drawing, NX_FLOOR_FRAME, no UIA. Run it in Flows or rerun the engineering half with ${RERUN('FLW-NX-COMMAND')}. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_nx', 'nx_command', 'Floor frame', 240, {
          nxMode: 'scr_batch',
          nxDrawingFile: DRAWING,
          nxCommand: 'NX_FLOOR_FRAME',
          nxOptionName: 'openingOption',
          nxOptionValue: 'Double joist',
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxExpectedCountText: '2',
          nxViewName: 'PLAN_L2',
        }),
      ],
      edges: [edge('n_start', 'n_nx')],
    }),
    flow({
      id: 'FLW-NX-PICK',
      name: 'NX viewport pick',
      description: `Projection only until you tick Click and verify. Set nxRpcUrl to the NX JSON-RPC endpoint before a real click; a new .scr process cannot read the selection. Window corners, snap, and an entity id are on this node. Run in Flows. The engineering half, if you add an NX node, reruns with ${RERUN('FLW-NX-PICK')}. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_nx', 'nx_command', 'Open drawing', 220, {
          nxMode: 'scr_batch',
          nxDrawingFile: DRAWING,
          nxCommand: 'NX_QUERY_MODEL',
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
        }),
        node('n_pick', 'nx_viewport_pick', 'Project the joist', 460, {
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxEntityId: 'J-03A',
          nxWorldX: 500,
          nxWorldY: 250,
          nxWorldX2: 700,
          nxWorldY2: 400,
          nxPickMode: 'point',
          nxSnap: 'none',
          nxWorldMinX: 0,
          nxWorldMinY: 0,
          nxWorldMaxX: 1000,
          nxWorldMaxY: 1000,
          nxViewportX: 100,
          nxViewportY: 50,
          nxViewportWidth: 800,
          nxViewportHeight: 400,
          nxPerformClick: false,
          nxRpcUrl: '',
        }),
      ],
      edges: [edge('n_start', 'n_nx'), edge('n_nx', 'n_pick')],
    }),
    flow({
      id: 'FLW-NX-MATRIX',
      name: 'NX data-driven framing',
      description: `Two drawing rows. Flows runs every row. Rerun one row with ${RERUN('FLW-NX-MATRIX', 0)} or ${RERUN('FLW-NX-MATRIX', 1)}. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_nx', 'nx_command', 'Frame from the row', 240, {
          nxMode: 'scr_batch',
          nxDrawingFile: '{{drawing}}',
          nxCommand: 'NX_FLOOR_FRAME',
          nxOptionName: 'openingOption',
          nxOptionValue: '{{option}}',
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxSection: '{{section}}',
          nxExpectedCountText: '{{joists}}',
          nxCutLengthMm: 3600,
          nxToleranceMm: 1,
        }),
      ],
      edges: [edge('n_start', 'n_nx')],
      dataColumns: ['drawing', 'option', 'section', 'joists'],
      dataRows: [
        { drawing: DRAWING, option: 'Double joist', section: 'C90x45x1.2', joists: '2' },
        { drawing: DRAWING, option: 'Single joist', section: 'C90x45x1.2', joists: '1' },
      ],
    }),
    flow({
      id: 'FLW-NX-CUTLIST',
      name: 'NX cut-list comparison',
      description: `The golden file under testing/fixtures is the independent check. There is no second framing calculator. Run in Flows. Rerun with ${RERUN('FLW-NX-CUTLIST')}. Approve on the run writes the actual CSV over that golden. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_nx', 'nx_command', 'Export cut list', 240, {
          nxMode: 'scr_batch',
          nxDrawingFile: DRAWING,
          nxCommand: 'NX_FLOOR_FRAME',
          nxOptionName: 'openingOption',
          nxOptionValue: 'Double joist',
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxCutListFile: 'cut-list.csv',
          nxGoldenRelativePath: 'golden/opening-cut-list.csv',
          nxToleranceMm: 1,
        }),
      ],
      edges: [edge('n_start', 'n_nx')],
    }),
    flow({
      id: 'FLW-NX-SAVE',
      name: 'NX save and reopen',
      description: `Save/reopen plus an undo that expects the pre-command joist count (0 at opening O-03). Members outside that filter must stay unchanged. A host without NX_UNDO fails this step clearly. Run in Flows. Rerun with ${RERUN('FLW-NX-SAVE')}. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_nx', 'nx_command', 'Frame, undo, save', 240, {
          nxMode: 'scr_batch',
          nxDrawingFile: DRAWING,
          nxCommand: 'NX_FLOOR_FRAME',
          nxOptionName: 'openingOption',
          nxOptionValue: 'Double joist',
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxExpectedCountText: '0',
          nxUndo: true,
          nxCheckPersistence: true,
          nxUnchangedOutside: true,
          nxViewName: 'PLAN_L2',
          nxDiagnosticText: 'NX-W204',
        }),
      ],
      edges: [edge('n_start', 'n_nx')],
    }),
    flow({
      id: 'FLW-NX-DIALOG',
      name: 'NX blocking dialog',
      description: `Run this graph in Flows. The expected dialog is dismissed on the step, then Escape cancels the command. This example has no NX command node, so there is no engineering half to rerun with atf-run.ts. IntelliCAD is not trialled.`,
      nodes: [
        node('n_start', 'start', 'Start', 0, {}),
        node('n_dialog', 'windows_uia_action', 'Dismiss overwrite', 220, {
          windowTitlePattern: 'ENDUROCADD',
          uiaLocator: 'AutomationId=btnYes',
          uiaAction: 'invoke',
          expectedDialogTitle: 'Overwrite',
          expectedDialogButton: 'Yes',
        }),
        node('n_esc', 'windows_uia_action', 'Escape', 440, {
          windowTitlePattern: 'ENDUROCADD',
          uiaLocator: 'Name=ENDUROCADD',
          uiaAction: 'send_keys',
          uiaValue: '{ESC}',
        }),
        node('n_closed', 'windows_uia_checkpoint', 'Dialog closed', 660, {
          windowTitlePattern: 'Overwrite',
          uiaLocator: 'Name=Overwrite',
          uiaCheckpointKind: 'closed',
        }),
      ],
      edges: [edge('n_start', 'n_dialog'), edge('n_dialog', 'n_esc'), edge('n_esc', 'n_closed')],
    }),
  ];
}

export function nxLaunchExampleCases(): TestCase[] {
  const base = {
    tier: 'algorithmic' as const,
    priority: 'high' as const,
    status: 'active' as const,
    createdAt: NOW,
    updatedAt: NOW,
  };
  return [
    {
      ...base,
      id: 'TC-NX-LEGACY',
      title: 'NX legacy drawing opens',
      folder: 'NX / Legacy',
      description:
        'The drawing file lives under legacy/. The check is that the file opens and the member count is stable after save/reopen. This is not a migration engine. Replace legacy/legacy-floor.dwg with a real drawing before a trial. IntelliCAD is not trialled.',
      kind: 'nx_adapter',
      risk: 'medium',
      nxSpec: {
        mode: 'scr_batch',
        drawingFile: 'legacy/legacy-floor.dwg',
        actions: [
          { op: 'open_drawing', drawingFile: 'legacy/legacy-floor.dwg' },
          { op: 'save_reopen', drawingFile: 'legacy/legacy-floor.dwg' },
        ],
      },
      fixtureSpec: { seedFiles: ['legacy/legacy-floor.dwg'], quarantineOnTimeout: true },
      assertionPack: {
        id: 'PACK-legacy',
        name: 'Legacy member count is stable',
        domainRules: [{ id: 'persist', label: 'Save/reopen persistence', kind: 'save_reopen' }],
      },
    },
    {
      ...base,
      id: 'TC-NX-COMMAND',
      title: 'NX command regression',
      folder: 'NX / Framing',
      description: `Same check as flow FLW-NX-COMMAND. Run the flow in Flows, or this case from Tests. Rerun with ${RERUN('FLW-NX-COMMAND')}. IntelliCAD is not trialled.`,
      kind: 'nx_adapter',
      risk: 'high',
      nxSpec: {
        mode: 'scr_batch',
        drawingFile: DRAWING,
        actions: [
          { op: 'open_drawing', drawingFile: DRAWING },
          { op: 'set_option', optionName: 'openingOption', optionValue: 'Double joist' },
          { op: 'set_view', command: 'NX_SET_VIEW', args: { viewName: 'PLAN_L2' } },
          { op: 'run_command', command: 'NX_FLOOR_FRAME' },
        ],
      },
      fixtureSpec: { seedFiles: [DRAWING], quarantineOnTimeout: true },
      assertionPack: {
        id: 'PACK-command',
        name: 'Two joists at O-03',
        domainRules: [
          {
            id: 'count',
            label: 'Joist count',
            kind: 'entity_count',
            filter: { memberType: 'joist', openingId: 'O-03' },
            expectedCount: 2,
          },
        ],
      },
    },
  ];
}

const FIXTURES: Array<{ relativePath: string; contents: string }> = [
  {
    relativePath: 'drawings/TwoStorey_OffsetGrid.dwg',
    contents: 'ATF placeholder. Replace with the real TwoStorey_OffsetGrid.dwg before an IntelliCAD trial.\n',
  },
  {
    relativePath: 'legacy/legacy-floor.dwg',
    contents: 'ATF placeholder. Replace with a real legacy drawing. The check is open plus a stable member count.\n',
  },
  {
    relativePath: 'import/floor-roundtrip.dwg',
    contents: 'ATF placeholder for an import round trip. Point an NX node import file at this path.\n',
  },
  {
    relativePath: 'golden/opening-cut-list.csv',
    contents: 'id,memberType,section,cutLengthMm,generatedAt\nJ-03A,joist,C90x45x1.2,3600,example\nJ-03B,joist,C90x45x1.2,3600,example\n',
  },
];

/** Write missing NX examples. Existing ids are left as the tester saved them. */
export function seedNxLaunchExamples(libraryRoot: string): { written: string[] } {
  const written: string[] = [];
  for (const fixture of FIXTURES) {
    const dest = path.join(fixturesRootDir(libraryRoot), fixture.relativePath);
    if (fs.existsSync(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, fixture.contents, 'utf8');
    written.push(`testing/fixtures/${fixture.relativePath}`);
  }
  for (const example of nxLaunchExampleFlows()) {
    if (getTestFlow(libraryRoot, example.id)) continue;
    const saved = saveTestFlow(libraryRoot, example);
    if (saved.ok) written.push(example.id);
  }
  for (const example of nxLaunchExampleCases()) {
    if (getTestCase(libraryRoot, example.id)) continue;
    const saved = saveTestCase(libraryRoot, example);
    if (saved.ok) written.push(example.id);
  }
  if (!getTestSuite(libraryRoot, 'SUITE-NX-SWEEP')) {
    const saved = saveTestSuite(libraryRoot, {
      id: 'SUITE-NX-SWEEP',
      name: 'NX sweep',
      description:
        'Purpose sweep is what CI runs on a schedule. There is no in-app scheduler. Use: node --import tsx scripts/atf-run.ts --library <path> --suite SUITE-NX-SWEEP',
      purpose: 'sweep',
      caseIds: ['TC-NX-COMMAND', 'TC-NX-LEGACY'],
    });
    if (saved.ok) written.push('SUITE-NX-SWEEP');
  }
  return { written };
}
