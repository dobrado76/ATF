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
