/**
 * Computer Use — Pure domain policy, action schema, and safety rails for
 * both isolated Browser/Electron QA (Playwright) and Native Windows Desktop automation.
 *
 * Strictly pure TypeScript (no Node, Electron, or React imports).
 */

export type ComputerUseBackend = 'browser_playwright' | 'native_desktop';

export type ComputerUseWindowBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
};

export type ComputerUsePolicy = {
  backend: ComputerUseBackend;
  /** Required to be true before ANY Computer Use session may run (both browser_playwright and native_desktop). */
  approvedByHuman: boolean;
  /** Maximum actions per session before auto-stopping. */
  maxSteps: number;
  /** Maximum session wall-clock duration in milliseconds. */
  maxDurationMs: number;
  /** For `browser_playwright`: allowed URL prefixes (defaults to loopback dev servers). */
  allowedUrlPrefixes?: string[];
  /** For `native_desktop`: case-insensitive substring/regex the target window title must match. */
  targetWindowTitlePattern?: string;
  /** For `native_desktop`: refuse clicks/scrolls outside the locked target window rectangle. */
  requireWindowBoundsLock: boolean;
  /**
   * Allow read-only observation (`screenshot`, `snapshot_dom`, `wait`) without HITL approval.
   * Defaults to `false` so Computer Use never launches or consumes tokens without explicit human approval.
   */
  allowReadOnlyWithoutApproval?: boolean;
};

export type ComputerUseAction =
  | { kind: 'navigate'; url: string }
  | { kind: 'click'; selector?: string; x?: number; y?: number; button?: 'left' | 'right' | 'middle'; doubleClick?: boolean }
  | { kind: 'type'; text: string; selector?: string; clearFirst?: boolean }
  | { kind: 'press_key'; key: string }
  | { kind: 'scroll'; deltaX?: number; deltaY: number; x?: number; y?: number }
  | { kind: 'screenshot'; label?: string }
  | { kind: 'snapshot_dom' }
  | { kind: 'wait'; ms: number };

export type ComputerUseActionResult = {
  ok: boolean;
  code?: string;
  message?: string;
  screenshotRelativePath?: string;
  domSnapshot?: string;
  consoleErrors?: string[];
  url?: string;
  windowBounds?: ComputerUseWindowBounds;
  durationMs: number;
};

export type ComputerUseSessionStatus =
  | 'pending_approval'
  | 'running'
  | 'completed'
  | 'rejected'
  | 'stopped_emergency'
  | 'failed';

export type ComputerUseSessionSummary = {
  id: string;
  backend: ComputerUseBackend;
  employeeId?: string;
  employeeName?: string;
  taskId?: string;
  reason?: string;
  initialUrl?: string;
  headless?: boolean;
  status: ComputerUseSessionStatus;
  policy: ComputerUsePolicy;
  startedAt: string;
  approvedAt?: string;
  endedAt?: string;
  stepCount: number;
  lastAction?: ComputerUseAction['kind'];
  screenshots: string[];
  consoleErrors: string[];
  stopReason?: string;
};

export type ComputerUseValidationFailureCode =
  | 'SESSION_STOPPED'
  | 'MAX_STEPS_EXCEEDED'
  | 'MAX_DURATION_EXCEEDED'
  | 'HITL_APPROVAL_REQUIRED'
  | 'FORBIDDEN_HOTKEY'
  | 'TARGET_WINDOW_MISMATCH'
  | 'OUTSIDE_WINDOW_BOUNDS'
  | 'URL_NOT_ALLOWED'
  | 'INVALID_ACTION';

export type ComputerUseValidationResult =
  | { ok: true }
  | { ok: false; code: ComputerUseValidationFailureCode; reason: string };

export const DEFAULT_BROWSER_URL_PREFIXES = [
  'http://localhost:',
  'http://127.0.0.1:',
  'http://localhost/',
  'http://127.0.0.1/',
] as const;

const FORBIDDEN_HOTKEY_PATTERNS: readonly RegExp[] = [
  /^(?:win|cmd|super|meta)\+l$/i,
  /^(?:win|cmd|super|meta)\+r$/i,
  /^ctrl\+alt\+del(?:ete)?$/i,
  /^ctrl\+shift\+esc(?:ape)?$/i,
  /^alt\+f4$/i,
];

export function defaultComputerUsePolicy(
  backend: ComputerUseBackend,
  overrides: Partial<ComputerUsePolicy> = {},
): ComputerUsePolicy {
  return {
    backend,
    approvedByHuman: overrides.approvedByHuman ?? false,
    maxSteps: overrides.maxSteps ?? 50,
    maxDurationMs: overrides.maxDurationMs ?? 180_000,
    allowedUrlPrefixes:
      overrides.allowedUrlPrefixes
      ?? (backend === 'browser_playwright' ? [...DEFAULT_BROWSER_URL_PREFIXES] : undefined),
    targetWindowTitlePattern: overrides.targetWindowTitlePattern,
    requireWindowBoundsLock: overrides.requireWindowBoundsLock ?? (backend === 'native_desktop'),
    allowReadOnlyWithoutApproval: overrides.allowReadOnlyWithoutApproval ?? false,
  };
}

