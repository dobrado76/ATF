export type TestCompletePreview = {
  token: string;
  projectName: string;
  units: string[];
  routines: Record<string, string[]>;
  executionPlan: Array<{ name: string; enabled: boolean; unit: string; routine: string; missing: boolean }>;
  keywords: Array<{
    name: string;
    operations: Array<{ kind: 'run-script' | 'unsupported'; unit: string; routine: string; missing?: boolean }>;
  }>;
  mappedObjectCount: number;
  mappedObjects: Array<{ name: string; path: string; properties: Record<string, string> }>;
  events: Array<{ name: string; handler: string }>;
  testedApps: Array<{ name: string; enabled: boolean; runMode: string; executableName: string; executableDirectory: string }>;
};

export type TestCompleteProjectRecord = Omit<TestCompletePreview, 'token' | 'units'> & {
  id: string;
  sourceKeywords?: TestCompletePreview['keywords'];
  keywordOverrides?: TestCompleteKeywordOverride[];
  testedAppsState?: 'snapshot' | 'live' | 'changed' | 'unavailable';
  testedAppsIssue?: string;
  testedAppsFingerprint?: { size: number; sha256: string } | null;
  source: { path: string; size: number; sha256: string; state: 'current' | 'changed' | 'missing' } | null;
  units: Array<{
    original: string; unitName?: string; imported: string; size: number; sha256: string;
    state: 'current' | 'changed' | 'missing';
    sourcePath: string | null; sourceState: 'current' | 'changed' | 'missing' | 'untracked';
  }>;
};

export type TestCompleteKeywordOverride = { name: string; index: number; unit: string; routine: string };
export type TestCompleteKeywordEdit = {
  projectId: string; name: string; index: number;
  expectedUnit: string; expectedRoutine: string;
  target: { unit: string; routine: string } | null;
};

export type TestCompleteSelection =
  | { kind: 'project' }
  | { kind: 'keyword'; name: string }
  | { kind: 'routine'; unit: string; routine: string };

export type TestCompleteRun = {
  id: string;
  projectId: string;
  selection: TestCompleteSelection;
  status: 'running' | 'blocked' | 'cancelled' | 'error';
  logs: string[];
  artifacts: string[];
};

export type TestCompleteSavedRun = {
  id: string;
  modifiedAt: string;
} & (
  | { projectId: string; status: Exclude<TestCompleteRun['status'], 'running'> }
  | { projectId: null; status: 'incomplete'; issue: string }
);
