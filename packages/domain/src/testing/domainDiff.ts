/**
 * Generic & CAD-aware Engineering Assertion Pack + Canonicalised Golden Diff Engine.
 * Reusable across all execution drivers (CLI, .scr batch, Windows UIA replay, HTTP JSON-RPC).
 */
import fs from 'node:fs';
import type {
  AssertionPack,
  DomainAssertionRule,
  DomainEntityFilter,
  GoldenCheckpointSpec,
  TestAssertionResult,
} from './types.js';
import { containedPath } from './containedPaths.js';

export type ModelEntity = {
  id: string;
  level?: string;
  memberType?: string;
  section?: string;
  parentWall?: string;
  openingId?: string;
  connectedTo?: string[];
  [key: string]: unknown;
};

export type StructuredModelSnapshot = {
  entities: ModelEntity[];
  /** Snapshot taken after save/close/reopen, compared by the save_reopen rule. */
  reopenedEntities?: ModelEntity[];
  diagnostics?: Array<{ code?: string; severity?: string; message: string }>;
  metadata?: Record<string, unknown>;
};

const PERSISTED_FIELDS = ['section', 'memberType', 'cutLengthMm', 'parentWall', 'openingId', 'level'] as const;

export function resolveEntityByFilter(
  model: StructuredModelSnapshot,
  filter?: DomainEntityFilter,
): { ok: true; entity: ModelEntity } | { ok: false; message: string } {
  const matched = filterModelEntities(model.entities, filter);
  if (matched.length === 1) return { ok: true, entity: matched[0]! };
  if (matched.length === 0) {
    return { ok: false, message: 'No member matched the drawing properties used to choose the pick target.' };
  }
  return {
    ok: false,
    message: `Ambiguous members for that filter: ${matched.map((e) => e.id).join(', ')}. Narrow the filter so the expected entity is unique before clicking.`,
  };
}

export function comparePersistedMembers(before: ModelEntity[], after: ModelEntity[]): string[] {
  const beforeMap = new Map(before.map((e) => [e.id, e]));
  const afterMap = new Map(after.map((e) => [e.id, e]));
  const diffs: string[] = [];
  for (const [id, prior] of beforeMap) {
    const next = afterMap.get(id);
    if (!next) {
      diffs.push(`${id} missing after reopen`);
      continue;
    }
    for (const field of PERSISTED_FIELDS) {
      if (JSON.stringify(prior[field] ?? null) !== JSON.stringify(next[field] ?? null)) {
        diffs.push(`${id}.${field}: ${JSON.stringify(prior[field] ?? null)} → ${JSON.stringify(next[field] ?? null)}`);
      }
    }
    if (JSON.stringify(prior.connectedTo ?? []) !== JSON.stringify(next.connectedTo ?? [])) {
      diffs.push(`${id}.connectedTo: ${JSON.stringify(prior.connectedTo ?? [])} → ${JSON.stringify(next.connectedTo ?? [])}`);
    }
  }
  for (const id of afterMap.keys()) {
    if (!beforeMap.has(id)) diffs.push(`${id} appeared after reopen`);
  }
  return diffs;
}

export function filterModelEntities(
  entities: ModelEntity[],
  filter?: DomainEntityFilter,
): ModelEntity[] {
  if (!filter) return entities;
  return entities.filter((e) => {
    if (filter.level !== undefined && String(e.level ?? '') !== filter.level) return false;
    if (filter.memberType !== undefined && String(e.memberType ?? '') !== filter.memberType) return false;
    if (filter.section !== undefined && String(e.section ?? '') !== filter.section) return false;
    if (filter.parentWall !== undefined && String(e.parentWall ?? '') !== filter.parentWall) return false;
    if (filter.openingId !== undefined && String(e.openingId ?? '') !== filter.openingId) return false;
    if (filter.connectedTo !== undefined) {
      const conns = Array.isArray(e.connectedTo) ? e.connectedTo.map(String) : [];
      if (!conns.includes(filter.connectedTo)) return false;
    }
    if (filter.props) {
      for (const [k, v] of Object.entries(filter.props)) {
        if (e[k] !== v) return false;
      }
    }
    return true;
  });
}

