/**
 * Visual Test Flow domain types.
 * Strictly pure TypeScript — no Electron, React, or UI imports.
 */

export type TestFlowNodeKind =
  | 'start'
  | 'http_request'
  | 'cli_command'
  | 'browser_action'
  | 'assertion'
  | 'branch'
  | 'wait'
  | 'set_variable'
  | 'visual_diff'
  | 'a11y_audit'
  | 'perf_budget'
  | 'windows_uia_action'
  | 'windows_uia_checkpoint'
  | 'subflow'
  | 'nx_command'
  | 'nx_viewport_pick'
  | 'computer_use_charter'
  | 'flowise_bridge';

export type BrowserActionOp =
  | 'navigate'
  | 'click'
  | 'fill'
  | 'press'
  | 'assert_visible'
  | 'assert_text'
  | 'screenshot';

export type TestFlowNodeConfig = {
  // http_request
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url?: string;
  headers?: Record<string, string>;
  body?: string;
  expectedStatus?: number;
  outputVar?: string;

  // cli_command
  command?: string;
  workingDirectory?: string;
  timeoutMs?: number;

  // browser_action
  browserOp?: BrowserActionOp;
  selector?: string;
  value?: string;
  expectedText?: string;

  // assertion / branch
  varPath?: string;
  op?: 'equals' | 'contains' | 'exists' | 'not_empty' | 'gt' | 'lt';
  expected?: string;

  // wait
  waitMs?: number;

  // set_variable
  varName?: string;
  varValue?: string;

  // computer_use_charter
  backend?: 'browser_playwright' | 'native_desktop';
  goal?: string;
  maxSteps?: number;
  targetWindowTitlePattern?: string;

  // flowise_bridge
  endpointUrl?: string;
  apiKey?: string;
  questionTemplate?: string;
  payloadTemplate?: string;

  // visual_diff
  baselineId?: string;
  thresholdPct?: number;

  // a11y_audit
  maxViolations?: number;

  // perf_budget
  maxDurationMs?: number;

  // windows_uia_action
  windowTitlePattern?: string;
  uiaLocator?: string;
  uiaAction?: 'invoke' | 'set_value' | 'select_item' | 'send_keys' | 'wait_control';
  uiaValue?: string;
  objectId?: string;

  // windows_uia_checkpoint
  uiaCheckpointKind?: 'exists' | 'enabled' | 'disabled' | 'name_equals' | 'name_contains' | 'value_equals' | 'selected';
  uiaExpected?: string;

  // subflow
  subflowId?: string;

  // nx_command
  nxMode?: 'scr_batch' | 'http_rpc';
  nxRpcUrl?: string;
  nxDrawingFile?: string;
  nxCommand?: string;
  nxOptionName?: string;
  nxOptionValue?: string;
  nxMemberType?: string;
  nxOpeningId?: string;
  nxEntityId?: string;
  nxSection?: string;
  nxExpectedCountText?: string;
  nxCutLengthMm?: number;
  nxToleranceMm?: number;
  nxSupportIds?: string;
  nxCheckPersistence?: boolean;
  nxGoldenRelativePath?: string;
  nxCutListFile?: string;

  // nx_viewport_pick — expected member comes from drawing properties, not the hit-test
  nxWorldX?: number;
  nxWorldY?: number;
  nxWorldMinX?: number;
  nxWorldMinY?: number;
  nxWorldMaxX?: number;
  nxWorldMaxY?: number;
  nxViewportX?: number;
  nxViewportY?: number;
  nxViewportWidth?: number;
  nxViewportHeight?: number;
  nxPerformClick?: boolean;
  nxRequireReadback?: boolean;
};

export type TestFlowNode = {
  id: string;
  kind: TestFlowNodeKind;
  label: string;
  position: { x: number; y: number };
  config: TestFlowNodeConfig;
};

export type TestFlowEdge = {
  id: string;
  source: string;
  target: string;
  /** For `branch` nodes: 'true' | 'false'. */
  sourceHandle?: string;
  label?: string;
};

export type TestFlow = {
  id: string;
  name: string;
  description?: string;
  targetId?: string;
  variables: Record<string, string>;
  /** Column names for data-driven replay (values interpolated into node configs as {{col}}). */
  dataColumns?: string[];
  dataRows?: Array<Record<string, string>>;
  nodes: TestFlowNode[];
  edges: TestFlowEdge[];
  createdAt: string;
  updatedAt: string;
};

export type TestFlowNodeRunStatus = 'idle' | 'running' | 'passed' | 'failed' | 'blocked' | 'skipped' | 'error';

export type TestFlowNodeResult = {
  nodeId: string;
  nodeLabel: string;
  kind: TestFlowNodeKind;
  status: TestFlowNodeRunStatus;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  summary?: string;
  errorMessage?: string;
  output?: unknown;
  computerUseSessionId?: string;
  matchedControl?: string;
  screenshotRelativePath?: string;
  expected?: string;
  actual?: string;
};

export type TestFlowRunStatus = 'running' | 'passed' | 'failed' | 'stopped' | 'blocked' | 'error';

export type TestFlowRun = {
  id: string;
  flowId: string;
  flowName: string;
  status: TestFlowRunStatus;
  startedAt: string;
  endedAt?: string;
  durationMs: number;
  activeNodeId?: string;
  variables: Record<string, unknown>;
  nodeResults: Record<string, TestFlowNodeResult>;
  executionOrder: string[];
  summary?: string;
  rowResults?: TestFlowRowResult[];
};

export type TestFlowRowResult = {
  index: number;
  label: string;
  status: TestFlowRunStatus;
  summary: string;
  rerunCommand: string;
};
