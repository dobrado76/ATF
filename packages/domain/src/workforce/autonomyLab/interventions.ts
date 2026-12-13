import type { HumanIntervention, InterventionAutonomyImpact, InterventionKind } from './types.js';

export function recordIntervention(input: {
  id: string;
  kind: InterventionKind;
  at: string;
  summary: string;
  why: string;
  relatedEntityIds?: string[];
}): HumanIntervention {
  return {
    id: input.id,
    kind: input.kind,
    impact: classifyImpact(input.kind),
    at: input.at,
    summary: input.summary,
    why: input.why,
    relatedEntityIds: input.relatedEntityIds ?? [],
  };
}

export function classifyImpact(kind: InterventionKind): InterventionAutonomyImpact {
  if (kind === 'approval_required_by_policy' || kind === 'strategic_decision') {
    return 'governance';
  }
  if (kind === 'clarification' || kind === 'missing_capability') {
    return 'necessary_authority';
  }
  if (kind === 'manual_orchestration' || kind === 'quality_correction') {
    return 'unnecessary_dependence';
  }
  return 'necessary_authority';
}

/** Governance approvals do not count as autonomy failures. */
export function countAutonomyFailures(interventions: HumanIntervention[]): {
  total: number;
  governance: number;
  unnecessaryDependence: number;
  necessaryAuthority: number;
} {
  return {
    total: interventions.length,
    governance: interventions.filter((i) => i.impact === 'governance').length,
    unnecessaryDependence: interventions.filter((i) => i.impact === 'unnecessary_dependence').length,
    necessaryAuthority: interventions.filter((i) => i.impact === 'necessary_authority').length,
  };
}
