/**
 * Core Testing Suite domain types.
 * Strictly pure TypeScript — no Electron, React, or UI imports.
 */

export type TestTargetKind = 'web' | 'electron' | 'windows_desktop' | 'api' | 'cli';

export type TestTarget = {
  id: string;
  name: string;
  kind: TestTargetKind;
  description?: string;
  /** Base URL for web / API targets (loopback preferred for browser QA). */
  baseUrl?: string;
  /** Path to executable for Windows desktop / Electron targets. */
  executablePath?: string;
  /** Working directory for CLI / desktop targets. */
  workingDirectory?: string;
  /** Launch arguments for desktop / Electron targets. */
  launchArgs?: string[];
  /** Window title substring/regex for native_desktop window-bounds lock. */
  windowTitlePattern?: string;
  /** Optional HTTP health check URL. */
  healthCheckUrl?: string;
  /** Non-secret environment variables for test execution. */
  env?: Record<string, string>;
  /** Profile name printed on the run report. ATF does not probe a licence dongle. */
  profileName?: string;
  /** Drawing template name printed on the run report. */
  templateName?: string;
  /** Second executable for a two-build comparison of the same case. */
  alternateExecutablePath?: string;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
};

export type TestCaseKind =
  | 'http_api'
  | 'playwright'
  | 'vitest'
  | 'javascript'
  | 'cli'
  | 'flow'
  | 'nx_adapter'
  | 'computer_use'
  | 'manual';

export type FailureCategory =
  | 'product_failure'
  | 'infra_failure'
  | 'fixture_error'
  | 'licence_unavailable'
  | 'timeout'
  | 'modal_blocked'
  | 'aborted';

export type RequirementLink = {
  key: string;
  url?: string;
  system?: 'jira' | 'github' | 'linear' | 'other';
};

export type QuarantineMeta = {
  owner?: string;
  reason?: string;
  expiresAt?: string;
  quarantinedAt: string;
};

export type FixtureSpec = {
  /** Relative paths under <library>/testing/fixtures/ copied into a disposable per-attempt workspace. */
  seedFiles: string[];
  /** Optional relative output files expected to be written inside the disposable workspace. */
  captureOutputs?: string[];
  /** Quarantine workspace on timeout or dirty mutation (defaults true). */
  quarantineOnTimeout?: boolean;
};

export type DomainEntityFilter = {
  level?: string;
  memberType?: string;
  section?: string;
  parentWall?: string;
  openingId?: string;
  connectedTo?: string;
  props?: Record<string, string | number | boolean>;
};

export type DomainAssertionRule =
  | {
      id: string;
      label: string;
      kind: 'entity_count';
      filter: DomainEntityFilter;
      expectedCount: number;
      minCount?: number;
      maxCount?: number;
    }
  | {
      id: string;
      label: string;
      kind: 'numeric_tolerance';
      filter: DomainEntityFilter;
      field: string;
      expected: number;
      tolerance: number;
      unit: string;
    }
  | {
      id: string;
      label: string;
      kind: 'unique_field';
      filter?: DomainEntityFilter;
      field: string;
    }
  | {
      id: string;
      label: string;
      kind: 'relationship';
      filter: DomainEntityFilter;
      relationField: string;
      expectedTargetIds: string[];
    }
  | {
      id: string;
      label: string;
      kind: 'field_equals';
      filter: DomainEntityFilter;
      field: string;
      expected: string;
    }
  | {
      id: string;
      label: string;
      kind: 'save_reopen';
    }
  | {
      id: string;
      label: string;
      kind: 'expected_diagnostic';
      codeOrSubstring: string;
    }
  | {
      id: string;
      label: string;
      kind: 'unchanged_outside';
      /** Members that match this filter may change. Everyone else must match the reopened snapshot. */
      filter: DomainEntityFilter;
    }
  | {
      id: string;
      label: string;
      kind: 'point_distance';
      filter: DomainEntityFilter;
      expectedX: number;
      expectedY: number;
      tolerance: number;
      unit: string;
    }
  | {
      id: string;
      label: string;
      kind: 'ids_absent';
      /** Entity ids from another drawing that must not appear in this dump. */
      ids: string[];
    };

export type GoldenCheckpointSpec = {
  id: string;
  label: string;
  format: 'json' | 'csv';
  /** Relative path to golden file under <library>/testing/fixtures/ or inline expected JSON/CSV. */
  goldenRelativePath?: string;
  /** Relative path to actual output file inside the disposable workspace. */
  actualOutputFile: string;
  /** Key field used to match rows/objects for added/removed/changed diffs (e.g. "memberId" or "id"). */
  keyField?: string;
  /** Field names to ignore during comparison (e.g. timestamps, GUIDs, machine paths). */
  ignoreFields?: string[];
  /** Numeric tolerance applied to numeric fields during golden comparison. */
  numericTolerance?: number;
};

