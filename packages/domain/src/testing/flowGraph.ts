import type { TestFlow, TestFlowEdge, TestFlowNode } from './flowTypes.js';
import { resolveJsonPath, type ValidationOutcome } from './validate.js';

const NODE_KINDS = new Set([
  'start',
  'http_request',
  'cli_command',
  'browser_action',
  'assertion',
  'branch',
  'wait',
  'set_variable',
  'visual_diff',
  'a11y_audit',
  'perf_budget',
  'windows_uia_action',
  'windows_uia_checkpoint',
  'subflow',
  'nx_command',
  'nx_viewport_pick',
  'computer_use_charter',
  'flowise_bridge',
]);

export function validateTestFlow(flow: Partial<TestFlow>): ValidationOutcome {
  const errors: string[] = [];
  if (!flow.name || !flow.name.trim()) errors.push('Flow name is required.');
  if (!Array.isArray(flow.nodes) || flow.nodes.length === 0) {
    errors.push('Flow must contain at least one node.');
    return { ok: false, errors };
  }

  const nodeIds = new Set<string>();
  let startCount = 0;
  for (const node of flow.nodes) {
    if (!node.id || !node.id.trim()) errors.push('Every node must have an id.');
    if (nodeIds.has(node.id)) errors.push(`Duplicate node id: ${node.id}`);
    nodeIds.add(node.id);
    if (!NODE_KINDS.has(node.kind)) errors.push(`Unknown node kind: ${String(node.kind)}`);
    if (node.kind === 'start') startCount += 1;
  }

  if (startCount === 0) errors.push('Flow must have a Start node.');
  if (startCount > 1) errors.push('Flow must have only one Start node.');

  for (const edge of flow.edges ?? []) {
    if (!nodeIds.has(edge.source)) errors.push(`Edge ${edge.id} references missing source node ${edge.source}.`);
    if (!nodeIds.has(edge.target)) errors.push(`Edge ${edge.id} references missing target node ${edge.target}.`);
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/** Replace {{var}} or {{nested.path}} placeholders using the current flow variables map. */
export function interpolateTemplate(template: string, variables: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, expr: string) => {
    const { found, value } = resolveJsonPath(variables, expr.trim());
    if (!found || value === undefined || value === null) return '';
    return typeof value === 'string' ? value : JSON.stringify(value);
  });
}

export function findStartNode(flow: TestFlow): TestFlowNode | undefined {
  return flow.nodes.find((n) => n.kind === 'start');
}

export function nextEdgesForNode(
  flow: TestFlow,
  nodeId: string,
  branchOutcome?: boolean,
): TestFlowEdge[] {
  const outgoing = flow.edges.filter((e) => e.source === nodeId);
  if (branchOutcome === undefined) return outgoing;
  const expectedHandle = branchOutcome ? 'true' : 'false';
  const matched = outgoing.filter((e) => (e.sourceHandle ?? '').toLowerCase() === expectedHandle);
  if (matched.length > 0) return matched;
  return outgoing.filter((e) => (e.label ?? '').toLowerCase() === expectedHandle);
}

/** Starter flow showcasing deterministic HTTP + Assertion + Branch + Flowise Bridge. */
export function createStarterFlow(name = 'API Smoke & Triage Flow'): Omit<TestFlow, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name,
    description: 'Calls a loopback health endpoint, asserts JSON status, and routes failures to an optional Flowise/webhook triage step.',
    variables: {
      baseUrl: 'http://127.0.0.1:3000',
    },
    nodes: [
      { id: 'n_start', kind: 'start', label: 'Start', position: { x: 40, y: 120 }, config: {} },
      {
        id: 'n_http',
        kind: 'http_request',
        label: 'GET /health',
        position: { x: 240, y: 120 },
        config: {
          method: 'GET',
          url: '{{baseUrl}}/health',
          expectedStatus: 200,
          outputVar: 'health',
        },
      },
      {
        id: 'n_assert',
        kind: 'assertion',
        label: 'Assert status == 200',
        position: { x: 490, y: 120 },
        config: {
          varPath: 'health.status',
          op: 'equals',
          expected: '200',
        },
      },
    ],
    edges: [
      { id: 'e_1', source: 'n_start', target: 'n_http' },
      { id: 'e_2', source: 'n_http', target: 'n_assert' },
    ],
  };
}

/** Desktop showcase: UIA framing option, NX framing checks, cut list, viewport pick. */
export function createFramingShowcaseFlow(
  name = 'NX framing option and cut list',
): Omit<TestFlow, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name,
    description:
      'Open a fixture, choose a framing option with recorded UIA, check members through NX, and compare the exported cut list. The same NX checks rerun per data row via .scr. Viewport pick resolves the member from drawing properties before any click.',
    variables: {},
    dataColumns: ['drawing', 'option', 'section', 'joists'],
    dataRows: [
      { drawing: 'TwoStorey_OffsetGrid.dwg', option: 'Double joist', section: 'C90x45x1.2', joists: '2' },
      { drawing: 'TwoStorey_OffsetGrid.dwg', option: 'Single joist', section: 'C90x45x1.2', joists: '1' },
    ],
    nodes: [
      { id: 'n_start', kind: 'start', label: 'Start', position: { x: 40, y: 160 }, config: {} },
      {
        id: 'n_uia',
        kind: 'windows_uia_action',
        label: 'Choose framing option',
        position: { x: 280, y: 160 },
        config: {
          windowTitlePattern: 'ENDUROCADD',
          uiaAction: 'select_item',
          uiaLocator: 'AutomationId=cmbOpeningOption',
          uiaValue: '{{option}}',
        },
      },
      {
        id: 'n_nx',
        kind: 'nx_command',
        label: 'Frame and export cut list',
        position: { x: 540, y: 160 },
        config: {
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
          nxCutListFile: 'cut-list.csv',
        },
      },
      {
        id: 'n_pick',
        kind: 'nx_viewport_pick',
        label: 'Pick opening joist',
        position: { x: 820, y: 160 },
        config: {
          nxMemberType: 'joist',
          nxOpeningId: 'O-03',
          nxWorldX: 500,
          nxWorldY: 250,
          nxWorldMinX: 0,
          nxWorldMinY: 0,
          nxWorldMaxX: 1000,
          nxWorldMaxY: 1000,
          nxViewportX: 100,
          nxViewportY: 50,
          nxViewportWidth: 800,
          nxViewportHeight: 400,
          nxPerformClick: false,
          nxRequireReadback: false,
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'n_start', target: 'n_uia' },
      { id: 'e2', source: 'n_uia', target: 'n_nx' },
      { id: 'e3', source: 'n_nx', target: 'n_pick' },
    ],
  };
}
