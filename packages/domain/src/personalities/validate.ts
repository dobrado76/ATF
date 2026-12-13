import fs from 'node:fs';
import path from 'node:path';
import AjvModule from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import type { Personality, PersonalityCollection } from './types.js';
import { PERSONALITY_SCHEMA, PERSONALITY_SCHEMA_VERSION, TRAIT_DEFAULTS } from './types.js';
import { resolveSchemasRoot } from '../schemasPath.js';

const Ajv2020 = (AjvModule as unknown as { default?: typeof AjvModule }).default ?? AjvModule;
const addFormats = (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ?? addFormatsModule;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ajv = new (Ajv2020 as any)({ allErrors: true, strict: false, allowUnionTypes: true });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(addFormats as any)(ajv);

function loadSchema(name: string): object {
  return JSON.parse(
    fs.readFileSync(path.join(resolveSchemasRoot(), 'personalities', name), 'utf8'),
  ) as object;
}

const validatePersonalitySchema = ajv.compile(loadSchema('personality.schema.json'));
const validateCollectionSchema = ajv.compile(loadSchema('collection.schema.json'));

export type ValidationIssue = { path: string; message: string };

export function validatePersonality(value: unknown): ValidationIssue[] {
  const ok = validatePersonalitySchema(value);
  const issues: ValidationIssue[] = [];
  if (!ok) {
    for (const error of validatePersonalitySchema.errors ?? []) {
      issues.push({ path: error.instancePath || '/', message: error.message ?? 'invalid' });
    }
  }
  const personality = value as Partial<Personality>;
  if (personality.traits) {
    for (const [key, score] of Object.entries(personality.traits)) {
      if (typeof score !== 'number' || score < 0 || score > 1 || Number.isNaN(score)) {
        issues.push({ path: `/traits/${key}`, message: 'Trait values must be numbers between 0 and 1.' });
      }
    }
  }
  if (personality.extends && new Set(personality.extends).size !== personality.extends.length) {
    issues.push({ path: '/extends', message: 'Duplicate base ids.' });
  }
  if (personality.extends?.includes(personality.id ?? '')) {
    issues.push({ path: '/extends', message: 'A personality cannot extend itself.' });
  }
  return issues;
}

export function validateCollection(value: unknown): ValidationIssue[] {
  const ok = validateCollectionSchema(value);
  if (ok) return [];
  return (validateCollectionSchema.errors ?? []).map((error: { instancePath?: string; message?: string }) => ({
    path: error.instancePath || '/',
    message: error.message ?? 'invalid',
  }));
}

/** Soft-normalise a valid-enough object into a Personality, filling defaults. */
export function normalisePersonality(raw: Personality): Personality {
  const traits: Record<string, number> = { ...TRAIT_DEFAULTS };
  for (const [key, value] of Object.entries(raw.traits ?? {})) {
    if (typeof value === 'number' && value >= 0 && value <= 1) traits[key] = Math.round(value * 1000) / 1000;
  }
  return {
    ...raw,
    schema: PERSONALITY_SCHEMA,
    schemaVersion: PERSONALITY_SCHEMA_VERSION,
    tags: raw.tags ?? [],
    traits,
    profile: raw.profile ?? {},
    behaviour: {
      verbosity: 'moderate',
      readingStyle: 'steady',
      feedbackStyle: 'informal_direct',
      ...raw.behaviour,
    },
    knowledge: {
      ...raw.knowledge,
      spoilerPolicy: raw.knowledge?.spoilerPolicy ?? 'submitted_content_only',
    },
    applicability: raw.applicability ?? {},
  };
}