export type AssertionPack = {
  id: string;
  name: string;
  domainRules?: DomainAssertionRule[];
  goldenCheckpoints?: GoldenCheckpointSpec[];
};

export type NxAdapterMode = 'scr_batch' | 'http_rpc';

export type NxTestAction = {
  op:
    | 'open_drawing'
    | 'set_option'
    | 'run_command'
    | 'query_entities'
    | 'save_reopen'
    | 'export_schedule'
    | 'close_drawing'
    | 'set_view'
    | 'set_snap'
    | 'undo'
    | 'redo'
    | 'import_file';
  command?: string;
  args?: Record<string, string | number | boolean>;
  optionName?: string;
  optionValue?: string | number | boolean;
  drawingFile?: string;
  outputFile?: string;
  filter?: DomainEntityFilter;
};

export type NxAdapterSpec = {
  mode: NxAdapterMode;
  /** For Mode A (http_rpc): loopback JSON-RPC endpoint, e.g. http://127.0.0.1:47890/rpc */
  rpcUrl?: string;
  /** For Mode B (scr_batch): executable path override (falls back to target.executablePath). */
  executablePath?: string;
  /** Primary drawing fixture filename inside the disposable workspace, e.g. TwoStorey_OffsetGrid.dwg */
  drawingFile: string;
  /** Ordered CAD steps executed in the session or compiled into a .scr script. */
  actions: NxTestAction[];
  /** Original bounded NX macro, retained for review and validation before execution. */
  importedScript?: string;
  /** Workspace-relative CSV/JSON BOM output explicitly compared by a golden checkpoint. */
  bomOutputFile?: string;
  /** Expected JSON model dump filename inside the disposable workspace. */
  modelDumpFile?: string;
  /** Timeout budget for the CAD operation before quarantining the session. */
  timeoutMs?: number;
};

export type BuildMetadata = {
  commitSha?: string;
  productVersion?: string;
  hostVersion?: string;
  fixtureRevision?: string;
  /** Commits contained in this build, including a merge this commit descends from. */
  ancestorCommits?: string[];
  runnerConfig?: string;
  profileName?: string;
  templateName?: string;
};

export type TestExecutionTier =
  | 'algorithmic'
  | 'computer_use_local'
  | 'computer_use_frontier';

export type TestCasePriority = 'critical' | 'high' | 'medium' | 'low';

export type TestCaseStatus = 'draft' | 'active' | 'quarantined' | 'deprecated';

export type HttpJsonAssertionOp = 'equals' | 'contains' | 'exists' | 'not_empty' | 'gt' | 'lt';

export type HttpJsonAssertion = {
  /** Dot-separated path into JSON body, e.g. "data.items.0.id" or "ok". */
  path: string;
  op: HttpJsonAssertionOp;
  expected?: string | number | boolean;
};

export type HttpTestRequest = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
  /** Relative path appended to target.baseUrl, or absolute URL. */
  path: string;
  headers?: Record<string, string>;
  body?: string;
  expectedStatus?: number;
  maxLatencyMs?: number;
  bodyContains?: string;
  jsonAssertions?: HttpJsonAssertion[];
};

export type ComputerUseCharter = {
  backend: 'browser_playwright' | 'native_desktop';
  goal: string;
  initialUrl?: string;
  targetWindowTitlePattern?: string;
  maxSteps: number;
  maxDurationMs: number;
};

export type ManualTestStep = {
  action: string;
  expected: string;
};

export type TestCase = {
  id: string;
  title: string;
  /** Hierarchical folder/section, e.g. "Auth / Login". */
  folder: string;
  description?: string;
  kind: TestCaseKind;
  tier: TestExecutionTier;
  priority: TestCasePriority;
  status: TestCaseStatus;
  targetId?: string;
  flowId?: string;
  /** Command executed for cli / vitest / playwright cases. */
  command?: string;
  /** File name in the open library's testing/scripts directory. */
  scriptFile?: string;
  /** Optional exact node:test name filter. */
  scriptTestName?: string;
  /** Optional exported zero-argument function instead of node:test discovery. */
  scriptExportName?: string;
  workingDirectory?: string;
  timeoutMs?: number;
  httpRequest?: HttpTestRequest;
  charter?: ComputerUseCharter;
  manualSteps?: ManualTestStep[];
  nxSpec?: NxAdapterSpec;
  fixtureSpec?: FixtureSpec;
  assertionPack?: AssertionPack;
  /** Data-driven rows; each row is interpolated into nxSpec / command / flow variables as {{column}}. */
  dataColumns?: string[];
  dataRows?: Array<Record<string, string>>;
  requirementLinks?: RequirementLink[];
  /** Tester risk label. Folder stays the subsystem. */
  risk?: 'low' | 'medium' | 'high' | 'critical';
  quarantineMeta?: QuarantineMeta;
  requirements?: string[];
  tags?: string[];
  wikiRefs?: string[];
  createdAt: string;
  updatedAt: string;
};

