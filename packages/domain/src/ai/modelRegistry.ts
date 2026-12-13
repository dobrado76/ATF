import type { AiProviderConfig, BoundedAiTask } from './types.js';

/** Logical roles decouple task definitions from concrete models (spec 21). */
export type AiRole = 'summariser' | 'extractor' | 'planner' | 'classifier' | 'default';

export interface RegisteredModel {
  id: string;
  label: string;
  provider: AiProviderConfig;
  /** Roles this model is eligible to serve. */
  roles: AiRole[];
  /** Lower is preferred when multiple models serve a role. */
  rank?: number;
}

export interface ModelRegistry {
  models: RegisteredModel[];
  /** Task → role routing. Falls back to 'default'. */
  taskRoles?: Partial<Record<BoundedAiTask, AiRole>>;
}

const DEFAULT_TASK_ROLES: Record<BoundedAiTask, AiRole> = {
  summarise_asset: 'summariser',
  suggest_tags: 'classifier',
  propose_relationships: 'extractor',
  explain_coverage_gaps: 'planner',
  score_publication_appeal: 'classifier',
  add_new_asset: 'extractor',
  generate_marketing_variants: 'planner',
  analyze_marketing_effectiveness: 'planner',
  rewrite_journal_remix: 'planner',
};

export function roleForTask(registry: ModelRegistry, task: BoundedAiTask): AiRole {
  return registry.taskRoles?.[task] ?? DEFAULT_TASK_ROLES[task] ?? 'default';
}

/**
 * Resolve the preferred enabled model for a role. Falls back to any model serving 'default',
 * then the first enabled model. Returns null when no enabled model exists.
 */
export function resolveModelForRole(registry: ModelRegistry, role: AiRole): RegisteredModel | null {
  const enabled = registry.models.filter((m) => m.provider.enabled);
  const byRank = (a: RegisteredModel, b: RegisteredModel) => (a.rank ?? 100) - (b.rank ?? 100);

  const forRole = enabled.filter((m) => m.roles.includes(role)).sort(byRank);
  if (forRole.length > 0) return forRole[0]!;

  const forDefault = enabled.filter((m) => m.roles.includes('default')).sort(byRank);
  if (forDefault.length > 0) return forDefault[0]!;

  return enabled.sort(byRank)[0] ?? null;
}

export function resolveModelForTask(registry: ModelRegistry, task: BoundedAiTask): RegisteredModel | null {
  return resolveModelForRole(registry, roleForTask(registry, task));
}

export function defaultRegistry(provider: AiProviderConfig): ModelRegistry {
  return {
    models: [
      {
        id: 'primary',
        label: `${provider.kind}:${provider.model ?? 'default'}`,
        provider,
        roles: ['default', 'summariser', 'extractor', 'planner', 'classifier'],
        rank: 0,
      },
    ],
  };
}
