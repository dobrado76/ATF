/**
 * Pure compiler: recorded Windows UIA events → editable TestFlow steps
 * (actions + optional inline checkpoints), mapped to object-repository aliases.
 */
import type { UiObject } from './objectRepo.js';
import type { TestFlow, TestFlowEdge, TestFlowNode, TestFlowNodeKind } from './flowTypes.js';
import { makeTestingId } from './validate.js';

export type UiaRecordedEvent = {
  at: string;
  kind: 'invoke' | 'set_value' | 'select_item' | 'send_keys' | 'focus' | 'checkpoint';
  windowTitle: string;
  name: string;
  automationId: string;
  controlType: string;
  className?: string;
  isEnabled?: boolean;
  uiaSelector: string;
  value?: string;
  checkpointKind?: 'exists' | 'enabled' | 'disabled' | 'name_equals' | 'name_contains' | 'value_equals' | 'selected';
};

export function aliasForRecordedControl(ev: UiaRecordedEvent, objects: UiObject[]): string | undefined {
  const selector = ev.uiaSelector.trim();
  const aid = ev.automationId.trim();
  for (const obj of objects) {
    if (obj.locators.some((l) => l.value === selector || (aid && l.value.includes(aid)))) {
      return obj.id;
    }
  }
  return undefined;
}

export function compileUiaRecordingToFlow(input: {
  name: string;
  events: UiaRecordedEvent[];
  objects?: UiObject[];
}): { flow: TestFlow; warnings: string[] } {
  const now = new Date().toISOString();
  const warnings: string[] = [];
  const nodes: TestFlowNode[] = [
    { id: 'start', kind: 'start', label: 'Start', position: { x: 40, y: 120 }, config: {} },
  ];
  const edges: TestFlowEdge[] = [];
  let prev = 'start';
  let x = 280;
  let n = 0;
  let lastKey = '';

  for (const ev of input.events) {
    if (ev.kind === 'focus') continue;
    const key = `${ev.kind}:${ev.uiaSelector}:${ev.value ?? ''}`;
    if (key === lastKey) continue;
    lastKey = key;
    n += 1;
    const id = `rec_${n}`;
    const objectId = aliasForRecordedControl(ev, input.objects ?? []);
    const kind: TestFlowNodeKind = ev.kind === 'checkpoint' ? 'windows_uia_checkpoint' : 'windows_uia_action';
    const label =
      ev.kind === 'checkpoint'
        ? `Assert ${ev.checkpointKind ?? 'exists'}: ${ev.name || ev.automationId}`
        : `${ev.kind} ${ev.name || ev.automationId || ev.controlType}`;
    if (!objectId && !ev.uiaSelector) {
      warnings.push(`Step ${n} has no locator.`);
    }
    nodes.push({
      id,
      kind,
      label,
      position: { x, y: 120 },
      config: {
        windowTitlePattern: ev.windowTitle,
        uiaLocator: ev.uiaSelector,
        objectId,
        uiaAction: ev.kind === 'checkpoint' ? undefined : ev.kind,
        uiaValue: ev.value,
        uiaCheckpointKind: ev.checkpointKind ?? (ev.kind === 'checkpoint' ? 'exists' : undefined),
        uiaExpected: ev.kind === 'checkpoint' ? ev.value ?? ev.name : undefined,
      },
    });
    edges.push({ id: `e_${prev}_${id}`, source: prev, target: id });
    prev = id;
    x += 240;
  }

  if (n === 0) warnings.push('No actionable events were recorded (focus-only samples are ignored).');

  const flow: TestFlow = {
    id: makeTestingId('FLW'),
    name: `${input.name.trim() || 'Windows recording'} (Draft)`,
    description: 'Compiled from a live Windows UIA recording. Review locators and checkpoints before promoting.',
    variables: {},
    nodes,
    edges,
    createdAt: now,
    updatedAt: now,
  };
  return { flow, warnings };
}
