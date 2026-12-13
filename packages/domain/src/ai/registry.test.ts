import { describe, it, expect } from 'vitest';
import { resolveModelForRole, resolveModelForTask, roleForTask, defaultRegistry } from './modelRegistry.js';
import { buildContextEnvelope } from './contextEnvelope.js';
import type { ModelRegistry } from './modelRegistry.js';
import type { ContextPackage } from '../search/contextPackage.js';

const registry: ModelRegistry = {
  models: [
    {
      id: 'fast',
      label: 'fast',
      provider: { enabled: true, kind: 'mock' },
      roles: ['classifier', 'default'],
      rank: 1,
    },
    {
      id: 'smart',
      label: 'smart',
      provider: { enabled: true, kind: 'openai_compatible', model: 'gpt' },
      roles: ['summariser', 'planner'],
      rank: 0,
    },
    {
      id: 'disabled',
      label: 'off',
      provider: { enabled: false, kind: 'openai_compatible' },
      roles: ['summariser'],
      rank: -1,
    },
  ],
};

describe('AI model registry', () => {
  it('routes bounded tasks to logical roles', () => {
    expect(roleForTask(registry, 'summarise_asset')).toBe('summariser');
    expect(roleForTask(registry, 'suggest_tags')).toBe('classifier');
  });

  it('resolves the preferred enabled model for a role, skipping disabled', () => {
    const m = resolveModelForRole(registry, 'summariser');
    expect(m?.id).toBe('smart');
  });

  it('falls back to a default-role model when no role match', () => {
    const m = resolveModelForRole(registry, 'extractor');
    expect(m?.id).toBe('fast');
  });

  it('resolves per task', () => {
    expect(resolveModelForTask(registry, 'summarise_asset')?.id).toBe('smart');
  });

  it('builds a sensible default registry from a provider config', () => {
    const reg = defaultRegistry({ enabled: true, kind: 'mock' });
    expect(reg.models).toHaveLength(1);
    expect(resolveModelForRole(reg, 'planner')?.id).toBe('primary');
  });
});

describe('context envelope', () => {
  const context = {
    scope: 'asset',
    generatedAt: 'now',
    bounded: true,
    summary: { entityCount: 1 },
    entities: [],
    relationships: [],
    markdownExcerpts: [],
    notes: [],
  } as unknown as ContextPackage;

  it('produces task instruction, policy and budget', () => {
    const env = buildContextEnvelope({
      task: 'summarise_asset',
      context,
      allowExternal: false,
      disclosedPaths: ['ip/x/asset.json'],
    });
    expect(env.task.name).toBe('summarise_asset');
    expect(env.policy.proposalOnly).toBe(true);
    expect(env.policy.mayCreateCanonical).toBe(false);
    expect(env.output.format).toBe('json');
    expect(env.budget.withinBudget).toBe(true);
  });

  it('flags budget overflow', () => {
    const env = buildContextEnvelope({
      task: 'summarise_asset',
      context,
      allowExternal: false,
      disclosedPaths: [],
      maxContextChars: 5,
    });
    expect(env.budget.withinBudget).toBe(false);
  });
});
