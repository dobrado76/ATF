import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  analyseDiversity,
  compilePersonalityPrompt,
  deletePersonality,
  importPersonalities,
  loadBundledCatalogue,
  personalityOverlap,
  readPersonalityStore,
  resolvePersonality,
  resolvePersonalityRegistry,
  selectPersonalityPanel,
  upsertPersonality,
  validatePersonality,
  type Personality,
} from './index.js';

const NOW = '2026-11-15T00:00:00.000Z';
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function sample(over: Partial<Personality> & Pick<Personality, 'id' | 'name'>): Personality {
  return {
    schema: 'mcc.personality',
    schemaVersion: '1.0.0',
    version: '1.0.0',
    description: 'A test reader.',
    status: 'active',
    tags: ['fantasy', 'ya'],
    profile: { preferredGenres: ['fantasy'], motivations: ['adventure'], dislikedElements: ['info dumps'] },
    traits: { curiosity: 0.9, patience: 0.3, skepticism: 0.5, empathy: 0.8, analyticalDepth: 0.4, abstractionTolerance: 0.4, emotionalEngagement: 0.9, noveltySeeking: 0.8, needForClarity: 0.7, detailOrientation: 0.4 },
    behaviour: { readingStyle: 'fast_immersive', feedbackStyle: 'informal_direct', verbosity: 'brief', attentionTriggers: ['mystery'], disengagementTriggers: ['slow openings'] },
    knowledge: { baseline: 'age_appropriate', spoilerPolicy: 'submitted_content_only', subjectFamiliarity: { fantasy: 0.8 } },
    applicability: { contentTypes: ['fiction_chapter'], audienceTags: ['ya', 'fantasy'], families: ['fiction'] },
    reviewGuidance: { focus: ['hook', 'pacing'], instruction: 'React as a reader, not an editor.' },
    ...over,
  };
}

describe('personality schema', () => {
  it('accepts a well-formed personality and rejects bad traits', () => {
    expect(validatePersonality(sample({ id: 'reader.mira.001', name: 'Mira' }))).toEqual([]);
    expect(validatePersonality(sample({ id: 'reader.bad', name: 'Bad', traits: { curiosity: 1.5 } })).length).toBeGreaterThan(0);
    expect(validatePersonality({ ...sample({ id: 'x', name: 'X' }), schema: 'wrong' })).not.toEqual([]);
  });

  it('allows unknown trait keys without a schema change', () => {
    expect(validatePersonality(sample({ id: 'reader.extra.001', name: 'Extra', traits: { curiosity: 0.5, humourAffinity: 0.8 } }))).toEqual([]);
  });
});

describe('composition', () => {
  it('resolves inheritance with later bases winning and detects cycles', () => {
    const base = sample({ id: 'base.curious', name: 'Curious', traits: { curiosity: 0.9, patience: 0.5 } });
    const mid = sample({ id: 'mid.fantasy', name: 'Fantasy', extends: ['base.curious'], traits: { patience: 0.2 }, profile: { preferredGenres: ['fantasy', 'mystery'] } });
    const child = sample({
      id: 'reader.mira.001',
      name: 'Mira',
      extends: ['mid.fantasy'],
      description: 'Mira specifically.',
      traits: { curiosity: 0.9, patience: 0.2, skepticism: 0.5, empathy: 0.8, analyticalDepth: 0.4, abstractionTolerance: 0.4, emotionalEngagement: 0.9, noveltySeeking: 0.8, needForClarity: 0.7, detailOrientation: 0.4 },
      profile: { motivations: ['adventure'] },
    });
    const map = new Map([[base.id, base], [mid.id, mid], [child.id, child]]);
    const resolved = resolvePersonality(child.id, (id) => map.get(id), NOW);
    expect(resolved.traits.curiosity).toBe(0.9);
    expect(resolved.traits.patience).toBe(0.2);
    expect(resolved.profile.preferredGenres).toEqual(['fantasy', 'mystery']);
    expect(resolved.resolvedFrom).toEqual(['base.curious@1.0.0', 'mid.fantasy@1.0.0', 'reader.mira.001@1.0.0']);
    expect(resolved.description).toBe('Mira specifically.');
    const cyclic = sample({ id: 'a', name: 'A', extends: ['b'] });
    const b = sample({ id: 'b', name: 'B', extends: ['a'] });
    expect(() => resolvePersonality('a', (id) => ({ a: cyclic, b }[id]), NOW)).toThrow(/cycle/i);
  });
});

describe('prompt compiler', () => {
  it('compiles tendencies without turning traits into score orders', () => {
    const resolved = resolvePersonality('reader.mira.001', () => sample({ id: 'reader.mira.001', name: 'Mira' }), NOW);
    const prompt = compilePersonalityPrompt(resolved, { hatKind: 'reader', hatPerspective: 'Casual reader.' });
    expect(prompt).toContain('Mira');
    expect(prompt).toContain('do not force scores');
    expect(prompt).toMatch(/loses interest when things drag/);
    expect(prompt).not.toMatch(/score.*0\.35|multiply|force.*65/i);
    expect(prompt).toContain('cannot grant tools');
  });
});

