import type { DiagnosisCategory, ImprovementDiagnosis, ImprovementEvidence, ImprovementObservation, ImprovementProposalKind, ImprovementRisk } from './types.js';

const RULES: Array<{
  category: DiagnosisCategory;
  needles: RegExp[];
  promptOk: boolean;
  skillOk: boolean;
  kind: ImprovementProposalKind;
  risk: ImprovementRisk;
}> = [
  { category: 'persistence', needles: [/persist|disk|atomic write|revision|schema validation|file changed on disk/i], promptOk: false, skillOk: false, kind: 'mcc_code_change', risk: 'high' },
  { category: 'ipc', needles: [/ipc|preload|invoke|main process|renderer bridge/i], promptOk: false, skillOk: false, kind: 'mcc_code_change', risk: 'high' },
  { category: 'ui', needles: [/selector|timeout|not found|button|dialog|modal|click/i], promptOk: false, skillOk: false, kind: 'test_coverage', risk: 'medium' },
  { category: 'assignment_routing', needles: [/delegat|routing|reports.?to|wrong assignee|reparent|supervisor/i], promptOk: false, skillOk: false, kind: 'workflow_change', risk: 'high' },
  { category: 'tool_permissions', needles: [/permission|allowlist|denied|unauthorized|standing authority/i], promptOk: false, skillOk: false, kind: 'runtime_configuration', risk: 'high' },
  { category: 'skill_incompatibility', needles: [/incompatib|runtime capability|provider cannot|skill exposure/i], promptOk: false, skillOk: false, kind: 'skill_selection', risk: 'medium' },
  { category: 'missing_skill', needles: [/missing skill|no skill|skill not assigned|skill absent/i], promptOk: false, skillOk: true, kind: 'skill_assignment', risk: 'medium' },
  { category: 'model_provider', needles: [/provider|latency|rate limit|token|model error|openai|lm studio/i], promptOk: false, skillOk: false, kind: 'runtime_configuration', risk: 'medium' },
  { category: 'missing_context', needles: [/missing context|org-brief|organisational context|no objective|unknown mission/i], promptOk: false, skillOk: false, kind: 'knowledge_completeness', risk: 'medium' },
  { category: 'output_validation', needles: [/validation failed|acceptance criteria|evidence missing|incomplete artefact/i], promptOk: false, skillOk: false, kind: 'workflow_change', risk: 'medium' },
  { category: 'poor_instructions', needles: [/instruction|prompt|AGENTS\.md|role document unclear/i], promptOk: true, skillOk: false, kind: 'employee_instructions', risk: 'low' },
  { category: 'org_assumption', needles: [/assumption|outdated|conflict|wrong priority|disconnected from/i], promptOk: false, skillOk: false, kind: 'workflow_change', risk: 'medium' },
];

export function diagnoseObservations(observations: readonly ImprovementObservation[]): ImprovementDiagnosis & {
  proposalKind: ImprovementProposalKind;
  risk: ImprovementRisk;
} {
  const blob = observations.map((item) => `${item.title}\n${item.detail}`).join('\n');
  const evidence: ImprovementEvidence[] = observations.flatMap((item) => item.evidence);
  for (const rule of RULES) {
    if (rule.needles.some((needle) => needle.test(blob))) {
      return {
        category: rule.category,
        summary: `Root cause classified as ${rule.category} from operational evidence.`,
        evidence,
        promptChangeAppropriate: rule.promptOk,
        skillInstallAppropriate: rule.skillOk,
        proposalKind: rule.kind,
        risk: rule.risk,
      };
    }
  }
  return {
    category: 'unknown',
    summary: 'Evidence is insufficient for a confident root-cause class. Further investigation recommended.',
    evidence,
    promptChangeAppropriate: false,
    skillInstallAppropriate: false,
    proposalKind: 'test_coverage',
    risk: 'medium',
  };
}

/** Refuse prompt/skill recommendations when diagnosis says they are inappropriate. */
export function recommendationAllowed(
  diagnosis: Pick<ImprovementDiagnosis, 'promptChangeAppropriate' | 'skillInstallAppropriate' | 'category'>,
  kind: ImprovementProposalKind,
): { ok: true } | { ok: false; message: string } {
  if ((kind === 'employee_instructions') && !diagnosis.promptChangeAppropriate) {
    return { ok: false, message: `Do not recommend prompt/instruction changes for a ${diagnosis.category} failure.` };
  }
  if ((kind === 'skill_assignment' || kind === 'skill_selection') && !diagnosis.skillInstallAppropriate) {
    return { ok: false, message: `Do not install or swap skills when the diagnosis is ${diagnosis.category}; fix access/config first.` };
  }
  return { ok: true };
}
