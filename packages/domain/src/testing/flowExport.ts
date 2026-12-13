import type { TestFlow, TestFlowNode } from './flowTypes.js';
import type { TestTarget } from './types.js';
import { findStartNode } from './flowGraph.js';

function quote(value: string): string {
  return JSON.stringify(value);
}

function orderNodesFromStart(flow: TestFlow): TestFlowNode[] {
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const start = findStartNode(flow);
  if (!start) return [...flow.nodes];
  const visited = new Set<string>();
  const ordered: TestFlowNode[] = [];
  const queue: string[] = [start.id];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const node = byId.get(id);
    if (node) ordered.push(node);
    for (const edge of flow.edges) {
      if (edge.source === id && !visited.has(edge.target)) {
        queue.push(edge.target);
      }
    }
  }
  return ordered;
}

/** Generate a clean, standalone Playwright TypeScript spec from a visual TestFlow. */
export function exportFlowToPlaywright(flow: TestFlow, target?: TestTarget): string {
  const ordered = orderNodesFromStart(flow);
  const lines: string[] = [
    `import { test, expect } from '@playwright/test';`,
    '',
    `// Exported from ATF Visual Flow: ${flow.name} (${flow.id})`,
    `test(${quote(flow.name)}, async ({ page, request }) => {`,
    `  const vars: Record<string, unknown> = ${JSON.stringify(
      { ...(target?.baseUrl ? { baseUrl: target.baseUrl } : {}), ...flow.variables },
      null,
      2,
    ).replace(/\n/g, '\n  ')};`,
    '',
  ];

  for (const node of ordered) {
    if (node.kind === 'start') continue;
    lines.push(`  // [${node.kind}] ${node.label}`);
    switch (node.kind) {
      case 'http_request': {
        const method = (node.config.method ?? 'GET').toLowerCase();
        const url = node.config.url ?? '';
        const outVar = node.config.outputVar || 'lastResponse';
        lines.push(`  const res_${node.id} = await request.${method}(${quote(url)});`);
        if (typeof node.config.expectedStatus === 'number') {
          lines.push(`  expect(res_${node.id}.status()).toBe(${node.config.expectedStatus});`);
        }
        lines.push(`  vars[${quote(outVar)}] = { status: res_${node.id}.status(), body: await res_${node.id}.text() };`);
        break;
      }
      case 'browser_action': {
        const op = node.config.browserOp ?? 'navigate';
        if (op === 'navigate') {
          lines.push(`  await page.goto(${quote(node.config.url || node.config.value || '')});`);
        } else if (op === 'click') {
          lines.push(`  await page.locator(${quote(node.config.selector || '')}).click();`);
        } else if (op === 'fill') {
          lines.push(`  await page.locator(${quote(node.config.selector || '')}).fill(${quote(node.config.value || '')});`);
        } else if (op === 'press') {
          lines.push(`  await page.keyboard.press(${quote(node.config.value || 'Enter')});`);
        } else if (op === 'assert_visible') {
          lines.push(`  await expect(page.locator(${quote(node.config.selector || '')})).toBeVisible();`);
        } else if (op === 'assert_text') {
          lines.push(
            `  await expect(page.locator(${quote(node.config.selector || '')})).toContainText(${quote(node.config.expectedText || node.config.value || '')});`,
          );
        } else if (op === 'screenshot') {
          lines.push(`  await page.screenshot({ path: ${quote(`${node.id}.png`)} });`);
        }
        break;
      }
      case 'wait':
        lines.push(`  await page.waitForTimeout(${node.config.waitMs ?? 500});`);
        break;
      case 'set_variable':
        if (node.config.varName) {
          lines.push(`  vars[${quote(node.config.varName)}] = ${quote(node.config.varValue ?? '')};`);
        }
        break;
      case 'assertion':
        lines.push(
          `  expect(String(vars[${quote(node.config.varPath ?? '')}] ?? '')).toContain(${quote(node.config.expected ?? '')});`,
        );
        break;
      case 'computer_use_charter':
        lines.push(`  // HITL Computer Use charter (run inside ATF): ${node.config.goal ?? ''}`);
        break;
      case 'flowise_bridge':
        lines.push(`  // External Flowise / Webhook call: ${node.config.endpointUrl ?? ''}`);
        break;
      case 'cli_command':
        lines.push(`  // CLI command step: ${node.config.command ?? ''}`);
        break;
      case 'branch':
        lines.push(`  // Branch condition on ${node.config.varPath ?? ''} ${node.config.op ?? 'equals'} ${node.config.expected ?? ''}`);
        break;
      case 'visual_diff':
        lines.push(`  await expect(page).toHaveScreenshot(${quote(`${node.config.baselineId || node.id}.png`)});`);
        break;
      case 'a11y_audit':
        lines.push(`  // Accessibility audit (maxViolations: ${node.config.maxViolations ?? 0})`);
        break;
      case 'perf_budget':
        lines.push(`  // Performance budget <= ${node.config.maxDurationMs ?? 2000}ms`);
        break;
      case 'windows_uia_action':
        lines.push(`  // Windows UIA action: ${node.config.uiaAction ?? 'invoke'} on ${node.config.uiaLocator ?? ''}`);
        break;
      case 'windows_uia_checkpoint':
        lines.push(`  // UIA checkpoint ${node.config.uiaCheckpointKind ?? 'exists'} on ${node.config.uiaLocator ?? ''}`);
        break;
      case 'subflow':
        lines.push(`  // Subflow ${node.config.subflowId ?? ''}`);
        break;
      case 'nx_command':
        lines.push(`  // ENDUROCADD NX command (${node.config.nxMode ?? 'scr_batch'}): ${node.config.nxCommand ?? ''}`);
        break;
      case 'nx_viewport_pick':
        lines.push(`  // NX viewport pick for ${node.config.nxMemberType ?? 'member'} (expected entity from model properties)`);
        break;
    }
    lines.push('');
  }

  lines.push('});', '');
  return lines.join('\n');
}