describe('panel selection', () => {
  it('is seeded and reproducible, and avoids near-duplicates', () => {
    const pool = [
      sample({ id: 'reader.a', name: 'A', tags: ['ya', 'fantasy'] }),
      sample({ id: 'reader.b', name: 'B', tags: ['ya', 'fantasy'], behaviour: { readingStyle: 'fast_immersive', feedbackStyle: 'informal_direct' } }),
      sample({ id: 'reader.c', name: 'C', tags: ['science'], profile: { preferredGenres: ['sf'] }, applicability: { audienceTags: ['science'], contentTypes: ['fiction_chapter'] }, traits: { curiosity: 0.4, patience: 0.8, skepticism: 0.9, empathy: 0.3, analyticalDepth: 0.9, abstractionTolerance: 0.8, emotionalEngagement: 0.3, noveltySeeking: 0.4, needForClarity: 0.4, detailOrientation: 0.9 }, behaviour: { readingStyle: 'deep_reflective', feedbackStyle: 'analytical' } }),
      sample({ id: 'reader.d', name: 'D', tags: ['philosophy'], applicability: { audienceTags: ['philosophy'], contentTypes: ['fiction_chapter'] }, behaviour: { readingStyle: 'steady', feedbackStyle: 'formal' } }),
      sample({ id: 'reader.e', name: 'E', tags: ['marketing'], applicability: { audienceTags: ['marketing'], contentTypes: ['fiction_chapter'] } }),
    ];
    const a = selectPersonalityPanel({ personalities: pool, contentType: 'fiction_chapter', intendedAudience: 'YA fantasy readers', objective: 'Is the opening engaging?', count: 3, seed: 'seed-1' });
    const b = selectPersonalityPanel({ personalities: pool, contentType: 'fiction_chapter', intendedAudience: 'YA fantasy readers', objective: 'Is the opening engaging?', count: 3, seed: 'seed-1' });
    expect(a.hats.map((item) => item.personality.id)).toEqual(b.hats.map((item) => item.personality.id));
    expect(a.seed).toBe('seed-1');
    expect(personalityOverlap(pool[0]!, pool[1]!)).toBeGreaterThan(0.5);
  });
});

describe('import and diversity', () => {
  it('imports a JSON collection into a library without code changes', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-personalities-'));
    roots.push(root);
    const batch = Array.from({ length: 5 }, (_, i) => sample({ id: `reader.bulk.${String(i + 1).padStart(3, '0')}`, name: `Bulk ${i}` }));
    const result = importPersonalities(root, batch);
    expect(result.imported).toBe(5);
    expect(result.errors).toEqual([]);
    const again = importPersonalities(root, batch);
    expect(again.skipped).toBe(5);
  });

  it('reports diversity gaps without using demographics as proof', () => {
    const report = analyseDiversity([sample({ id: 'reader.only', name: 'Only' })]);
    expect(report.total).toBe(1);
    expect(report.gaps.length).toBeGreaterThan(0);
  });
});

describe('bundled catalogue', () => {
  it('loads whatever collections are present without throwing', () => {
    const loaded = loadBundledCatalogue();
    expect(Array.isArray(loaded.personalities)).toBe(true);
    expect(Array.isArray(loaded.collections)).toBe(true);
    if (loaded.personalities.length) {
      expect(loaded.personalities.length).toBeGreaterThanOrEqual(150);
      expect(new Set(loaded.personalities.map((item) => item.id)).size).toBe(loaded.personalities.length);
      for (const personality of loaded.personalities.slice(0, 20)) expect(validatePersonality(personality), personality.id).toEqual([]);
    }
  });
});

describe('personality store CRUD', () => {
  it('creates, edits, and deletes custom personalities in the library store', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-personalities-crud-'));
    roots.push(root);

    const created = upsertPersonality(root, sample({ id: 'custom.mira', name: 'Mira' }), NOW);
    expect(created.ok).toBe(true);
    expect(resolvePersonalityRegistry(root).some((p) => p.id === 'custom.mira' && p.name === 'Mira')).toBe(true);

    const edited = upsertPersonality(root, sample({ id: 'custom.mira', name: 'Mira Updated' }), NOW);
    expect(edited.ok).toBe(true);
    expect(resolvePersonalityRegistry(root).find((p) => p.id === 'custom.mira')?.name).toBe('Mira Updated');

    const deleted = deletePersonality(root, 'custom.mira', NOW);
    expect(deleted).toEqual({ ok: true, deletedId: 'custom.mira', archivedBuiltIn: false });
    expect(resolvePersonalityRegistry(root, { includeInactive: true }).some((p) => p.id === 'custom.mira')).toBe(false);
    expect(readPersonalityStore(root).personalities.some((p) => p.id === 'custom.mira')).toBe(false);

    const missing = deletePersonality(root, 'custom.does-not-exist', NOW);
    expect(missing.ok).toBe(false);
  });

  it('edits and tombstones built-in catalogue personalities without mutating the bundled catalogue', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-personalities-builtin-'));
    roots.push(root);

    const bundled = loadBundledCatalogue();
    const target = bundled.personalities[0];
    if (!target) return;
    const originalName = target.name;

    const edited = upsertPersonality(root, { ...target, name: `${originalName} (Library Edit)` }, NOW);
    expect(edited.ok).toBe(true);
    expect(resolvePersonalityRegistry(root).find((p) => p.id === target.id)?.name).toBe(`${originalName} (Library Edit)`);
    expect(loadBundledCatalogue().personalities.find((p) => p.id === target.id)?.name).toBe(originalName);

    const deleted = deletePersonality(root, target.id, NOW);
    expect(deleted).toEqual({ ok: true, deletedId: target.id, archivedBuiltIn: true });
    expect(resolvePersonalityRegistry(root).some((p) => p.id === target.id)).toBe(false);
    expect(resolvePersonalityRegistry(root, { includeInactive: true }).find((p) => p.id === target.id)?.status).toBe('archived');
    expect(readPersonalityStore(root).personalities.find((p) => p.id === target.id)?.status).toBe('archived');
    expect(loadBundledCatalogue().personalities.find((p) => p.id === target.id)?.status).toBe('active');
  });
});