export type TestSuiteJob = {
  id: string;
  name: string;
  variables: Record<string, string>;
};

export type TestSuite = {
  id: string;
  name: string;
  description?: string;
  targetId?: string;
  caseIds: string[];
  flowIds?: string[];
  /** Jobs run against every case in the suite (cases x jobs). Each job's variables fill {{name}} placeholders. */
  jobs?: TestSuiteJob[];
  tags?: string[];
  /** smoke is a short check, sweep is what CI runs on a schedule, release writes a note under testing/releases. */
  purpose?: 'smoke' | 'sweep' | 'release';
  stopOnFailure?: boolean;
  timeoutMs?: number;
  createdAt: string;
  updatedAt: string;
};

export type TestRunApproval = {
  at: string;
  by: string;
  kind: 'golden' | 'plot';
  goldenRelativePath?: string;
  artifactRelativePath?: string;
  baselineId?: string;
};

export type TestAssertionResult = {
  label: string;
  passed: boolean;
  expected?: string;
  actual?: string;
};

export type TestArtifactRef = {
  kind: 'screenshot' | 'trace' | 'diff' | 'log' | 'drawing' | 'export' | 'manifest';
  label: string;
  relativePath: string;
};

export type TestCaseResultStatus = 'passed' | 'failed' | 'skipped' | 'blocked' | 'error';

export type TestCaseResult = {
  caseId: string;
  caseTitle: string;
  kind: TestCaseKind;
  tier: TestExecutionTier;
  status: TestCaseResultStatus;
  failureCategory?: FailureCategory;
  attemptId?: string;
  rerunCommand?: string;
  /** Case updatedAt at the time this result was produced. */
  caseRevision?: string;
  /** Fixture file names used for this result. */
  fixtureName?: string;
  /** Data-row label when this result came from one row of a case. */
  dataRow?: string;
  /** Suite job this result ran against, when the suite defines jobs. */
  jobName?: string;
  quarantinedWorkspacePath?: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  summary?: string;
  stdout?: string;
  stderr?: string;
  errorMessage?: string;
  assertions: TestAssertionResult[];
  artifacts: TestArtifactRef[];
  computerUseSessionId?: string;
  /** Structured NX model from the driver, when a dump was produced. */
  modelSnapshot?: {
    entities: Array<{ id: string; [key: string]: unknown }>;
    reopenedEntities?: Array<{ id: string; [key: string]: unknown }>;
    diagnostics?: Array<{ code?: string; severity?: string; message: string }>;
    metadata?: Record<string, unknown>;
  };
};

export type TestRunStatus = 'queued' | 'running' | 'passed' | 'failed' | 'stopped' | 'error';

export type TestRunCounts = {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  blocked: number;
  error: number;
};

export type TestRunTierBreakdown = {
  algorithmic: number;
  computerUseLocal: number;
  computerUseFrontier: number;
};

export type RunDiffSummary = {
  comparedRunId: string;
  newlyFailing: string[];
  newlyPassing: string[];
  stillFailing: string[];
};

export type TestRun = {
  id: string;
  suiteId?: string;
  suiteName: string;
  targetId?: string;
  status: TestRunStatus;
  buildMetadata?: BuildMetadata;
  rerunCommand?: string;
  diffFromLastPass?: RunDiffSummary;
  startedAt: string;
  endedAt?: string;
  durationMs: number;
  counts: TestRunCounts;
  tierBreakdown: TestRunTierBreakdown;
  estimatedTokens: number;
  results: TestCaseResult[];
  approvals?: TestRunApproval[];
};

export type CaseFlakeSummary = {
  caseId: string;
  caseTitle: string;
  runsConsidered: number;
  passCount: number;
  failCount: number;
  oscillations: number;
  /** 0..1 score where >0 indicates pass/fail flipping across consecutive runs. */
  flakeScore: number;
};

export type TestAnalyticsSummary = {
  totalRuns: number;
  recentPassRate: number;
  tierShare: {
    algorithmicPct: number;
    computerUseLocalPct: number;
    computerUseFrontierPct: number;
  };
  flakyCases: CaseFlakeSummary[];
};
