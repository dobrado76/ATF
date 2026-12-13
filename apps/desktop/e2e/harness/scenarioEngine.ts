/** Pure scenario selector and assertion checks. No Electron. */

export type AssertCheck = {
  path: string;
  equals?: unknown;
  notEquals?: unknown;
  exists?: boolean;
  absent?: boolean;
  includes?: string;
  count?: number;
};

export type ScenarioExpect = { ok: boolean; messageIncludes?: string };

export type ScenarioStep =
  | { do: Record<string, unknown>; expect?: ScenarioExpect; capture?: Record<string, string> }
  | { assert: AssertCheck[] }
  | { restart: true };

export type Scenario = {
  id: string;
  title: string;
  tags?: string[];
  steps: ScenarioStep[];
};

export type StepFailure = { step: number; selector: string; message: string };

export function substitute(value: unknown, vars: Readonly<Record<string, string>>): unknown {
  if (typeof value === 'string') {
    return value.replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (token, name: string) => (name in vars ? vars[name]! : token));
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, vars));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = substitute(item, vars);
    return out;
  }
  return value;
}

/** Split a selector on dots that are outside brackets. */
export function selectorParts(path: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (const char of path) {
    if (char === '[') depth += 1;
    if (char === ']') depth = Math.max(0, depth - 1);
    if (char === '.' && depth === 0) {
      if (current) parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  if (current) parts.push(current);
  return parts;
}

export function selectPath(root: unknown, path: string, vars: Readonly<Record<string, string>> = {}): unknown {
  const resolved = String(substitute(path, vars));
  let current: unknown = root;
  for (const part of selectorParts(resolved)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[(.+)\])?$/.exec(part);
    if (!match) return undefined;
    if (current == null || typeof current !== 'object') return undefined;
    const value = (current as Record<string, unknown>)[match[1]!];
    const filter = match[2];
    if (filter == null) {
      current = value;
      continue;
    }
    if (!Array.isArray(value)) return undefined;
    if (/^-?\d+$/.test(filter)) {
      const index = Number(filter);
      current = index < 0 ? value[value.length + index] : value[index];
      continue;
    }
    const eq = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(filter);
    if (!eq) return undefined;
    current = value.find((item) => {
      if (!item || typeof item !== 'object') return false;
      return String((item as Record<string, unknown>)[eq[1]!] ?? '') === eq[2];
    });
  }
  return current;
}

export function prefixTitle(scenarioId: string, title: string): string {
  const prefix = `${scenarioId}: `;
  return title.startsWith(prefix) ? title : `${prefix}${title}`;
}

export function prepareCommand(scenarioId: string, command: Record<string, unknown>, vars: Readonly<Record<string, string>>): Record<string, unknown> {
  const substituted = substitute(command, vars) as Record<string, unknown>;
  if (typeof substituted.title === 'string') substituted.title = prefixTitle(scenarioId, substituted.title);
  return substituted;
}

export function checkAssert(root: unknown, check: AssertCheck, vars: Readonly<Record<string, string>>): string | undefined {
  const value = selectPath(root, check.path, vars);
  const shown = value === undefined ? 'absent' : JSON.stringify(value);
  if ('equals' in check && check.equals !== undefined) {
    const expected = substitute(check.equals, vars);
    if (value !== expected && JSON.stringify(value) !== JSON.stringify(expected)) {
      return `${check.path} expected ${JSON.stringify(expected)} but was ${shown}`;
    }
  }
  if ('notEquals' in check && check.notEquals !== undefined) {
    const unexpected = substitute(check.notEquals, vars);
    if (value === unexpected || JSON.stringify(value) === JSON.stringify(unexpected)) {
      return `${check.path} was ${shown}, which it must not be`;
    }
  }
  if (check.exists === true && (value === undefined || value === null)) return `${check.path} was absent`;
  if (check.absent === true && value !== undefined && value !== null) return `${check.path} was present (${shown})`;
  if (typeof check.includes === 'string') {
    const needle = String(substitute(check.includes, vars));
    if (typeof value !== 'string' || !value.includes(needle)) return `${check.path} did not include ${JSON.stringify(needle)} (was ${shown})`;
  }
  if (typeof check.count === 'number') {
    const count = Array.isArray(value) ? value.length : value == null ? 0 : 1;
    if (count !== check.count) return `${check.path} count expected ${check.count} but was ${count}`;
  }
  return undefined;
}

export function failureMessage(scenarioId: string, step: number, detail: string): string {
  return `Scenario ${scenarioId} failed at step ${step}: ${detail}`;
}
