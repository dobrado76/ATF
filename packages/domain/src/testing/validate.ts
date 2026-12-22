import type {
  HttpJsonAssertion,
  TestAssertionResult,
  TestCase,
  TestCaseKind,
  TestExecutionTier,
  TestSuite,
  TestTarget,
} from './types.js';
import { isValidScriptName } from './scriptName.js';

export type ValidationOutcome = { ok: true } | { ok: false; errors: string[] };

const TARGET_KINDS = new Set(['web', 'electron', 'windows_desktop', 'api', 'cli']);
const CASE_KINDS = new Set(['http_api', 'playwright', 'vitest', 'javascript', 'cli', 'flow', 'nx_adapter', 'computer_use', 'manual']);
const TIERS = new Set(['algorithmic', 'computer_use_local', 'computer_use_frontier']);
const PRIORITIES = new Set(['critical', 'high', 'medium', 'low']);
const STATUSES = new Set(['draft', 'active', 'quarantined', 'deprecated']);

export function defaultTierForKind(kind: TestCaseKind): TestExecutionTier {
  if (kind === 'computer_use') return 'computer_use_local';
  return 'algorithmic';
}

export function makeTestingId(prefix: 'TGT' | 'TC' | 'TS' | 'RUN' | 'FLW' | 'OBJ' | 'ATT'): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${ts}-${rnd}`;
}

export function validateTestTarget(target: Partial<TestTarget>): ValidationOutcome {
  const errors: string[] = [];
  if (!target.name || !target.name.trim()) errors.push('Target name is required.');
  if (!target.kind || !TARGET_KINDS.has(target.kind)) errors.push('Target kind is invalid.');
  if (target.kind === 'web' || target.kind === 'api') {
    if (!target.baseUrl || !target.baseUrl.trim()) {
      errors.push('Web and API targets require a baseUrl.');
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

export function validateTestCase(tc: Partial<TestCase>): ValidationOutcome {
  const errors: string[] = [];
  if (!tc.title || !tc.title.trim()) errors.push('Test case title is required.');
  if (!tc.kind || !CASE_KINDS.has(tc.kind)) errors.push('Test case kind is invalid.');
  if (tc.tier && !TIERS.has(tc.tier)) errors.push('Execution tier is invalid.');
  if (tc.priority && !PRIORITIES.has(tc.priority)) errors.push('Priority is invalid.');
  if (tc.status && !STATUSES.has(tc.status)) errors.push('Status is invalid.');
  if (tc.kind === 'http_api' && !tc.httpRequest?.path?.trim()) {
    errors.push('HTTP API test cases require a request path or URL.');
  }
  if ((tc.kind === 'cli' || tc.kind === 'vitest' || tc.kind === 'playwright') && !tc.command?.trim()) {
    errors.push(`${tc.kind} test cases require a command.`);
  }
  if (tc.kind === 'javascript' && !isValidScriptName(tc.scriptFile)) {
    errors.push('JavaScript test cases require a valid library script file name.');
  }
  if (tc.kind === 'javascript' && tc.scriptTestName !== undefined &&
      (typeof tc.scriptTestName !== 'string' || !tc.scriptTestName.trim() || tc.scriptTestName.length > 200)) {
    errors.push('JavaScript test name must be non-empty text of at most 200 characters.');
  }
  if (tc.kind === 'javascript' && tc.scriptExportName !== undefined &&
      (typeof tc.scriptExportName !== 'string' || !tc.scriptExportName.trim() || tc.scriptExportName.length > 200)) {
    errors.push('JavaScript export name must be non-empty text of at most 200 characters.');
  }
  if (tc.kind === 'javascript' && tc.scriptExportName && tc.scriptTestName) {
    errors.push('Select either a test name or an exported function, not both.');
  }
  if (tc.kind === 'computer_use' && !tc.charter?.goal?.trim()) {
    errors.push('Computer Use test cases require a charter goal.');
  }
  if (tc.kind === 'nx_adapter' && !tc.nxSpec?.drawingFile?.trim()) {
    errors.push('NX adapter cases require a drawingFile (use {{drawing}} with data rows if needed).');
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

export function validateTestSuite(suite: Partial<TestSuite>): ValidationOutcome {
  const errors: string[] = [];
  if (!suite.name || !suite.name.trim()) errors.push('Suite name is required.');
  if (!Array.isArray(suite.caseIds)) errors.push('Suite caseIds must be an array.');
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/** Resolve a dot-separated path (e.g. "data.items.0.id") against a parsed JSON value. */
export function resolveJsonPath(root: unknown, dotPath: string): { found: boolean; value: unknown } {
  const parts = dotPath
    .replace(/^\$\.?/, '')
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean);
  let current: unknown = root;
  for (const part of parts) {
    if (current === null || current === undefined) return { found: false, value: undefined };
    if (Array.isArray(current)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return { found: false, value: undefined };
      }
      current = current[idx];
    } else if (typeof current === 'object') {
      const rec = current as Record<string, unknown>;
      if (!(part in rec)) return { found: false, value: undefined };
      current = rec[part];
    } else {
      return { found: false, value: undefined };
    }
  }
  return { found: true, value: current };
}

export function evaluateJsonAssertions(
  body: unknown,
  assertions: readonly HttpJsonAssertion[],
): TestAssertionResult[] {
  return assertions.map((rule) => {
    const { found, value } = resolveJsonPath(body, rule.path);
    const actualStr = found ? (typeof value === 'string' ? value : JSON.stringify(value)) : '<missing>';
    const expectedStr = rule.expected === undefined ? rule.op : String(rule.expected);

    switch (rule.op) {
      case 'exists':
        return {
          label: `JSON ${rule.path} exists`,
          passed: found,
          expected: 'exists',
          actual: actualStr,
        };
      case 'not_empty': {
        const nonEmpty =
          found &&
          value !== null &&
          value !== undefined &&
          (typeof value === 'string'
            ? value.trim().length > 0
            : Array.isArray(value)
              ? value.length > 0
              : typeof value === 'object'
                ? Object.keys(value as Record<string, unknown>).length > 0
                : true);
        return {
          label: `JSON ${rule.path} is not empty`,
          passed: nonEmpty,
          expected: 'non-empty',
          actual: actualStr,
        };
      }
      case 'equals':
        return {
          label: `JSON ${rule.path} == ${expectedStr}`,
          passed: found && String(value) === String(rule.expected),
          expected: expectedStr,
          actual: actualStr,
        };
      case 'contains':
        return {
          label: `JSON ${rule.path} contains ${expectedStr}`,
          passed: found && actualStr.includes(String(rule.expected ?? '')),
          expected: expectedStr,
          actual: actualStr,
        };
      case 'gt': {
        const n = Number(value);
        const exp = Number(rule.expected);
        return {
          label: `JSON ${rule.path} > ${expectedStr}`,
          passed: found && Number.isFinite(n) && Number.isFinite(exp) && n > exp,
          expected: `> ${expectedStr}`,
          actual: actualStr,
        };
      }
      case 'lt': {
        const n = Number(value);
        const exp = Number(rule.expected);
        return {
          label: `JSON ${rule.path} < ${expectedStr}`,
          passed: found && Number.isFinite(n) && Number.isFinite(exp) && n < exp,
          expected: `< ${expectedStr}`,
          actual: actualStr,
        };
      }
    }
  });
}
