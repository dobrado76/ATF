import path from 'node:path';
import {
  MODEL_CATALOG,
  addScenarioVariant,
  appendRun,
  attachDecisionIds,
  buildDecisionReportText,
  compareScenarioVariants,
  createScenarioProject,
  getScenarioProject,
  modelById,
  readScenarioLabStore,
  runDeterministic,
  runMonteCarlo,
  runParameterSweep,
  runSensitivity,
  updateVariantParameters,
  type ParameterValue,
  type ScenarioProject,
} from '@mmg/domain/scenarioLaboratory';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

function requireProject(root: string, projectId: string): Result<{ project: ScenarioProject }> {
  const project = getScenarioProject(readScenarioLabStore(root), projectId);
  if (!project) return { ok: false, message: `Scenario project not found: ${projectId}` };
  return { ok: true, project };
}

export const scenarioLaboratoryService = {
  capabilities(): Result<{
    modelsReady: true;
    twinAdapterReady: false;
    optimisationReady: false;
    honesty: string;
    models: Array<{ id: string; version: string; title: string; category: string; description: string }>;
  }> {
    return {
      ok: true,
      modelsReady: true,
      twinAdapterReady: false,
      optimisationReady: false,
      honesty:
        'Scenario Lab M1: executable parametric models with deterministic runs, sweeps, Monte Carlo (declared distributions) and OAT sensitivity. Numbers come from engines — not the LLM. Strategic Twin scheduling stays in Workforce → Strategic Scenarios. Optimisation solvers and twin-adapter models are not ready.',
      models: MODEL_CATALOG.map((m) => ({
        id: m.id,
        version: m.version,
        title: m.title,
        category: m.category,
        description: m.description,
      })),
    };
  },

  listModels(): Result<{ models: typeof MODEL_CATALOG }> {
    return { ok: true, models: [...MODEL_CATALOG] };
  },

  listProjects(limit = 40): Result<{ projects: ScenarioProject[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ok: true, projects: readScenarioLabStore(opened.root).projects.slice(0, limit) };
  },

  getProject(projectId: string): Result<{ project: ScenarioProject; model: ReturnType<typeof modelById> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, projectId);
    if (!got.ok) return got;
    return { ok: true, project: got.project, model: modelById(got.project.modelId) };
  },

  createProject(input: {
    title?: string;
    objective?: string;
    modelId?: string;
    relatedAssumptionIds?: string[];
    relatedWorkSpecificationIds?: string[];
  }): Result<{ project: ScenarioProject }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return createScenarioProject(opened.root, {
      libraryId: opened.libraryId,
      title: input.title,
      objective: input.objective,
      modelId: input.modelId,
      relatedAssumptionIds: input.relatedAssumptionIds,
      relatedWorkSpecificationIds: input.relatedWorkSpecificationIds,
    });
  },

  addVariant(input: {
    projectId: string;
    label: string;
    kind?: Parameters<typeof addScenarioVariant>[2]['kind'];
    parameterOverrides?: Parameters<typeof addScenarioVariant>[2]['parameterOverrides'];
    notes?: string;
  }): Result<{ project: ScenarioProject }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return addScenarioVariant(opened.root, input.projectId, input);
  },

  updateAssumptions(input: {
    projectId: string;
    variantId: string;
    parameters: ParameterValue[];
    relatedAssumptionIds?: string[];
  }): Result<{ project: ScenarioProject }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return updateVariantParameters(
      opened.root,
      input.projectId,
      input.variantId,
      input.parameters,
      input.relatedAssumptionIds,
    );
  },

  run(input: {
    projectId: string;
    variantId: string;
  }): Result<{ project: ScenarioProject; run: NonNullable<ScenarioProject['runs'][0]> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, input.projectId);
    if (!got.ok) return got;
    const variant = got.project.variants.find((v) => v.id === input.variantId);
    if (!variant) return { ok: false, message: `Variant not found: ${input.variantId}` };
    const executed = runDeterministic({
      projectId: got.project.id,
      variant,
      modelId: got.project.modelId,
      modelVersion: got.project.modelVersion,
      seed: got.project.simulationConfig.seed,
    });
    if (!executed.ok) return executed;
    const saved = appendRun(opened.root, got.project.id, executed.run);
    if (!saved.ok) return saved;
    return { ok: true, project: saved.project, run: executed.run };
  },

  sweep(input: {
    projectId: string;
    variantId: string;
    parameterId: string;
    values: number[];
  }): Result<{ project: ScenarioProject; run: NonNullable<ScenarioProject['runs'][0]> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, input.projectId);
    if (!got.ok) return got;
    const variant = got.project.variants.find((v) => v.id === input.variantId);
    if (!variant) return { ok: false, message: `Variant not found: ${input.variantId}` };
    const executed = runParameterSweep({
      projectId: got.project.id,
      variant,
      modelId: got.project.modelId,
      parameterId: input.parameterId,
      values: input.values,
      seed: got.project.simulationConfig.seed,
    });
    if (!executed.ok) return executed;
    const saved = appendRun(opened.root, got.project.id, executed.run);
    if (!saved.ok) return saved;
    return { ok: true, project: saved.project, run: executed.run };
  },

  monteCarlo(input: {
    projectId: string;
    variantId: string;
    samples?: number;
  }): Result<{ project: ScenarioProject; run: NonNullable<ScenarioProject['runs'][0]> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, input.projectId);
    if (!got.ok) return got;
    const variant = got.project.variants.find((v) => v.id === input.variantId);
    if (!variant) return { ok: false, message: `Variant not found: ${input.variantId}` };
    const executed = runMonteCarlo({
      projectId: got.project.id,
      variant,
      modelId: got.project.modelId,
      config: {
        ...got.project.simulationConfig,
        monteCarloSamples: input.samples ?? got.project.simulationConfig.monteCarloSamples,
      },
    });
    if (!executed.ok) return executed;
    const saved = appendRun(opened.root, got.project.id, executed.run);
    if (!saved.ok) return saved;
    return { ok: true, project: saved.project, run: executed.run };
  },

  sensitivity(input: {
    projectId: string;
    variantId: string;
    pct?: number;
  }): Result<{ project: ScenarioProject; run: NonNullable<ScenarioProject['runs'][0]> }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, input.projectId);
    if (!got.ok) return got;
    const variant = got.project.variants.find((v) => v.id === input.variantId);
    if (!variant) return { ok: false, message: `Variant not found: ${input.variantId}` };
    const executed = runSensitivity({
      projectId: got.project.id,
      variant,
      modelId: got.project.modelId,
      pct: input.pct ?? got.project.simulationConfig.sensitivityPct,
      seed: got.project.simulationConfig.seed,
    });
    if (!executed.ok) return executed;
    const saved = appendRun(opened.root, got.project.id, executed.run);
    if (!saved.ok) return saved;
    return { ok: true, project: saved.project, run: executed.run };
  },

  compare(projectId: string): Result<{ comparison: ReturnType<typeof compareScenarioVariants>; project: ScenarioProject }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, projectId);
    if (!got.ok) return got;
    return { ok: true, project: got.project, comparison: compareScenarioVariants(got.project) };
  },

  prepareDecisionReport(projectId: string): Result<{
    project: ScenarioProject;
    report: ReturnType<typeof buildDecisionReportText>;
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = requireProject(opened.root, projectId);
    if (!got.ok) return got;
    const comparison = compareScenarioVariants(got.project);
    const report = buildDecisionReportText(got.project, comparison);
    const conclusions = [
      {
        id: `SLC_${Date.now().toString(36)}`,
        text: report.recommendedDecision,
        kind: 'recommendation' as const,
        supportingRunIds: report.runIds,
      },
      {
        id: `SLC_${Date.now().toString(36)}_lim`,
        text: `Model ${report.modelRef}. Computational outcomes are not organisational approval.`,
        kind: 'limitation' as const,
        supportingRunIds: report.runIds,
      },
    ];
    const saved = attachDecisionIds(opened.root, projectId, [], conclusions);
    if (!saved.ok) return saved;
    return { ok: true, project: saved.project, report };
  },
};
