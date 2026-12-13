export type FindingSeverity = 'information' | 'warning' | 'error' | 'critical';

export interface ValidationFinding {
  severity: FindingSeverity;
  code: string;
  message: string;
  path?: string;
  entityId?: string;
}

export interface ValidationResult {
  ok: boolean;
  findings: ValidationFinding[];
}
