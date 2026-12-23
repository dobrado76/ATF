export type TestCompletePreview = {
  token: string;
  projectName: string;
  units: string[];
  keywords: Array<{
    name: string;
    operations: Array<{ kind: 'run-script' | 'unsupported'; unit: string; routine: string }>;
  }>;
  mappedObjectCount: number;
};

export type TestCompleteInventory = {
  id: string;
  projectName: string;
  units: Array<{ original: string; imported: string }>;
  keywords: Array<{
    name: string;
    operations: Array<{
      kind: 'run-script' | 'unsupported';
      unit: string;
      routine: string;
      enabled: boolean;
      parameters: Array<{ name: string; value: string }>;
      sourceFile: string;
      line: number;
      diagnostic: string;
    }>;
  }>;
  mappedObjects: Array<{ name: string; path: string; properties: Record<string, string> }>;
  executionPlan: Array<{
    name: string; enabled: boolean; unit: string; routine: string; sourceFile: string; line: number;
    routineSourceFile: string; routineLine: number;
  }>;
  testedApps: Array<{ name: string; enabled: boolean; fileName: string; filePath: string; parameters: string; workFolder: string }>;
  events: Array<{ name: string; handler: string }>;
  results: Array<{ id: string; status: string; updatedAt: string; mock: boolean; logs: string[] }>;
};
