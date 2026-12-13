import { describe, expect, it } from 'vitest';
import {
  defaultComputerUsePolicy,
  validateComputerUseAction,
  type ComputerUseSessionSummary,
} from '../workforce/computerUse.js';
import {
  COMPUTER_USE_TOOL_NAMES,
  executeComputerUseTool,
  type ComputerUseToolView,
} from './computerUseTools.js';

describe('Computer Use agent QA tools (mandatory HITL gate)', () => {
  it('never self-approves a requested session and blocks actions until a human approves', async () => {
    const store = new Map<string, ComputerUseSessionSummary>();
    let seq = 1;

    const view: ComputerUseToolView = {
      listSessions: () => [...store.values()],
      getSession: (id) => store.get(id),
      requestSession: async (input) => {
        const id = `CU-TEST-${seq++}`;
        const policy = defaultComputerUsePolicy(input.backend, {
          ...input.policy,
          approvedByHuman: false,
          allowReadOnlyWithoutApproval: false,
        });
        const session: ComputerUseSessionSummary = {
          id,
          backend: input.backend,
          employeeId: input.employeeId,
          employeeName: input.employeeName,
          taskId: input.taskId,
          reason: input.reason,
          initialUrl: input.initialUrl,
          headless: input.headless,
          status: 'pending_approval',
          policy,
          startedAt: new Date().toISOString(),
          stepCount: 0,
          screenshots: [],
          consoleErrors: [],
        };
        store.set(id, session);
        return { ok: true, session };
      },
      performAction: async (sessionId, action) => {
        const session = store.get(sessionId);
        if (!session) return { ok: false, code: 'NOT_FOUND', message: 'Not found', durationMs: 0 };
        const gate = validateComputerUseAction({
          policy: session.policy,
          action,
          stepCount: session.stepCount,
          elapsedMs: 100,
        });
        if (!gate.ok) return { ok: false, code: gate.code, message: gate.reason, durationMs: 0 };
        session.stepCount += 1;
        return { ok: true, durationMs: 5 };
      },
      closeSession: async (sessionId) => {
        const session = store.get(sessionId);
        if (session) session.status = 'completed';
      },
    };

    expect(COMPUTER_USE_TOOL_NAMES).toContain('requestComputerUseSession');
    expect(COMPUTER_USE_TOOL_NAMES).toContain('submitComputerUseAction');

    const req = await executeComputerUseTool({
      tool: 'requestComputerUseSession',
      employeeId: 'emp-qa-1',
      employeeName: 'QA Engineer',
      args: {
        backend: 'browser_playwright',
        initialUrl: 'http://localhost:5173/#/ai',
        reason: 'Verify AI Control Center capability filter chips',
        approvedByHuman: true, // Agent attempt to self-approve must be ignored
      },
      view,
    });

    expect(req.ok).toBe(true);
    const session = req.output?.session as ComputerUseSessionSummary;
    expect(session.status).toBe('pending_approval');
    expect(session.policy.approvedByHuman).toBe(false);

    // Action before human approval must be blocked
    const blocked = await executeComputerUseTool({
      tool: 'submitComputerUseAction',
      args: {
        sessionId: session.id,
        action: { kind: 'screenshot', label: 'initial' },
      },
      view,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.output).toMatchObject({ code: 'HITL_APPROVAL_REQUIRED' });

    // Simulate human clicking Approve in Desktop/Phone live banner
    session.policy = { ...session.policy, approvedByHuman: true };
    session.status = 'running';

    const allowed = await executeComputerUseTool({
      tool: 'submitComputerUseAction',
      args: {
        sessionId: session.id,
        action: { kind: 'screenshot', label: 'after-approval' },
      },
      view,
    });
    expect(allowed.ok).toBe(true);

    const closed = await executeComputerUseTool({
      tool: 'prepareComputerUseClose',
      args: { sessionId: session.id, reason: 'QA complete' },
      view,
    });
    expect(closed.ok).toBe(true);
    expect(store.get(session.id)?.status).toBe('completed');
  });
});
