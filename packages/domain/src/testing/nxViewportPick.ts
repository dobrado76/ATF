/**
 * Real Viewport Picking helpers for CAD / ENDUROCADD NX tests.
 * Keeps coordinate transforms inside the NX adapter and keeps the expected entity
 * strictly independent of the hit-test result.
 */
import type { DomainEntityFilter, TestAssertionResult } from './types.js';
import { filterModelEntities, resolveEntityByFilter, type StructuredModelSnapshot } from './domainDiff.js';

export type WorldPoint2D = { x: number; y: number };

export type ViewportTransform = {
  /** World coordinates visible in the reproducible CAD view (bottom-left to top-right). */
  worldMinX: number;
  worldMinY: number;
  worldMaxX: number;
  worldMaxY: number;
  /** Viewport screen rectangle in logical pixels. */
  viewportX: number;
  viewportY: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Optional Windows DPI scale factor (default 1.0). */
  dpiScale?: number;
};

export type ProjectedScreenPoint = {
  screenX: number;
  screenY: number;
  inBounds: boolean;
};

/**
 * Project a 2D CAD model coordinate into screen coordinates for a reproducible viewport.
 * CAD Y grows upward; screen Y grows downward.
 */
export function projectWorldToViewport(
  point: WorldPoint2D,
  transform: ViewportTransform,
): ProjectedScreenPoint {
  const spanX = transform.worldMaxX - transform.worldMinX;
  const spanY = transform.worldMaxY - transform.worldMinY;
  if (spanX <= 0 || spanY <= 0) {
    return { screenX: transform.viewportX, screenY: transform.viewportY, inBounds: false };
  }
  const nx = (point.x - transform.worldMinX) / spanX;
  const ny = (point.y - transform.worldMinY) / spanY;
  const scale = transform.dpiScale ?? 1;
  const screenX = Math.round((transform.viewportX + nx * transform.viewportWidth) * scale);
  const screenY = Math.round((transform.viewportY + (1 - ny) * transform.viewportHeight) * scale);
  const inBounds = nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1;
  return { screenX, screenY, inBounds };
}

/**
 * Choose the expected member from drawing properties, then project the click.
 * The expected id never comes from the hit-test.
 */
export function planViewportPick(input: {
  model: StructuredModelSnapshot;
  filter?: DomainEntityFilter;
  /** Optional id that must already be inside the property match. Never taken from a hit-test. */
  entityId?: string;
  point: WorldPoint2D;
  transform: ViewportTransform;
}):
  | { ok: true; entityId: string; screenX: number; screenY: number; inBounds: boolean }
  | { ok: false; message: string } {
  const hits = filterModelEntities(input.model.entities, input.filter);
  let entityId: string;
  if (input.entityId) {
    if (!hits.some((e) => e.id === input.entityId)) {
      return {
        ok: false,
        message: `${input.entityId} is not among members matching the drawing properties${hits.length ? ` (${hits.map((e) => e.id).join(', ')})` : ''}.`,
      };
    }
    entityId = input.entityId;
  } else {
    const matched = resolveEntityByFilter(input.model, input.filter);
    if (!matched.ok) return matched;
    entityId = matched.entity.id;
  }
  const projected = projectWorldToViewport(input.point, input.transform);
  if (!projected.inBounds) {
    return {
      ok: false,
      message: `Member ${entityId} projects to (${projected.screenX}, ${projected.screenY}), outside the viewport.`,
    };
  }
  return {
    ok: true,
    entityId,
    screenX: projected.screenX,
    screenY: projected.screenY,
    inBounds: true,
  };
}

/** Project two world corners for a window selection. The expected member still comes from the filter. */
export function planWindowSelection(input: {
  model: StructuredModelSnapshot;
  filter?: DomainEntityFilter;
  entityId?: string;
  cornerA: WorldPoint2D;
  cornerB: WorldPoint2D;
  transform: ViewportTransform;
}):
  | {
      ok: true;
      entityId: string;
      screenX: number;
      screenY: number;
      screenX2: number;
      screenY2: number;
    }
  | { ok: false; message: string } {
  const first = planViewportPick({
    model: input.model,
    filter: input.filter,
    entityId: input.entityId,
    point: input.cornerA,
    transform: input.transform,
  });
  if (!first.ok) return first;
  const second = projectWorldToViewport(input.cornerB, input.transform);
  if (!second.inBounds) {
    return {
      ok: false,
      message: `Window corner projects to (${second.screenX}, ${second.screenY}), outside the viewport.`,
    };
  }
  return {
    ok: true,
    entityId: first.entityId,
    screenX: first.screenX,
    screenY: first.screenY,
    screenX2: second.screenX,
    screenY2: second.screenY,
  };
}

export function verifyViewportSelection(
  expectedEntityId: string,
  actualSelectionIds: string[],
  options?: { allowAmbiguous?: boolean; label?: string },
): TestAssertionResult {
  const label = options?.label ?? `Viewport pick selects expected entity "${expectedEntityId}"`;
  const unique = Array.from(new Set(actualSelectionIds));
  if (unique.length === 0) {
    return {
      label,
      passed: false,
      expected: expectedEntityId,
      actual: '(empty selection — pick missed)',
    };
  }
  if (!options?.allowAmbiguous && unique.length > 1) {
    return {
      label,
      passed: false,
      expected: `Single entity ${expectedEntityId}`,
      actual: `Ambiguous selection: [${unique.join(', ')}]`,
    };
  }
  const matched = unique.includes(expectedEntityId);
  return {
    label,
    passed: matched,
    expected: expectedEntityId,
    actual: unique.join(', '),
  };
}

export type ViewportPickReport = {
  mode: 'projection_only' | 'selection_verified' | 'selection_unavailable';
  status: 'passed' | 'failed';
  summary: string;
  expected: string;
  actual: string;
  errorMessage?: string;
};

/**
 * Projection-only runs say so. An actual click is judged only against a selection
 * queried from the active drawing after the click, never against a stale variable.
 */
export function reportViewportPick(input: {
  performClick: boolean;
  expectedEntityId: string;
  screenX: number;
  screenY: number;
  freshSelectionIds?: string[];
  queryError?: string;
}): ViewportPickReport {
  const where = `screen (${input.screenX}, ${input.screenY})`;
  if (!input.performClick) {
    return {
      mode: 'projection_only',
      status: 'passed',
      summary: `Projection only. Resolved ${input.expectedEntityId} at ${where}. Selection was not queried.`,
      expected: input.expectedEntityId,
      actual: 'projection only — selection was not queried',
    };
  }
  if (input.queryError) {
    return {
      mode: 'selection_unavailable',
      status: 'failed',
      summary: `Clicked ${where} for ${input.expectedEntityId}, but the active drawing selection was not read.`,
      expected: input.expectedEntityId,
      actual: input.queryError,
      errorMessage: input.queryError,
    };
  }
  const check = verifyViewportSelection(input.expectedEntityId, input.freshSelectionIds ?? [], {
    label: `Viewport pick selected ${input.expectedEntityId}`,
  });
  return {
    mode: 'selection_verified',
    status: check.passed ? 'passed' : 'failed',
    summary: check.passed
      ? `Selection verified. NX selected ${check.actual} at ${where}.`
      : `Selection mismatch at ${where}.`,
    expected: String(check.expected ?? input.expectedEntityId),
    actual: String(check.actual ?? ''),
    errorMessage: check.passed ? undefined : `Expected ${check.expected}, NX selected ${check.actual}`,
  };
}
