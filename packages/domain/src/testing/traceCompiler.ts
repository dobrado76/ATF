/**
 * Computer Use Trace → Deterministic TestFlow & Playwright Script Compiler.
 * Converts an approved Computer Use session trace into a draft deterministic TestFlow
 * with explicit assertion placeholders for human review before adding to an active suite.
 */
import { exportFlowToPlaywright } from './flowExport.js';
import type { TestFlow, TestFlowEdge, TestFlowNode } from './flowTypes.js';
import { makeTestingId } from './validate.js';

export type ComputerUseTraceStep = {
  action: 'goto' | 'click' | 'fill' | 'press' | 'uia_invoke' | 'uia_set_value' | 'assert_text' | 'wait';
  label?: string;
  url?: string;
  selector?: string;
  uiaLocator?: string;
  windowTitlePattern?: string;
  value?: string;
  waitMs?: number;
};

export type CompiledTraceResult = {
  flow: TestFlow;
  playwrightCode: string;
  warnings: string[];
};

export function compileTraceToFlow(input: {
  name: string;
  targetId?: string;
  steps: ComputerUseTraceStep[];
}): CompiledTraceResult {
  const now = new Date().toISOString();
  const warnings: string[] = [];
  const nodes: TestFlowNode[] = [
    {
      id: 'start',
      kind: 'start',
      label: 'Start',
      position: { x: 60, y: 120 },
      config: {},
    },
  ];
  const edges: TestFlowEdge[] = [];

  let prevId = 'start';
  let x = 300;
  let idx = 0;

  for (const step of input.steps) {
    idx += 1;
    const nodeId = `step_${idx}`;
    let node: TestFlowNode;

    if (step.action === 'uia_invoke' || step.action === 'uia_set_value') {
      node = {
        id: nodeId,
        kind: 'windows_uia_action',
        label: step.label || `UIA ${step.action}`,
        position: { x, y: 120 },
        config: {
          windowTitlePattern: step.windowTitlePattern,
          uiaLocator: step.uiaLocator || step.selector || '',
          uiaAction: step.action === 'uia_invoke' ? 'invoke' : 'set_value',
          uiaValue: step.value,
        },
      };
      if (!node.config.uiaLocator) {
        warnings.push(`Step ${idx} (${node.label}) has no UIA locator — inspect with UIA Spy before promoting.`);
      }
    } else if (step.action === 'wait') {
      node = {
        id: nodeId,
        kind: 'wait',
        label: step.label || 'Wait',
        position: { x, y: 120 },
        config: { waitMs: step.waitMs ?? 500 },
      };
      warnings.push(`Step ${idx} uses a fixed wait — replace with an explicit state/control wait if possible.`);
    } else {
      const opMap: Record<string, import('./flowTypes.js').BrowserActionOp> = {
        goto: 'navigate',
        click: 'click',
        fill: 'fill',
        press: 'press',
        assert_text: 'assert_text',
      };
      node = {
        id: nodeId,
        kind: 'browser_action',
        label: step.label || `Browser ${step.action}`,
        position: { x, y: 120 },
        config: {
          browserOp: opMap[step.action] ?? 'click',
          url: step.url,
          selector: step.selector,
          value: step.value,
        },
      };
      if (step.action !== 'goto' && !step.selector) {
        warnings.push(`Step ${idx} (${node.label}) has no selector — attach a stable role/label/testId locator.`);
      }
    }

    nodes.push(node);
    edges.push({ id: `e_${prevId}_${nodeId}`, source: prevId, target: nodeId });
    prevId = nodeId;
    x += 240;
  }

  // Always append an explicit assertion placeholder so promoted flows verify outcomes deterministically.
  const assertId = `step_${idx + 1}_assert`;
  nodes.push({
    id: assertId,
    kind: 'assertion',
    label: 'Verify expected outcome (review before promoting)',
    position: { x, y: 120 },
    config: { varPath: 'result', op: 'exists' },
  });
  edges.push({ id: `e_${prevId}_${assertId}`, source: prevId, target: assertId });

  const flow: TestFlow = {
    id: makeTestingId('FLW'),
    name: `${input.name.trim() || 'Promoted Flow'} (Draft)`,
    description: 'Compiled from an approved Computer Use trace. Review selectors & assertions before adding to an active suite.',
    targetId: input.targetId,
    variables: {},
    nodes,
    edges,
    createdAt: now,
    updatedAt: now,
  };

  return {
    flow,
    playwrightCode: exportFlowToPlaywright(flow),
    warnings,
  };
}
