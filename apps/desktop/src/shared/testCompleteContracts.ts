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
};

export type TestCompleteProjectRecord = Omit<TestCompletePreview, 'token' | 'units'> & {
  id: string;
  source: { path: string; size: number; sha256: string; state: 'current' | 'changed' | 'missing' } | null;
  units: Array<{
    original: string; imported: string; size: number; sha256: string;
    state: 'current' | 'changed' | 'missing';
    sourcePath: string | null; sourceState: 'current' | 'changed' | 'missing' | 'untracked';
  }>;
};