export function evaluateDomainAssertions(
  model: StructuredModelSnapshot,
  rules: DomainAssertionRule[],
): TestAssertionResult[] {
  const results: TestAssertionResult[] = [];
  for (const rule of rules) {
    if (rule.kind === 'entity_count') {
      const matched = filterModelEntities(model.entities, rule.filter);
      const count = matched.length;
      const passed =
        rule.minCount !== undefined || rule.maxCount !== undefined
          ? (rule.minCount === undefined || count >= rule.minCount) &&
            (rule.maxCount === undefined || count <= rule.maxCount)
          : count === rule.expectedCount;
      results.push({
        label: rule.label,
        passed,
        expected:
          rule.minCount !== undefined || rule.maxCount !== undefined
            ? `${rule.minCount ?? 0}..${rule.maxCount ?? '∞'}`
            : String(rule.expectedCount),
        actual: `${count} [${matched.map((e) => e.id).join(', ') || 'none'}]`,
      });
    } else if (rule.kind === 'field_equals') {
      const matched = filterModelEntities(model.entities, rule.filter);
      const mismatches = matched.filter((e) => String(e[rule.field] ?? '') !== rule.expected);
      results.push({
        label: rule.label,
        passed: matched.length > 0 && mismatches.length === 0,
        expected: `${rule.field}=${rule.expected}`,
        actual:
          matched.length === 0
            ? 'No matching members'
            : mismatches.length === 0
              ? matched.map((e) => `${e.id} ${rule.field}=${String(e[rule.field] ?? '')}`).join('; ')
              : mismatches.map((e) => `${e.id} ${rule.field}=${String(e[rule.field] ?? '')}`).join('; '),
      });
    } else if (rule.kind === 'save_reopen') {
      const diffs = model.reopenedEntities
        ? comparePersistedMembers(model.entities, model.reopenedEntities)
        : ['No reopened snapshot. Run save/reopen, then query the model again.'];
      results.push({
        label: rule.label,
        passed: Boolean(model.reopenedEntities) && diffs.length === 0,
        expected: 'Members unchanged after save/reopen',
        actual: !model.reopenedEntities ? diffs[0]! : diffs.length === 0 ? 'Unchanged' : diffs.slice(0, 8).join('; '),
      });
    } else if (rule.kind === 'numeric_tolerance') {
      const matched = filterModelEntities(model.entities, rule.filter);
      if (matched.length === 0) {
        results.push({
          label: rule.label,
          passed: false,
          expected: `${rule.expected} ± ${rule.tolerance} ${rule.unit}`,
          actual: 'No matching entities found',
        });
      } else {
        const failures: string[] = [];
        for (const e of matched) {
          const rawValue = e[rule.field];
          if (rawValue === undefined || rawValue === null || rawValue === '') {
            failures.push(`${e.id}: model dump has no ${rule.field}`);
            continue;
          }
          const raw = Number(rawValue);
          if (!Number.isFinite(raw) || Math.abs(raw - rule.expected) > rule.tolerance) {
            failures.push(`${e.id}: ${String(rawValue)} ${rule.unit}`);
          }
        }
        results.push({
          label: rule.label,
          passed: failures.length === 0,
          expected: `${rule.expected} ± ${rule.tolerance} ${rule.unit}`,
          actual: failures.length === 0 ? `${matched.length} entity(ies) within tolerance` : failures.join(', '),
        });
      }
    } else if (rule.kind === 'unique_field') {
      const matched = filterModelEntities(model.entities, rule.filter);
      const seen = new Set<string>();
      const dups = new Set<string>();
      for (const e of matched) {
        const val = String(e[rule.field] ?? '');
        if (seen.has(val)) dups.add(val);
        seen.add(val);
      }
      results.push({
        label: rule.label,
        passed: dups.size === 0,
        expected: `Unique "${rule.field}" across ${matched.length} entities`,
        actual: dups.size === 0 ? 'All unique' : `Duplicates: ${Array.from(dups).join(', ')}`,
      });
    } else if (rule.kind === 'relationship') {
      const matched = filterModelEntities(model.entities, rule.filter);
      const missing: string[] = [];
      for (const e of matched) {
        const raw = e[rule.relationField];
        const actualIds = Array.isArray(raw) ? raw.map(String) : raw !== undefined ? [String(raw)] : [];
        for (const reqId of rule.expectedTargetIds) {
          if (!actualIds.includes(reqId)) {
            missing.push(`${e.id} missing ${rule.relationField}->${reqId}`);
          }
        }
      }
      results.push({
        label: rule.label,
        passed: matched.length > 0 && missing.length === 0,
        expected: `Connected to [${rule.expectedTargetIds.join(', ')}]`,
        actual: matched.length === 0 ? 'No matching entities' : missing.length === 0 ? 'All valid' : missing.join('; '),
      });
    } else if (rule.kind === 'unchanged_outside') {
      const affected = new Set(filterModelEntities(model.entities, rule.filter).map((e) => e.id));
      if (!model.reopenedEntities) {
        results.push({
          label: rule.label,
          passed: false,
          expected: 'Reopened snapshot for members outside the filter',
          actual: 'No reopened snapshot. Run save/reopen, then query the model again.',
        });
      } else {
        const outsideBefore = model.entities.filter((e) => !affected.has(e.id));
        const outsideAfter = model.reopenedEntities.filter((e) => !affected.has(e.id));
        const diffs = comparePersistedMembers(outsideBefore, outsideAfter);
        results.push({
          label: rule.label,
          passed: diffs.length === 0,
          expected: 'Members outside the filter unchanged',
          actual: diffs.length === 0 ? 'Unchanged' : diffs.slice(0, 8).join('; '),
        });
      }
    } else if (rule.kind === 'point_distance') {
      const matched = filterModelEntities(model.entities, rule.filter);
      if (matched.length === 0) {
        results.push({
          label: rule.label,
          passed: false,
          expected: `${rule.tolerance} ${rule.unit} of (${rule.expectedX}, ${rule.expectedY})`,
          actual: 'No matching entities found',
        });
      } else {
        const failures: string[] = [];
        for (const e of matched) {
          const x = e.x;
          const y = e.y;
          if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
            failures.push(`${e.id}: model dump has no x/y`);
            continue;
          }
          const distance = Math.hypot(x - rule.expectedX, y - rule.expectedY);
          if (distance > rule.tolerance) {
            failures.push(`${e.id}: ${distance.toFixed(2)} ${rule.unit}`);
          }
        }
        results.push({
          label: rule.label,
          passed: failures.length === 0,
          expected: `${rule.tolerance} ${rule.unit} of (${rule.expectedX}, ${rule.expectedY})`,
          actual: failures.length === 0 ? `${matched.length} entity(ies) within tolerance` : failures.join(', '),
        });
      }
    } else if (rule.kind === 'ids_absent') {
      const present = rule.ids.filter((id) => model.entities.some((e) => e.id === id));
      results.push({
        label: rule.label,
        passed: present.length === 0,
        expected: `Absent: [${rule.ids.join(', ')}]`,
        actual: present.length === 0 ? 'None of those ids are in this drawing' : `Present: [${present.join(', ')}]`,
      });
    } else if (rule.kind === 'expected_diagnostic') {
      const diags = model.diagnostics ?? [];
      const found = diags.some(
        (d) =>
          (d.code && d.code.includes(rule.codeOrSubstring)) ||
          d.message.toLowerCase().includes(rule.codeOrSubstring.toLowerCase()),
      );
      results.push({
        label: rule.label,
        passed: found,
        expected: `Diagnostic matching "${rule.codeOrSubstring}"`,
        actual: found ? 'Matched' : `Diagnostics: ${diags.map((d) => d.code ?? d.message).join('; ') || '(none)'}`,
      });
    }
  }
  return results;
}

