import {
  compileTraceToFlow,
  computeTestingAnalytics,
  getTestRun,
  listTestCases,
  listTestFlows,
  listTestRuns,
  listTestSuites,
  listTestTargets,
  listUiObjects,
  proposeLocatorHeal,
  saveTestCase,
  saveTestFlow,
  saveTestSuite,
  saveUiObject,
  searchNxCommandCatalog,
  type ComputerUseTraceStep,
  type LocatorStrategy,
  type TestCase,
  type TestFlow,
  type TestSuite,
  type UiObject,
} from '../testing/index.js';

export const TESTING_READ_TOOLS = [
  'listTestTargets',
  'listTestCases',
  'listTestSuites',
  'listTestRuns',
  'getTestRunDetails',
  'listTestFlows',
  'listUiObjects',
  'getTestingAnalytics',
  'listNxCommands',
] as const;

export const TESTING_WRITE_TOOLS = [
  'prepareTestCase',
  'prepareTestSuite',
  'prepareTestFlow',
  'prepareUiObject',
  'prepareLocatorHeal',
  'prepareFlowFromTrace',
] as const;

export const TESTING_TOOL_NAMES = [
  ...TESTING_READ_TOOLS,
  ...TESTING_WRITE_TOOLS,
] as const;

export const TESTING_TOOL_GUIDANCE = [
  'ATF Testing Suite tools: listTestTargets, listTestCases, listTestSuites, listTestRuns, getTestRunDetails, listTestFlows, listUiObjects, getTestingAnalytics, prepareTestCase, prepareTestSuite, prepareTestFlow, prepareUiObject, prepareLocatorHeal.',
  'Prefer deterministic 0-token test cases (http_api, vitest, playwright, cli) and visual flows before Computer Use.',
  'When a locator drifts, call prepareLocatorHeal so a human can review and accept the healed selector.',
].join(' ');

export function executeTestingTool(input: {
  tool: string;
  libraryRoot: string;
  args?: Record<string, unknown>;
}): { ok: boolean; output?: Record<string, unknown>; error?: string } {
  const args = input.args ?? {};
  const root = input.libraryRoot;

  switch (input.tool) {
    case 'listTestTargets':
      return { ok: true, output: { targets: listTestTargets(root) } };
    case 'listTestCases':
      return { ok: true, output: { cases: listTestCases(root) } };
    case 'listTestSuites':
      return { ok: true, output: { suites: listTestSuites(root) } };
    case 'listTestRuns': {
      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(100, args.limit)) : 20;
      return { ok: true, output: { runs: listTestRuns(root, limit) } };
    }
    case 'getTestRunDetails': {
      const runId = String(args.runId ?? args.id ?? '').trim();
      if (!runId) return { ok: false, error: 'runId is required.' };
      const run = getTestRun(root, runId);
      return run ? { ok: true, output: { run } } : { ok: false, error: `Unknown run ${runId}.` };
    }
    case 'listTestFlows':
      return { ok: true, output: { flows: listTestFlows(root) } };
    case 'listUiObjects':
      return { ok: true, output: { objects: listUiObjects(root) } };
    case 'getTestingAnalytics':
      return { ok: true, output: { analytics: computeTestingAnalytics(listTestRuns(root, 30)) } };
    case 'listNxCommands':
      return {
        ok: true,
        output: { commands: searchNxCommandCatalog(typeof args.query === 'string' ? args.query : undefined) },
      };
    case 'prepareFlowFromTrace': {
      const steps = Array.isArray(args.steps) ? (args.steps as ComputerUseTraceStep[]) : [];
      const compiled = compileTraceToFlow({
        name: typeof args.name === 'string' ? args.name : 'Promoted Trace Flow',
        targetId: typeof args.targetId === 'string' ? args.targetId : undefined,
        steps,
      });
      const saved = saveTestFlow(root, compiled.flow);
      return saved.ok
        ? { ok: true, output: { flow: saved.flow, warnings: compiled.warnings, playwrightCode: compiled.playwrightCode } }
        : { ok: false, error: saved.errors.join(' ') };
    }
    case 'prepareTestCase': {
      const saved = saveTestCase(root, args as unknown as Parameters<typeof saveTestCase>[1]);
      return saved.ok
        ? { ok: true, output: { testCase: saved.testCase as TestCase } }
        : { ok: false, error: saved.errors.join(' ') };
    }
    case 'prepareTestSuite': {
      const saved = saveTestSuite(root, args as unknown as Parameters<typeof saveTestSuite>[1]);
      return saved.ok
        ? { ok: true, output: { suite: saved.suite as TestSuite } }
        : { ok: false, error: saved.errors.join(' ') };
    }
    case 'prepareTestFlow': {
      const saved = saveTestFlow(root, args as unknown as Parameters<typeof saveTestFlow>[1]);
      return saved.ok
        ? { ok: true, output: { flow: saved.flow as TestFlow } }
        : { ok: false, error: saved.errors.join(' ') };
    }
    case 'prepareUiObject': {
      const saved = saveUiObject(root, args as unknown as Parameters<typeof saveUiObject>[1]);
      return saved.ok
        ? { ok: true, output: { object: saved.object as UiObject } }
        : { ok: false, error: saved.errors.join(' ') };
    }
    case 'prepareLocatorHeal': {
      const objectId = String(args.objectId ?? '').trim();
      const proposedStrategy = String(args.proposedStrategy ?? 'role') as LocatorStrategy;
      const proposedValue = String(args.proposedValue ?? '').trim();
      const reason = String(args.reason ?? 'Locator drift detected').trim();
      if (!objectId || !proposedValue) {
        return { ok: false, error: 'objectId and proposedValue are required.' };
      }
      const res = proposeLocatorHeal(root, objectId, { proposedStrategy, proposedValue, reason });
      return res.ok
        ? { ok: true, output: { object: res.object, proposal: res.proposal } }
        : { ok: false, error: res.message };
    }
    default:
      return { ok: false, error: `Unknown testing tool: ${input.tool}` };
  }
}
