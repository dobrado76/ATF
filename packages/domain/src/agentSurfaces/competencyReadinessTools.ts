export const COMPETENCY_READINESS_READ_TOOLS = [
  'listCompetencyPassports',
  'getCompetencyPassport',
  'analyseMissionReadiness',
  'listMissionReadinessAssessments',
] as const;

export const COMPETENCY_READINESS_TOOL_NAMES = [...COMPETENCY_READINESS_READ_TOOLS] as const;

export const COMPETENCY_READINESS_TOOL_GUIDANCE = [
  'Competency & Mission Readiness tools (read-only): listCompetencyPassports, getCompetencyPassport, analyseMissionReadiness, listMissionReadinessAssessments.',
  'Distinguish declared vs demonstrated vs available vs authorised. Never invent competence from titles. Certification does not grant permission. Readiness is advisory.',
].join(' ');

export type CompetencyReadinessToolView = {
  listCompetencyPassports?: () => Array<Record<string, unknown>>;
  getCompetencyPassport?: (employeeId: string) => Record<string, unknown> | null;
  analyseMissionReadiness?: (objective: string) => Record<string, unknown> | null;
  listMissionReadinessAssessments?: () => Array<Record<string, unknown>>;
};

export function executeCompetencyReadinessTool(input: {
  tool: string;
  args?: Record<string, unknown>;
  view: CompetencyReadinessToolView;
}): { ok: boolean; output?: Record<string, unknown>; error?: string } {
  switch (input.tool) {
    case 'listCompetencyPassports': {
      if (!input.view.listCompetencyPassports) {
        return { ok: false, error: 'listCompetencyPassports unavailable' };
      }
      return { ok: true, output: { passports: input.view.listCompetencyPassports() } };
    }
    case 'getCompetencyPassport': {
      if (!input.view.getCompetencyPassport) {
        return { ok: false, error: 'getCompetencyPassport unavailable' };
      }
      const id = String(input.args?.employeeId ?? input.args?.id ?? '').trim();
      if (!id) return { ok: false, error: 'employeeId required' };
      const passport = input.view.getCompetencyPassport(id);
      return passport ? { ok: true, output: { passport } } : { ok: false, error: 'Passport not found' };
    }
    case 'analyseMissionReadiness': {
      if (!input.view.analyseMissionReadiness) {
        return { ok: false, error: 'analyseMissionReadiness unavailable' };
      }
      const objective = String(input.args?.objective ?? input.args?.request ?? '').trim();
      if (!objective) return { ok: false, error: 'objective required' };
      const assessment = input.view.analyseMissionReadiness(objective);
      return assessment
        ? { ok: true, output: { assessment } }
        : { ok: false, error: 'Assessment failed' };
    }
    case 'listMissionReadinessAssessments': {
      if (!input.view.listMissionReadinessAssessments) {
        return { ok: false, error: 'listMissionReadinessAssessments unavailable' };
      }
      return {
        ok: true,
        output: { assessments: input.view.listMissionReadinessAssessments() },
      };
    }
    default:
      return { ok: false, error: `Unknown competency tool: ${input.tool}` };
  }
}
