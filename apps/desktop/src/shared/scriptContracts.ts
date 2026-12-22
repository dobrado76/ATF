export type ScriptAnalysisRequest = {
  fileName: string;
  text: string;
  position: number;
  kind: 'diagnostics' | 'completions' | 'hover';
};

export type ScriptAnalysis = {
  diagnostics: Array<{ from: number; to: number; severity: 'error' | 'warning'; message: string }>;
  completions: Array<{ label: string; detail: string }>;
  hover: { from: number; to: number; text: string } | null;
};
