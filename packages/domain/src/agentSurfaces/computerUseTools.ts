import type {
  ComputerUseAction,
  ComputerUseActionResult,
  ComputerUseBackend,
  ComputerUsePolicy,
  ComputerUseSessionSummary,
} from '../workforce/computerUse.js';

export const COMPUTER_USE_READ_TOOLS = [
  'listComputerUseSessions',
  'getComputerUseSession',
] as const;

export const COMPUTER_USE_WRITE_TOOLS = [
  'requestComputerUseSession',
  'submitComputerUseAction',
  'prepareComputerUseClose',
] as const;

export const COMPUTER_USE_TOOL_NAMES = [
  ...COMPUTER_USE_READ_TOOLS,
  ...COMPUTER_USE_WRITE_TOOLS,
] as const;

export const COMPUTER_USE_TOOL_GUIDANCE = [
  'Computer Use QA tools (HITL-gated): listComputerUseSessions, getComputerUseSession, requestComputerUseSession, submitComputerUseAction, prepareComputerUseClose.',
  'NEVER run UI automation without explicit human approval: call requestComputerUseSession first with backend ("browser_playwright" preferred for web/Electron UI, or "native_desktop" for native Windows apps), initialUrl or targetWindowTitlePattern, reason, and conservative maxSteps.',
  'Sessions always start in pending_approval because Computer Use is long-running and token-intensive. Once requested, tell the human the session ID and ask them to click Approve in the live Computer Use banner (Desktop or Phone). Only call submitComputerUseAction after the session status is "running". Always call prepareComputerUseClose when finished.',
].join(' ');

export type ComputerUseToolView = {
  listSessions: () => ComputerUseSessionSummary[];
  getSession: (sessionId: string) => ComputerUseSessionSummary | undefined;
  requestSession: (input: {
    backend: ComputerUseBackend;
    employeeId?: string;
    employeeName?: string;
    taskId?: string;
    reason?: string;
    initialUrl?: string;
    headless?: boolean;
    policy?: Partial<ComputerUsePolicy>;
  }) => Promise<{ ok: true; session: ComputerUseSessionSummary } | { ok: false; message: string }>;
  performAction: (sessionId: string, action: ComputerUseAction) => Promise<ComputerUseActionResult>;
  closeSession: (sessionId: string, stopReason?: string) => Promise<void>;
};

export async function executeComputerUseTool(input: {
  tool: string;
  args?: Record<string, unknown>;
  employeeId?: string;
  employeeName?: string;
  taskId?: string;
  view: ComputerUseToolView;
}): Promise<{ ok: boolean; output?: Record<string, unknown>; error?: string }> {
  const args = input.args ?? {};
  switch (input.tool) {
    case 'listComputerUseSessions': {
      return { ok: true, output: { sessions: input.view.listSessions() } };
    }
    case 'getComputerUseSession': {
      const sessionId = String(args.sessionId ?? args.id ?? '').trim();
      if (!sessionId) return { ok: false, error: 'sessionId is required.' };
      const session = input.view.getSession(sessionId);
      return session
        ? { ok: true, output: { session } }
        : { ok: false, error: `Unknown Computer Use session ${sessionId}.` };
    }
    case 'requestComputerUseSession': {
      const rawBackend = String(args.backend ?? 'browser_playwright').trim();
      const backend: ComputerUseBackend =
        rawBackend === 'native_desktop' ? 'native_desktop' : 'browser_playwright';
      const maxSteps = typeof args.maxSteps === 'number' && Number.isFinite(args.maxSteps)
        ? Math.max(1, Math.min(100, Math.round(args.maxSteps)))
        : 30;
      const maxDurationMs = typeof args.maxDurationMs === 'number' && Number.isFinite(args.maxDurationMs)
        ? Math.max(15_000, Math.min(600_000, Math.round(args.maxDurationMs)))
        : 180_000;
      const res = await input.view.requestSession({
        backend,
        employeeId: input.employeeId,
        employeeName: input.employeeName,
        taskId: input.taskId,
        reason: typeof args.reason === 'string' ? args.reason.trim().slice(0, 300) : undefined,
        initialUrl: typeof args.initialUrl === 'string' ? args.initialUrl.trim() : undefined,
        headless: typeof args.headless === 'boolean' ? args.headless : true,
        policy: {
          // Agent requests can NEVER self-approve.
          approvedByHuman: false,
          maxSteps,
          maxDurationMs,
          targetWindowTitlePattern:
            typeof args.targetWindowTitlePattern === 'string'
              ? args.targetWindowTitlePattern.trim()
              : undefined,
          allowedUrlPrefixes: Array.isArray(args.allowedUrlPrefixes)
            ? args.allowedUrlPrefixes.map((v) => String(v))
            : undefined,
        },
      });
      if (!res.ok) return { ok: false, error: res.message };
      return {
        ok: true,
        output: {
          session: res.session,
          awaitingHumanApproval: true,
          instruction:
            'Session created in pending_approval state. Ask the human to click Approve in the live Computer Use banner (Desktop or Phone) before calling submitComputerUseAction.',
        },
      };
    }
    case 'submitComputerUseAction': {
      const sessionId = String(args.sessionId ?? args.id ?? '').trim();
      if (!sessionId) return { ok: false, error: 'sessionId is required.' };
      const action = (args.action && typeof args.action === 'object' ? args.action : args) as ComputerUseAction;
      if (!action || typeof action.kind !== 'string') {
        return { ok: false, error: 'action.kind is required.' };
      }
      const res = await input.view.performAction(sessionId, action);
      if (!res.ok) {
        return {
          ok: false,
          error: res.message ?? `Computer Use action failed (${res.code ?? 'ERROR'})`,
          output: res as unknown as Record<string, unknown>,
        };
      }
      return { ok: true, output: res as unknown as Record<string, unknown> };
    }
    case 'prepareComputerUseClose': {
      const sessionId = String(args.sessionId ?? args.id ?? '').trim();
      if (!sessionId) return { ok: false, error: 'sessionId is required.' };
      await input.view.closeSession(
        sessionId,
        typeof args.reason === 'string' ? args.reason : 'Closed by QA agent',
      );
      return { ok: true, output: { closed: true, sessionId } };
    }
    default:
      return { ok: false, error: `Unknown Computer Use tool: ${input.tool}` };
  }
}