export function parseCsvRecords(csvText: string): Array<Record<string, string | number>> {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0]!.split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string | number> = {};
    headers.forEach((h, idx) => {
      const raw = cols[idx] ?? '';
      const num = Number(raw);
      row[h] = raw !== '' && Number.isFinite(num) ? num : raw;
    });
    return row;
  });
}

export type GoldenDiffItem = {
  key: string;
  change: 'added' | 'removed' | 'changed';
  details: string;
};

export type GoldenDiffResult = {
  passed: boolean;
  added: GoldenDiffItem[];
  removed: GoldenDiffItem[];
  changed: GoldenDiffItem[];
  summary: string;
};

const DEFAULT_IGNORED_FIELDS = new Set(['timestamp', 'generatedAt', 'exportedAt', 'guid', 'runId', 'attemptId']);

function stripIgnored(
  rec: Record<string, unknown>,
  ignoreSet: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (ignoreSet.has(k)) continue;
    out[k] = v;
  }
  return out;
}

export function compareGoldenStructured(
  expectedItems: Array<Record<string, unknown>>,
  actualItems: Array<Record<string, unknown>>,
  options?: {
    keyField?: string;
    ignoreFields?: string[];
    numericTolerance?: number;
  },
): GoldenDiffResult {
  const keyField = options?.keyField ?? 'id';
  const tol = options?.numericTolerance ?? 0;
  const ignoreSet = new Set<string>([
    ...DEFAULT_IGNORED_FIELDS,
    ...(options?.ignoreFields ?? []),
  ]);

  const expMap = new Map<string, Record<string, unknown>>();
  expectedItems.forEach((item, idx) => {
    const k = item[keyField] !== undefined ? String(item[keyField]) : `#${idx}`;
    expMap.set(k, stripIgnored(item, ignoreSet));
  });

  const actMap = new Map<string, Record<string, unknown>>();
  actualItems.forEach((item, idx) => {
    const k = item[keyField] !== undefined ? String(item[keyField]) : `#${idx}`;
    actMap.set(k, stripIgnored(item, ignoreSet));
  });

  const added: GoldenDiffItem[] = [];
  const removed: GoldenDiffItem[] = [];
  const changed: GoldenDiffItem[] = [];

  for (const [k, exp] of expMap.entries()) {
    const act = actMap.get(k);
    if (!act) {
      removed.push({ key: k, change: 'removed', details: `Expected item "${k}" missing in actual output` });
      continue;
    }
    const keys = new Set([...Object.keys(exp), ...Object.keys(act)]);
    const fieldDiffs: string[] = [];
    for (const f of keys) {
      const ev = exp[f];
      const av = act[f];
      if (typeof ev === 'number' && typeof av === 'number') {
        if (Math.abs(ev - av) > tol) {
          fieldDiffs.push(`${f}: expected ${ev}, got ${av}`);
        }
      } else if (JSON.stringify(ev) !== JSON.stringify(av)) {
        fieldDiffs.push(`${f}: expected ${JSON.stringify(ev)}, got ${JSON.stringify(av)}`);
      }
    }
    if (fieldDiffs.length > 0) {
      changed.push({ key: k, change: 'changed', details: fieldDiffs.join('; ') });
    }
  }

  for (const k of actMap.keys()) {
    if (!expMap.has(k)) {
      added.push({ key: k, change: 'added', details: `Unexpected item "${k}" in actual output` });
    }
  }

  const passed = added.length === 0 && removed.length === 0 && changed.length === 0;
  const summary = passed
    ? `Golden matched (${expectedItems.length} item(s))`
    : `Golden diff: ${removed.length} removed, ${added.length} added, ${changed.length} changed`;

  return { passed, added, removed, changed, summary };
}

