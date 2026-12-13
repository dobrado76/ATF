import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import type {
  ContextProfile,
  ContextProfilesStore,
  EmployeeContextOverride,
  ResolvedContextProfile,
} from './types.js';

export function contextProfilesPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'context-profiles.json');
}

/** Built-in sensible template defaults (overridable via `workforce/context-profiles.json`). */
export const DEFAULT_TEMPLATE_PROFILES: readonly ContextProfile[] = [
  {
    id: 'tpl-cto',
    targetKind: 'template',
    targetId: 'cto',
    title: 'Chief Technology Officer default context',
    defaultSeedIds: [],
    preferredDomains: ['05_Software_and_Standards', '07_Integration', '08_Reference', 'Software', 'Operations'],
    retrievalPriority: 'precision',
    defaultMode: 'contextual_research',
    tokenBudget: 2400,
    allowScopeExpansion: true,
    preferAuthoritative: true,
    requireOrgOrientation: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-researcher',
    targetKind: 'template',
    targetId: 'technical_researcher',
    title: 'Research Scientist / Technical Researcher default context',
    defaultSeedIds: [],
    preferredDomains: ['01_Foundations', '02_Research', '08_Reference', 'Research'],
    retrievalPriority: 'precision',
    defaultMode: 'contextual_research',
    tokenBudget: 2600,
    allowScopeExpansion: true,
    preferAuthoritative: true,
    requireOrgOrientation: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-writer',
    targetKind: 'template',
    targetId: 'writing_partner',
    title: 'Writer default context',
    defaultSeedIds: [],
    preferredDomains: ['03_Literature', '04_Narrative_Systems', 'BOOK_PROFILES', 'Literature'],
    retrievalPriority: 'precision',
    defaultMode: 'contextual_research',
    tokenBudget: 2200,
    allowScopeExpansion: true,
    preferAuthoritative: true,
    requireOrgOrientation: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-advisor',
    targetKind: 'template',
    targetId: 'advisor',
    title: 'Advisor default context',
    defaultSeedIds: [],
    preferredDomains: ['01_Foundations', '06_Ethics_and_Institutions', '09_Continuity', 'Operations'],
    retrievalPriority: 'breadth',
    defaultMode: 'broad_synthesis',
    tokenBudget: 2600,
    allowScopeExpansion: true,
    preferAuthoritative: true,
    requireOrgOrientation: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-cos',
    targetKind: 'template',
    targetId: 'chief_of_staff',
    title: 'Chief of Staff default context',
    defaultSeedIds: [],
    preferredDomains: ['01_Foundations', '07_Integration', '09_Continuity', 'Operations'],
    retrievalPriority: 'balanced',
    defaultMode: 'broad_synthesis',
    tokenBudget: 2400,
    allowScopeExpansion: true,
    preferAuthoritative: true,
    requireOrgOrientation: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'tpl-curator',
    targetKind: 'template',
    targetId: 'knowledge_curator',
    title: 'Knowledge Curator default context',
    defaultSeedIds: [],
    preferredDomains: ['08_Reference', '09_Continuity', '02_Research', '05_Software_and_Standards'],
    retrievalPriority: 'breadth',
    defaultMode: 'coverage_verification',
    tokenBudget: 2800,
    allowScopeExpansion: true,
    preferAuthoritative: true,
    requireOrgOrientation: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function emptyContextProfilesStore(): ContextProfilesStore {
  return {
    schemaVersion: '1.0.0',
    profiles: [],
    employeeOverrides: [],
  };
}

export function readContextProfilesStore(libraryRoot: string): ContextProfilesStore {
  const file = contextProfilesPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyContextProfilesStore();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ContextProfilesStore>;
    return {
      schemaVersion: '1.0.0',
      profiles: Array.isArray(raw.profiles) ? raw.profiles : [],
      employeeOverrides: Array.isArray(raw.employeeOverrides) ? raw.employeeOverrides : [],
    };
  } catch {
    return emptyContextProfilesStore();
  }
}

export function writeContextProfilesStore(libraryRoot: string, store: ContextProfilesStore): ContextProfilesStore {
  writeAtomic(contextProfilesPath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
  return store;
}

export function upsertContextProfile(store: ContextProfilesStore, profile: ContextProfile): ContextProfilesStore {
  const exists = store.profiles.some((p) => p.id === profile.id);
  return {
    ...store,
    profiles: exists
      ? store.profiles.map((p) => (p.id === profile.id ? profile : p))
      : [...store.profiles, profile],
  };
}

export function upsertEmployeeContextOverride(
  store: ContextProfilesStore,
  override: EmployeeContextOverride,
): ContextProfilesStore {
  const exists = store.employeeOverrides.some((o) => o.employeeId === override.employeeId);
  return {
    ...store,
    employeeOverrides: exists
      ? store.employeeOverrides.map((o) => (o.employeeId === override.employeeId ? override : o))
      : [...store.employeeOverrides, override],
  };
}

/**
 * Resolve effective retrieval policy from position/template profile + employee overrides + assignment.
 * Does not duplicate knowledge; only resolves scoped retrieval defaults.
 */
export function resolveEffectiveContextProfile(input: {
  store: ContextProfilesStore;
  employee: {
    id: string;
    positionId?: string;
    allowedProjectIds?: readonly string[];
    knowledgeScope?: { organization?: boolean; projectIds?: readonly string[]; restricted?: boolean };
  };
  templateKey?: string;
  assignmentProjectId?: string;
  explicitPreferredDomains?: readonly string[];
}): ResolvedContextProfile {
  const customEmployeeProfile = input.store.profiles.find(
    (p) => p.targetKind === 'employee' && p.targetId === input.employee.id,
  );
  const positionProfile = input.employee.positionId
    ? input.store.profiles.find((p) => p.targetKind === 'position' && p.targetId === input.employee.positionId)
    : undefined;
  const customTemplateProfile = input.templateKey
    ? input.store.profiles.find((p) => p.targetKind === 'template' && p.targetId === input.templateKey)
    : undefined;
  const builtinTemplateProfile = input.templateKey
    ? DEFAULT_TEMPLATE_PROFILES.find((p) => p.targetId === input.templateKey)
    : undefined;

  const base = customEmployeeProfile ?? positionProfile ?? customTemplateProfile ?? builtinTemplateProfile;
  const override = input.store.employeeOverrides.find((o) => o.employeeId === input.employee.id);

  const excluded = new Set(override?.excludeSeedIds ?? []);
  const seedIds = [...new Set([
    ...(base?.defaultSeedIds ?? []),
    ...(override?.addSeedIds ?? []),
  ])].filter((id) => !excluded.has(id));

  const preferredDomains = [...new Set([
    ...(override?.preferredDomains?.length ? override.preferredDomains : (base?.preferredDomains ?? [])),
    ...(input.explicitPreferredDomains ?? []),
  ])];

  const prohibitedDomains = [...new Set([
    ...(base?.prohibitedDomains ?? []),
    ...(override?.prohibitedDomains ?? []),
  ])];

  const projectIds = [...new Set([
    ...(input.employee.knowledgeScope?.projectIds ?? []),
    ...(input.employee.allowedProjectIds ?? []),
    ...(override?.addProjectIds ?? []),
    ...(input.assignmentProjectId ? [input.assignmentProjectId] : []),
  ])];

  return {
    employeeId: input.employee.id,
    positionId: input.employee.positionId,
    templateKey: input.templateKey,
    inheritedFrom: base ? `${base.targetKind}:${base.targetId}` : undefined,
    seedIds,
    excludedSeedIds: [...excluded],
    preferredDomains,
    prohibitedDomains,
    projectIds,
    defaultMode: base?.defaultMode ?? 'contextual_research',
    tokenBudget: override?.tokenBudgetOverride ?? base?.tokenBudget ?? 2000,
    allowScopeExpansion: override?.allowScopeExpansion ?? base?.allowScopeExpansion ?? true,
    preferAuthoritative: base?.preferAuthoritative ?? true,
    requireOrgOrientation: base?.requireOrgOrientation ?? false,
  };
}
