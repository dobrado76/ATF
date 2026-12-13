/**
 * Turn an NX command node plus a data row into a model-free nx_adapter case.
 * UIA and viewport clicks stay on the desktop runner.
 */
import type { TestCase } from './types.js';
import type { TestFlow, TestFlowNode } from './flowTypes.js';
import { interpolateTemplate } from './flowGraph.js';
import { buildFramingAssertionPack } from './domainDiff.js';

function text(template: string | undefined, variables: Record<string, unknown>): string {
  return interpolateTemplate(template ?? '', variables).trim();
}

export function nxCaseFromFlowNode(
  flow: Pick<TestFlow, 'id' | 'name' | 'targetId'>,
  node: TestFlowNode,
  variables: Record<string, unknown>,
): TestCase {
  const cfg = node.config;
  const drawing = text(cfg.nxDrawingFile, variables) || 'fixture.dwg';
  const optionName = text(cfg.nxOptionName, variables);
  const optionValue = text(cfg.nxOptionValue, variables);
  const command = text(cfg.nxCommand, variables) || 'NX_FLOOR_FRAME';
  const cutFile = text(cfg.nxCutListFile, variables);
  const countText = text(cfg.nxExpectedCountText, variables);
  const expectedCount = countText !== '' && Number.isFinite(Number(countText)) ? Number(countText) : undefined;
  const supportIds = text(cfg.nxSupportIds, variables)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const now = new Date().toISOString();
  const assertionPack = buildFramingAssertionPack({
    name: node.label,
    memberType: text(cfg.nxMemberType, variables) || undefined,
    openingId: text(cfg.nxOpeningId, variables) || undefined,
    section: text(cfg.nxSection, variables) || undefined,
    expectedCount,
    cutLengthMm: cfg.nxCutLengthMm,
    toleranceMm: cfg.nxToleranceMm,
    supportIds: supportIds.length ? supportIds : undefined,
    checkPersistence: cfg.nxCheckPersistence === true,
    goldenRelativePath: text(cfg.nxGoldenRelativePath, variables) || undefined,
    actualCutListFile: cutFile || undefined,
    diagnosticText: text(cfg.nxDiagnosticText, variables) || undefined,
    lengthMm: cfg.nxLengthMm,
    angleDeg: cfg.nxAngleDeg,
    pointX: cfg.nxPointX,
    pointY: cfg.nxPointY,
    pointTolerance: cfg.nxPointTolerance,
    unchangedOutside: cfg.nxUnchangedOutside === true,
    absentIds: text(cfg.nxAbsentIds, variables)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  });
  const viewName = text(cfg.nxViewName, variables);
  const importFile = text(cfg.nxImportFile, variables);
  const secondDrawing = text(cfg.nxSecondDrawing, variables);
  const seedFiles = [drawing, importFile, secondDrawing].filter((file, index, all): file is string => Boolean(file) && all.indexOf(file) === index);
  return {
    id: `FLOW-${flow.id}-${node.id}`,
    title: `${flow.name} / ${node.label}`,
    folder: 'Flows',
    kind: 'nx_adapter',
    tier: 'algorithmic',
    priority: 'high',
    status: 'active',
    targetId: flow.targetId,
    nxSpec: {
      mode: cfg.nxMode ?? 'scr_batch',
      rpcUrl: text(cfg.nxRpcUrl, variables) || undefined,
      drawingFile: drawing,
      actions: [
        { op: 'open_drawing', drawingFile: drawing },
        ...(optionName ? [{ op: 'set_option' as const, optionName, optionValue }] : []),
        ...(viewName ? [{ op: 'set_view' as const, command: 'NX_SET_VIEW', args: { viewName } }] : []),
        { op: 'run_command' as const, command },
        ...(cfg.nxUndo ? [{ op: 'undo' as const, command: 'NX_UNDO' }] : []),
        ...(cfg.nxRedo ? [{ op: 'redo' as const, command: 'NX_REDO' }] : []),
        ...(importFile ? [{ op: 'import_file' as const, command: 'NX_IMPORT', drawingFile: importFile }] : []),
        ...(cfg.nxCheckPersistence ? [{ op: 'save_reopen' as const, drawingFile: drawing }] : []),
        ...(secondDrawing ? [{ op: 'open_drawing' as const, drawingFile: secondDrawing }] : []),
        ...(cutFile ? [{ op: 'export_schedule' as const, outputFile: cutFile }] : []),
      ],
    },
    assertionPack,
    fixtureSpec: { seedFiles, quarantineOnTimeout: true },
    createdAt: now,
    updatedAt: now,
  };
}