export function isReadOnlyComputerUseAction(action: ComputerUseAction): boolean {
  return action.kind === 'screenshot' || action.kind === 'snapshot_dom' || action.kind === 'wait';
}

function normalizeHotkey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/control/g, 'ctrl')
    .replace(/windows/g, 'win');
}

export function isForbiddenHotkey(key: string): boolean {
  const norm = normalizeHotkey(key);
  return FORBIDDEN_HOTKEY_PATTERNS.some((re) => re.test(norm));
}

export function isUrlAllowedByPolicy(url: string, allowedPrefixes: readonly string[]): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(?:file|javascript|data|vbscript):/i.test(trimmed)) return false;
  if (allowedPrefixes.length === 0) return false;
  return allowedPrefixes.some((prefix) => trimmed.startsWith(prefix));
}

/**
 * Deterministic safety gate evaluated before EVERY Computer Use action.
 */
export function validateComputerUseAction(input: {
  policy: ComputerUsePolicy;
  action: ComputerUseAction;
  stepCount: number;
  elapsedMs: number;
  emergencyStopped?: boolean;
  activeWindowBounds?: ComputerUseWindowBounds;
}): ComputerUseValidationResult {
  const { policy, action, stepCount, elapsedMs, emergencyStopped, activeWindowBounds } = input;

  if (emergencyStopped) {
    return {
      ok: false,
      code: 'SESSION_STOPPED',
      reason: 'Computer Use session was halted by emergency stop.',
    };
  }

  if (stepCount >= policy.maxSteps) {
    return {
      ok: false,
      code: 'MAX_STEPS_EXCEEDED',
      reason: `Step limit reached (${policy.maxSteps} actions).`,
    };
  }

  if (elapsedMs > policy.maxDurationMs) {
    return {
      ok: false,
      code: 'MAX_DURATION_EXCEEDED',
      reason: `Session duration limit exceeded (${Math.round(policy.maxDurationMs / 1000)}s).`,
    };
  }

  const readOnly = isReadOnlyComputerUseAction(action);

  if (!policy.approvedByHuman) {
    if (!readOnly || policy.allowReadOnlyWithoutApproval !== true) {
      return {
        ok: false,
        code: 'HITL_APPROVAL_REQUIRED',
        reason:
          policy.backend === 'native_desktop'
            ? 'Native Windows desktop automation requires explicit human approval before running.'
            : 'Browser Computer Use QA session requires explicit human approval before running (long-running & higher token usage).',
      };
    }
  }

  if (action.kind === 'wait') {
    if (!Number.isFinite(action.ms) || action.ms < 0 || action.ms > 10_000) {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        reason: 'Wait duration must be between 0 and 10000 ms.',
      };
    }
    return { ok: true };
  }

  if (action.kind === 'press_key') {
    if (!action.key.trim()) {
      return { ok: false, code: 'INVALID_ACTION', reason: 'Key cannot be empty.' };
    }
    if (isForbiddenHotkey(action.key)) {
      return {
        ok: false,
        code: 'FORBIDDEN_HOTKEY',
        reason: `Hotkey "${action.key}" is blocked by Computer Use safety policy.`,
      };
    }
  }

  if (action.kind === 'navigate') {
    if (policy.backend !== 'browser_playwright') {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        reason: 'navigate is only supported on browser_playwright sessions.',
      };
    }
    const allowed = policy.allowedUrlPrefixes ?? [...DEFAULT_BROWSER_URL_PREFIXES];
    if (!isUrlAllowedByPolicy(action.url, allowed)) {
      return {
        ok: false,
        code: 'URL_NOT_ALLOWED',
        reason: `URL "${action.url}" is outside the allowed prefixes (${allowed.join(', ')}).`,
      };
    }
  }

  if (policy.backend === 'native_desktop' && !readOnly) {
    if (policy.targetWindowTitlePattern) {
      const actualTitle = activeWindowBounds?.title ?? '';
      if (!actualTitle.toLowerCase().includes(policy.targetWindowTitlePattern.toLowerCase())) {
        return {
          ok: false,
          code: 'TARGET_WINDOW_MISMATCH',
          reason: `Active window "${actualTitle || '(unknown)'}" does not match locked target "${policy.targetWindowTitlePattern}".`,
        };
      }
    }

    if (policy.requireWindowBoundsLock && (action.kind === 'click' || action.kind === 'scroll')) {
      if (action.x !== undefined && action.y !== undefined) {
        if (!activeWindowBounds) {
          return {
            ok: false,
            code: 'OUTSIDE_WINDOW_BOUNDS',
            reason: 'Window bounds lock is enabled, but no target window rectangle is available.',
          };
        }
        const inX = action.x >= activeWindowBounds.x && action.x <= activeWindowBounds.x + activeWindowBounds.width;
        const inY = action.y >= activeWindowBounds.y && action.y <= activeWindowBounds.y + activeWindowBounds.height;
        if (!inX || !inY) {
          return {
            ok: false,
            code: 'OUTSIDE_WINDOW_BOUNDS',
            reason: `Coordinate (${action.x}, ${action.y}) is outside the locked target window bounds.`,
          };
        }
      }
    }
  }

  return { ok: true };
}
