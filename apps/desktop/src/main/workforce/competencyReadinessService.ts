import { generateEntityId } from '@mmg/schemas';
import {
  assessMissionReadiness,
  buildEmployeePassport,
  DEMO_MISSIONS,
  listPassports,
  readBenchmarkSuiteStore,
  readCompetencyReadinessStore,
  upsertAssessment,
  writeCompetencyReadinessStore,
  type EmployeeCompetencyPassport,
  type MissionReadinessAssessment,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { capabilityGraphService } from './capabilityGraphService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'CRASS' | 'CRATT'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

export const competencyReadinessService = {
  overview(): Result<{
    passports: EmployeeCompetencyPassport[];
    assessments: MissionReadinessAssessment[];
    demoMissions: typeof DEMO_MISSIONS;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const gathered = capabilityGraphService.getInput();
    if (!gathered.ok) return gathered;
    const store = readCompetencyReadinessStore(root);
    const benchmarks = readBenchmarkSuiteStore(root);
    const passports = listPassports(gathered.input, {
      attestations: store.attestations,
      benchmarkRuns: benchmarks.runs,
      now: new Date().toISOString(),
    });
    return {
      ok: true,
      passports,
      assessments: store.assessments,
      demoMissions: DEMO_MISSIONS,
      message: `${passports.length} passport(s); ${store.assessments.length} assessment(s).`,
    };
  },

  getPassport(employeeId: string): Result<{ passport: EmployeeCompetencyPassport; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const gathered = capabilityGraphService.getInput();
    if (!gathered.ok) return gathered;
    const store = readCompetencyReadinessStore(root);
    const benchmarks = readBenchmarkSuiteStore(root);
    const passport = buildEmployeePassport({
      employeeId: String(employeeId ?? '').trim(),
      graphInput: gathered.input,
      attestations: store.attestations,
      benchmarkRuns: benchmarks.runs,
      now: new Date().toISOString(),
    });
    if (!passport) return { ok: false, message: 'Employee not found in the workforce graph.' };
    return { ok: true, passport, message: `Passport for ${passport.title}.` };
  },

  assess(input: {
    objective: string;
    toolAvailability?: Record<string, boolean>;
    resourceNotes?: string[];
  }): Result<{ assessment: MissionReadinessAssessment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const objective = String(input.objective ?? '').trim();
    if (!objective) return { ok: false, message: 'Objective is required.' };
    const gathered = capabilityGraphService.getInput();
    if (!gathered.ok) return gathered;
    const now = new Date().toISOString();
    const assessment = assessMissionReadiness({
      id: newId('CRASS'),
      objective,
      graphInput: gathered.input,
      toolAvailability: input.toolAvailability,
      resourceNotes: input.resourceNotes,
      now,
    });
    let store = readCompetencyReadinessStore(root, now);
    store = upsertAssessment(store, assessment, now);
    writeCompetencyReadinessStore(root, store);
    return {
      ok: true,
      assessment,
      message: `Readiness: ${assessment.classification.replaceAll('_', ' ')}. Advisory only — does not authorise work.`,
    };
  },

  listAssessments(): Result<{ assessments: MissionReadinessAssessment[] }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    return { ok: true, assessments: readCompetencyReadinessStore(root).assessments };
  },
};