function loadStructuredRecords(filePath: string, format: 'json' | 'csv'): Array<Record<string, unknown>> {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (format === 'csv') return parseCsvRecords(raw);
  const parsed = JSON.parse(raw) as unknown;
  if (Array.isArray(parsed)) return parsed as Array<Record<string, unknown>>;
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)) {
    return (parsed as { items: Array<Record<string, unknown>> }).items;
  }
  return [parsed as Record<string, unknown>];
}

export function evaluateGoldenCheckpoints(
  checkpoints: GoldenCheckpointSpec[],
  libraryRoot: string,
  workDir: string,
): TestAssertionResult[] {
  const results: TestAssertionResult[] = [];
  for (const cp of checkpoints) {
    let actualPath: string;
    let goldenPath: string;
    try {
      actualPath = containedPath(workDir, cp.actualOutputFile);
      goldenPath = containedPath(libraryRoot, `testing/fixtures/${cp.goldenRelativePath ?? ''}`);
    } catch (error) {
      results.push({ label: cp.label, passed: false, expected: 'Contained, non-link comparison files',
        actual: error instanceof Error ? error.message : String(error) });
      continue;
    }
    if (!fs.existsSync(actualPath)) {
      results.push({
        label: cp.label,
        passed: false,
        expected: `Output file ${cp.actualOutputFile}`,
        actual: 'Missing actual output file',
      });
      continue;
    }
    if (!cp.goldenRelativePath) {
      results.push({
        label: cp.label,
        passed: false,
        expected: 'Configured goldenRelativePath',
        actual: 'Missing goldenRelativePath',
      });
      continue;
    }
    if (!fs.existsSync(goldenPath)) {
      results.push({
        label: cp.label,
        passed: false,
        expected: `Golden file ${cp.goldenRelativePath}`,
        actual: 'Golden file not found',
      });
      continue;
    }
    try {
      const expItems = loadStructuredRecords(goldenPath, cp.format);
      const actItems = loadStructuredRecords(actualPath, cp.format);
      const diff = compareGoldenStructured(expItems, actItems, {
        keyField: cp.keyField,
        ignoreFields: cp.ignoreFields,
        numericTolerance: cp.numericTolerance,
      });
      const detailLines = [
        ...diff.removed.map((d) => `- ${d.key}: ${d.details}`),
        ...diff.changed.map((d) => `~ ${d.key}: ${d.details}`),
        ...diff.added.map((d) => `+ ${d.key}: ${d.details}`),
      ].slice(0, 6);
      results.push({
        label: cp.label,
        passed: diff.passed,
        expected: `Independent check against golden ${cp.goldenRelativePath}`,
        actual: diff.passed ? diff.summary : `${diff.summary} (${detailLines.join(' | ')})`,
      });
    } catch (err) {
      results.push({
        label: cp.label,
        passed: false,
        expected: 'Valid golden comparison',
        actual: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return results;
}

export function buildFramingAssertionPack(input: {
  name: string;
  memberType?: string;
  openingId?: string;
  section?: string;
  expectedCount?: number;
  cutLengthMm?: number;
  toleranceMm?: number;
  supportIds?: string[];
  checkPersistence?: boolean;
  goldenRelativePath?: string;
  actualCutListFile?: string;
  diagnosticText?: string;
  lengthMm?: number;
  angleDeg?: number;
  pointX?: number;
  pointY?: number;
  pointTolerance?: number;
  unchangedOutside?: boolean;
  absentIds?: string[];
}): AssertionPack | undefined {
  const filter: DomainEntityFilter = {};
  if (input.memberType) filter.memberType = input.memberType;
  if (input.openingId) filter.openingId = input.openingId;
  const domainRules: DomainAssertionRule[] = [];
  if (input.expectedCount !== undefined && Number.isFinite(input.expectedCount)) {
    domainRules.push({
      id: 'count',
      label: `${input.memberType ?? 'Member'} count`,
      kind: 'entity_count',
      filter,
      expectedCount: input.expectedCount,
    });
  }
  if (input.section) {
    domainRules.push({
      id: 'section',
      label: `${input.memberType ?? 'Member'} section`,
      kind: 'field_equals',
      filter,
      field: 'section',
      expected: input.section,
    });
  }
  if (input.cutLengthMm !== undefined && Number.isFinite(input.cutLengthMm)) {
    domainRules.push({
      id: 'length',
      label: `${input.memberType ?? 'Member'} cut length`,
      kind: 'numeric_tolerance',
      filter,
      field: 'cutLengthMm',
      expected: input.cutLengthMm,
      tolerance: input.toleranceMm ?? 1,
      unit: 'mm',
    });
  }
  if (input.supportIds?.length) {
    domainRules.push({
      id: 'supports',
      label: `${input.memberType ?? 'Member'} supports`,
      kind: 'relationship',
      filter,
      relationField: 'connectedTo',
      expectedTargetIds: input.supportIds,
    });
  }
  if (input.checkPersistence) {
    domainRules.push({ id: 'persist', label: 'Save/reopen persistence', kind: 'save_reopen' });
  }
  if (input.unchangedOutside) {
    domainRules.push({
      id: 'unchanged-outside',
      label: 'Unchanged outside this filter',
      kind: 'unchanged_outside',
      filter,
    });
  }
  if (input.diagnosticText) {
    domainRules.push({
      id: 'diagnostic',
      label: 'Expected diagnostic',
      kind: 'expected_diagnostic',
      codeOrSubstring: input.diagnosticText,
    });
  }
  if (input.lengthMm !== undefined && Number.isFinite(input.lengthMm)) {
    domainRules.push({
      id: 'length-mm',
      label: `${input.memberType ?? 'Member'} length`,
      kind: 'numeric_tolerance',
      filter,
      field: 'lengthMm',
      expected: input.lengthMm,
      tolerance: input.toleranceMm ?? 1,
      unit: 'mm',
    });
  }
  if (input.angleDeg !== undefined && Number.isFinite(input.angleDeg)) {
    domainRules.push({
      id: 'angle-deg',
      label: `${input.memberType ?? 'Member'} angle`,
      kind: 'numeric_tolerance',
      filter,
      field: 'angleDeg',
      expected: input.angleDeg,
      tolerance: input.toleranceMm ?? 1,
      unit: 'deg',
    });
  }
  if (
    input.pointX !== undefined &&
    input.pointY !== undefined &&
    Number.isFinite(input.pointX) &&
    Number.isFinite(input.pointY)
  ) {
    domainRules.push({
      id: 'point-distance',
      label: `${input.memberType ?? 'Member'} point`,
      kind: 'point_distance',
      filter,
      expectedX: input.pointX,
      expectedY: input.pointY,
      tolerance: input.pointTolerance ?? input.toleranceMm ?? 1,
      unit: 'mm',
    });
  }
  if (input.absentIds?.length) {
    domainRules.push({
      id: 'ids-absent',
      label: 'Drawing B excludes drawing A ids',
      kind: 'ids_absent',
      ids: input.absentIds,
    });
  }
  const goldenCheckpoints: GoldenCheckpointSpec[] = [];
  if (input.goldenRelativePath && input.actualCutListFile) {
    goldenCheckpoints.push({
      id: 'cut-list',
      label: 'Exported cut list',
      format: input.actualCutListFile.toLowerCase().endsWith('.json') ? 'json' : 'csv',
      goldenRelativePath: input.goldenRelativePath,
      actualOutputFile: input.actualCutListFile,
      keyField: 'id',
      numericTolerance: input.toleranceMm ?? 1,
    });
  }
  if (domainRules.length === 0 && goldenCheckpoints.length === 0) return undefined;
  return { id: 'PACK-framing', name: input.name, domainRules, goldenCheckpoints };
}

export function evaluateAssertionPack(
  pack: AssertionPack,
  context: {
    model?: StructuredModelSnapshot;
    libraryRoot: string;
    workDir: string;
  },
): TestAssertionResult[] {
  const out: TestAssertionResult[] = [];
  if (pack.domainRules?.length) {
    if (context.model) {
      out.push(...evaluateDomainAssertions(context.model, pack.domainRules));
    } else {
      out.push({
        label: `AssertionPack "${pack.name}" domain rules`,
        passed: false,
        expected: 'Structured model snapshot',
        actual: 'No model snapshot produced by driver',
      });
    }
  }
  if (pack.goldenCheckpoints?.length) {
    out.push(...evaluateGoldenCheckpoints(pack.goldenCheckpoints, context.libraryRoot, context.workDir));
  }
  return out;
}
