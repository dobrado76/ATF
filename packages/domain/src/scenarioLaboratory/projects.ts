import { defaultParametersFor, modelById, primaryMetricId } from './models/catalog.js';
import {
  getScenarioProject,
  readScenarioLabStore,
  upsertScenarioProject,
  writeScenarioLabStore,
} from './records.js';
import {
  defaultSimulationConfig,
  newScenarioLabId,
  type ParameterValue,
  type ScenarioProject,
  type ScenarioRunResult,
  type ScenarioVariant,
  type ScenarioVariantKind,
} from './types.js';

export type CreateScenarioProjectInput = {
  libraryId: string;
  title?: string;
  objective?: string;
  modelId?: string;
  relatedAssumptionIds?: string[];
  relatedWorkSpecificationIds?: string[];
  now?: string;
};

export function createScenarioProject(
  libraryRoot: string,
  input: CreateScenarioProjectInput,
): { ok: true; project: ScenarioProject } | { ok: false; message: string } {
  const model = modelById(input.modelId ?? 'financial-projection');
  if (!model) return { ok: false, message: `Unknown model: ${input.modelId}` };
  const now = input.now ?? new Date().toISOString();
  const baselineId = newScenarioLabId('SLV');
  const baseline: ScenarioVariant = {
    id: baselineId,
    label: 'Baseline',
    kind: 'baseline',
    differsFromBaseline: [],
    parameters: defaultParametersFor(model),
  };
  const project: ScenarioProject = {
    id: newScenarioLabId('SLP'),
    libraryId: input.libraryId,
    title: (input.title?.trim() || `${model.title} analysis`).slice(0, 160),
    objective: (input.objective?.trim() || model.description).slice(0, 800),
    modelId: model.id,
    modelVersion: model.version,
    baselineVariantId: baselineId,
    variants: [baseline],
    constraints: [],
    dataSourceNotes: ['Parameters are user_assumption until linked to Assumptions Registry or measured inputs.'],
    unitNotes: model.parameters.map((p) => `${p.id}: ${p.unit}`),
    simulationConfig: defaultSimulationConfig(),
    runs: [],
    validationEvidenceIds: [],
    conclusions: [],
    relatedAssumptionIds: input.relatedAssumptionIds ?? [],
    relatedDecisionIds: [],
    relatedDeliverableIds: [],
    relatedTwinRunIds: [],
    relatedWorkSpecificationIds: input.relatedWorkSpecificationIds ?? [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  let store = readScenarioLabStore(libraryRoot, now);
  store = upsertScenarioProject(store, project, now);
  writeScenarioLabStore(libraryRoot, store);
  return { ok: true, project };
}

function baselineParams(project: ScenarioProject): ParameterValue[] {
  return project.variants.find((v) => v.id === project.baselineVariantId)?.parameters
    ?? project.variants[0]?.parameters
    ?? [];
}

export function addScenarioVariant(
  libraryRoot: string,
  projectId: string,
  input: {
    label: string;
    kind?: ScenarioVariantKind;
    parameterOverrides?: Array<{ parameterId: string; value: number | boolean; assumptionId?: string; distribution?: ParameterValue['distribution'] }>;
    notes?: string;
  },
  now = new Date().toISOString(),
): { ok: true; project: ScenarioProject } | { ok: false; message: string } {
  const store = readScenarioLabStore(libraryRoot, now);
  const existing = getScenarioProject(store, projectId);
  if (!existing) return { ok: false, message: `Project not found: ${projectId}` };
  const base = baselineParams(existing);
  const overrides = new Map((input.parameterOverrides ?? []).map((o) => [o.parameterId, o]));
  const parameters = base.map((p) => {
    const o = overrides.get(p.parameterId);
    if (!o) return p;
    return {
      ...p,
      value: o.value,
      assumptionId: o.assumptionId ?? p.assumptionId,
      distribution: o.distribution ?? p.distribution,
      provenance: 'user_assumption' as const,
    };
  });
  const differsFromBaseline = parameters
    .filter((p, i) => {
      const b = base[i];
      return !b || b.value !== p.value;
    })
    .map((p) => p.parameterId);

  const variant: ScenarioVariant = {
    id: newScenarioLabId('SLV'),
    label: input.label.trim() || 'Variant',
    kind: input.kind ?? 'custom',
    differsFromBaseline,
    parameters,
    notes: input.notes,
  };
  const next: ScenarioProject = {
    ...existing,
    variants: [...existing.variants, variant],
    version: existing.version + 1,
    updatedAt: now,
  };
  writeScenarioLabStore(libraryRoot, upsertScenarioProject(store, next, now));
  return { ok: true, project: next };
}

export function updateVariantParameters(
  libraryRoot: string,
  projectId: string,
  variantId: string,
  parameters: ParameterValue[],
  relatedAssumptionIds?: string[],
  now = new Date().toISOString(),
): { ok: true; project: ScenarioProject } | { ok: false; message: string } {
  const store = readScenarioLabStore(libraryRoot, now);
  const existing = getScenarioProject(store, projectId);
  if (!existing) return { ok: false, message: `Project not found: ${projectId}` };
  const base = baselineParams(existing);
  const variants = existing.variants.map((v) => {
    if (v.id !== variantId) return v;
    const differsFromBaseline = v.kind === 'baseline'
      ? []
      : parameters.filter((p) => {
        const b = base.find((x) => x.parameterId === p.parameterId);
        return !b || b.value !== p.value;
      }).map((p) => p.parameterId);
    return { ...v, parameters, differsFromBaseline };
  });
  const next: ScenarioProject = {
    ...existing,
    variants,
    relatedAssumptionIds: relatedAssumptionIds ?? existing.relatedAssumptionIds,
    version: existing.version + 1,
    updatedAt: now,
  };
  writeScenarioLabStore(libraryRoot, upsertScenarioProject(store, next, now));
  return { ok: true, project: next };
}

export function appendRun(
  libraryRoot: string,
  projectId: string,
  run: ScenarioRunResult,
  now = new Date().toISOString(),
): { ok: true; project: ScenarioProject } | { ok: false; message: string } {
  const store = readScenarioLabStore(libraryRoot, now);
  const existing = getScenarioProject(store, projectId);
  if (!existing) return { ok: false, message: `Project not found: ${projectId}` };
  const next: ScenarioProject = {
    ...existing,
    runs: [run, ...existing.runs].slice(0, 100),
    updatedAt: now,
    version: existing.version + 1,
  };
  writeScenarioLabStore(libraryRoot, upsertScenarioProject(store, next, now));
  return { ok: true, project: next };
}

export function attachDecisionIds(
  libraryRoot: string,
  projectId: string,
  decisionIds: string[],
  conclusions: ScenarioProject['conclusions'],
  now = new Date().toISOString(),
): { ok: true; project: ScenarioProject } | { ok: false; message: string } {
  const store = readScenarioLabStore(libraryRoot, now);
  const existing = getScenarioProject(store, projectId);
  if (!existing) return { ok: false, message: `Project not found: ${projectId}` };
  const next: ScenarioProject = {
    ...existing,
    relatedDecisionIds: [...new Set([...existing.relatedDecisionIds, ...decisionIds])],
    conclusions: [...conclusions, ...existing.conclusions].slice(0, 50),
    updatedAt: now,
    version: existing.version + 1,
  };
  writeScenarioLabStore(libraryRoot, upsertScenarioProject(store, next, now));
  return { ok: true, project: next };
}

export { primaryMetricId, modelById };
