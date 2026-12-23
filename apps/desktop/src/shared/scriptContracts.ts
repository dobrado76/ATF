export type ScriptAnalysisRequest = {
  fileName: string;
  text: string;
  position: number;
  kind: 'diagnostics' | 'completions' | 'hover' | 'discovery';
};

export type ScriptAnalysis = {
  diagnostics: Array<{ from: number; to: number; severity: 'error' | 'warning'; message: string }>;
  completions: Array<{ label: string; detail: string }>;
  hover: { from: number; to: number; text: string } | null;
  discoveries: Array<{ kind: 'suite' | 'test' | 'export' | 'function'; name: string; line: number; modifier?: string }>;
};
